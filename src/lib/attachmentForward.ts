import {groupAdminsOnly} from './groupPosting'
import {doc,getDocFromServer,type Firestore} from 'firebase/firestore'
import {ATTACHMENT_LIMIT,fetchPrivateAttachment,supportedAttachmentName,uploadPrivateAttachment} from './attachments'
import {assertNotCancelled,UPLOAD_SPACING_MS,waitForUploadSlot} from './attachmentQueue'
import {createConversationId,MAX_CHAT_MESSAGE_LENGTH,type ChatAttachment} from './chat'
import {sendDirectMessage} from './directMessageSend'
import {sendGroupMessage} from './groupMessageSend'
import type {ForwardDestination} from './forwarding'

export type AttachmentForwardSource={scope:'direct'|'group';id:string;messageId:string;senderId:string;text:string;attachment:ChatAttachment}
const validSegment=(id:string)=>typeof id==='string'&&id.length>0&&id.length<=160&&!id.includes('/')
export function sameAttachment(a:ChatAttachment|undefined,b:ChatAttachment|undefined):boolean{
 return !a&&!b||!!a&&!!b&&a.ticketId===b.ticketId&&a.name===b.name&&a.mime===b.mime&&a.size===b.size
}
export function validForwardFile(file:ChatAttachment){
 return validSegment(file.ticketId)&&typeof file.name==='string'&&file.name.length>0&&file.name.length<=160&&supportedAttachmentName(file.name)
 && typeof file.mime==='string'&&file.mime.length<=100&&/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i.test(file.mime)
 && Number.isInteger(file.size)&&file.size>0&&file.size<=ATTACHMENT_LIMIT
}

/** A session is bound to one explicit sender, source and destination.
 * A successful upload is reused during an ambiguous message-commit retry.
 * The original source ticket is never sent to the destination. */
export function createAttachmentForward(db:Firestore,uid:string,source:AttachmentForwardSource,destination:ForwardDestination,options?:{members?:{ids?:readonly string[]};pace?:{nextUploadAt:number};stillAvailable?:()=>boolean}){
 let prepared:ChatAttachment|undefined
 const memberSet=options?.members??{}
 let inFlight=false
 const targetPeer=destination.kind==='direct'?destination.peerId:destination.id
 const sourcePath=source.scope==='direct'?'conversations':'groups'
 const verifySource=async(signal:AbortSignal)=>{
  assertNotCancelled(signal)
  if(options?.stillAvailable&&!options.stillAvailable())throw Error('The original attachment is no longer available or has changed.')
  const row=await getDocFromServer(doc(db,sourcePath,source.id,'messages',source.messageId))
  assertNotCancelled(signal)
  const data=row.data()
  if(options?.stillAvailable&&!options.stillAvailable()||!row.exists()||row.metadata.fromCache||row.metadata.hasPendingWrites||data?.deletedAt||data?.senderId!==source.senderId||data?.text!==source.text||!sameAttachment(data?.attachment,source.attachment))
   throw Error('The original attachment is no longer available or has changed.')
 }
 const verifyDestination=async(signal:AbortSignal)=>{
  assertNotCancelled(signal)
  if(!targetPeer||!validSegment(destination.id)||!validSegment(targetPeer))throw Error('The destination is unavailable.')
  if(destination.kind==='direct'&&(targetPeer===uid||createConversationId(uid,targetPeer)!==destination.id))throw Error('The destination is unavailable.')
  const row=await getDocFromServer(doc(db,destination.kind==='direct'?'conversations':'groups',destination.id))
  assertNotCancelled(signal)
  if(!row.exists()||row.metadata.fromCache||row.metadata.hasPendingWrites)throw Error('The destination is unavailable.')
  const data=row.data()
  if(destination.kind==='direct'){
   if(!Array.isArray(data?.participants)||data.participants.length!==2||!data.participants.includes(uid)||!data.participants.includes(targetPeer))throw Error('The destination is unavailable.')
  }else{
   const ids=data?.memberIds
   if(!Array.isArray(ids)||!ids.includes(uid)||ids.length>256||new Set(ids).size!==ids.length||ids.some(id=>typeof id!=='string')||groupAdminsOnly(data)&&(!Array.isArray(data?.adminIds)||!data.adminIds.includes(uid)))throw Error('You cannot post to this group.')
   if(memberSet.ids&&(ids.length!==memberSet.ids.length||!memberSet.ids.every(id=>ids.includes(id))))throw Error('Group membership changed. Close forwarding and review the destination.')
   memberSet.ids=[...ids]
  }
 }
 const send=async(signal:AbortSignal,onProgress?:(status:string)=>void)=>{
  if(inFlight)throw Error('Forwarding is already in progress.')
  if(!validSegment(source.id)||!validSegment(source.messageId)||!validForwardFile(source.attachment)||typeof source.text!=='string'||source.text.length>MAX_CHAT_MESSAGE_LENGTH)throw Error('This attachment cannot be forwarded.')
  inFlight=true
  try{
   if(!prepared){
    await verifySource(signal)
    await verifyDestination(signal)
    onProgress?.('Downloading private file…')
    const blob=await fetchPrivateAttachment(source.scope,source.id,source.messageId,signal,uid)
    assertNotCancelled(signal)
    if(blob.size!==source.attachment.size)throw Error('The file was incomplete. Try again.')
    await verifySource(signal)
    await verifyDestination(signal)
    // No original sender, ticket, URL or source identity is propagated.
    const file=new File([blob],source.attachment.name,{type:source.attachment.mime})
    if(options?.pace){
     const remaining=options.pace.nextUploadAt-Date.now()
     if(remaining>0){onProgress?.('Waiting for next upload…');await waitForUploadSlot(remaining,signal);await verifySource(signal);await verifyDestination(signal)}
     assertNotCancelled(signal)
    }
    onProgress?.('Uploading private copy…')
    const copy=await uploadPrivateAttachment(file,uid,destination.kind,targetPeer!,destination.id,signal,p=>onProgress?.('Uploading private copy… '+p+'%')).finally(()=>{if(options?.pace)options.pace.nextUploadAt=Date.now()+UPLOAD_SPACING_MS})
    if(!validForwardFile(copy)||copy.ticketId===source.attachment.ticketId||copy.name!==source.attachment.name||copy.size!==source.attachment.size||copy.mime!==source.attachment.mime)throw Error('The new private file could not be verified.')
    prepared=copy
   }
   // A committed attachment may be acknowledged by the deterministic send
   // helpers on retry; only verify source again before the first commit.
   // For any retry, first check if the precise destination message exists.
   assertNotCancelled(signal)
   const existing=await getDocFromServer(doc(db,destination.kind==='direct'?'conversations':'groups',destination.id,'messages','att_'+prepared.ticketId))
   assertNotCancelled(signal)
   if(existing.metadata.fromCache||existing.metadata.hasPendingWrites)throw Error('Forwarding status could not be confirmed. Try again.')
   if(existing.exists()){
    const data=existing.data()
    if(data?.senderId===uid&&data.forwarded===true&&(sameAttachment(data.attachment,prepared)||data.deletedAt)&&(destination.kind==='group'||data.recipientId===targetPeer))return
    throw Error('The destination file could not be verified.')
   }
   await verifySource(signal)
   await verifyDestination(signal)
   assertNotCancelled(signal)
   if(options?.stillAvailable&&!options.stillAvailable())throw Error('The original attachment is no longer available or has changed.')
   onProgress?.('Sending…')
   assertNotCancelled(signal)
   if(destination.kind==='direct')await sendDirectMessage(db,destination.id,uid,targetPeer!,source.text,undefined,prepared,signal,true)
   else await sendGroupMessage(db,destination.id,uid,source.text,undefined,prepared,signal,memberSet.ids,true)
  }finally{inFlight=false}
 }
 return {send,hasPrepared:()=>!!prepared}
}
