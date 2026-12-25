import type { ChatAttachment } from './chat'

const safeMimes:Record<string,string>={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',gif:'image/gif',mp4:'video/mp4',webm:'video/webm',mp3:'audio/mpeg',wav:'audio/wav',ogg:'audio/ogg',m4a:'audio/mp4'}
const allowed=new Set([...Object.values(safeMimes),'audio/webm'])
export const voiceName=/^Voice message \d+(?:-(\d+)ms)?\./
export function attachmentMediaMime(file:Pick<ChatAttachment,'name'|'mime'>){
 const mime=file.mime.split(';')[0].toLowerCase()
 if(allowed.has(mime))return mime
 // Only infer well-known safe media types for missing/generic content types.
 if(mime==='application/octet-stream'||!mime){
  const ext=file.name.split('.').pop()?.toLowerCase()||''
  if(voiceName.test(file.name)&&ext==='webm')return 'audio/webm'
  return safeMimes[ext]||''
 }
 return ''
}
export function voiceDuration(name:string){
 const match=voiceName.exec(name)
 const ms=Number(match?.[1]||0)
 return ms>0&&ms<=300000?ms/1000:0
}
export function formatMediaTime(seconds:number){
 const n=Number.isFinite(seconds)&&seconds>=0?Math.floor(seconds):0
 return Math.floor(n/60)+':'+String(n%60).padStart(2,'0')
}
export function waveformPeaks(data:Float32Array,bars=48){
 if(!data.length)return []
 const peaks:number[]=[]
 for(let i=0;i<bars;i++){
  const start=Math.floor(i*data.length/bars),end=Math.max(start+1,Math.floor((i+1)*data.length/bars))
  let peak=0
  for(let j=start;j<Math.min(end,data.length);j++)peak=Math.max(peak,Math.abs(data[j]))
  peaks.push(peak)
 }
 const max=Math.max(.025,...peaks)
 return peaks.map(n=>Math.min(1,n/max))
}
export async function decodeWaveform(blob:Blob){
 if(typeof AudioContext==='undefined')return null
 const context=new AudioContext()
 try{
  const buffer=await context.decodeAudioData(await blob.arrayBuffer())
  return {duration:buffer.duration,peaks:waveformPeaks(buffer.getChannelData(0))}
 }catch{return null}
 finally{void context.close().catch(()=>undefined)}
}
