import {act,cleanup,renderHook,waitFor} from '@testing-library/react'
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest'
import {Timestamp} from 'firebase/firestore'
import {useMissedCallAlerts,setMissedCallAlerts} from './missedCallAlerts'
import {confirmedMissedCall,readCall} from './calls'
import {nextMissedCallClaim} from './missedCallClaim'
const f=vi.hoisted(()=>({get:vi.fn(),expire:vi.fn(async()=>true),dismiss:vi.fn(async()=>undefined),claim:vi.fn(async()=>true),listeners:new Map<string,(s:unknown)=>void>()}))
vi.mock('./firebase',()=>({firestoreDb:{}}))
vi.mock('./callPush',()=>({dismissCallPush:f.dismiss}))
vi.mock('./missedCallClaim',async original=>({...await original<typeof import('./missedCallClaim')>(),claimMissedCall:f.claim}))
vi.mock('./calls',async original=>({...await original<typeof import('./calls')>(),expireCallSignal:f.expire}))
vi.mock('firebase/firestore',async original=>({...await original<typeof import('firebase/firestore')>(),
 doc:vi.fn((...p:unknown[])=>p),collection:vi.fn((...p:unknown[])=>p),where:vi.fn((...p:unknown[])=>p),orderBy:vi.fn(),limit:vi.fn(),query:vi.fn((...p:unknown[])=>p),
 getDocFromServer:f.get,
 onSnapshot:vi.fn((p:unknown[],_opts:unknown,next:(s:unknown)=>void)=>{const key=p.includes('callHistory')?'pref:'+p[2]:'calls:'+String((p[1] as unknown[])[2]);f.listeners.set(key,next);return vi.fn()})
}))
const meta={fromCache:false,hasPendingWrites:false}
const start=()=>Date.now()-89000
const ring=(id='ring',created=start(),caller='peer',callee='alice')=>({id,callerId:caller,calleeId:callee,conversationId:'alice__peer',kind:'voice',state:'ringing',createdAt:Timestamp.fromMillis(created),offer:'synthetic'})
const timeout=(call:ReturnType<typeof ring>)=>({...call,state:'ended',endReason:'timeout',endedAt:Timestamp.fromMillis(call.createdAt.toMillis()+90000),offer:undefined})
const snap=(row?:Record<string,unknown>,metadata=meta)=>({id:row?.id,exists:()=>!!row,data:()=>row,metadata})
const emit=(rows:Record<string,unknown>[],metadata=meta,uid='alice')=>act(()=>f.listeners.get('calls:'+uid)?.({docs:rows.map(r=>snap(r,metadata)),metadata}))
const pref=(cutoff?:number,uid='alice',metadata=meta)=>act(()=>f.listeners.get('pref:'+uid)?.(snap(cutoff===undefined?undefined:{clearedThrough:Timestamp.fromMillis(cutoff)},metadata)))
const exact=(row:Record<string,unknown>,cutoff?:number,hidden=false)=>{
 f.get.mockImplementation(async(p:unknown[])=>p.includes('calls')?snap(row):p.includes('callHistory')?snap(cutoff===undefined?undefined:{clearedThrough:Timestamp.fromMillis(cutoff)}):p.includes('hiddenCalls')&&hidden?snap({hiddenAt:Timestamp.now()}):snap())
}
describe('missed calls',()=>{
 beforeEach(()=>{localStorage.clear();setMissedCallAlerts('alice',true);f.claim.mockResolvedValue(true)})
 afterEach(()=>{cleanup();vi.clearAllMocks();f.listeners.clear();localStorage.clear();vi.useRealTimers();vi.unstubAllGlobals()})
 it('only classifies an explicit server timeout for the incoming account and not answer, decline, generic end, clock or stale data',()=>{
  const r=ring('r',1000),c=readCall('r',timeout(r))!
  const now=92000
  expect(confirmedMissedCall(c,'alice',now)).toBe(true)
  expect(confirmedMissedCall(c,'peer',now)).toBe(false)
  for(const patch of [{state:'declined' as const},{endReason:undefined},{answeredAt:1001},{calleeConnectedAt:2000},{endedAt:90000},{offer:'stale'},{callerConnectedAt:2000}]){
   expect(confirmedMissedCall({...c,...patch},'alice',now)).toBe(false)
  }
  expect(confirmedMissedCall(c,'alice',130000)).toBe(false)
 })
 it('deduplicates claims without evicting fresh records to admit duplicates',()=>{
  const claim=nextMissedCallClaim([], 'a', 1000)!
  expect(nextMissedCallClaim(claim,'a',2000)).toBeNull()
  expect(nextMissedCallClaim(claim,'a',302000)).toEqual([{id:'a',at:302000}])
  const cap=Array.from({length:64},(_,i)=>({id:'id'+i,at:1000}))
  expect(nextMissedCallClaim(cap,'new',2000)).toBeNull()
 })
 it('alerts only a confirmed observed ring that becomes an authoritative timeout, after pending data and exact server verification',async()=>{
  const {result}=renderHook(()=>useMissedCallAlerts('alice',true,[]))
  pref();const incoming=ring(),ended=timeout(incoming)
  exact(ended);emit([ended]);expect(f.get).not.toHaveBeenCalled()
  emit([incoming]);emit([ended],{fromCache:false,hasPendingWrites:true})
  expect(f.get).not.toHaveBeenCalled()
  emit([ended])
  await waitFor(()=>expect(result.current.alert?.id).toBe('ring'))
  expect(f.get).toHaveBeenCalledTimes(4);expect(f.claim).toHaveBeenCalledWith('alice','ring');expect(f.dismiss).toHaveBeenCalledWith('ring')
  act(()=>result.current.dismiss());emit([ended]);expect(f.claim).toHaveBeenCalledTimes(1)
 })
 it('skips cache replay, declined, answered elsewhere, early hang-up and unrelated outgoing records',async()=>{
  const {result}=renderHook(()=>useMissedCallAlerts('alice',true,[]))
  pref()
  const incoming=ring(),ended=timeout(incoming)
  exact(ended)
  emit([incoming],{fromCache:true,hasPendingWrites:false});emit([ended]);expect(f.get).not.toHaveBeenCalled()
  for(const state of [{...ended,state:'declined'},{...ended,answeredAt:incoming.createdAt},{...ended,endReason:undefined},{...ended,callerId:'alice',calleeId:'peer'}]){
   emit([incoming]);emit([state]);expect(result.current.alert).toBeNull()
  }
  expect(f.get).not.toHaveBeenCalled()
 })
 it('verifies cleared history, reciprocal access, visible tab and scope before any claim',async()=>{
  const {result,rerender}=renderHook(({uid,blocks})=>useMissedCallAlerts(uid,true,blocks),{initialProps:{uid:'alice',blocks:[] as string[]}})
  const incoming=ring(),ended=timeout(incoming)
  pref();emit([incoming]);exact(ended,incoming.createdAt.toMillis());emit([ended])
  await waitFor(()=>expect(f.get).toHaveBeenCalledTimes(4));expect(f.claim).not.toHaveBeenCalled()
  // Access-loss during an exact read must not publish a stale owner alert.
  pref();const two=ring('two'),twoEnded=timeout(two);emit([two])
  let resolve:(s:unknown)=>void=()=>undefined
  f.get.mockImplementation(async(p:unknown[])=>p.includes('calls')?new Promise(r=>resolve=r):snap())
  emit([twoEnded]);rerender({uid:'alice',blocks:['peer']})
  await act(async()=>resolve(snap(twoEnded)));expect(result.current.alert).toBeNull()
  rerender({uid:'bob',blocks:[]});expect(result.current.alert).toBeNull()
  expect(f.claim).not.toHaveBeenCalled()
 })
 it('does not alert when the exact call was privately hidden on another device',async()=>{
  const {result}=renderHook(()=>useMissedCallAlerts('alice',true,[]))
  pref();const incoming=ring(),ended=timeout(incoming);emit([incoming]);exact(ended,undefined,true);emit([ended])
  await waitFor(()=>expect(f.get).toHaveBeenCalledTimes(4));expect(f.claim).not.toHaveBeenCalled();expect(result.current.alert).toBeNull()
 })
 it('does not alert in hidden tab or after opt-out and rejects a duplicate device claim',async()=>{
  const {result}=renderHook(()=>useMissedCallAlerts('alice',true,[]));pref()
  const incoming=ring(),ended=timeout(incoming)
  emit([incoming]);vi.spyOn(document,'visibilityState','get').mockReturnValue('hidden')
  act(()=>document.dispatchEvent(new Event('visibilitychange')))
  emit([ended]);expect(f.get).not.toHaveBeenCalled()
  vi.restoreAllMocks()
  const second=ring('second'),secondEnd=timeout(second);emit([second]);exact(secondEnd);f.claim.mockResolvedValueOnce(false)
  emit([secondEnd]);await waitFor(()=>expect(f.claim).toHaveBeenCalledWith('alice','second'))
  expect(result.current.alert).toBeNull()
  act(()=>setMissedCallAlerts('alice',false));emit([secondEnd]);expect(result.current.alert).toBeNull()
 })
})
