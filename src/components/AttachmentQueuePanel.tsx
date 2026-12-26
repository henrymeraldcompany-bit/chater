import {X} from 'lucide-react'
import {fileSizeLabel} from '../lib/attachments'
import {queuedAttachmentBytes,type QueuedAttachment} from '../lib/attachmentQueue'
import {voiceName} from '../lib/mediaPresentation'

type Props={items:QueuedAttachment[];busy:boolean;progress:number|null;stage:string;onStop:()=>void;onRemove:(entry:QueuedAttachment,index:number)=>void}
export default function AttachmentQueuePanel({items,busy,progress,stage,onStop,onRemove}:Props){
 if(!items.length)return null
 const bytes=queuedAttachmentBytes(items)
 return <section className="chat-attachment-queue" aria-label="Selected attachments">
  <div className="attachment-queue-heading"><div><strong>{items.length} file{items.length===1?'':'s'} selected</strong><small> · {fileSizeLabel(bytes.total)} total</small></div>{busy&&<button type="button" className="text-button" onClick={onStop}>Stop sending</button>}</div>
  {bytes.unuploaded!==bytes.total&&<small className="accent-help">{fileSizeLabel(bytes.unuploaded)} still to upload</small>}
  {items.map((entry,index)=><div className="chat-composer-context" key={entry.id}><span>{voiceName.test(entry.file.name)?'Voice message':entry.file.name}<small>{index===0&&busy?(progress!==null?'Uploading '+progress+'%':stage||'Preparing…'):entry.attachment?'Uploaded · retry sending':fileSizeLabel(entry.file.size)+' · Private attachment'}</small></span><button type="button" disabled={busy} aria-label={'Remove attachment '+entry.file.name} onClick={()=>onRemove(entry,index)}><X size={18}/></button></div>)}
  {items.length>1&&<small className="accent-help">Files send separately; your caption and reply go with the first file.</small>}
 </section>
}
