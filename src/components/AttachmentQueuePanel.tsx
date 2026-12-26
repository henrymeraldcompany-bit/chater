import {X} from 'lucide-react'
import {fileSizeLabel} from '../lib/attachments'
import {queuedAttachmentBytes,type QueuedAttachment} from '../lib/attachmentQueue'
import {voiceName} from '../lib/mediaPresentation'
import {canMakeSmallerPhoto} from '../lib/photoCompression'
import type {PhotoPreparation} from '../lib/useAttachmentPhotoPreparation'

type Props={items:QueuedAttachment[];busy:boolean;progress:number|null;stage:string;onStop:()=>void;onRemove:(entry:QueuedAttachment,index:number)=>void;photo:PhotoPreparation;mode?:'send'|'save'}
export default function AttachmentQueuePanel({items,busy,progress,stage,onStop,onRemove,photo,mode='send'}:Props){
 if(!items.length)return null
 const bytes=queuedAttachmentBytes(items)
 const preparing=!!photo.busyId
 return <section className="chat-attachment-queue" aria-label="Selected attachments">
  <div className="attachment-queue-heading"><div><strong>{items.length} file{items.length===1?'':'s'} selected</strong><small> · {fileSizeLabel(bytes.total)} total</small></div>{busy?<button type="button" className="text-button" onClick={onStop}>{mode==='save'?'Stop saving':'Stop sending'}</button>:preparing?<button type="button" className="text-button" onClick={photo.cancel}>Cancel resizing</button>:null}</div>
  {bytes.unuploaded!==bytes.total&&<small className="accent-help">{fileSizeLabel(bytes.unuploaded)} still to upload</small>}
  {items.map((entry,index)=><div key={entry.id} className="queue-file-item">
   <div className="chat-composer-context"><span>{voiceName.test(entry.file.name)?'Voice message':entry.file.name}<small>{index===0&&busy?(progress!==null?'Uploading '+progress+'%':stage||'Preparing…'):entry.attachment?(mode==='save'?'Uploaded · retry saving':'Uploaded · retry sending'):fileSizeLabel(entry.file.size)+' · Private attachment'}</small></span><button type="button" disabled={busy||preparing} aria-label={'Remove attachment '+entry.file.name} onClick={()=>onRemove(entry,index)}><X size={18}/></button></div>
   {(canMakeSmallerPhoto(entry)||entry.originalFile)&&<div className="queue-photo-options">
    <small>{entry.originalFile?'Smaller JPEG · originally '+fileSizeLabel(entry.originalFile.size):'Original JPEG'}</small>
    {!entry.attachment&&(entry.originalFile?<button className="text-button" type="button" disabled={busy||preparing||!photo.enabled} aria-label={'Use original '+entry.file.name} onClick={()=>photo.restore(entry)}>Use original</button>:<button className="text-button" type="button" disabled={busy||preparing||!photo.enabled} aria-label={'Smaller photo '+entry.file.name} onClick={()=>void photo.makeSmaller(entry)}>{photo.busyId===entry.id?'Resizing…':'Smaller photo'}</button>)}
   </div>}
  </div>)}
  {items.some(entry=>canMakeSmallerPhoto(entry)&&!entry.originalFile)&&<small className="accent-help">Smaller photos reduce resolution and remove image metadata. Original files stay unchanged.</small>}
  {photo.notice&&<small className="accent-help" role="status">{photo.notice}</small>}
  {items.length>1&&<small className="accent-help">{mode==='save'?'Files save separately; your note text goes with the first file.':'Files send separately; your caption and reply go with the first file.'}</small>}
 </section>
}
