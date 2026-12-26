import { useEffect, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import { formatMediaTime } from '../lib/mediaPresentation'
export function Waveform({peaks,progress=0}:{peaks:number[];progress?:number}){
 return <span className="media-waveform" aria-hidden="true">{peaks.length?peaks.map((n,i)=><i key={i} className={i/peaks.length<=progress?'played':''} style={{height:Math.max(3,n*28)+'px'}}/>):<span className="media-waveform-track"><i style={{width:Math.max(0,Math.min(100,progress*100))+'%'}}/></span>}</span>
}
export default function WaveformPlayer({url,peaks=[],duration=0,voice=false,autoPlay=false,showSpeed=true,onError}:{url:string;peaks?:number[];duration?:number;voice?:boolean;autoPlay?:boolean;showSpeed?:boolean;onError?:()=>void}){
 const ref=useRef<HTMLAudioElement>(null)
 const [playing,setPlaying]=useState(false)
 const [position,setPosition]=useState(0)
 const [nativeDuration,setNativeDuration]=useState(0)
 const [speed,setSpeed]=useState(1)
 const length=duration>0?duration:nativeDuration
 useEffect(()=>{
  const el=ref.current
  if(!el)return
  setPlaying(false);setPosition(0);setNativeDuration(0)
  if(autoPlay)void el.play().catch(()=>undefined)
  return()=>{if(!el.paused)el.pause()}
 },[url,autoPlay])
 const play=()=>{const el=ref.current;if(!el)return;if(el.paused)void el.play().catch(()=>onError?.());else el.pause()}
 const readDuration=()=>{const value=ref.current?.duration||0;if(Number.isFinite(value)&&value>0&&(!voice||value<=301))setNativeDuration(value)}
 const seek=(value:number)=>{if(!ref.current||!length)return;try{ref.current.currentTime=Math.min(length,Math.max(0,value));setPosition(value)}catch{/* unsupported seeking */}}
 return <div className="waveform-player">
  <audio ref={ref} src={url} preload="metadata" onLoadedMetadata={readDuration} onDurationChange={readDuration} onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)} onTimeUpdate={()=>setPosition(ref.current?.currentTime||0)} onEnded={()=>{setPlaying(false);if(!length&&ref.current&&ref.current.currentTime<=301)setNativeDuration(ref.current.currentTime);setPosition(0);if(ref.current)ref.current.currentTime=0}} onError={()=>onError?.()}/>
  <button type="button" className="wave-play" aria-label={playing?'Pause audio':'Play audio'} onClick={play}>{playing?<Pause size={22} fill="currentColor"/>:<Play size={22} fill="currentColor"/>}</button>
  <div className="waveform-content"><div className="waveform-scrubber"><Waveform peaks={peaks} progress={length?position/length:0}/><input type="range" aria-label="Audio playback position" min={0} max={length||1} step={0.1} value={Math.min(position,length||1)} disabled={!length} onChange={event=>seek(Number(event.target.value))}/></div><span className="waveform-time">{formatMediaTime(playing||position>0?position:length)}</span></div>
  {showSpeed&&<button className="wave-speed" type="button" aria-label="Playback speed" onClick={()=>{const next=speed===1?1.5:speed===1.5?2:1;setSpeed(next);if(ref.current)ref.current.playbackRate=next}}>{speed}×</button>}
 </div>
}
