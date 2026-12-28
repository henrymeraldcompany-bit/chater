// Cap aggregate outgoing video payload, not the microphone, remote video or
// total network usage. Preserve negotiated encoding order and other fields.
export const LOW_VIDEO_BITRATE=240_000
type EncodingLimit={rid?:string;maxBitrate?:number}
export function captureVideoLimits(params:RTCRtpSendParameters):EncodingLimit[]{
 if(!params.encodings.length)throw Error('Video encoding is not yet available.')
 return params.encodings.map(({rid,maxBitrate})=>({rid,maxBitrate}))
}
function sameEncodings(params:RTCRtpSendParameters,baseline:EncodingLimit[]){
 return params.encodings.length===baseline.length&&params.encodings.every((e,i)=>e.rid===baseline[i].rid)
}
export function configureVideoLimits(params:RTCRtpSendParameters,baseline:EncodingLimit[],low:boolean){
 if(!sameEncodings(params,baseline)||!baseline.length)throw Error('Video settings changed. Try again.')
 const cap=Math.floor(LOW_VIDEO_BITRATE/baseline.length)
 for(const [i,encoding] of params.encodings.entries()){
  const previous=baseline[i].maxBitrate
  const limit=low?Math.min(previous??cap,cap):previous
  if(limit===undefined)delete encoding.maxBitrate
  else encoding.maxBitrate=limit
 }
 return params
}
export function videoLimitsMatch(params:RTCRtpSendParameters,baseline:EncodingLimit[],low:boolean){
 if(!sameEncodings(params,baseline)||!baseline.length)return false
 const cap=Math.floor(LOW_VIDEO_BITRATE/baseline.length)
 return params.encodings.every((e,i)=>low
  ?typeof e.maxBitrate==='number'&&e.maxBitrate<=Math.min(baseline[i].maxBitrate??cap,cap)
  :e.maxBitrate===baseline[i].maxBitrate)
}
