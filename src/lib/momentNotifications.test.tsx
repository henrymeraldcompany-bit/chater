import {act,cleanup,renderHook,waitFor} from '@testing-library/react'
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest'
import {Timestamp} from 'firebase/firestore'
import {newMomentCandidates,readMomentAlert,setMomentAlerts,useMomentNotifications} from './momentNotifications'
const f=vi.hoisted(()=>({get:vi.fn(),claim:vi.fn(async()=>true),listeners:new Map<string,(s:unknown)=>void>(),stops:[] as Array<ReturnType<typeof vi.fn>>}))
vi.mock('./firebase',()=>({firestoreDb:{}}))
vi.mock('./missedCallClaim',()=>({claimMomentAlert:f.claim}))
vi.mock('firebase/firestore',async original=>({...await original<typeof import('firebase/firestore')>(),
 doc:vi.fn((...p:unknown[])=>p),collection:vi.fn((...p:unknown[])=>p),where:vi.fn((...p:unknown[])=>p),orderBy:vi.fn((...p:unknown[])=>p),limit:vi.fn(n=>n),query:vi.fn((...p:unknown[])=>p),
 getDocFromServer:f.get,
 onSnapshot:vi.fn((p:unknown[],_o:unknown,next:(s:unknown)=>void)=>{const owner=(p[1] as unknown[])[2] as string;f.listeners.set(owner,next);const stop=vi.fn();f.stops.push(stop);return stop})
}))
const meta={fromCache:false,hasPendingWrites:false}
const row=(id:string,stamp=Date.now()+1,owner='bob')=>({id,uid:owner,createdAt:Timestamp.fromMillis(stamp),expiresAt:stamp+86400000,mediaType:'image',caption:'private caption',mediaUrl:'https://example.invalid/private'})
const snapshot=(data?:Record<string,unknown>,metadata=meta)=>({id:data?.id,exists:()=>!!data,data:()=>data,metadata})
const emit=(rows:ReturnType<typeof row>[],metadata=meta,owner='bob')=>act(()=>f.listeners.get(owner)?.({metadata,docs:rows.map(r=>snapshot(r,metadata))}))
const opts={uid:'alice',peers:['bob'],peersReady:true,blocked:[] as string[],blockedReady:true,muted:[] as string[],mutedReady:true,momentsOpen:false,seen:[] as string[]}
const exact=(r:ReturnType<typeof row>,view=false,mute=false)=>f.get.mockImplementation(async(p:unknown[])=>p.includes('views')?snapshot(view?{seenAt:Timestamp.now()}:undefined):p.includes('mutedMoments')?snapshot(mute?{uid:'bob'}:undefined):snapshot(r))
describe('foreground Moment alerts',()=>{
 beforeEach(()=>{localStorage.clear();setMomentAlerts('alice',true);f.claim.mockResolvedValue(true)})
 afterEach(()=>{cleanup();vi.clearAllMocks();f.listeners.clear();f.stops=[];localStorage.clear();vi.restoreAllMocks()})
 it('only allows fresh valid immutable records after a confirmed baseline',()=>{
  const now=Date.now(),r=readMomentAlert('new',row('new',now),'bob')!
  expect(newMomentCandidates(null,[r],now-1,now)).toEqual([])
  expect(newMomentCandidates(new Set(['new']),[r],now-1,now)).toEqual([])
  expect(newMomentCandidates(new Set(),[r],now+1,now)).toEqual([])
  expect(newMomentCandidates(new Set(),[r],now-1,now)).toHaveLength(1)
  expect(readMomentAlert('new',{...row('new'),createdAt:123},'bob')).toBeNull()
  expect(readMomentAlert('new',row('new'),'outside')).toBeNull()
  expect(newMomentCandidates(new Set(),[{...r,expires:now}],now-1,now)).toEqual([])
 })
 it('never alerts initial/cached/pending rows but verifies new exact content, viewer record, and mute before claiming',async()=>{
  const {result}=renderHook(()=>useMomentNotifications(opts))
  const old=row('historic',Date.now()-1000);emit([old]);expect(f.get).not.toHaveBeenCalled()
  const cached=row('cached');emit([cached],{fromCache:true,hasPendingWrites:false});emit([cached]);expect(f.get).not.toHaveBeenCalled()
  const pending=row('pending');emit([pending],{fromCache:false,hasPendingWrites:true});emit([pending]);expect(f.get).not.toHaveBeenCalled()
  const fresh=row('fresh');exact(fresh);emit([pending,fresh])
  await waitFor(()=>expect(result.current.alert?.id).toBe('fresh'))
  expect(f.get).toHaveBeenCalledTimes(3);expect(f.claim).toHaveBeenCalledWith('alice','fresh')
  expect(result.current.alert).not.toHaveProperty('caption');expect(result.current.alert).not.toHaveProperty('mediaUrl')
  act(()=>result.current.dismiss());emit([pending,fresh]);expect(f.claim).toHaveBeenCalledTimes(1)
 })
 it('ignores already viewed, muted or unauthorized exact server results',async()=>{
  const {result}=renderHook(()=>useMomentNotifications(opts));emit([])
  const seen=row('seen');exact(seen,true);emit([seen]);await waitFor(()=>expect(f.get).toHaveBeenCalledTimes(3));expect(result.current.alert).toBeNull()
  await act(async()=>{})
  const muted=row('muted');exact(muted,false,true);emit([seen,muted]);await waitFor(()=>expect(f.get).toHaveBeenCalledTimes(6));expect(result.current.alert).toBeNull()
  await act(async()=>{})
  const revoked=row('revoked');f.get.mockRejectedValueOnce(Error('Denied'));emit([seen,muted,revoked]);await waitFor(()=>expect(f.get).toHaveBeenCalledTimes(9));expect(f.claim).not.toHaveBeenCalled()
 })
 it('bounds owner subscriptions, stops them during Moments, and invalidates scope before late callbacks',async()=>{
  const {rerender,result}=renderHook(o=>useMomentNotifications(o),{initialProps:opts});emit([])
  const fresh=row('one');let finish:(s:unknown)=>void=()=>undefined
  f.get.mockImplementation(async(p:unknown[])=>p.includes('views')||p.includes('mutedMoments')?snapshot():new Promise(r=>finish=r))
  emit([fresh]);rerender({...opts,muted:['bob']});await act(async()=>finish(snapshot(fresh)));expect(result.current.alert).toBeNull();expect(f.claim).not.toHaveBeenCalled()
  const peers=Array.from({length:32},(_,i)=>'peer'+i)
  rerender({...opts,peers,blocked:['peer0'],muted:['peer1']})
  expect(f.listeners.has('peer2')).toBe(true);expect(f.listeners.has('peer13')).toBe(true);expect(f.listeners.has('peer14')).toBe(false)
  const count=f.stops.length;rerender({...opts,peers,momentsOpen:true});expect(f.stops.slice(count-12).every(s=>s.mock.calls.length===1)).toBe(true)
  rerender({...opts,uid:'other'});expect(result.current.alert).toBeNull()
 })
 it('keeps unchanged peer listeners when recent membership changes',()=>{
  const {rerender}=renderHook(o=>useMomentNotifications(o),{initialProps:{...opts,peers:['bob','cathy']}})
  const bob=f.listeners.get('bob'),cathy=f.listeners.get('cathy')
  emit([],meta,'bob');emit([],meta,'cathy')
  rerender({...opts,peers:['cathy','bob']})
  expect(f.listeners.get('bob')).toBe(bob);expect(f.listeners.get('cathy')).toBe(cathy)
  rerender({...opts,peers:['bob','new-peer']})
  expect(f.listeners.get('bob')).toBe(bob);expect(f.listeners.has('new-peer')).toBe(true)
  expect(f.stops.filter(s=>s.mock.calls.length===1)).toHaveLength(1)
 })
 it('suppresses hidden state and duplicate claim, and stops when disabled',async()=>{
  const {result}=renderHook(()=>useMomentNotifications(opts));emit([])
  const fresh=row('fresh');exact(fresh);f.claim.mockResolvedValueOnce(false);emit([fresh]);await waitFor(()=>expect(f.claim).toHaveBeenCalledTimes(1));expect(result.current.alert).toBeNull()
  vi.spyOn(document,'visibilityState','get').mockReturnValue('hidden');act(()=>document.dispatchEvent(new Event('visibilitychange')));emit([row('hidden')]);expect(f.get).toHaveBeenCalledTimes(3)
  act(()=>setMomentAlerts('alice',false));expect(result.current.alert).toBeNull()
 })
})
