import {useNativePlaybackFocus} from '../lib/useNativePlaybackFocus'
import {useModalKeyboardFocus} from '../lib/modalKeyboardFocus'
import {useEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {ChevronLeft,ChevronRight,Download,File,X} from 'lucide-react'
import {attachmentMediaMime} from '../lib/mediaPresentation'
import {fetchPrivateAttachment,fileSizeLabel} from '../lib/attachments'

import type {GalleryItem,GallerySelection} from '../lib/attachmentGallery'

function GalleryFile({item,scope,id,initialBlob}:{item:GalleryItem;scope:'direct'|'group'|'notes';id:string;initialBlob?:Blob}){
 const playbackFocus=useNativePlaybackFocus()
 const mime=attachmentMediaMime(item.attachment),image=mime.startsWith('image/'),video=mime.startsWith('video/'),audio=mime.startsWith('audio/')
 const [url,setUrl]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
 const blob=useRef<Blob|null>(null),object=useRef(''),job=useRef<AbortController|null>(null),mounted=useRef(false)
 const location=scope==='notes'?item.id:id,message=scope==='notes'?undefined:item.id
 const load=async()=>{
  if(blob.current)return blob.current
  if(job.current)return null
  const controller=new AbortController();job.current=controller;setBusy(true);setNotice('')
  try{
   const data=initialBlob||await fetchPrivateAttachment(scope,location,message,controller.signal)
   if(controller.signal.aborted||!mounted.current)return null
   const result=new Blob([data],{type:mime||'application/octet-stream'})
   blob.current=result
   if(image||video||audio){object.current=URL.createObjectURL(result);setUrl(object.current)}
   return result
  }catch(error){if(!controller.signal.aborted&&mounted.current)setNotice(error instanceof Error?error.message:'Could not load private file.');return null}
  finally{if(job.current===controller){job.current=null;if(mounted.current)setBusy(false)}}
 }
 useEffect(()=>{
  mounted.current=true;if(image||video||audio)void load()
  return()=>{mounted.current=false;job.current?.abort();job.current=null;if(object.current)URL.revokeObjectURL(object.current);object.current='';blob.current=null}
  // GalleryFile is keyed by exact item, ticket, and conversation.
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[])
 const download=async()=>{
  if(busy)return
  const data=await load();if(!data||!mounted.current)return
  const href=URL.createObjectURL(new Blob([data],{type:'application/octet-stream'}))
  const link=document.createElement('a');link.href=href;link.download=item.attachment.name;link.click();window.setTimeout(()=>URL.revokeObjectURL(href),1000)
 }
 return <>
  <div className="gallery-file-content">
   {url&&image?<img src={url} alt={item.attachment.name} draggable={false} onError={()=>setNotice('Unable to preview this image.')}/>:url&&video?<video {...playbackFocus} src={url} controls playsInline preload="metadata" onError={()=>setNotice('Unable to play this video.')}/>:url&&audio?<audio {...playbackFocus} src={url} controls preload="metadata" aria-label={item.attachment.name} onError={()=>setNotice('Unable to play this audio.')}/>:<div className="gallery-file-card"><File size={58}/><strong>{item.attachment.name}</strong><small>{fileSizeLabel(item.attachment.size)}</small>{busy?<p role="status">Loading private attachment…</p>:image||video||audio?<button type="button" onClick={()=>void load()}>Retry preview</button>:<p>Download to open this document.</p>}</div>}
   {notice&&<p role="status" className="gallery-notice">{notice}</p>}
  </div>
  <button type="button" className="gallery-download" aria-label="Download media" disabled={busy} onClick={()=>void download()}><Download size={21}/> Download</button>
 </>
}

export default function ChatAttachmentGallery({items,selection,scope,id,onClose,hasOlder=false,onLoadOlder,loadingOlder=false,canLoadOlder=false}:{items:GalleryItem[];selection:GallerySelection;scope:'direct'|'group'|'notes';id:string;onClose:()=>void;hasOlder?:boolean;onLoadOlder?:()=>void;loadingOlder?:boolean;canLoadOlder?:boolean}){
 const [selected,setSelected]=useState(selection.id)
 const index=items.findIndex(item=>item.id===selected),item=items[index]
 const initial=useRef(selection)
 const swipe=useRef<{x:number;y:number;pointer:number}|null>(null)
 const close=useRef(onClose);close.current=onClose
 const go=(direction:number)=>{const next=items[index+direction];if(next)setSelected(next.id)}
 const navigate=useRef(go);navigate.current=go
 const modalRef=useModalKeyboardFocus(true,'[aria-label="Close media"]',onClose)
 useEffect(()=>{
  const key=(e:KeyboardEvent)=>{if(!e.defaultPrevented&&modalRef.current?.contains(document.activeElement)&&(e.key==='ArrowLeft'||e.key==='ArrowRight')&&!(e.target instanceof HTMLElement&&e.target.closest('video,audio,input,textarea'))){e.preventDefault();navigate.current(e.key==='ArrowLeft'?-1:1)}}
  const back=(e:Event)=>{e.preventDefault();close.current()}
  window.addEventListener('keydown',key,true);window.addEventListener('chater:android-back',back,true)
  return()=>{window.removeEventListener('keydown',key,true);window.removeEventListener('chater:android-back',back,true)}
 },[modalRef])
 useEffect(()=>{if(!item)close.current()},[item])
 if(!item)return null
 const root=document.getElementById('chater-group-overlay-root')||document.body
 return createPortal(<section ref={modalRef} tabIndex={-1} className="private-media-viewer attachment-gallery" role="dialog" aria-modal="true" aria-label="Chat attachment viewer">
  <header><button type="button" aria-label="Close media" onClick={onClose}><X size={24}/></button><span>{item.attachment.name}<small aria-live="polite" aria-atomic="true">{index+1} of {items.length}{hasOlder?' loaded':''}</small></span></header>
  <div className="gallery-swipe-area" onPointerDown={e=>{if(e.button!==0||(e.target as HTMLElement).closest('button,audio,input,a'))return;const video=(e.target as HTMLElement).closest('video');if(video&&e.clientY>video.getBoundingClientRect().bottom-55)return;swipe.current={x:e.clientX,y:e.clientY,pointer:e.pointerId};e.currentTarget.setPointerCapture?.(e.pointerId)}} onPointerUp={e=>{const start=swipe.current;swipe.current=null;if(!start||start.pointer!==e.pointerId)return;const dx=e.clientX-start.x,dy=e.clientY-start.y;if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*1.3)go(dx<0?1:-1)}} onPointerCancel={()=>{swipe.current=null}}>
   <GalleryFile key={scope+':'+id+':'+item.id+':'+item.attachment.ticketId} item={item} scope={scope} id={id} initialBlob={initial.current.id===item.id?initial.current.blob:undefined}/>
  </div>
  <footer><button type="button" aria-label="Previous attachment" disabled={index===0} onClick={()=>go(-1)}><ChevronLeft size={25}/> Previous</button>{index===0&&hasOlder&&onLoadOlder?<button type="button" disabled={!canLoadOlder||loadingOlder} onClick={onLoadOlder}>{loadingOlder?'Loading…':'Load older'}</button>:<small>Swipe to browse</small>}<button type="button" aria-label="Next attachment" disabled={index===items.length-1} onClick={()=>go(1)}>Next <ChevronRight size={25}/></button></footer>
 </section>,root)
}
