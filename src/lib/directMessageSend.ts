import {notifyMessageForAccount} from './callPush'
import {collection,doc,runTransaction,serverTimestamp,type Firestore} from 'firebase/firestore'
import type {ChatAttachment} from './chat'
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
 })
 notifyMessageForAccount(senderId,'direct',conversationId,messageRef.id)
}
