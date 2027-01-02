import MomentRangePreview from './MomentRangePreview'
import {useEffect,useRef,useState} from 'react'
import {Check,Scissors,VolumeX} from 'lucide-react'
import {MAX_TRIM_SECONDS,supportedTrimMime,trimMomentVideo,validVideoTrim} from '../lib/momentVideoTrim'
import {useInterfaceLanguage} from '../lib/interfaceLanguage'

export default function MomentVideoEditor({file,caption,busy,sharingLabel,onShare}:{file:File;caption:string;busy:boolean;sharingLabel:string;onShare:(file:File,caption:string)=>void}){
 const {t,language,systemNotice}=useInterfaceLanguage()
 const [removeAudio,setRemoveAudio]=useState(false)
 const [text,setText]=useState(caption),[duration,setDuration]=useState(0),[start,setStart]=useState(0),[end,setEnd]=useState(0)
 const [source,setSource]=useState(''),[prepared,setPrepared]=useState<File|null>(null),[preview,setPreview]=useState<{file:File;url:string}|null>(null)
 const [progress,setProgress]=useState<number|null>(null),[notice,setNotice]=useState('')
 const current=useRef<AbortController|null>(null)
 const video=useRef<HTMLVideoElement|null>(null)
 const supported=!!supportedTrimMime(removeAudio),silentSupported=!!supportedTrimMime(true)
 const anySupported=!!supportedTrimMime(false)||silentSupported
 useEffect(()=>{const url=URL.createObjectURL(file);setSource(url);return()=>{current.current?.abort();current.current=null;URL.revokeObjectURL(url)}},[file])
 useEffect(()=>{if(!prepared){setPreview(null);return}const url=URL.createObjectURL(prepared);setPreview({file:prepared,url});return()=>URL.revokeObjectURL(url)},[prepared])
 const locked=busy||progress!==null
 const invalidate=()=>{setPrepared(null);setNotice('');video.current?.pause()}
 const prepare=async()=>{
  if(locked||current.current||!supported||!validVideoTrim(duration,start,end))return
  invalidate();const operation=new AbortController();current.current=operation;setProgress(0)
  try{const result=await trimMomentVideo(file,start,end,operation.signal,value=>{if(current.current===operation&&!operation.signal.aborted)setProgress(value)},removeAudio);if(current.current===operation&&!operation.signal.aborted)setPrepared(result)}
  catch(error){if(current.current===operation&&!operation.signal.aborted)setNotice(error instanceof Error?error.message:'Could not prepare the clip.')}
  finally{if(current.current===operation){current.current=null;setProgress(null)}}
 }
 const cancel=()=>{current.current?.abort();current.current=null;setProgress(null);setNotice('Clip preparation cancelled. Your original is retained.')}
 return <div className="moment-layout-editor moment-video-editor" lang={language}>
  <div className="moment-layout-preview"><Scissors size={28}/><strong>{t("Trim your video")}</strong><small>{t("Choose a clip up to 30 seconds. Preparation stays on this device. Review the result and its sound before sharing.")}</small></div>
  {source&&<video ref={video} className="moment-layout-final" src={source} controls={!locked} playsInline preload="metadata" aria-label={t("Original video")} onLoadedMetadata={event=>{const seconds=event.currentTarget.duration;if(Number.isFinite(seconds)&&seconds>=1){setDuration(seconds);setEnd(Math.min(seconds,MAX_TRIM_SECONDS))}else setNotice('This video is too short or has no seekable duration.')}} onError={()=>setNotice('Could not play your original video on this device.')}/>}
  {!anySupported?<p role="status">{t("Video trimming is not supported by this browser. Go back to share the original video.")}</p>:<>
   {duration>=1&&<div className="moment-framing-controls">
    <label>{t("Start (seconds)")} <span>{start.toFixed(2)}</span><input type="range" aria-label={t("Clip start")} min={0} max={Math.max(0,duration-1)} step="0.1" value={start} disabled={locked} onChange={event=>{const next=Number(event.target.value);invalidate();setStart(next);setEnd(Math.min(duration,Math.max(next+1,Math.min(end,next+MAX_TRIM_SECONDS))));if(video.current)video.current.currentTime=next}}/></label>
    <label>{t("End (seconds)")} <span>{end.toFixed(2)}</span><input type="range" aria-label={t("Clip end")} min={start+1} max={Math.min(duration,start+MAX_TRIM_SECONDS)} step="0.1" value={end} disabled={locked} onChange={event=>{const next=Number(event.target.value);invalidate();setEnd(next);if(video.current)video.current.currentTime=next}}/></label>
    <small>{t("Selected clip:")} {(end-start).toFixed(1)} {t("seconds")}</small>
    {silentSupported&&<label className="group-check"><input type="checkbox" checked={removeAudio} disabled={locked} onChange={event=>{invalidate();setRemoveAudio(event.target.checked)}}/><VolumeX size={17} aria-hidden="true"/>{t('Remove sound from shared clip')}</label>}
    {removeAudio&&<p className="accent-help">{t('The prepared video will have no audio track. Your original video keeps its sound.')}</p>}
    {!prepared&&<MomentRangePreview media={video} start={start} end={end} duration={duration} disabled={locked} source={source} silent={removeAudio}/>}
   </div>}
   {!supported&&<p role="status">{t("Sound-preserving preparation is unavailable. Choose Remove sound or go back to share the original.")}</p>}
   {progress!==null&&<><p role="status">{t("Preparing clip…")} {Math.round(progress*100)}%</p><progress max={1} value={progress} aria-label={t("Clip preparation")}/><button type="button" className="secondary-button" onClick={cancel}>{t("Cancel preparation")}</button></>}
   {prepared&&preview?.file===prepared&&<><strong>{t("Prepared clip")}</strong><video className="moment-layout-final" src={preview.url} controls={!busy} playsInline preload="metadata" aria-label={t("Prepared clip preview")} onError={()=>{setPrepared(null);setNotice('The prepared clip cannot be played. Your original is retained.')}}/><small>{removeAudio?t("No audio track in the prepared clip. Check the picture and timing before sharing."):t("Re-encoded on this device. Check the picture, timing and sound before sharing.")}</small></>}
   <label>{t("Caption (optional)")}<textarea value={text} maxLength={180} disabled={locked} onChange={event=>setText(event.target.value)} placeholder={t("Add a caption…")}/></label>
   {prepared?<button type="button" className="moment-publish-button" disabled={locked||preview?.file!==prepared} onClick={()=>onShare(prepared,text)}><span aria-live="polite">{busy?sharingLabel:t('Share Moment')}</span>{!busy&&<Check size={17}/>}</button>:<button type="button" className="moment-publish-button" disabled={locked||!supported||!validVideoTrim(duration,start,end)} onClick={()=>void prepare()}>{t("Prepare clip")}</button>}
  </>}
  {notice&&<p className="media-error" role="alert">{systemNotice(notice)}</p>}
 </div>
}
