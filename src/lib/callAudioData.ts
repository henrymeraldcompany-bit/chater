// Opt-in outbound Opus payload limit only. WebRTC maxBitrate is TIAS, not total
// transport usage. Do not set it for unconfirmed codecs (e.g. 64 kb/s G.711).
export const LOW_AUDIO_BITRATE=32_000
export type AudioLimit={rid?:string;maxBitrate?:number}
export function captureAudioLimit(params:RTCRtpSendParameters):AudioLimit{
 if(params.encodings.length!==1)throw Error('Audio encoding is not available.')
 const {rid,maxBitrate}=params.encodings[0]
 if(maxBitrate!==undefined&&(!Number.isInteger(maxBitrate)||maxBitrate<=0))throw Error('Invalid original audio limit.')
 return {rid,maxBitrate}
}
function sameEncoding(params:RTCRtpSendParameters,baseline:AudioLimit){
 return params.encodings.length===1&&params.encodings[0].rid===baseline.rid
}
export function configureAudioLimit(params:RTCRtpSendParameters,baseline:AudioLimit,low:boolean){
 if(!sameEncoding(params,baseline))throw Error('Audio encoding changed.')
 const limit=low?Math.min(baseline.maxBitrate??LOW_AUDIO_BITRATE,LOW_AUDIO_BITRATE):baseline.maxBitrate
 if(limit===undefined)delete params.encodings[0].maxBitrate
 else params.encodings[0].maxBitrate=limit
 return params
}
export function audioLimitMatches(params:RTCRtpSendParameters,baseline:AudioLimit,low:boolean){
 if(!sameEncoding(params,baseline))return false
 const bitrate=params.encodings[0].maxBitrate
 return low?typeof bitrate==='number'&&Number.isFinite(bitrate)&&bitrate>0&&bitrate<=Math.min(baseline.maxBitrate??LOW_AUDIO_BITRATE,LOW_AUDIO_BITRATE):bitrate===baseline.maxBitrate
}
/** The negotiated codec list alone is insufficient; identify the codec used by
 * the actual outgoing audio RTP stream. Local browser statistics, no upload. */
export async function confirmedOutgoingOpus(sender:RTCRtpSender){
 if(typeof sender.getStats!=='function')return false
 const stats=await sender.getStats()
 let active=0,opus=true
 stats.forEach(entry=>{
  if(entry.type!=='outbound-rtp'||(entry.kind??entry.mediaType)!=='audio'||typeof entry.packetsSent!=='number'||!Number.isFinite(entry.packetsSent)||entry.packetsSent<=0)return
  active++
  const codec=typeof entry.codecId==='string'?stats.get(entry.codecId):undefined
  if(codec?.type!=='codec'||typeof codec.mimeType!=='string'||codec.mimeType.toLowerCase()!=='audio/opus')opus=false
 })
 return active===1&&opus
}
