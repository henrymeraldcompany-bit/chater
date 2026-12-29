import {act,cleanup,renderHook,waitFor} from '@testing-library/react'
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest'
import {activeMessageQuiet,readMessageQuiet,setMessageQuiet,useMessageQuiet} from './messageQuiet'
const HOUR=3600000
const saved=new Map<string,string>()
const cache={match:vi.fn(async(key:string)=>saved.has(key)?new Response(saved.get(key)):undefined),put:vi.fn(async(key:string,response:Response)=>{saved.set(key,await response.text())})}
beforeEach(()=>{saved.clear();vi.stubGlobal('caches',{open:vi.fn(async()=>cache)});vi.clearAllMocks()})
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.useRealTimers();localStorage.clear()})
describe('device quiet message alerts',()=>{
 it('validates exact recipient and bounded expiry, rejecting invalid records',()=>{
  const now=Date.now()
  expect(activeMessageQuiet({uid:'alice',until:now+HOUR},'alice',now)).toBe(now+HOUR)
  for(const record of [{uid:'bob',until:now+HOUR},{uid:'alice',until:now},{uid:'alice',until:now+9*HOUR},{uid:'alice',until:String(now+HOUR)},{uid:'alice',until:Infinity},null])expect(activeMessageQuiet(record,'alice',now)).toBe(0)
 })
 it('persists only selected local durations and preserves another account and the owner marker',async()=>{
  const now=Date.now()
  saved.set('owner-marker','untouched')
  const alice=await setMessageQuiet('alice',1),bob=await setMessageQuiet('bob',8)
  expect(alice).toBeGreaterThanOrEqual(now+HOUR);expect(bob).toBeGreaterThanOrEqual(now+8*HOUR)
  expect(await readMessageQuiet('alice')).toBe(alice);expect(await readMessageQuiet('bob')).toBe(bob)
  await setMessageQuiet('alice',0)
  expect(await readMessageQuiet('alice')).toBe(0);expect(await readMessageQuiet('bob')).toBe(bob);expect(saved.get('owner-marker')).toBe('untouched')
  await expect(setMessageQuiet('bad/id',1)).rejects.toThrow()
 })
 it('refreshes two same-account subscribers, isolates account changes, and returns to normal after expiry',async()=>{
  const a=renderHook(({uid})=>useMessageQuiet(uid),{initialProps:{uid:'alice'}})
  const b=renderHook(()=>useMessageQuiet('alice'))
  await waitFor(()=>expect(a.result.current.ready&&b.result.current.ready).toBe(true))
  await act(async()=>{await setMessageQuiet('alice',1)})
  await waitFor(()=>expect(a.result.current.quiet&&b.result.current.quiet).toBe(true))
  a.rerender({uid:'bob'})
  expect(a.result.current.quiet).toBe(false)
  await waitFor(()=>expect(a.result.current.ready).toBe(true))
  await act(async()=>{await setMessageQuiet('alice',0)})
  await waitFor(()=>expect(b.result.current.quiet).toBe(false))
  expect(a.result.current.quiet).toBe(false)
 })
 it('does not acknowledge a failed write, and never shows an expired saved quiet period',async()=>{
  cache.put.mockRejectedValueOnce(Error('quota'))
  await expect(setMessageQuiet('alice',1)).rejects.toThrow('quota')
  expect(await readMessageQuiet('alice')).toBe(0)
  await setMessageQuiet('alice',1)
  vi.spyOn(Date,'now').mockReturnValue(Date.now()+HOUR+1)
  expect(await readMessageQuiet('alice')).toBe(0)
  vi.restoreAllMocks()
 })
})
