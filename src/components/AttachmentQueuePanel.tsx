import {useNativePlaybackFocus} from '../lib/useNativePlaybackFocus'
import {X} from 'lucide-react'
import {useEffect,useState} from 'react'
import {readTabUploadResume,sameResumeFile,type ResumeContext} from '../lib/tabUploadResume'
import {useInterfaceLanguage} from '../lib/interfaceLanguage'
import {fileSizeLabel} from '../lib/attachments'
import {queuedAttachmentBytes,type QueuedAttachment} from '../lib/attachmentQueue'
import {voiceName} from '../lib/mediaPresentation'
import {canMakeSmallerPhoto} from '../lib/photoCompression'
import type {PhotoPreparation} from '../lib/useAttachmentPhotoPreparation'

function MediaPreview({file,video}:{file:File;video:boolean}){
 const playbackFocus=useNativePlaybackFocus()
 const [preview,setPreview]=useState<{source:File;url:string}|null>(null)
 useEffect(()=>{const url=URL.createObjectURL(file);setPreview({source:file,url});return()=>URL.revokeObjectURL(url)},[file])
 return preview?.source===file?(video?<video {...playbackFocus} controls playsInline preload="metadata" src={preview.url} aria-label="Preview optimized video" style={{width:'100%',maxWidth:300,maxHeight:180}}/>:<audio {...playbackFocus} controls preload="metadata" src={preview.url} aria-label="Preview optimized audio" style={{width:'100%',maxWidth:300}}/>):null
}
type Props={items:QueuedAttachment[];busy:boolean;progress:number|null;stage:string;onStop:()=>void;onRemove:(entry:QueuedAttachment,index:number)=>void;photo:PhotoPreparation;mode?:'send'|'save';resumeContext?:ResumeContext;onResumeChoice?:(entry:QueuedAttachment,ticket?:string)=>void}
export default function AttachmentQueuePanel({items,busy,progress,stage,onStop,onRemove,photo,mode='send',resumeContext,onResumeChoice}:Props){
 const {t}=useInterfaceLanguage()
 if(!items.length)return null
 const bytes=queuedAttachmentBytes(items)
 const preparing=!!photo.busyId
 const record=resumeContext?readTabUploadResume(resumeContext):null
 const candidate=record&&!preparing&&!items[0].attachment&&sameResumeFile(items[0].file,record)?items[0]:undefined
 return <section className="chat-attachment-queue" aria-label="Selected attachments">
  <div className="attachment-queue-heading"><div><strong>{items.length} file{items.length===1?'':'s'} selected</strong><small> · {fileSizeLabel(bytes.total)} total</small></div>{busy?<button type="button" className="text-button" onClick={onStop}>{mode==='save'?'Stop saving':'Stop sending'}</button>:preparing?<button type="button" className="text-button" onClick={photo.cancel}>Stop optimization</button>:null}</div>
  {globalThis.crypto?.subtle&&items.some(item=>!item.attachment&&item.file.size>5*1024*1024)&&<small className="accent-help">{t('Large files can resume within 14 minutes from the original upload start, not the interruption. After reload in the same tab, reselect the exact same file first and choose recovery before sending. If it expires, remove and select the file again. Only recovery metadata is kept, not the file.')}</small>}
  {bytes.unuploaded!==bytes.total&&<small className="accent-help">{fileSizeLabel(bytes.unuploaded)} still to upload</small>}
  {items.map((entry,index)=><div key={entry.id} className="queue-file-item">
   <div className="chat-composer-context"><span>{voiceName.test(entry.file.name)?'Voice message':entry.file.name}<small>{index===0&&busy?(progress!==null?'Uploading '+progress+'%':stage||'Preparing…'):entry.attachment?(mode==='save'?'Uploaded · retry saving':'Uploaded · retry sending'):fileSizeLabel(entry.file.size)+' · Private attachment'}</small></span><button type="button" disabled={busy||preparing} aria-label={'Remove attachment '+entry.file.name} onClick={()=>onRemove(entry,index)}><X size={18}/></button></div>
   {onResumeChoice&&!entry.attachment&&(entry===candidate||entry.resumeTicket)&&<label className="queue-photo-options attachment-resume-choice"><input type="checkbox" checked={!!entry.resumeTicket} disabled={busy||preparing} onChange={e=>onResumeChoice(entry,e.target.checked?record?.attachment.ticketId:undefined)}/><small>{t('Recover previous upload (same file)')}</small></label>}
   {(!entry.audioOptimized&&!entry.videoOptimized&&(canMakeSmallerPhoto(entry)||entry.originalFile))&&<div className="queue-photo-options">
    <small>{entry.originalFile?(entry.file.type==='image/png'?'Lossless PNG · originally ':'Optimized JPEG · originally ')+fileSizeLabel(entry.originalFile.size):photo.busyId===entry.id?'Optimizing photo…':entry.photoPreparationDone?'Original quality retained':'Queued for automatic optimization'}</small>
   </div>}
   {photo.mediaJob?.id===entry.id?<small role="status">Optimizing {photo.mediaJob.kind}… {photo.mediaJob.progress}%</small>:entry.audioOptimized||entry.videoOptimized?<><div className="queue-photo-options"><small>Optimized {entry.videoOptimized?'video':'audio'} · originally {fileSizeLabel(entry.originalFile!.size)}</small>{!entry.attachment&&<button type="button" className="text-button" disabled={busy||preparing} onClick={()=>photo.restoreMedia(entry)}>Use original</button>}</div>{!busy&&!entry.attachment&&<MediaPreview file={entry.file} video={!!entry.videoOptimized}/>}</>:photo.canOptimizeVideo(entry)?<div className="queue-photo-options"><small>Local video optimization · 1–20 seconds</small><button type="button" className="text-button" disabled={busy||preparing} onClick={()=>void photo.optimizeVideo(entry)}>Optimize video</button></div>:photo.canOptimizeAudio(entry)&&<div className="queue-photo-options"><small>Local WAV/MP3 optimization · 1–30 seconds · preview smaller copy</small><button type="button" className="text-button" disabled={busy||preparing} onClick={()=>void photo.optimizeAudio(entry)}>Optimize audio</button></div>}

  </div>)}
  {photo.notice&&<small className="accent-help" role="status">{photo.notice}</small>}
  {items.length>1&&<small className="accent-help">{mode==='save'?'Files save separately; your note text goes with the first file.':'Files send separately; your caption and reply go with the first file.'}</small>}
 </section>
}
