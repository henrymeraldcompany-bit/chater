import {validRecoveredMessageId,validRecoveredReplyId} from './groupDraftRecovery'
import {notifyMessageForAccount} from './callPush'
import {collection,doc,runTransaction,writeBatch,serverTimestamp,type Firestore} from 'firebase/firestore'
import {timestampToMillis,type ChatAttachment} from './chat'
import {voiceName} from './mediaPresentation'
import {assertNotCancelled} from './attachmentQueue'

export async function sendDirectMessage(db:Firestore,conversationId:string,senderId:string,recipientId:string,text:string,replyToId?:string,attachment?:ChatAttachment,signal?:AbortSignal,forwarded=false){
 const conversationRef=doc(db,'conversations',conversationId)
 // A confirmed upload has its own unique ticket. The message reference is
 // deterministic for its lifetime, so an ambiguous commit can be retried
 // without a duplicate, even after another message became the latest one.
 const messageRef=attachment?doc(db,'conversations',conversationId,'messages','att_'+attachment.ticketId):doc(collection(db,'conversations',conversationId,'messages'))
 const participants=[senderId,recipientId].sort()
 await runTransaction(db,async tx=>{
  if(signal)assertNotCancelled(signal)
  const thread=await tx.get(conversationRef)
  if(thread.exists()){
   const existing=thread.data()?.participants
   if(!Array.isArray(existing)||existing.length!==2||!participants.every(uid=>existing.includes(uid)))throw Error('This conversation is not available for these accounts.')
   if(attachment){
    const prior=await tx.get(messageRef)
    if(prior.exists()){
     const d=prior.data()
     if(d?.senderId===senderId&&d.recipientId===recipientId&&(d.attachment?.ticketId===attachment.ticketId||d.deletedAt))return
     throw Error('The existing attachment reference could not be verified.')
    }
   }
  }
  if(signal)assertNotCancelled(signal)
  const summary=(text||(attachment?(voiceName.test(attachment.name)&&attachment.mime.startsWith('audio/')?'Voice message':'Attachment: '+attachment.name):'')).replace(/\s+/g,' ').slice(0,180)
  const latest={lastMessageText:summary,lastMessageId:messageRef.id,lastMessageSenderId:senderId,lastMessageAt:serverTimestamp(),updatedAt:serverTimestamp()}
  if(thread.exists())tx.update(conversationRef,latest)
  else tx.set(conversationRef,{participants,createdAt:serverTimestamp(),...latest})
  tx.set(messageRef,{senderId,recipientId,text,...(replyToId?{replyToId}:{}),...(attachment?{attachment}:{}),...(forwarded?{forwarded:true}:{}),createdAt:serverTimestamp()})
 },attachment?{maxAttempts:1}:undefined)
 notifyMessageForAccount(senderId,'direct',conversationId,messageRef.id)
}

/** Stable, in-memory text-send identity for an exact open private thread.
 * A committed server row is acknowledged without writing it or replacing a
 * newer preview. First conversation creation still uses one atomic
 * transaction; on an established thread the first attempt stays read-free.
 * Resumed sessions always transaction-check their exact ID. An observed
 * parent can be journaled synchronously before a new write. */
export function createDirectTextSend(db:Firestore,conversationId:string,senderId:string,recipientId:string,text:string,replyToId:string|undefined,resume?:{messageId:string;parentSeen:boolean;replyToId?:string}){
 if(!text.trim()||text.length>4000||!senderId||!recipientId||senderId===recipientId||[senderId,recipientId].sort().join('__')!==conversationId)throw Error('This conversation or message is unavailable.')
 const participants=[senderId,recipientId].sort()
 const thread=doc(db,'conversations',conversationId)
 if(resume&&(!validRecoveredMessageId(resume.messageId)||typeof resume.parentSeen!=='boolean'||resume.replyToId!==replyToId||(replyToId!==undefined&&(!resume.parentSeen||!validRecoveredReplyId(replyToId)||replyToId===resume.messageId))))throw Error('The saved message reference is unavailable.')
 const message=resume?doc(db,'conversations',conversationId,'messages',resume.messageId):doc(collection(db,'conversations',conversationId,'messages'))
 const payload=()=>({senderId,recipientId,text,...(replyToId?{replyToId}:{}),createdAt:serverTimestamp()})
 const latest=()=>({lastMessageText:text.replace(/\s+/g,' ').slice(0,180),lastMessageId:message.id,lastMessageSenderId:senderId,lastMessageAt:serverTimestamp(),updatedAt:serverTimestamp()})
 let attempted=!!resume,inFlight=false,confirmed=false,sawThread=resume?.parentSeen??false
 const matches=(nextConversation:string,nextSender:string,nextRecipient:string,nextText:string,nextReply:string|undefined)=>conversationId===nextConversation&&senderId===nextSender&&recipientId===nextRecipient&&text===nextText&&replyToId===nextReply
 const send=async(signal:AbortSignal,fast:boolean,onParentObserved?:()=>void)=>{
  assertNotCancelled(signal)
  if(confirmed)return
  if(inFlight)throw Error('This message is already being sent.')
  if(typeof navigator!=='undefined'&&navigator.onLine===false)throw Error('You are offline. Connect and try sending again.')
  inFlight=true
  try{
   let notify=true
   if(fast&&!attempted){
    const batch=writeBatch(db)
    batch.update(thread,latest());batch.set(message,payload())
    assertNotCancelled(signal)
    sawThread=true;onParentObserved?.();assertNotCancelled(signal);attempted=true
    await batch.commit()
   }else{
    const retry=attempted
    attempted=true
    notify=await runTransaction(db,async tx=>{
     assertNotCancelled(signal)
     const snap=await tx.get(thread)
     assertNotCancelled(signal)
     if(snap.exists()){
      const ids=snap.data()?.participants
      if(!Array.isArray(ids)||ids.length!==2||!participants.every(uid=>ids.includes(uid)))throw Error('This conversation is not available for these accounts.')
      sawThread=true;onParentObserved?.();assertNotCancelled(signal)
      if(retry){
       const prior=await tx.get(message)
       assertNotCancelled(signal)
       if(prior.exists()){
        const d=prior.data(),changed=!!d?.editedAt||!!d?.deletedAt
        if(d?.senderId!==senderId||d.recipientId!==recipientId||d.forwarded===true||!!d.attachment||!!d.momentReplyId||timestampToMillis(d.createdAt)<=0||
          (d.replyToId||undefined)!==replyToId||(!changed&&d.text!==text))throw Error('The previous message could not be verified. No new message was sent.')
        return !changed
       }
      }
      // A recovered reply that never committed must still point to a
      // real, unretracted message. Check in the same transaction as the write.
      if(retry&&replyToId){
       const original=await tx.get(doc(db,'conversations',conversationId,'messages',replyToId))
       assertNotCancelled(signal)
       if(!original.exists()||original.data()?.deletedAt)throw Error('The original reply message is no longer available. Discard recovery to compose a new message.')
      }
      assertNotCancelled(signal)
      tx.update(thread,latest())
     }else{
      // Shared threads cannot be physically deleted by clients. A missing
      // parent from the first attempt is valid; a previously observed
      // parent disappearing is not. Do not read a child of a missing
      // thread: Firestore rules deliberately disallow that read.
      if(sawThread||replyToId)throw Error('This conversation is no longer available. No new message was sent.')
      assertNotCancelled(signal)
      tx.set(thread,{participants,createdAt:serverTimestamp(),...latest()})
     }
     tx.set(message,payload())
     return true
    })
   }
   confirmed=true
   if(notify)notifyMessageForAccount(senderId,'direct',conversationId,message.id)
  }finally{inFlight=false}
 }
 return {matches,send,messageId:message.id,get parentSeen(){return sawThread}}
}

/** Compatibility helper for a single established read-free send. The
 * composer retains the session itself for explicit same-draft retries. */
export async function sendEstablishedDirectText(db:Firestore,conversationId:string,senderId:string,recipientId:string,text:string,replyToId: string|undefined,signal:AbortSignal){
 assertNotCancelled(signal)
 await createDirectTextSend(db,conversationId,senderId,recipientId,text,replyToId).send(signal,true)
}
