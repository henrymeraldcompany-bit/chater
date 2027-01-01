import {MOMENT_LIMIT,validateMomentFile} from './momentPublish'
import {inspectVideoTracks} from './videoTracks'

export const MAX_TRIM_SECONDS=30
export const MIN_TRIM_SECONDS=1
type CapturableVideo=HTMLVideoElement&{captureStream?:()=>MediaStream}
const abortError=()=>new DOMException('Video edit cancelled.','AbortError')
const guard=(signal:AbortSignal)=>{if(signal.aborted)throw abortError()}
export function supportedTrimMime(removeAudio=false){
 if(typeof MediaRecorder==='undefined'||typeof MediaRecorder.isTypeSupported!=='function'||typeof (document.createElement('video') as CapturableVideo).captureStream!=='function')return ''
 return (removeAudio?['video/mp4;codecs=avc1.42001f','video/webm;codecs=vp8','video/webm']:['video/mp4;codecs=avc1.42001f,mp4a.40.2','video/webm;codecs=vp8,opus','video/webm']).find(type=>MediaRecorder.isTypeSupported(type))||''
}
export function validVideoTrim(duration:number,start:number,end:number){
 return [duration,start,end].every(Number.isFinite)&&start>=0&&end<=duration&&end-start>=MIN_TRIM_SECONDS&&end-start<=MAX_TRIM_SECONDS
}
function waitFor(target:HTMLMediaElement,event:string,signal:AbortSignal,timeout=10000){
 return new Promise<void>((resolve,reject)=>{
  const cleanup=()=>{clearTimeout(timer);target.removeEventListener(event,success);target.removeEventListener('error',fail);signal.removeEventListener('abort',abort)}
  const success=()=>{cleanup();resolve()}
  const fail=()=>{cleanup();reject(Error('This video could not be decoded. Your original is unchanged.'))}
  const abort=()=>{cleanup();reject(abortError())}
  const timer=setTimeout(fail,timeout)
  target.addEventListener(event,success,{once:true});target.addEventListener('error',fail,{once:true});signal.addEventListener('abort',abort,{once:true})
  if(signal.aborted)abort()
 })
}
export function verifySilentVideo(bytes:ArrayBuffer,type:string){
 if(type!=='video/mp4'&&type!=='video/webm')throw Error('Could not verify that sound was removed. Your original is unchanged.')
 const tracks=inspectVideoTracks(bytes,type==='video/mp4'?'mp4':'webm',MOMENT_LIMIT)
 if(tracks.videoTracks!==1||tracks.audioTracks!==0)throw Error('Could not verify that sound was removed. Your original is unchanged.')
 return tracks
}
export async function trimMomentVideo(file:File,start:number,end:number,signal:AbortSignal,onProgress:(fraction:number)=>void,removeAudio=false){
 validateMomentFile(file)
 if(!file.type.startsWith('video/'))throw Error('Choose a video.')
 const mime=supportedTrimMime(removeAudio)
 if(!mime)throw Error('This browser cannot prepare video clips. Your original is unchanged.')
 guard(signal)
 const video:CapturableVideo=document.createElement('video'),url=URL.createObjectURL(file)
 let stream:MediaStream|undefined,recorder:MediaRecorder|undefined
 try{
  video.muted=true;video.playsInline=true;video.preload='auto';video.src=url
  if(video.readyState<2)await waitFor(video,'loadeddata',signal)
  guard(signal)
  if(!video.videoWidth||!video.videoHeight||!validVideoTrim(video.duration,start,end))throw Error('Choose a valid clip between 1 and 30 seconds.')
  if(Math.abs(video.currentTime-start)>.005){const sought=waitFor(video,'seeked',signal);video.currentTime=start;await sought}
  guard(signal)
  if(document.visibilityState==='hidden')throw Error('Keep Chater visible while preparing your clip.')
  stream=video.captureStream!()
  if(stream.getVideoTracks().length!==1)throw Error('The video track could not be captured.')
  // Capture only the video track for the silent variant. Muting the
  // preview is not enough: the prepared file must contain no audio track.
  const recordingStream=removeAudio?new MediaStream(stream.getVideoTracks()):stream
  if(removeAudio&&recordingStream.getAudioTracks().length!==0)throw Error('Could not remove the audio track.')
  recorder=new MediaRecorder(recordingStream,{mimeType:mime,videoBitsPerSecond:4_000_000,...(!removeAudio?{audioBitsPerSecond:128_000}:{})})
  const recording=recorder
  const blob=await new Promise<Blob>((resolve,reject)=>{
   const parts:Blob[]=[];let bytes=0,finished=false,completed=false,frame=0,poll=0
   const cleanup=()=>{clearTimeout(timeout);clearInterval(poll);if(frame&&typeof video.cancelVideoFrameCallback==='function')video.cancelVideoFrameCallback(frame);signal.removeEventListener('abort',abort);document.removeEventListener('visibilitychange',visibility);video.removeEventListener('error',fail);video.removeEventListener('ended',check);recording.removeEventListener('dataavailable',data);recording.removeEventListener('stop',stopped);recording.removeEventListener('error',fail)}
   const finish=(error?:Error,result?:Blob)=>{if(finished)return;finished=true;cleanup();video.pause();if(recording.state!=='inactive')recording.stop();if(error)reject(error);else resolve(result!)}
   const abort=()=>finish(abortError())
   const fail=()=>finish(Error('Could not prepare the selected clip. Your original is unchanged.'))
   const visibility=()=>{if(document.visibilityState==='hidden')finish(Error('Clip preparation paused because Chater was hidden. Try again while Chater is visible.'))}
   const check=()=>{
    if(finished||completed)return
    if(signal.aborted){abort();return}
    if(video.currentTime>=end-.025||(video.ended&&video.currentTime>=end-.15)){
     completed=true;video.pause();if(recording.state!=='inactive')recording.stop();else fail();return
    }
    if(video.ended){fail();return}
    onProgress(Math.max(0,Math.min(.99,(video.currentTime-start)/(end-start))))
   }
   const nextFrame=()=>{check();if(!finished&&!completed)frame=video.requestVideoFrameCallback(nextFrame)}
   const data=(event:BlobEvent)=>{bytes+=event.data.size;if(bytes>MOMENT_LIMIT){finish(Error('The prepared clip exceeds 50 MB. Choose a shorter clip.'));return}if(event.data.size)parts.push(event.data)}
   const stopped=()=>{
    const type=(recording.mimeType||mime).split(';')[0]
    if(!completed||!bytes||!['video/webm','video/mp4'].includes(type)){fail();return}
    finish(undefined,new Blob(parts,{type}))
   }
   const timeout=setTimeout(()=>finish(Error('Video preparation took too long. Try a shorter clip.')),Math.ceil((end-start)*2000)+12000)
   recording.addEventListener('dataavailable',data);recording.addEventListener('stop',stopped);recording.addEventListener('error',fail)
   signal.addEventListener('abort',abort,{once:true});document.addEventListener('visibilitychange',visibility);video.addEventListener('error',fail);video.addEventListener('ended',check)
   try{guard(signal);recording.start(250);poll=window.setInterval(check,40);if(typeof video.requestVideoFrameCallback==='function')frame=video.requestVideoFrameCallback(nextFrame);void video.play().catch(fail)}catch{fail()}
  })
  guard(signal)
  const result=new File([blob],'chater-clip.'+(blob.type==='video/mp4'?'mp4':'webm'),{type:blob.type})
  validateMomentFile(result)
  if(removeAudio){const bytes=await result.arrayBuffer();guard(signal);verifySilentVideo(bytes,result.type)}
  // Decode the actual prepared file before exposing it to the share button.
  const outputUrl=URL.createObjectURL(result),output=document.createElement('video')
  try{
   output.muted=true;output.preload='auto';output.src=outputUrl
   if(output.readyState<2)await waitFor(output,'loadeddata',signal)
   guard(signal)
   let length=output.duration
   if(removeAudio&&!Number.isFinite(length)){
    const sought=waitFor(output,'seeked',signal);output.currentTime=1e6;await sought;guard(signal)
    length=Number.isFinite(output.duration)?output.duration:output.currentTime
   }
   if(!output.videoWidth||!output.videoHeight||(Number.isFinite(length)&&Math.abs(length-(end-start))>.5)
    ||removeAudio&&(!Number.isFinite(length)||length<=0||output.videoWidth!==video.videoWidth||output.videoHeight!==video.videoHeight))throw Error('The prepared clip could not be verified. Your original is unchanged.')
  }
  finally{output.removeAttribute('src');output.load();URL.revokeObjectURL(outputUrl)}
  guard(signal);onProgress(1);return result
 }finally{
  video.pause();if(recorder&&recorder.state!=='inactive')recorder.stop();stream?.getTracks().forEach(track=>track.stop());video.removeAttribute('src');video.load();URL.revokeObjectURL(url)
 }
}
