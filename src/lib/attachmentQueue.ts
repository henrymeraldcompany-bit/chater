import type {ChatAttachment} from './chat'
import {ATTACHMENT_LIMIT,supportedAttachmentName} from './attachments'

export const MAX_QUEUED_ATTACHMENTS=5
export const UPLOAD_SPACING_MS=3300
let nextQueueId=0
export function queueAttachment(file:File):QueuedAttachment{return {id:String(++nextQueueId),file}}
export type QueuedAttachment={id:string;file:File;originalFile?:File;photoPreparationDone?:boolean;audioOptimized?:boolean;videoOptimized?:boolean;attachment?:ChatAttachment;resumeTicket?:string}
export function queuedAttachmentBytes(items:readonly QueuedAttachment[]){
 return items.reduce((bytes,item)=>({total:bytes.total+item.file.size,unuploaded:bytes.unuploaded+(item.attachment?0:item.file.size)}),{total:0,unuploaded:0})
}
export function prepareAttachmentSelection(files:File[]):QueuedAttachment[]{
 if(files.length>MAX_QUEUED_ATTACHMENTS)throw Error('Choose up to 5 files at a time.')
 if(files.some(file=>!supportedAttachmentName(file.name)))throw Error('Choose supported photo, video, audio or document files.')
 if(files.some(file=>file.size<=0||file.size>ATTACHMENT_LIMIT))throw Error('Each file must be between 1 byte and 10 MB.')
 return files.map(queueAttachment)
}
export function assertNotCancelled(signal:AbortSignal){
 if(signal.aborted)throw new DOMException('Sending cancelled','AbortError')
}
export function waitForUploadSlot(ms:number,signal:AbortSignal){
 assertNotCancelled(signal)
 if(ms<=0)return Promise.resolve()
 return new Promise<void>((resolve,reject)=>{
  const cancel=()=>{clearTimeout(timer);signal.removeEventListener('abort',cancel);reject(new DOMException('Sending cancelled','AbortError'))}
  const timer=setTimeout(()=>{signal.removeEventListener('abort',cancel);resolve()},ms)
  signal.addEventListener('abort',cancel,{once:true})
 })
}
// Process one file at a time. Once a ticket is uploaded, retain it before
// attempting its message transaction; retry then uses the exact same ticket.
// Only acknowledged or idempotently confirmed messages leave the queue.
export async function sendAttachmentQueue(items:readonly QueuedAttachment[],signal:AbortSignal,ops:{
 upload:(file:File,resumeTicket?:string)=>Promise<ChatAttachment>
 ready:(item:QueuedAttachment,attachment:ChatAttachment)=>void
 commit:(attachment:ChatAttachment,first:boolean)=>Promise<void>
 sent:(item:QueuedAttachment,first:boolean)=>void
}){
 let first=true
 for(const item of items){
  assertNotCancelled(signal)
  let attachment=item.attachment
  if(!attachment){attachment=await (item.resumeTicket?ops.upload(item.file,item.resumeTicket):ops.upload(item.file));ops.ready(item,attachment)}
  assertNotCancelled(signal)
  await ops.commit(attachment,first)
  ops.sent(item,first)
  first=false
 }
}
