import {notifyMessageForAccount} from './callPush'
import {collection,doc,runTransaction,writeBatch,serverTimestamp,type Firestore} from 'firebase/firestore'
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

/** Existing, server-confirmed conversation only. Firestore rules still
 * enforce the two current participants, blocks, profiles, reply target,
 * and the atomic new-message/summary pair. No separate read round trip. */
export async function sendEstablishedDirectText(db:Firestore,conversationId:string,senderId:string,recipientId:string,text:string,replyToId: string|undefined,signal:AbortSignal){
 assertNotCancelled(signal)
 if(!text.trim()||text.length>4000||senderId===recipientId||[senderId,recipientId].sort().join('__')!==conversationId)throw Error('This conversation or message is unavailable.')
 if(typeof navigator!=='undefined'&&navigator.onLine===false)throw Error('You are offline. Connect and try sending again.')
 const thread=doc(db,'conversations',conversationId)
 const message=doc(collection(db,'conversations',conversationId,'messages'))
 const batch=writeBatch(db)
 batch.update(thread,{lastMessageText:text.replace(/\s+/g,' ').slice(0,180),lastMessageId:message.id,lastMessageSenderId:senderId,lastMessageAt:serverTimestamp(),updatedAt:serverTimestamp()})
 batch.set(message,{senderId,recipientId,text,...(replyToId?{replyToId}:{}),createdAt:serverTimestamp()})
 assertNotCancelled(signal)
 await batch.commit()
 notifyMessageForAccount(senderId,'direct',conversationId,message.id)
}
