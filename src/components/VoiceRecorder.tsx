import { useCallback, useEffect, useRef, useState } from 'react'
import { Mic, Pause, Send, Square, Trash2, X } from 'lucide-react'
import { ATTACHMENT_LIMIT } from '../lib/attachments'
import { formatMediaTime } from '../lib/mediaPresentation'
import WaveformPlayer,{Waveform} from './WaveformPlayer'
const MAX_MS=300000
const formats=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus','audio/webm']
type Phase='idle'|'requesting'|'recording'|'paused'|'review'|'finalizing'|'error'
export default function VoiceRecorder({onReady,onCancel,autoStart=false,forMoment=false}:{onReady:(file:File)=>void;onCancel:()=>void;autoStart?:boolean;forMoment?:boolean}){
 const [phase,setPhase]=useState<Phase>('idle')
 const [elapsed,setElapsed]=useState(0)
 const [peaks,setPeaks]=useState<number[]>([])
 const [error,setError]=useState('')
 const [preview,setPreview]=useState('')
 const [reviewFile,setReviewFile]=useState<File|null>(null)
 const streamRef=useRef<MediaStream|null>(null),recorderRef=useRef<MediaRecorder|null>(null)
 const audioRef=useRef<AudioContext|null>(null),analyserRef=useRef<AnalyserNode|null>(null)
 const chunks=useRef<Blob[]>([]),alive=useRef(true),cancelled=useRef(false),sending=useRef(false),starting=useRef(false),delivered=useRef(false)
 const previewRef=useRef('')
 const elapsedRef=useRef(0),started=useRef(0),timer=useRef<number|null>(null)
 const phaseRef=useRef<Phase>('idle'),readyRef=useRef(onReady)
 useEffect(()=>{readyRef.current=onReady},[onReady])
 const changePhase=(value:Phase)=>{phaseRef.current=value;setPhase(value)}
 const releasePreview=useCallback(()=>{if(previewRef.current){URL.revokeObjectURL(previewRef.current);previewRef.current=''}},[])
 const replacePreview=(url:string)=>{releasePreview();previewRef.current=url;setPreview(url)}
 const sendOnce=(file:File)=>{
  if(!alive.current||cancelled.current||delivered.current)return
  delivered.current=true;changePhase('finalizing');replacePreview('');setReviewFile(null);readyRef.current(file)
 }
 const stopTimer=useCallback(()=>{if(timer.current!==null){clearInterval(timer.current);timer.current=null}},[])
 const cleanMedia=useCallback(()=>{stopTimer();streamRef.current?.getTracks().forEach(track=>track.stop());streamRef.current=null;analyserRef.current=null;if(audioRef.current){void audioRef.current.close().catch(()=>undefined);audioRef.current=null}},[stopTimer])
 const updateElapsed=()=>{const ms=Math.min(MAX_MS,elapsedRef.current+(started.current?Date.now()-started.current:0));setElapsed(ms);return ms}
 const freeze=()=>{elapsedRef.current=updateElapsed();started.current=0;stopTimer()}
 const finish=(send:boolean)=>{
  const recorder=recorderRef.current
  if(!recorder||recorder.state==='inactive'||!['recording','paused'].includes(phaseRef.current)||cancelled.current)return
  sending.current=send;freeze();changePhase('finalizing');replacePreview('');setError('')
  try{recorder.stop()}catch{cancelled.current=true;changePhase('error');setError('Recording could not be finished. Try again.')}
  finally{cleanMedia()}
 }
 const startTimer=()=>{
  stopTimer();timer.current=window.setInterval(()=>{
   const ms=updateElapsed()
   const analyser=analyserRef.current
   if(analyser){
    const data=new Uint8Array(analyser.fftSize);analyser.getByteTimeDomainData(data)
    let peak=0;for(const sample of data)peak=Math.max(peak,Math.abs(sample-128)/128)
    setPeaks(previous=>[...previous.slice(-43),Math.min(1,peak*3)])
   }
   if(ms>=MAX_MS)finish(false)
  },100)
 }
 useEffect(()=>{alive.current=true;return()=>{
  alive.current=false;cancelled.current=true
  const recorder=recorderRef.current;recorderRef.current=null
  if(recorder&&recorder.state!=='inactive')try{recorder.stop()}catch{/* capture is released below */}
  cleanMedia();releasePreview();chunks.current=[]
 }},[cleanMedia,releasePreview])
 const start=async()=>{
  if(starting.current||recorderRef.current&&recorderRef.current.state!=='inactive')return
  if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined'){changePhase('error');setError('Voice recording is not supported by this browser. Attach an existing audio file instead.');return}
  starting.current=true;cancelled.current=false;sending.current=false;delivered.current=false;chunks.current=[];elapsedRef.current=0;started.current=0;setElapsed(0);setPeaks([]);replacePreview('');setReviewFile(null);setError('');changePhase('requesting')
  try{
   const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:false})
   if(!alive.current||cancelled.current){stream.getTracks().forEach(track=>track.stop());return}
   streamRef.current=stream
   if(typeof AudioContext!=='undefined')try{
    const context=new AudioContext();audioRef.current=context
    const analyser=context.createAnalyser();analyser.fftSize=256
    context.createMediaStreamSource(stream).connect(analyser);analyserRef.current=analyser
    void context.resume().catch(()=>undefined)
   }catch{/* recording works even without waveform analysis */}
   const selected=formats.find(type=>MediaRecorder.isTypeSupported(type))
   const recorder=new MediaRecorder(stream,selected?{mimeType:selected,audioBitsPerSecond:64000}:{audioBitsPerSecond:64000})
   recorderRef.current=recorder
   let bytes=0
   const mime=()=> (recorder.mimeType||selected||chunks.current[0]?.type||'').split(';')[0]
   const makeRecording=()=>new Blob(chunks.current,{type:mime()})
   recorder.ondataavailable=event=>{
    if(cancelled.current||!alive.current||recorderRef.current!==recorder)return
    if(event.data.size){chunks.current.push(event.data);bytes+=event.data.size}
    if(phaseRef.current==='paused'&&chunks.current.length){replacePreview(URL.createObjectURL(makeRecording()))}
    if(bytes>=ATTACHMENT_LIMIT*.9&&recorder.state!=='inactive')finish(false)
   }
   recorder.onerror=()=>{if(recorderRef.current!==recorder||cancelled.current)return;cancelled.current=true;recorderRef.current=null;try{if(recorder.state!=='inactive')recorder.stop()}catch{/* capture is released below */}cleanMedia();releasePreview();chunks.current=[];if(alive.current){setPreview('');changePhase('error');setError('Recording stopped unexpectedly. Try again.')}}
   recorder.onstop=()=>{
    if(recorderRef.current!==recorder)return
    recorderRef.current=null
    if(started.current)freeze()
    cleanMedia()
    if(cancelled.current||!alive.current||delivered.current)return
    const blob=makeRecording(),type=mime(),ext=type==='audio/mp4'?'m4a':type==='audio/ogg'?'ogg':type==='audio/webm'?'webm':''
    chunks.current=[]
    if(!ext||!blob.size||blob.size>ATTACHMENT_LIMIT){changePhase('error');setError('Recording could not be saved. Try a shorter recording.');return}
    const file=new File([blob],'Voice message '+Date.now()+'-'+Math.max(1,Math.round(elapsedRef.current))+'ms.'+ext,{type})
    if(sending.current)sendOnce(file)
    else{setReviewFile(file);setError('');replacePreview(URL.createObjectURL(file));changePhase('review')}
   }
   recorder.start(250);started.current=Date.now();changePhase('recording');startTimer()
  }catch{const recorder=recorderRef.current;recorderRef.current=null;if(recorder&&recorder.state!=='inactive')try{recorder.stop()}catch{/* capture is released below */}cleanMedia();if(alive.current&&!cancelled.current){changePhase('error');setError('Microphone access was denied or unavailable. Check your browser permissions and try again.')}}
  finally{starting.current=false}
 }
 // Auto-start is only used when the user explicitly pressed the mic in chat.
 const startRef=useRef(start);startRef.current=start
 useEffect(()=>{if(!autoStart)return;const t=window.setTimeout(()=>void startRef.current(),0);return()=>clearTimeout(t)},[autoStart])
 const togglePause=()=>{
  const recorder=recorderRef.current
  if(!recorder||!['recording','paused'].includes(phaseRef.current)||cancelled.current)return
  if(recorder.state==='recording'){
   freeze();setError('');changePhase('paused');try{recorder.pause()}catch{started.current=Date.now();changePhase('recording');startTimer();setError('Pause is unavailable. You can finish to preview instead.');return}
   if(chunks.current.length)replacePreview(URL.createObjectURL(new Blob(chunks.current,{type:recorder.mimeType.split(';')[0]})))
   try{recorder.requestData()}catch{/* some browsers flush on pause */}
  }else if(recorder.state==='paused'){
   try{recorder.resume()}catch{setError('Could not resume. Finish to preview the recording.');return}replacePreview('');setError('');started.current=Date.now();changePhase('recording');startTimer()
  }
 }
 const cancel=()=>{
  if(delivered.current||cancelled.current&&phaseRef.current!=='error')return
  cancelled.current=true
  const recorder=recorderRef.current;recorderRef.current=null
  if(recorder&&recorder.state!=='inactive')try{recorder.stop()}catch{/* capture is released below */}
  cleanMedia();replacePreview('');chunks.current=[];setReviewFile(null);onCancel()
 }
 const previewError=()=>{
  // An unfinished paused blob is not guaranteed playable in every browser.
  // Errors from an old URL cannot replace the finalized review's status.
  if(previewRef.current!==preview||!alive.current||cancelled.current)return
  if(phaseRef.current==='paused')setError('This paused preview is unavailable. Choose Finish to preview the complete recording.')
  else if(phaseRef.current==='review')setError('This browser could not play the completed recording. You can try playback again or discard it.')
 }
 const send=()=>{
  if(forMoment&&phaseRef.current!=='review')return
  if(phaseRef.current==='review'&&reviewFile)sendOnce(reviewFile)
  else if(phaseRef.current==='recording'||phaseRef.current==='paused')finish(true)
 }
 return <section className="voice-recorder compact-voice-recorder" aria-label={forMoment?'Record voice Moment':'Record voice message'}>
  {(phase==='recording'||phase==='paused'||phase==='review'||phase==='finalizing')?<><div className="recording-wave-row">{(phase==='paused'||phase==='review')&&preview?<WaveformPlayer key={preview} url={preview} peaks={peaks} duration={elapsed/1000} voice showSpeed={false} onError={previewError}/>:<><strong>{formatMediaTime(elapsed/1000)}</strong><Waveform peaks={peaks}/><span className="recording-dot" aria-label={phase==='paused'?'Paused':phase==='finalizing'?'Finalizing':'Recording'}/></>}</div>
  <div className="recording-controls"><button className="record-delete" type="button" aria-label="Discard voice recording" onClick={cancel}><Trash2 size={22}/></button>
   {phase==='recording'||phase==='paused'?<div className="recording-middle"><button className="record-pause" type="button" aria-label={phase==='paused'?'Resume recording':'Pause recording'} onClick={togglePause}>{phase==='paused'?<Mic size={20}/>:<Pause size={20}/>}<span>{phase==='paused'?'Resume':'Pause'}</span></button><button className="record-finish" type="button" aria-label="Finish to preview" onClick={()=>finish(false)}><Square size={15} fill="currentColor"/><span>Finish to preview</span></button></div>:<span className="record-review-status" role="status">{phase==='review'?'Ready to preview · recording finished':'Finalizing recording…'}</span>}
   <button className="record-send" type="button" aria-label={forMoment?'Use recording':'Send voice message'} disabled={phase==='finalizing'||forMoment&&phase!=='review'} onClick={send}><Send size={22} fill="currentColor"/></button>
  </div>{phase==='review'&&<p className="record-review-note">{forMoment?'Listen before adding your recording. Nothing is shared yet.':'Listen before sending. This recording is finished and cannot be resumed.'}</p>}</>:<div className="recording-controls"><button className="record-delete" type="button" aria-label="Cancel voice recording" onClick={cancel}><X size={22}/></button>{phase==='requesting'?<span role="status">Waiting for microphone…</span>:<button className="record-pause" type="button" onClick={()=>void start()}><Mic size={20}/>{phase==='error'?'Try again':'Start recording'}</button>}</div>}

  {error&&<p className="media-error" role="status">{error}</p>}
 </section>
}
