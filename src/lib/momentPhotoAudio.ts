import {MOMENT_LIMIT,validateMomentFile} from './momentPublish'
import {validVideoTrim} from './momentVideoTrim'

export const PHOTO_AUDIO_MAX_IMAGE=15*1024*1024
export const PHOTO_AUDIO_WIDTH=720,PHOTO_AUDIO_HEIGHT=1280
const stopError=()=>new DOMException('Preparation cancelled.','AbortError')
const guard=(signal:AbortSignal)=>{if(signal.aborted)throw stopError();if(document.visibilityState==='hidden')throw Error('Keep Chater visible while preparing your Moment.')}
export function photoAudioMime(){
 if(typeof MediaRecorder==='undefined'||typeof AudioContext==='undefined'||typeof HTMLCanvasElement.prototype.captureStream!=='function'||typeof createImageBitmap!=='function'||typeof MediaRecorder.isTypeSupported!=='function')return ''
 return ['video/mp4;codecs=avc1.42001f,mp4a.40.2','video/webm;codecs=vp8,opus'].find(type=>MediaRecorder.isTypeSupported(type))||''
}
export function validateMixPhoto(photo:File){
 if(!['image/jpeg','image/png','image/webp'].includes(photo.type)||!photo.size||photo.size>PHOTO_AUDIO_MAX_IMAGE)throw Error('Choose a JPG, PNG or WebP photo up to 15 MB.')
}
export function photoFit(width:number,height:number){
 if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0||width*height>32_000_000)throw Error('Choose a photo under 32 megapixels.')
 const scale=Math.min(PHOTO_AUDIO_WIDTH/width,PHOTO_AUDIO_HEIGHT/height)
 const w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale))
 return {x:Math.floor((PHOTO_AUDIO_WIDTH-w)/2),y:Math.floor((PHOTO_AUDIO_HEIGHT-h)/2),w,h}
}
function waitMedia(media:HTMLMediaElement,event:string,signal:AbortSignal){
 return new Promise<void>((resolve,reject)=>{
  const clear=()=>{clearTimeout(timer);media.removeEventListener(event,ok);media.removeEventListener('error',fail);signal.removeEventListener('abort',abort)}
  const ok=()=>{clear();resolve()},fail=()=>{clear();reject(Error('The selected media could not be decoded on this device.'))},abort=()=>{clear();reject(stopError())}
  const timer=setTimeout(fail,10000)
  media.addEventListener(event,ok,{once:true});media.addEventListener('error',fail,{once:true});signal.addEventListener('abort',abort,{once:true})
  if(signal.aborted)abort()
 })
}
async function bounded<T>(promise:Promise<T>,signal:AbortSignal,timeout:number,message:string){
 return await new Promise<T>((resolve,reject)=>{
  const cleanup=()=>{clearTimeout(timer);signal.removeEventListener('abort',abort)}
  const abort=()=>{cleanup();reject(stopError())}
  const timer=setTimeout(()=>{cleanup();reject(Error(message))},timeout)
  signal.addEventListener('abort',abort,{once:true})
  promise.then(value=>{cleanup();resolve(value)},err=>{cleanup();reject(err)})
  if(signal.aborted)abort()
 })
}
/** Local user-selected photo and audio only. No mic, external service, or
 * uploaded originals. Full image is letterboxed; only selected audio window
 * is recorded. Abort/background/failure releases resources and withholds output. */
export async function preparePhotoAudioMoment(photo:File,sound:File,start:number,end:number,signal:AbortSignal,onProgress:(fraction:number)=>void){
 validateMixPhoto(photo);validateMomentFile(sound)
 if(!sound.type.startsWith('audio/'))throw Error('Choose an audio file.')
 const mime=photoAudioMime()
 if(!mime)throw Error('This browser cannot combine photos and audio. Share the photo or audio separately.')
 guard(signal)
 const context=new AudioContext(),audio=document.createElement('audio'),canvas=document.createElement('canvas'),url=URL.createObjectURL(sound)
 let bitmap:ImageBitmap|undefined,stream:MediaStream|undefined,recorder:MediaRecorder|undefined,destination:MediaStreamAudioDestinationNode|undefined,source:MediaElementAudioSourceNode|undefined
 try{
  // Resume within the explicit user click rather than autoplay a later task.
  await bounded(context.resume(),signal,5000,'Audio preparation was blocked by this browser. Try again.')
  guard(signal)
  const pending=createImageBitmap(photo)
  // A cancelled or timed-out decoder can still complete; free that result.
  try{bitmap=await bounded(pending,signal,10000,'Photo preparation took too long.')}catch(error){void pending.then(value=>value.close(),()=>undefined);throw error}
  guard(signal)
  const fit=photoFit(bitmap.width,bitmap.height)
  canvas.width=PHOTO_AUDIO_WIDTH;canvas.height=PHOTO_AUDIO_HEIGHT
  const drawContext=canvas.getContext('2d',{alpha:false})
  if(!drawContext)throw Error('Photo rendering is unavailable.')
  const draw=()=>{drawContext.fillStyle='#101619';drawContext.fillRect(0,0,canvas.width,canvas.height);drawContext.drawImage(bitmap!,fit.x,fit.y,fit.w,fit.h)}
  draw()
  audio.preload='auto';audio.src=url
  if(audio.readyState<2)await waitMedia(audio,'loadeddata',signal)
  guard(signal)
  if(!validVideoTrim(audio.duration,start,end))throw Error('Choose an audio range between 1 and 30 seconds.')
  if(Math.abs(audio.currentTime-start)>.005){const sought=waitMedia(audio,'seeked',signal);audio.currentTime=start;await sought}
  guard(signal)
  source=context.createMediaElementSource(audio);destination=context.createMediaStreamDestination();source.connect(destination)
  stream=canvas.captureStream(12)
  const videoTracks=stream.getVideoTracks(),audioTracks=destination.stream.getAudioTracks()
  if(videoTracks.length!==1||audioTracks.length!==1)throw Error('Could not capture both photo and audio.')
  stream.addTrack(audioTracks[0])
  recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:2_000_000,audioBitsPerSecond:128_000})
  const recording=recorder
  const blob=await new Promise<Blob>((resolve,reject)=>{
   const parts:Blob[]=[];let bytes=0,finished=false,completed=false,poll=0,frames=0
   const clean=()=>{clearInterval(poll);clearInterval(frames);clearTimeout(timeout);signal.removeEventListener('abort',abort);document.removeEventListener('visibilitychange',visibility);audio.removeEventListener('ended',check);audio.removeEventListener('error',fail);recording.removeEventListener('dataavailable',data);recording.removeEventListener('stop',stopped);recording.removeEventListener('error',fail)}
   const finish=(error?:Error,result?:Blob)=>{if(finished)return;finished=true;clean();audio.pause();if(recording.state!=='inactive')recording.stop();if(error)reject(error);else resolve(result!)}
   const abort=()=>finish(stopError()),fail=()=>finish(Error('Could not combine the photo and audio. Your originals are unchanged.'))
   const visibility=()=>{if(document.visibilityState==='hidden')finish(Error('Preparation stopped because Chater was hidden. Try again while visible.'))}
   const check=()=>{
    if(finished||completed)return
    if(signal.aborted){abort();return}
    if(audio.currentTime>=end-.025||(audio.ended&&audio.currentTime>=end-.15)){completed=true;audio.pause();if(recording.state!=='inactive')recording.stop();else fail();return}
    if(audio.ended){fail();return}
    onProgress(Math.max(0,Math.min(.99,(audio.currentTime-start)/(end-start))))
   }
   const data=(event:BlobEvent)=>{bytes+=event.data.size;if(bytes>MOMENT_LIMIT){finish(Error('Prepared Moment exceeds 50 MB. Try a shorter audio range.'));return}if(event.data.size)parts.push(event.data)}
   const stopped=()=>{const type=(recording.mimeType||mime).split(';')[0];if(!completed||!bytes||!['video/webm','video/mp4'].includes(type)){fail();return}finish(undefined,new Blob(parts,{type}))}
   const timeout=setTimeout(()=>finish(Error('Preparation took too long. Try a shorter range.')),Math.ceil((end-start)*2000)+12000)
   recording.addEventListener('dataavailable',data);recording.addEventListener('stop',stopped);recording.addEventListener('error',fail);signal.addEventListener('abort',abort,{once:true});document.addEventListener('visibilitychange',visibility);audio.addEventListener('error',fail);audio.addEventListener('ended',check)
   try{guard(signal);recording.start(250);draw();frames=window.setInterval(()=>{try{draw()}catch{fail()}},80);poll=window.setInterval(check,40);void audio.play().catch(fail)}catch{fail()}
  })
  guard(signal)
  const file=new File([blob],'chater-photo-audio.'+(blob.type==='video/mp4'?'mp4':'webm'),{type:blob.type})
  validateMomentFile(file)
  const output=document.createElement('video'),preview=URL.createObjectURL(file)
  try{output.muted=true;output.preload='auto';output.src=preview;if(output.readyState<2)await waitMedia(output,'loadeddata',signal);guard(signal);if(output.videoWidth!==PHOTO_AUDIO_WIDTH||output.videoHeight!==PHOTO_AUDIO_HEIGHT||(Number.isFinite(output.duration)&&Math.abs(output.duration-(end-start))>.6))throw Error('Could not verify the prepared Moment. Your originals are unchanged.')}
  finally{output.removeAttribute('src');output.load();URL.revokeObjectURL(preview)}
  onProgress(1);return file
 }finally{
  audio.pause();if(recorder&&recorder.state!=='inactive')recorder.stop()
  stream?.getTracks().forEach(track=>track.stop());destination?.stream.getTracks().forEach(track=>track.stop());source?.disconnect();destination?.disconnect()
  audio.removeAttribute('src');audio.load();URL.revokeObjectURL(url);bitmap?.close();void context.close().catch(()=>undefined)
 }
}
