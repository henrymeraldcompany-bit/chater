import {describe,it,expect} from 'vitest'
import {captureVideoLimits,configureVideoLimits,videoLimitsMatch} from './callVideoData'
const params=(encodings:RTCRtpEncodingParameters[])=>({transactionId:'fixture',encodings,codecs:[],headerExtensions:[],rtcp:{}} as RTCRtpSendParameters)
describe('outgoing video data limits',()=>{
 it('caps the sender without raising an existing tighter limit or modifying the other parameters',()=>{
  const p=params([{rid:'a',maxBitrate:80000,active:true},{rid:'b',maxFramerate:24,scaleResolutionDownBy:2}])
  const baseline=captureVideoLimits(p)
  expect(configureVideoLimits(p,baseline,true).encodings).toEqual([{rid:'a',maxBitrate:80000,active:true},{rid:'b',maxBitrate:120000,maxFramerate:24,scaleResolutionDownBy:2}])
  expect(videoLimitsMatch(p,baseline,true)).toBe(true)
  expect(configureVideoLimits(p,baseline,false).encodings).toEqual([{rid:'a',maxBitrate:80000,active:true},{rid:'b',maxFramerate:24,scaleResolutionDownBy:2}])
  expect(videoLimitsMatch(p,baseline,false)).toBe(true)
 })
 it('refuses changed encoding identity and empty negotiated encodings',()=>{
  const b=captureVideoLimits(params([{rid:'a'}]))
  expect(()=>configureVideoLimits(params([{rid:'b'}]),b,true)).toThrow()
  expect(videoLimitsMatch(params([{rid:'b',maxBitrate:1}]),b,true)).toBe(false)
  expect(()=>captureVideoLimits(params([]))).toThrow()
 })
 it('does not claim success if the browser ignored the cap',()=>{
  const p=params([{maxBitrate:600000}]),b=captureVideoLimits(p)
  expect(videoLimitsMatch(p,b,true)).toBe(false)
  expect(videoLimitsMatch(p,b,false)).toBe(true)
 })
})
