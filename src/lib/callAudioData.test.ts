import {describe,it,expect,vi} from 'vitest'
import {audioLimitMatches,captureAudioLimit,configureAudioLimit,confirmedOutgoingOpus} from './callAudioData'
const params=(encodings:RTCRtpEncodingParameters[])=>({transactionId:'fixture',encodings,codecs:[],headerExtensions:[],rtcp:{}} as RTCRtpSendParameters)
const stats=(mime='audio/opus',packets=20,extra:object={})=>new Map<string,unknown>([['a',{type:'outbound-rtp',kind:'audio',packetsSent:packets,codecId:'codec',...extra}],['codec',{type:'codec',mimeType:mime}]])
const sender=(r:Map<string,unknown>)=>({getStats:vi.fn(async()=>r)} as unknown as RTCRtpSender)
describe('outgoing Opus audio data limit',()=>{
 it('only changes the max bitrate and restores a previously absent field',()=>{
  const p=params([{rid:'a',active:true,priority:'high'}]),b=captureAudioLimit(p)
  expect(configureAudioLimit(p,b,true).encodings).toEqual([{rid:'a',active:true,priority:'high',maxBitrate:32000}])
  expect(audioLimitMatches(p,b,true)).toBe(true)
  expect(configureAudioLimit(p,b,false).encodings).toEqual([{rid:'a',active:true,priority:'high'}])
  expect(audioLimitMatches(p,b,false)).toBe(true)
 })
 it('never raises a tighter limit or accepts wrong identity, zero, multiple encodings or ignored limit',()=>{
  const p=params([{rid:'a',maxBitrate:16000}]),b=captureAudioLimit(p)
  expect(configureAudioLimit(p,b,true).encodings[0].maxBitrate).toBe(16000)
  expect(audioLimitMatches(params([{rid:'a',maxBitrate:24000}]),b,true)).toBe(false)
  expect(audioLimitMatches(params([{rid:'a',maxBitrate:0}]),b,true)).toBe(false)
  expect(audioLimitMatches(params([{rid:'b',maxBitrate:16000}]),b,true)).toBe(false)
  expect(()=>configureAudioLimit(params([{rid:'b'}]),b,false)).toThrow()
  expect(()=>captureAudioLimit(params([]))).toThrow()
  expect(()=>captureAudioLimit(params([{},{}]))).toThrow()
 })
 it('requires actual positive packet evidence of one outgoing Opus stream, not a codec offer or remote stat',async()=>{
  expect(await confirmedOutgoingOpus(sender(stats('audio/OPUS')))).toBe(true)
  expect(await confirmedOutgoingOpus(sender(stats('audio/PCMU')))).toBe(false)
  expect(await confirmedOutgoingOpus(sender(stats('audio/opus',0)))).toBe(false)
  expect(await confirmedOutgoingOpus(sender(stats('audio/opus',20,{kind:'video'})))).toBe(false)
  expect(await confirmedOutgoingOpus(sender(stats('audio/opus',20,{codecId:'missing'})))).toBe(false)
  const report=stats();report.set('second',{type:'outbound-rtp',kind:'audio',packetsSent:20,codecId:'codec'})
  expect(await confirmedOutgoingOpus(sender(report))).toBe(false)
  expect(await confirmedOutgoingOpus({} as RTCRtpSender)).toBe(false)
 })
})
