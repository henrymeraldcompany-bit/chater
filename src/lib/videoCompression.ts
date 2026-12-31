import {ATTACHMENT_LIMIT} from './attachments'
import {assertNotCancelled,type QueuedAttachment} from './attachmentQueue'
import {validateOptimizedAudio} from './audioCompression'
import {inspectVideoTracks} from './videoTracks'

type CapturableVideo=HTMLVideoElement&{captureStream?:()=>MediaStream}
const OUTPUT_TYPES=['video/mp4;codecs=avc1.42001f,mp4a.40.2','video/webm;codecs=vp8,opus']
export const MAX_VIDEO_SECONDS=20
export function videoCompressionMime(){
 return typeof document!=='undefined'&&typeof MediaRecorder!=='undefined'&&typeof AudioContext!=='undefined'&&typeof MediaRecorder.isTypeSupported==='function'&&typeof (document.createElement('video') as CapturableVideo).captureStream==='function'?OUTPUT_TYPES.find(value=>MediaRecorder.isTypeSupported(value))||'':''
}
export function canOptimizeVideo(entry:QueuedAttachment){
 return !entry.attachment&&!entry.originalFile&&/\.(mp4|webm)$/i.test(entry.file.name)&&['video/mp4','video/webm',''].includes(entry.file.type)&&entry.file.size>=512*1024&&entry.file.size<=ATTACHMENT_LIMIT
}
export function validateVideoInput(width:number,height:number,duration:number,size:number){
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<2||height<2||Math.max(width,height)>1920||Math.min(width,height)>1080||!Number.isFinite(duration)||duration<1||duration>MAX_VIDEO_SECONDS)throw Error('Choose a 1–20 second video up to full HD.')
 // Keep smaller, already efficient clips unchanged. Video is encoded at a
 // conservative high-quality rate, without cropping or resizing.
 if(size*8/duration<3_200_000)throw Error('This video is already compact.')
}
export function validateVideoOutput(original:{width:number;height:number;duration:number;audioTracks:number},output:{width:number;height:number;duration:number;audioTracks:number},originalBytes:number,outputBytes:number){
 if(output.width!==original.width||output.height!==original.height||!Number.isFinite(output.duration)||output.duration<original.duration-.25||output.duration>original.duration+.5||output.audioTracks!==original.audioTracks)throw Error('Could not verify the full video and sound.')
 if(!outputBytes||outputBytes>originalBytes*.85)throw Error('The optimized video would not save enough space.')
}
function guard(signal:AbortSignal){assertNotCancelled(signal);if(document.visibilityState==='hidden')throw Error('Keep Chater visible while optimizing video.')}
const abortError=()=>new DOMException('Video optimization cancelled','AbortError')
function waitEvent(media:HTMLMediaElement,event:string,signal:AbortSignal){
 return new Promise<void>((resolve,reject)=>{
  const clean=()=>{clearTimeout(timer);media.removeEventListener(event,ok);media.removeEventListener('error',fail);signal.removeEventListener('abort',abort)}
  const ok=()=>{clean();resolve()},fail=()=>{clean();reject(Error('This video could not be decoded.'))},abort=()=>{clean();reject(abortError())}
  const timer=setTimeout(fail,8000);media.addEventListener(event,ok,{once:true});media.addEventListener('error',fail,{once:true});signal.addEventListener('abort',abort,{once:true})
  if(signal.aborted)abort()
 })
}
function bounded<T>(p:Promise<T>,signal:AbortSignal,ms=8000){
 return new Promise<T>((resolve,reject)=>{
  const clean=()=>{clearTimeout(timer);signal.removeEventListener('abort',abort)}
  const abort=()=>{clean();reject(abortError())}
  const timer=setTimeout(()=>{clean();reject(Error('Video preparation timed out.'))},ms)
  signal.addEventListener('abort',abort,{once:true});p.then(value=>{clean();resolve(value)},error=>{clean();reject(error)})
  if(signal.aborted)abort()
 })
}
async function openVideo(video:CapturableVideo,url:string,signal:AbortSignal){
 video.muted=true;video.playsInline=true;video.preload='auto';video.src=url
 if(video.readyState<2)await waitEvent(video,'loadeddata',signal)
 guard(signal)
}
async function durationOf(video:HTMLVideoElement,signal:AbortSignal){
 if(Number.isFinite(video.duration))return video.duration
 // MediaRecorder WebM may omit duration metadata. Seek to the end of
 // the bounded local blob so the decoder discovers its actual duration.
 const sought=waitEvent(video,'seeked',signal);video.currentTime=1e6;await sought
 const duration=Number.isFinite(video.duration)?video.duration:video.currentTime
 guard(signal)
 return duration
}
/** Optional whole-clip local optimization. No raw capture from microphone,
 * camera, screen or network. Keep original for uncertain codecs/audio. */
export async function optimizeVideo(file:File,signal:AbortSignal,onProgress:(percent:number)=>void){
 if(!canOptimizeVideo({id:'candidate',file}))throw Error('Choose a supported MP4 or WebM video between 512 KB and 10 MB.')
 const mime=videoCompressionMime();if(!mime)throw Error('Video optimization is not supported by this browser.')
 guard(signal)
 const video=document.createElement('video') as CapturableVideo,url=URL.createObjectURL(file)
 const audio=new AudioContext()
 let stream:MediaStream|undefined,recorder:MediaRecorder|undefined
 try{
  const inputBytes=await bounded(file.arrayBuffer(),signal)
  const inputTracks=inspectVideoTracks(inputBytes,/\.mp4$/i.test(file.name)?'mp4':'webm')
  await openVideo(video,url,signal)
  validateVideoInput(video.videoWidth,video.videoHeight,video.duration,file.size)
  const before={width:video.videoWidth,height:video.videoHeight,duration:video.duration,audioTracks:0}
  stream=video.captureStream!()
  if(stream.getVideoTracks().length!==inputTracks.videoTracks||stream.getAudioTracks().length!==inputTracks.audioTracks)throw Error('Could not capture the original tracks.')
  before.audioTracks=stream.getAudioTracks().length
  // Container-declared track counts must match decoded capture. If there
  // is audio, decode it to check the actual encoded output's channels,
  // duration and signal; never silently omit an unsupported track.
  const sourceAudio=before.audioTracks?await bounded(audio.decodeAudioData(inputBytes),signal):undefined
  guard(signal)
  recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:2_500_000,audioBitsPerSecond:160_000})
  const recording=recorder
  const blob=await new Promise<Blob>((resolve,reject)=>{
   const parts:Blob[]=[];let size=0,done=false,ended=false,poll=0
   const cleanup=()=>{clearTimeout(timer);clearInterval(poll);signal.removeEventListener('abort',abort);document.removeEventListener('visibilitychange',visibility);video.removeEventListener('ended',complete);video.removeEventListener('error',fail);recording.ondataavailable=null;recording.onerror=null;recording.onstop=null}
   const finish=(error?:Error,result?:Blob)=>{if(done)return;done=true;cleanup();video.pause();if(recording.state!=='inactive')recording.stop();if(error)reject(error);else resolve(result!)}
   const fail=()=>finish(Error('Could not prepare a complete video.'))
   const abort=()=>finish(abortError())
   const visibility=()=>{if(document.visibilityState==='hidden')finish(Error('Video optimization stopped because Chater was hidden.'))}
   const complete=()=>{ended=true;if(recording.state!=='inactive')recording.stop()}
   const timer=setTimeout(fail,(before.duration*2+10)*1000)
   signal.addEventListener('abort',abort,{once:true});document.addEventListener('visibilitychange',visibility);video.addEventListener('ended',complete,{once:true});video.addEventListener('error',fail,{once:true})
   recording.ondataavailable=event=>{size+=event.data.size;if(size>ATTACHMENT_LIMIT){fail();return}if(event.data.size)parts.push(event.data)}
   recording.onerror=fail
   recording.onstop=()=>{const type=(recording.mimeType||mime).split(';')[0];if(!(ended||video.ended)||video.currentTime<before.duration-.15||!size||!['video/webm','video/mp4'].includes(type)){fail();return}finish(undefined,new Blob(parts,{type}))}
   try{guard(signal);recording.start(250);poll=window.setInterval(()=>onProgress(Math.min(99,Math.max(0,Math.floor(video.currentTime/before.duration*100)))),100);void video.play().catch(fail)}catch{fail()}
  })
  guard(signal)
  const outputBytes=await bounded(blob.arrayBuffer(),signal),outputTracks=inspectVideoTracks(outputBytes,blob.type==='video/mp4'?'mp4':'webm')
  if(outputTracks.audioTracks!==before.audioTracks)throw Error('The prepared video is missing a track.')
  const output=document.createElement('video') as CapturableVideo,preview=URL.createObjectURL(blob)
  let outputStream:MediaStream|undefined
  try{
   await openVideo(output,preview,signal)
   outputStream=output.captureStream!()
   if(outputStream.getVideoTracks().length!==1)throw Error('The prepared file is not playable.')
   const duration=await durationOf(output,signal)
   validateVideoOutput(before,{width:output.videoWidth,height:output.videoHeight,duration,audioTracks:outputStream.getAudioTracks().length},file.size,blob.size)
   if(sourceAudio){const decoded=await bounded(audio.decodeAudioData(outputBytes),signal);validateOptimizedAudio(sourceAudio,decoded)}
  }finally{outputStream?.getTracks().forEach(track=>track.stop());output.pause();output.removeAttribute('src');output.load();URL.revokeObjectURL(preview)}
  guard(signal);onProgress(100)
  return new File([blob],file.name.replace(/\.(mp4|webm)$/i,blob.type==='video/mp4'?'.mp4':'.webm'),{type:blob.type,lastModified:file.lastModified})
 }finally{
  video.pause();if(recorder&&recorder.state!=='inactive')recorder.stop();stream?.getTracks().forEach(track=>track.stop());video.removeAttribute('src');video.load();URL.revokeObjectURL(url);void audio.close().catch(()=>undefined)
 }
}
