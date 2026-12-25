import { useEffect, useState } from 'react'
import { Download, File, Mic, Play, X } from 'lucide-react'
import type { ChatAttachment } from '../lib/chat'
import { fetchPrivateAttachment, fileSizeLabel } from '../lib/attachments'
const previewMimes=new Set(['image/jpeg','image/png','image/webp','image/gif','audio/mpeg','audio/ogg','audio/wav','audio/webm','audio/mp4','video/mp4','video/webm'])
export default function PrivateAttachment({attachment,scope,id,message}:{attachment:ChatAttachment;scope:'notes'|'direct';id:string;message?:string}){
 const voice=/^Voice message \d+\./.test(attachment.name)&&attachment.mime.startsWith('audio/')
 const [url,setUrl]=useState('')
 const [notice,setNotice]=useState('')
 const [busy,setBusy]=useState(false)
 useEffect(()=>()=>{if(url)URL.revokeObjectURL(url)},[url])
 const download=async(preview:boolean)=>{
  setBusy(true);setNotice('')
  try{
   const bytes=await fetchPrivateAttachment(scope,id,message)
   const blob=new Blob([bytes],{type:preview&&previewMimes.has(attachment.mime)?attachment.mime:'application/octet-stream'})
   const object=URL.createObjectURL(blob)
   if(preview)setUrl(object)
   else {const link=document.createElement('a');link.href=object;link.download=attachment.name;link.click();window.setTimeout(()=>URL.revokeObjectURL(object),1000)}
  }catch(error){setNotice(error instanceof Error?error.message:'Could not open the file.')}
  finally{setBusy(false)}
 }
 if(voice)return <div className="private-voice-message"><span className="voice-message-avatar"><Mic size={21}/></span><div className="voice-message-body"><strong>Voice message</strong>{url?<audio src={url} controls aria-label="Play voice message"/>:<button type="button" className="voice-message-play" disabled={busy} onClick={()=>void download(true)}><Play size={20}/>{busy?'Loading…':'Play voice message'}</button>}<small>{fileSizeLabel(attachment.size)} · Private audio</small></div>{notice&&<p role="status">{notice}</p>}</div>
 return <div className="private-attachment"><div className="private-attachment-file"><File size={24}/><span><strong>{attachment.name}</strong><small>{fileSizeLabel(attachment.size)} · Private attachment</small></span></div><div className="private-attachment-actions">
   {previewMimes.has(attachment.mime)&&<button type="button" disabled={busy} onClick={()=>void download(true)}>Preview</button>}
   <button type="button" disabled={busy} onClick={()=>void download(false)}><Download size={16}/> {busy?'Loading…':'Download'}</button>
  </div>{url&&<div className="private-media-preview"><button type="button" aria-label="Close attachment preview" onClick={()=>setUrl('')}><X size={16}/></button>
  {attachment.mime.startsWith('image/')?<img src={url} alt={attachment.name}/>:attachment.mime.startsWith('audio/')?<audio src={url} controls/>:<video src={url} controls playsInline/>}</div>}{notice&&<p role="status">{notice}</p>}</div>
}
