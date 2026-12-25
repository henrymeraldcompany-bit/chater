import { useCallback, useEffect, useRef, useState } from 'react'
import { Mic, Square, Trash2, Check, X } from 'lucide-react'
import { ATTACHMENT_LIMIT } from '../lib/attachments'

const MAX_DURATION=5*60
const formats=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus','audio/webm']
const clock=(seconds:number)=>Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')

export default function VoiceRecorder({onReady,onCancel}:{onReady:(file:File)=>void;onCancel:()=>void}){
 const [state,setState]=useState<'idle'|'requesting'|'recording'|'preview'|'error'>('idle')
 const [seconds,setSeconds]=useState(0)
 const [error,setError]=useState('')
 const [preview,setPreview]=useState<{file:File;url:string}|null>(null)
 const streamRef=useRef<MediaStream|null>(null)
 const recorderRef=useRef<MediaRecorder|null>(null)
 const chunksRef=useRef<Blob[]>([])
 const alive=useRef(true)
 const cancelled=useRef(false)
 const timerRef=useRef<number|null>(null)
 const startedAt=useRef(0)
 const stopTracks=useCallback(()=>{streamRef.current?.getTracks().forEach(track=>track.stop());streamRef.current=null},[])
 const stopTimer=useCallback(()=>{if(timerRef.current!==null){window.clearInterval(timerRef.current);timerRef.current=null}},[])
 const stopRecording=useCallback(()=>{if(recorderRef.current&&recorderRef.current.state!=='inactive')recorderRef.current.stop();stopTimer();stopTracks()},[stopTimer,stopTracks])
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;cancelled.current=true;stopRecording()}},[stopRecording])
 useEffect(()=>()=>{if(preview?.url)URL.revokeObjectURL(preview.url)},[preview?.url])
 const start=async()=>{
  if(state==='requesting'||state==='recording')return
  if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined'){setState('error');setError('Voice recording is not supported by this browser. You can attach an existing audio file instead.');return}
  setState('requesting');setError('');setSeconds(0);setPreview(null);chunksRef.current=[];cancelled.current=false
  try{
   const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:false})
   if(!alive.current||cancelled.current){stream.getTracks().forEach(track=>track.stop());return}
   streamRef.current=stream
   const selected=formats.find(type=>MediaRecorder.isTypeSupported(type))
   const recorder=new MediaRecorder(stream,selected?{mimeType:selected,audioBitsPerSecond:64000}:{audioBitsPerSecond:64000})
   recorderRef.current=recorder
   let bytes=0
   recorder.ondataavailable=event=>{
    if(cancelled.current||!alive.current)return
    if(event.data.size){chunksRef.current.push(event.data);bytes+=event.data.size}
    if(bytes>=ATTACHMENT_LIMIT*0.9)stopRecording()
   }
   recorder.onerror=()=>{cancelled.current=true;stopRecording();if(alive.current){setError('Recording stopped unexpectedly. Please try again.');setState('error')}}
   recorder.onstop=()=>{
    stopTimer();stopTracks()
    if(cancelled.current||!alive.current)return
    const mime=(recorder.mimeType||selected||chunksRef.current[0]?.type||'').split(';')[0]
    const ext=mime==='audio/mp4'?'m4a':mime==='audio/ogg'?'ogg':mime==='audio/webm'?'webm':''
    const blob=new Blob(chunksRef.current,{type:mime})
    chunksRef.current=[]
    if(!ext||!blob.size||blob.size>ATTACHMENT_LIMIT){setError('This recording could not be saved. Try a shorter recording or attach an audio file.');setState('error');return}
    const file=new File([blob],'Voice message '+Date.now()+'.'+ext,{type:mime})
    setPreview({file,url:URL.createObjectURL(file)})
    setState('preview')
   }
   recorder.start(250)
   startedAt.current=Date.now();setState('recording')
   timerRef.current=window.setInterval(()=>{
    const elapsed=Math.min(MAX_DURATION,Math.floor((Date.now()-startedAt.current)/1000))
    setSeconds(elapsed)
    if(elapsed>=MAX_DURATION)stopRecording()
   },200)
  }catch{
   stopTimer();stopTracks()
   if(alive.current&&!cancelled.current){setError('Microphone access was denied or unavailable. Check your browser permissions and try again.');setState('error')}
  }
 }
 const cancel=()=>{cancelled.current=true;stopRecording();onCancel()}
 return <section className="voice-recorder" aria-label="Record voice message">
   <div className="voice-recorder-header"><strong>Voice message</strong><button type="button" className="icon-button" aria-label="Cancel voice recording" onClick={cancel}><X size={19}/></button></div>
   {state==='requesting'&&<p role="status">Waiting for microphone permission…</p>}
   {state==='recording'&&<div className="voice-recording-status"><span className="recording-dot"/><strong>{clock(seconds)}</strong><span>Recording</span><button type="button" className="secondary-button" onClick={stopRecording}><Square size={17}/>Stop</button></div>}
   {state==='preview'&&preview&&<><audio controls src={preview.url} aria-label="Preview recorded voice message"/><div className="voice-recording-actions"><button type="button" className="secondary-button" onClick={()=>{setPreview(null);setState('idle')}}><Trash2 size={17}/>Discard</button><button type="button" className="primary-button" onClick={()=>onReady(preview.file)}><Check size={17}/>Use recording</button></div></>}
   {(state==='idle'||state==='error')&&<><p>{error||'Record up to 5 minutes. You can listen before sending.'}</p><button type="button" className="primary-button" onClick={()=>void start()}><Mic size={18}/>{state==='error'?'Try again':'Start recording'}</button></>}
 </section>
}
