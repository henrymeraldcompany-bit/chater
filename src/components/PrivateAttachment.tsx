import {useNativePlaybackFocus} from '../lib/useNativePlaybackFocus'
import {resolveChaterMedia} from '../lib/media'
import { useCallback, useContext, useEffect, useRef, useState } from 'react'
import { Download, File, Image as ImageIcon, Mic, Music2, Play, Video, X } from 'lucide-react'
import { createPortal } from 'react-dom'
import type { ChatAttachment } from '../lib/chat'
import { fetchPrivateAttachment, fileSizeLabel } from '../lib/attachments'
import { attachmentMediaMime, decodeWaveform, formatMediaTime, voiceDuration, voiceName } from '../lib/mediaPresentation'
import { MediaDataSaverContext, browserPrefersReducedData, shouldAutoloadMedia } from '../lib/mediaDataPreference'
import {useModalKeyboardFocus} from '../lib/modalKeyboardFocus'
import WaveformPlayer, { Waveform } from './WaveformPlayer'
import {beginAudioPlaybackIntent} from '../lib/audioPlaybackFocus'
import {useInterfaceLanguage} from '../lib/interfaceLanguage'
export default function PrivateAttachment({attachment,scope,id,message,senderPhoto='',sent=false,onOpenGallery}:{attachment:ChatAttachment;scope:'notes'|'direct'|'group';id:string;message?:string;senderPhoto?:string;sent?:boolean;onOpenGallery?:(blob?:Blob)=>void}){
 const {t}=useInterfaceLanguage()
 const playbackFocus=useNativePlaybackFocus()
 const preference=useContext(MediaDataSaverContext)
 const dataSaver=preference??browserPrefersReducedData()
 const canAutoload=shouldAutoloadMedia(dataSaver,attachment.size)
 const mime=attachmentMediaMime(attachment)
 const image=mime.startsWith('image/'),video=mime.startsWith('video/'),audio=mime.startsWith('audio/')
 const voice=audio&&voiceName.test(attachment.name)
 const [url,setUrl]=useState('')
 const [notice,setNotice]=useState('')
 const [busy,setBusy]=useState(false)
 const [open,setOpen]=useState(false)
 const viewerOpener=useRef<HTMLElement|null>(null)
 const viewerModal=useModalKeyboardFocus(open,'[aria-label="Close media"]',()=>setOpen(false),viewerOpener.current)
 const [duration,setDuration]=useState(voiceDuration(attachment.name))
 const [peaks,setPeaks]=useState<number[]>([])
 const [autoplayIntent,setAutoplayIntent]=useState<number|undefined>()
 const ref=useRef<HTMLDivElement>(null)
 const request=useRef<AbortController|null>(null)
 const blobRef=useRef<Blob|null>(null)
 const urlRef=useRef('')
 const load=useCallback(async(play=false)=>{
  if(request.current||urlRef.current)return
  const controller=new AbortController();request.current=controller
  const intent=play&&audio?beginAudioPlaybackIntent():undefined
  setBusy(true);setNotice('')
  try{
   const bytes=await fetchPrivateAttachment(scope,id,message,controller.signal)
   if(controller.signal.aborted)return
   const blob=new Blob([bytes],{type:mime||'application/octet-stream'})
   blobRef.current=blob
   const object=URL.createObjectURL(blob)
   urlRef.current=object;setUrl(object);setAutoplayIntent(intent)
   if(audio){
    void decodeWaveform(blob).then(data=>{if(!controller.signal.aborted&&urlRef.current===object&&data){setPeaks(data.peaks);if(!voice||data.duration<=301)setDuration(data.duration)}}).catch(()=>undefined)
   }
  }catch(error){if(!controller.signal.aborted)setNotice(error instanceof Error?error.message:'Could not open the file.')}
  finally{if(!controller.signal.aborted)setBusy(false);if(request.current===controller)request.current=null}
 },[scope,id,message,mime,audio,voice])
 useEffect(()=>()=>{request.current?.abort();request.current=null;if(urlRef.current)URL.revokeObjectURL(urlRef.current);urlRef.current='';blobRef.current=null},[])
 useEffect(()=>{
  if(!(image||video||audio)||!ref.current)return
  if(!canAutoload||typeof IntersectionObserver==='undefined')return
  const observer=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting)){observer.disconnect();void load()}},{rootMargin:'120px'})
  observer.observe(ref.current)
  return()=>observer.disconnect()
 },[image,video,audio,load,canAutoload])
 useEffect(()=>{
  if(!open)return
  const back=(e:Event)=>{if(e.defaultPrevented)return;setOpen(false);e.preventDefault()}
  window.addEventListener('chater:android-back',back,true)
  return()=>{window.removeEventListener('chater:android-back',back,true)}
 },[open])
 const download=async()=>{
  if(busy)return
  setBusy(true);setNotice('')
  try{
   const bytes=blobRef.current||await fetchPrivateAttachment(scope,id,message)
   const object=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}))
   const link=document.createElement('a');link.href=object;link.download=attachment.name;link.click();window.setTimeout(()=>URL.revokeObjectURL(object),1000)
  }catch(error){setNotice(error instanceof Error?error.message:'Could not download the file.')}
  finally{setBusy(false)}
 }
 const openMedia=()=>{if(onOpenGallery){onOpenGallery(blobRef.current||undefined);return}if(url)setOpen(true);else {void load();setOpen(true)}}
 if(audio)return <div ref={ref} className={'private-voice-message '+(sent?'voice-sent':'voice-received')}><span className="voice-message-avatar">{senderPhoto?<img src={resolveChaterMedia(senderPhoto)} alt=""/>:voice?<Mic size={22}/>:<Music2 size={22}/>}<span className="voice-avatar-badge">{voice?<Mic size={12}/>:<Music2 size={12}/>}</span></span><div className="voice-message-body">{!voice&&<strong>{attachment.name}</strong>}{url?<WaveformPlayer url={url} peaks={peaks} duration={duration} voice={voice} autoplayIntent={autoplayIntent} onError={()=>setNotice('Unable to play this audio. Download it to try another player.')}/>:<div className="waveform-player"><button type="button" className="wave-play" disabled={busy} aria-label={t(voice?"Play voice message":"Play audio")} onClick={()=>void load(true)}>{busy?<Download size={21}/>:<Play size={22} fill="currentColor"/>}</button><div className="waveform-content"><Waveform peaks={[]}/><span className="waveform-time">{busy?'Loading…':!canAutoload?(duration?formatMediaTime(duration)+' · ':'')+fileSizeLabel(attachment.size):duration?formatMediaTime(duration):fileSizeLabel(attachment.size)}</span></div></div>}{onOpenGallery&&!voice&&<button type="button" className="text-button gallery-open-audio" onClick={openMedia}>Browse attachments</button>}{notice&&<span className="media-error" role="status">{notice} <button type="button" className="text-button" onClick={()=>void download()}>Download</button></span>}</div></div>
 if(image||video)return <div ref={ref} className={'private-inline-media '+(video?'inline-video':'inline-photo')}>
  <button type="button" className="inline-media-open" aria-label={video?'Open video':'Open photo'} onClick={e=>{viewerOpener.current=e.currentTarget;openMedia()}}>
   {url?(image?<img src={url} alt={attachment.name} onError={()=>setNotice('Unable to preview this image.')}/>:<video src={url} preload="metadata" muted playsInline onLoadedMetadata={e=>{const d=e.currentTarget.duration;if(Number.isFinite(d)&&d>0){setDuration(d);try{e.currentTarget.currentTime=Math.min(.1,d/2)}catch{/* optional still frame */}}}} onError={()=>setNotice('Unable to preview this video.')}/>):<span className="inline-media-placeholder">{video?<Video size={36}/>:<ImageIcon size={36}/>}<span>{busy?'Loading…':!canAutoload?'Tap to load · '+fileSizeLabel(attachment.size):fileSizeLabel(attachment.size)}</span></span>}
   {video&&<span className="inline-media-play"><Play size={25} fill="currentColor"/></span>}
   {!url&&!busy&&<span className="inline-media-fetch"><Download size={20}/></span>}
   {video&&duration>0&&<span className="inline-video-time">{formatMediaTime(duration)}</span>}
  </button>
  {notice&&<span className="media-error" role="status">{notice} <button type="button" className="text-button" onClick={()=>void download()}>Download</button></span>}
  {open&&createPortal(<section ref={viewerModal} tabIndex={-1} className="private-media-viewer" role="dialog" aria-modal="true" aria-label={video?'Video viewer':'Photo viewer'}><header><button type="button" aria-label="Close media" onClick={()=>setOpen(false)}><X size={24}/></button><span>{attachment.name}</span><button type="button" aria-label="Download media" disabled={busy} onClick={()=>void download()}><Download size={24}/></button></header><div className="media-viewer-content">{url?(video?<video {...playbackFocus} src={url} controls autoPlay playsInline/>:<img src={url} alt={attachment.name}/>):<p role="status">{notice||'Loading private media…'}</p>}</div></section>,document.body)}
 </div>
 const extension=attachment.name.split('.').pop()?.toUpperCase()||'FILE'
 return <div className="private-attachment document-message"><div className="private-attachment-file"><span className={'document-format '+(extension==='PDF'?'document-pdf':'')}><File size={22}/><small>{extension.slice(0,5)}</small></span><span>{onOpenGallery?<button type="button" className="document-open" aria-label={'Open attachment '+attachment.name} onClick={openMedia}><strong>{attachment.name}</strong><small>{fileSizeLabel(attachment.size)} · {extension}</small></button>:<><strong>{attachment.name}</strong><small>{fileSizeLabel(attachment.size)} · {extension}</small></>}</span><button className="document-download" type="button" aria-label="Download attachment" disabled={busy} onClick={()=>void download()}><Download size={19}/></button></div>{notice&&<p role="status">{notice}</p>}</div>
}
