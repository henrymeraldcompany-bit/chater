import {useInterfaceLanguage} from '../lib/interfaceLanguage'
import MomentRangePreview from './MomentRangePreview'
import {useEffect,useRef,useState} from 'react'
import {Check,ImagePlus,Music2} from 'lucide-react'
import {photoAudioMime,preparePhotoAudioMoment,validateMixPhoto} from '../lib/momentPhotoAudio'
import {MAX_TRIM_SECONDS,validVideoTrim} from '../lib/momentVideoTrim'

function useFileUrl(file:File|null){
 const [result,setResult]=useState<{file:File;url:string}|null>(null)
 useEffect(()=>{if(!file){setResult(null);return}const url=URL.createObjectURL(file);setResult({file,url});return()=>URL.revokeObjectURL(url)},[file])
 return result?.file===file?result.url:''
}
export default function MomentPhotoAudioEditor({sound,caption,busy,sharingLabel,onShare}:{sound:File;caption:string;busy:boolean;sharingLabel:string;onShare:(file:File,caption:string)=>void}){
 const {t,language,systemNotice}=useInterfaceLanguage()
 const [photo,setPhoto]=useState<File|null>(null),[prepared,setPrepared]=useState<File|null>(null),[text,setText]=useState(caption),[notice,setNotice]=useState('')
 const [duration,setDuration]=useState(0),[start,setStart]=useState(0),[end,setEnd]=useState(0),[progress,setProgress]=useState<number|null>(null)
 const photoUrl=useFileUrl(photo),soundUrl=useFileUrl(sound),preview=useFileUrl(prepared)
 const current=useRef<AbortController|null>(null),originalAudio=useRef<HTMLAudioElement|null>(null),imageInput=useRef<HTMLInputElement|null>(null)
 const supported=!!photoAudioMime(),locked=busy||progress!==null
 useEffect(()=>()=>{current.current?.abort();current.current=null},[sound])
 const invalidate=()=>{setPrepared(null);setNotice('');originalAudio.current?.pause()}
 const prepare=async()=>{
  if(!photo||!supported||locked||current.current||!validVideoTrim(duration,start,end))return
  invalidate();const op=new AbortController();current.current=op;setProgress(0)
  try{const output=await preparePhotoAudioMoment(photo,sound,start,end,op.signal,value=>{if(current.current===op&&!op.signal.aborted)setProgress(value)});if(current.current===op&&!op.signal.aborted)setPrepared(output)}
  catch(error){if(current.current===op&&!op.signal.aborted)setNotice(error instanceof Error?error.message:'Could not prepare the Moment.')}
  finally{if(current.current===op){current.current=null;setProgress(null)}}
 }
 const cancel=()=>{current.current?.abort();current.current=null;setProgress(null);setNotice('Preparation cancelled. Your originals are retained.')}
 return <div className="moment-layout-editor moment-video-editor" lang={language}>
  <div className="moment-layout-preview"><Music2 size={28}/><strong>{t("Photo with audio")}</strong><small>{t("Choose a photo and up to 30 seconds from your selected audio. The whole photo is preserved. Preparation stays on your device and takes about as long as the audio range. Only share audio you have permission to use.")}</small></div>
  {!supported?<p role="status">{t("Photo and audio mixing is not supported by this browser. Go back and share the photo or audio separately.")}</p>:<>
   <input ref={imageInput} className="moment-hidden-input" type="file" accept="image/jpeg,image/png,image/webp" aria-label={t("Choose photo for audio Moment")} disabled={locked} onChange={e=>{const file=e.target.files?.[0];e.currentTarget.value='';if(!file||locked)return;try{validateMixPhoto(file);invalidate();setPhoto(file)}catch(error){setNotice(error instanceof Error?error.message:'Could not select photo.')}}}/>
   <button type="button" className="secondary-button" disabled={locked} onClick={()=>imageInput.current?.click()}><ImagePlus size={18}/>{photo?t('Change photo'):t('Choose photo')}</button>
   {photoUrl&&<img className="moment-layout-final" src={photoUrl} alt={t("Selected photo")} onError={()=>{current.current?.abort();current.current=null;setProgress(null);setPhoto(null);invalidate();setNotice('Could not decode the selected photo.')}}/>}
   {soundUrl&&<audio aria-label={t("Original selected audio")} ref={originalAudio} src={soundUrl} controls={!locked} preload="metadata" onLoadedMetadata={e=>{const seconds=e.currentTarget.duration;if(Number.isFinite(seconds)&&seconds>=1){setDuration(seconds);setEnd(Math.min(seconds,MAX_TRIM_SECONDS))}else setNotice('The audio is too short or has no seekable duration.')}} onError={()=>{current.current?.abort();current.current=null;setProgress(null);setDuration(0);invalidate();setNotice('Could not decode the selected audio.')}}/>}
   {duration>=1&&<div className="moment-framing-controls">
    <label>{t("Audio start (seconds)")} <span>{start.toFixed(2)}</span><input type="range" aria-label={t("Audio start")} min={0} max={Math.max(0,duration-1)} step="0.1" value={start} disabled={locked} onChange={e=>{const n=Number(e.target.value);invalidate();setStart(n);setEnd(Math.min(duration,Math.max(n+1,Math.min(end,n+MAX_TRIM_SECONDS))));if(originalAudio.current)originalAudio.current.currentTime=n}}/></label>
    <label>{t("Audio end (seconds)")} <span>{end.toFixed(2)}</span><input type="range" aria-label={t("Audio end")} min={start+1} max={Math.min(duration,start+MAX_TRIM_SECONDS)} step="0.1" value={end} disabled={locked} onChange={e=>{invalidate();setEnd(Number(e.target.value))}}/></label>
    <small>{t("Selected audio:")} {(end-start).toFixed(1)} {t("seconds")}</small>
    {!prepared&&<MomentRangePreview media={originalAudio} start={start} end={end} duration={duration} disabled={locked} source={soundUrl}/>}
   </div>}
   {progress!==null&&<><p role="status">{t("Preparing video…")} {Math.round(progress*100)}%</p><progress max={1} value={progress} aria-label={t("Photo audio preparation")}/><button type="button" className="secondary-button" onClick={cancel}>{t("Cancel preparation")}</button></>}
   {prepared&&preview&&<><strong>{t("Prepared video")}</strong><video className="moment-layout-final" src={preview} controls={!busy} playsInline preload="metadata" aria-label={t("Photo and audio Moment preview")} onError={()=>{setPrepared(null);setNotice('The prepared video cannot be played. Your originals are retained.')}}/><small>{t("Review the picture and listen to the audio before sharing.")}</small></>}
   <label>{t("Caption (optional)")}<textarea value={text} maxLength={180} disabled={locked} onChange={e=>setText(e.target.value)} placeholder={t("Add a caption…")}/></label>
   {prepared?<button type="button" className="moment-publish-button" disabled={locked||!preview} onClick={()=>onShare(prepared,text)}><span aria-live="polite">{busy?sharingLabel:t('Share Moment')}</span>{!busy&&<Check size={17}/>}</button>:<button type="button" className="moment-publish-button" disabled={locked||!photo||!validVideoTrim(duration,start,end)} onClick={()=>void prepare()}>{t("Prepare video")}</button>}
  </>}
  {notice&&<p role="alert" className="media-error">{systemNotice(notice)}</p>}
 </div>
}
