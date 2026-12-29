import {act,cleanup,renderHook} from '@testing-library/react'
import {afterEach,describe,expect,it,vi} from 'vitest'
import {sampleCallQuality,updateQualityTrend,useCallConnectionQuality} from './callConnectionQuality'
const pair=(rtt:number,id='selected')=>({id,type:'candidate-pair',state:'succeeded',nominated:true,currentRoundTripTime:rtt})
const transport=(id='selected')=>({id:'transport',type:'transport',selectedCandidatePairId:id})
const inbound=(received:number,lost:number,id='audio')=>({id,type:'inbound-rtp',kind:'audio',packetsReceived:received,packetsLost:lost})
const asReport=(rows:Record<string,unknown>[])=>new Map(rows.map(r=>[String(r.id),r]))
afterEach(()=>{cleanup();vi.useRealTimers()})
describe('local call connection evidence',()=>{
 it('uses selected pair and ignores obsolete candidate pairs, missing or invalid RTT',()=>{
  expect(sampleCallQuality([pair(.2),pair(1.4,'obsolete'),transport()],new Map()).evidence).toBe('normal')
  expect(sampleCallQuality([pair(.7),transport()],new Map()).evidence).toBe('weak')
  expect(sampleCallQuality([pair(.7),pair(.2,'other')],new Map()).evidence).toBe('unknown')
  expect(sampleCallQuality([pair(NaN),transport()],new Map()).evidence).toBe('unknown')
 })
 it('uses interval packet loss, not cumulative loss or counter resets/tiny samples',()=>{
  const initial=sampleCallQuality([inbound(1000,100)],new Map())
  expect(initial.evidence).toBe('unknown')
  expect(sampleCallQuality([inbound(1090,110)],initial.counters).evidence).toBe('weak')
  expect(sampleCallQuality([inbound(1100,100)],initial.counters).evidence).toBe('normal')
  expect(sampleCallQuality([inbound(1002,102)],initial.counters).evidence).toBe('unknown')
  expect(sampleCallQuality([inbound(10,0)],initial.counters).evidence).toBe('unknown')
  expect(sampleCallQuality([inbound(1100,105)],initial.counters).evidence).toBe('unknown')
 })
 it('requires consecutive evidence and avoids claiming recovery from unknown stats',()=>{
  let t={weak:false,bad:0,good:0}
  t=updateQualityTrend(t,'weak');expect(t.weak).toBe(false)
  t=updateQualityTrend(t,'unknown');t=updateQualityTrend(t,'weak');expect(t.weak).toBe(false)
  t=updateQualityTrend(t,'weak');expect(t.weak).toBe(true)
  t=updateQualityTrend(t,'normal');expect(t.weak).toBe(true)
  t=updateQualityTrend(t,'normal');expect(t.weak).toBe(false)
 })
 it('polls a single live connection, clears warning on recovery, and rejects late old-peer results',async()=>{
  vi.useFakeTimers()
  const getStats=vi.fn(async()=>asReport([transport(),pair(.8)]))
  const first={connectionState:'connected',getStats} as unknown as RTCPeerConnection
  const peer={current:first}
  const {result,rerender,unmount}=renderHook(({enabled,id})=>useCallConnectionQuality(peer,id,enabled),{initialProps:{enabled:true,id:'call-a'}})
  await act(async()=>{await vi.advanceTimersByTimeAsync(0)})
  expect(result.current).toBe(false)
  await act(async()=>{await vi.advanceTimersByTimeAsync(5000)})
  expect(result.current).toBe(true)
  getStats.mockResolvedValue(asReport([transport(),pair(.2)]))
  await act(async()=>{await vi.advanceTimersByTimeAsync(10000)})
  expect(result.current).toBe(false)
  let resolve!:(v:ReturnType<typeof asReport>)=>void
  getStats.mockImplementationOnce(()=>new Promise(r=>{resolve=r}))
  await act(async()=>{await vi.advanceTimersByTimeAsync(5000)})
  const count=getStats.mock.calls.length
  await act(async()=>{await vi.advanceTimersByTimeAsync(10000)})
  expect(getStats).toHaveBeenCalledTimes(count)
  const replacement={connectionState:'connected',getStats:vi.fn(async()=>asReport([]))} as unknown as RTCPeerConnection
  peer.current=replacement;rerender({enabled:true,id:'call-b'})
  await act(async()=>resolve(asReport([transport(),pair(.9)])))
  expect(result.current).toBe(false)
  rerender({enabled:false,id:'call-b'});unmount()
  const calls=(replacement.getStats as ReturnType<typeof vi.fn>).mock.calls.length
  await act(async()=>{await vi.advanceTimersByTimeAsync(20000)})
  expect(replacement.getStats).toHaveBeenCalledTimes(calls)
 })
})
