import { useEffect, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import { formatMediaTime } from '../lib/mediaPresentation'
import {ownsAudioPlayback,pauseAudioPlayback,playFocusedAudio,releasePausedAudio} from '../lib/audioPlaybackFocus'
import {useInterfaceLanguage} from '../lib/interfaceLanguage'
export function Waveform({peaks,progress=0}:{peaks:number[];progress?:number}){
 const fraction=Math.max(0,Math.min(1,Number.isFinite(progress)?progress:0))
 return <span className="media-waveform" aria-hidden="true">{peaks.length?peaks.map((n,i)=><i key={i} className={i/peaks.length<fraction?'played':''} style={{height:Math.max(3,n*28)+'px'}}/>):<span className="media-waveform-track"><i style={{width:fraction*100+'%'}}/></span>}</span>
}
export default function WaveformPlayer({url,peaks=[],duration=0,voice=false,autoplayIntent,showSpeed=true,onError}:{url:string;peaks?:number[];duration?:number;voice?:boolean;autoplayIntent?:number;showSpeed?:boolean;onError?:()=>void}){
 const {language,t}=useInterfaceLanguage()
 const ref=useRef<HTMLAudioElement>(null),errorRef=useRef(onError)
 errorRef.current=onError
 const [playing,setPlaying]=useState(false)
 const [position,setPosition]=useState(0)
 const [nativeDuration,setNativeDuration]=useState(0)
 const [speed,setSpeed]=useState(1)
 const usableLength=(n:number)=>Number.isFinite(n)&&n>0&&(!voice||n<=301)
 const length=nativeDuration|| (usableLength(duration)?duration:0)
 const shownPosition=Math.min(length||Infinity,Math.max(0,Number.isFinite(position)?position:0))
 useEffect(()=>{
  const el=ref.current
  if(!el)return
  setPlaying(false);setPosition(0);setNativeDuration(0);setSpeed(1)
  try{el.playbackRate=1}catch{/* unsupported rate control */}
  if(autoplayIntent!==undefined)void playFocusedAudio(el,autoplayIntent).catch(()=>undefined)
  return()=>pauseAudioPlayback(el)
 },[url,autoplayIntent])
 const play=()=>{
  const el=ref.current;if(!el)return
  if(el.paused)void playFocusedAudio(el).catch(()=>{if(ref.current===el)errorRef.current?.()})
  else pauseAudioPlayback(el)
 }
 const readDuration=()=>{const value=ref.current?.duration||0;setNativeDuration(usableLength(value)?value:0)}
 const readPosition=()=>{const value=ref.current?.currentTime||0;setPosition(Number.isFinite(value)?Math.max(0,value):0)}
 const seek=(value:number)=>{
  const el=ref.current;if(!el||!length||!Number.isFinite(value))return
  try{el.currentTime=Math.min(length,Math.max(0,value));readPosition()}catch{/* keep the previous, actual media position */}
 }
 const changeSpeed=()=>{
  const el=ref.current;if(!el)return
  const next=speed===1?1.5:speed===1.5?2:1
  try{el.playbackRate=next;if(el.playbackRate===next)setSpeed(next)}catch{/* unsupported rate control */}
 }
 return <div className="waveform-player" lang={language}>
  <audio key={url} ref={ref} src={url} preload="metadata" onLoadedMetadata={readDuration} onDurationChange={readDuration} onPlay={()=>{const el=ref.current;if(!el)return;if(ownsAudioPlayback(el)&&!el.paused)setPlaying(true);else pauseAudioPlayback(el)}} onPause={()=>{const el=ref.current;if(el?.paused){releasePausedAudio(el);setPlaying(false)}}} onTimeUpdate={readPosition} onSeeked={readPosition} onEnded={()=>{const el=ref.current;if(!el)return;releasePausedAudio(el);setPlaying(false);if(!nativeDuration&&usableLength(el.currentTime))setNativeDuration(el.currentTime);try{el.currentTime=0;readPosition()}catch{readPosition()}}} onError={()=>{const el=ref.current;if(el)pauseAudioPlayback(el);setPlaying(false);errorRef.current?.()}}/>
  <button type="button" className="wave-play" aria-label={t(playing?'Pause audio':'Play audio')} onClick={play}>{playing?<Pause size={22} fill="currentColor"/>:<Play size={22} fill="currentColor"/>}</button>
  <div className="waveform-content"><div className="waveform-scrubber"><Waveform peaks={peaks} progress={length?shownPosition/length:0}/><input type="range" aria-label={t("Audio playback position")} aria-valuetext={length?formatMediaTime(shownPosition)+' '+t('of')+' '+formatMediaTime(length):t('Audio duration not available')} min={0} max={length||1} step={0.1} value={Math.min(shownPosition,length||1)} disabled={!length} onChange={event=>seek(Number(event.target.value))}/></div><span className="waveform-time">{formatMediaTime(playing||shownPosition>0?shownPosition:length)}</span></div>
  {showSpeed&&<button className="wave-speed" type="button" aria-label={t("Playback speed")+': '+speed+'×'} onClick={changeSpeed}>{speed}×</button>}
 </div>
}
