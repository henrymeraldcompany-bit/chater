import {ATTACHMENT_LIMIT} from './attachments'
import {assertNotCancelled,type QueuedAttachment} from './attachmentQueue'

export const MAX_AUDIO_SECONDS=30
const MIME_TYPES=['audio/ogg;codecs=opus','audio/webm;codecs=opus','audio/mp4;codecs=mp4a.40.2']
export function audioCompressionMime(){
 return typeof AudioContext!=='undefined'&&typeof MediaRecorder!=='undefined'&&typeof MediaRecorder.isTypeSupported==='function'?MIME_TYPES.find(type=>MediaRecorder.isTypeSupported(type))||'':''
}
export function canOptimizeAudio(entry:QueuedAttachment){
 return !entry.attachment&&!entry.originalFile&&entry.file.size>=256*1024&&entry.file.size<=ATTACHMENT_LIMIT&&(/\.wav$/i.test(entry.file.name)&&['audio/wav','audio/x-wav','audio/wave','audio/vnd.wave',''].includes(entry.file.type)||/\.mp3$/i.test(entry.file.name)&&['audio/mpeg','audio/mp3',''].includes(entry.file.type))
}
// Bound memory and duration before invoking the decoder. Only ordinary
// mono/stereo integer PCM WAV is accepted, never arbitrary compressed RIFF.
export function inspectPcmWave(bytes:ArrayBuffer){
 const view=new DataView(bytes),size=view.byteLength
 const label=(offset:number)=>String.fromCharCode(...new Uint8Array(bytes,offset,4))
 if(size<44||label(0)!=='RIFF'||label(8)!=='WAVE'||view.getUint32(4,true)+8!==size)throw Error('Choose an ordinary PCM WAV file.')
 let format:{channels:number;rate:number;align:number;bits:number}|undefined,dataSize=0
 for(let at=12;at<size;){
  if(at+8>size)throw Error('Invalid WAV header.')
  const length=view.getUint32(at+4,true),start=at+8,next=start+length+(length%2)
  if(next>size)throw Error('Invalid WAV chunk.')
  if(label(at)==='fmt '){
   if(format||length<16||view.getUint16(start,true)!==1)throw Error('Only ordinary PCM WAV can be optimized.')
   const channels=view.getUint16(start+2,true),rate=view.getUint32(start+4,true),align=view.getUint16(start+12,true),bits=view.getUint16(start+14,true)
   if(![1,2].includes(channels)||rate<8000||rate>96000||![8,16,24,32].includes(bits)||align!==channels*bits/8||view.getUint32(start+8,true)!==rate*align)throw Error('Unsupported PCM WAV format.')
   format={channels,rate,align,bits}
  }else if(label(at)==='data'){if(dataSize||!length)throw Error('Invalid WAV data.');dataSize=length}
  at=next
 }
 if(!format||!dataSize||dataSize%format.align)throw Error('Invalid WAV samples.')
 const duration=dataSize/(format.align*format.rate)
 if(duration<1||duration>MAX_AUDIO_SECONDS)throw Error('Audio optimization supports WAV clips from 1 to 30 seconds.')
 return {...format,duration}
}
// Inspect the actual MPEG-1 Layer III frame chain before decoding. This
// intentionally excludes free-format, MPEG-2/2.5, non-frame trailing data,
// unsupported tags and rate/channel changes. File size alone cannot bound
// decompressed audio duration.
export function inspectMp3(bytes:ArrayBuffer){
 const v=new DataView(bytes),size=v.byteLength
 const invalid=()=>Error('Choose an ordinary mono or stereo MPEG-1 MP3 file.')
 const rates=[44100,48000,32000],bitrates=[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320]
 let at=0,end=size
 if(size<4)throw invalid()
 if(size>=10&&v.getUint8(0)===73&&v.getUint8(1)===68&&v.getUint8(2)===51){
  const version=v.getUint8(3),flags=v.getUint8(5)
  if(![3,4].includes(version)||(flags&0x1f))throw invalid()
  let tagBytes=0
  for(let i=6;i<10;i++){const b=v.getUint8(i);if(b>127)throw invalid();tagBytes=tagBytes*128+b}
  if(tagBytes>1024*1024||10+tagBytes>=size)throw invalid()
  at=10+tagBytes
 }
 if(end-at>=128&&v.getUint8(end-128)===84&&v.getUint8(end-127)===65&&v.getUint8(end-126)===71)end-=128
 const start=at
 let channels=0,rate=0,frames=0
 while(at<end){
  if(at+4>end)throw invalid()
  const header=v.getUint32(at)
  if((header>>>21)!==0x7ff||((header>>>19)&3)!==3||((header>>>17)&3)!==1||(header&3)===2)throw invalid()
  const bitrate=bitrates[(header>>>12)&15],sampleRate=rates[(header>>>10)&3],count=((header>>>6)&3)===3?1:2
  if(!bitrate||!sampleRate||rate&&sampleRate!==rate||channels&&count!==channels)throw invalid()
  rate=sampleRate;channels=count
  const length=Math.floor(144000*bitrate/rate)+((header>>>9)&1)
  if(at+length>end)throw invalid()
  at+=length;frames++
  if(frames*1152/rate>MAX_AUDIO_SECONDS+.15)throw Error('Audio optimization supports clips from 1 to 30 seconds.')
 }
 const duration=frames*1152/rate
 if(!frames||duration<1)throw Error('Audio optimization supports clips from 1 to 30 seconds.')
 return {channels,rate,duration,mediaBytes:end-start}
}
function guard(signal:AbortSignal){assertNotCancelled(signal);if(document.visibilityState==='hidden')throw Error('Keep Chater visible while optimizing audio.')}
function bounded<T>(p:Promise<T>,signal:AbortSignal,ms:number):Promise<T>{
 return new Promise((resolve,reject)=>{
  const clean=()=>{clearTimeout(timer);signal.removeEventListener('abort',abort)}
  const abort=()=>{clean();reject(new DOMException('Audio optimization cancelled','AbortError'))}
  const timer=setTimeout(()=>{clean();reject(Error('Audio preparation timed out.'))},ms)
  signal.addEventListener('abort',abort,{once:true});p.then(value=>{clean();resolve(value)},error=>{clean();reject(error)})
  if(signal.aborted)abort()
 })
}
export function validateOptimizedAudio(original:AudioBuffer,output:AudioBuffer){
 if(output.numberOfChannels!==original.numberOfChannels||!Number.isFinite(output.duration)||output.duration<original.duration-.08||output.duration>original.duration+.65)throw Error('Could not verify the entire audio clip.')
 // Reject a dropped channel or silent encoder result. Silence in the source
 // is allowed; this is a sanity check, not a perceptual quality guarantee.
 for(let channel=0;channel<original.numberOfChannels;channel++){
  const peak=(buffer:AudioBuffer)=>{let max=0;for(const value of buffer.getChannelData(channel))max=Math.max(max,Math.abs(value));return max}
  const before=peak(original),after=peak(output)
  if(!Number.isFinite(before)||!Number.isFinite(after)||before>.01&&after<before*.2)throw Error('Could not verify the recorded audio channel.')
 }
}
// Guard MP3 re-encoding against active portions being lost while the
// reported total duration and an isolated peak still look correct. Allow
// encoder delay/lead-in; this is not a perceptual fidelity measurement.
export function validateAudioCoverage(original:AudioBuffer,output:AudioBuffer){
 const peak=(samples:Float32Array,start:number,end:number)=>{
  let maximum=0
  for(let i=Math.max(0,start);i<Math.min(samples.length,end);i++)maximum=Math.max(maximum,Math.abs(samples[i]))
  return maximum
 }
 for(let channel=0;channel<original.numberOfChannels;channel++){
  const input=original.getChannelData(channel),encoded=output.getChannelData(channel)
  for(let start=0;start<original.duration;start++){
   const end=Math.min(original.duration,start+1)
   const before=peak(input,Math.floor(start*original.sampleRate),Math.ceil(end*original.sampleRate))
   const after=peak(encoded,Math.floor((start-.2)*output.sampleRate),Math.ceil((end+.55)*output.sampleRate))
   if(!Number.isFinite(before)||!Number.isFinite(after)||before>.03&&after<before*.15)throw Error('Could not verify every active part of the audio.')
  }
 }
}
export async function optimizeAudioFile(file:File,signal:AbortSignal,onProgress:(percent:number)=>void){
 if(!canOptimizeAudio({id:'candidate',file}))throw Error('Choose a WAV or MP3 file between 256 KB and 10 MB.')
 const mime=audioCompressionMime()
 if(!mime)throw Error('Audio optimization is not supported by this browser.')
 guard(signal)
 // This function runs from the Optimize audio button's user gesture.
 const context=new AudioContext()
 let source:AudioBufferSourceNode|undefined,target:MediaStreamAudioDestinationNode|undefined,recorder:MediaRecorder|undefined
 try{
  await bounded(context.resume(),signal,5000)
  const mp3=/\.mp3$/i.test(file.name)
  const bytes=await bounded(file.arrayBuffer(),signal,10000),info=mp3?inspectMp3(bytes):{...inspectPcmWave(bytes),mediaBytes:file.size}
  const decoded=await bounded(context.decodeAudioData(bytes),signal,10000)
  guard(signal)
  if(decoded.numberOfChannels!==info.channels||!Number.isFinite(decoded.duration)||decoded.duration<1||decoded.duration>MAX_AUDIO_SECONDS+.001||Math.abs(decoded.duration-info.duration)>(mp3 ? .15 : .05))throw Error('Could not verify the source audio.')
  target=context.createMediaStreamDestination();target.channelCount=info.channels;target.channelCountMode='explicit'
  source=context.createBufferSource();source.buffer=decoded;source.connect(target)
  // No connection to speakers, microphone, or external service.
  recorder=new MediaRecorder(target.stream,{mimeType:mime,audioBitsPerSecond:info.channels===1?96000:160000})
  const recording=recorder,playing=source
  const blob=await new Promise<Blob>((resolve,reject)=>{
   const parts:Blob[]=[];let size=0,done=false,ended=false,poll=0,tail=0,start=0
   const clean=()=>{clearInterval(poll);clearTimeout(tail);clearTimeout(timeout);signal.removeEventListener('abort',abort);document.removeEventListener('visibilitychange',visibility);playing.onended=null;recording.ondataavailable=null;recording.onerror=null;recording.onstop=null}
   const finish=(error?:Error,output?:Blob)=>{if(done)return;done=true;clean();if(recording.state!=='inactive')recording.stop();if(error)reject(error);else resolve(output!)}
   const fail=()=>finish(Error('Audio optimization failed.'))
   const abort=()=>finish(new DOMException('Audio optimization cancelled','AbortError'))
   const visibility=()=>{if(document.visibilityState==='hidden')finish(Error('Audio optimization stopped because Chater was hidden.'))}
   const timeout=setTimeout(fail,(decoded.duration+8)*1000)
   signal.addEventListener('abort',abort,{once:true});document.addEventListener('visibilitychange',visibility)
   recording.ondataavailable=event=>{size+=event.data.size;if(size>ATTACHMENT_LIMIT){fail();return}if(event.data.size)parts.push(event.data)}
   recording.onerror=fail
   recording.onstop=()=>{const type=(recording.mimeType||mime).split(';')[0];if(!ended||!size||!['audio/webm','audio/ogg','audio/mp4'].includes(type)){fail();return}finish(undefined,new Blob(parts,{type}))}
   playing.onended=()=>{ended=true;tail=window.setTimeout(()=>{if(recording.state!=='inactive')recording.stop();else fail()},120)}
   try{guard(signal);recording.start(250);start=context.currentTime+.12;playing.start(start);poll=window.setInterval(()=>{if(context.state!=='running'){fail();return}onProgress(Math.min(99,Math.max(0,Math.floor((context.currentTime-start)/decoded.duration*100))))},100)}catch{fail()}
  })
  guard(signal)
  if(blob.size>info.mediaBytes*.85)throw Error('The smaller audio would not save enough space.')
  const output=await bounded(context.decodeAudioData(await blob.arrayBuffer()),signal,10000)
  guard(signal);validateOptimizedAudio(decoded,output);if(mp3)validateAudioCoverage(decoded,output)
  const extension=blob.type==='audio/mp4'?'m4a':blob.type==='audio/ogg'?'ogg':'webm'
  onProgress(100)
  return new File([blob],file.name.replace(/\.(wav|mp3)$/i,'.'+extension),{type:blob.type,lastModified:file.lastModified})
 }finally{
  if(recorder&&recorder.state!=='inactive')recorder.stop()
  try{source?.stop()}catch{/* source already stopped */}
  source?.disconnect();target?.stream.getTracks().forEach(track=>track.stop());target?.disconnect();void context.close().catch(()=>undefined)
 }
}
