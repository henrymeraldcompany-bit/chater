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
  <div className="attachment-queue-heading"><div><strong>{items.length} file{items.length===1?'':'s'} selected</strong><small> · {fileSizeLabel(bytes.total)} total</small></div>{busy?<button type="button" className="text-button" onClick={onStop}>{mode==='save'?'Stop saving':'Stop sending'}</button>:preparing?<button type="button" className="text-button" onClick={photo.cancel}>Stop optimization</button>:null}</div>
  {bytes.unuploaded!==bytes.total&&<small className="accent-help">{fileSizeLabel(bytes.unuploaded)} still to upload</small>}
  {items.map((entry,index)=><div key={entry.id} className="queue-file-item">
   <div className="chat-composer-context"><span>{voiceName.test(entry.file.name)?'Voice message':entry.file.name}<small>{index===0&&busy?(progress!==null?'Uploading '+progress+'%':stage||'Preparing…'):entry.attachment?(mode==='save'?'Uploaded · retry saving':'Uploaded · retry sending'):fileSizeLabel(entry.file.size)+' · Private attachment'}</small></span><button type="button" disabled={busy||preparing} aria-label={'Remove attachment '+entry.file.name} onClick={()=>onRemove(entry,index)}><X size={18}/></button></div>
   {(canMakeSmallerPhoto(entry)||entry.originalFile)&&<div className="queue-photo-options">
    <small>{entry.originalFile?'Optimized JPEG · originally '+fileSizeLabel(entry.originalFile.size):photo.busyId===entry.id?'Optimizing photo…':entry.photoPreparationDone?'Original quality retained':'Queued for automatic optimization'}</small>
   </div>}
  </div>)}
  {photo.notice&&<small className="accent-help" role="status">{photo.notice}</small>}
  {items.length>1&&<small className="accent-help">{mode==='save'?'Files save separately; your note text goes with the first file.':'Files send separately; your caption and reply go with the first file.'}</small>}
 </section>
}
