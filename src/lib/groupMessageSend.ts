import {groupAdminsOnly} from './groupPosting'
import {notifyMessageForAccount} from './callPush'
import {collection,doc,runTransaction,writeBatch,serverTimestamp,type Firestore} from 'firebase/firestore'
import {assertNotCancelled} from './attachmentQueue'
import type {ChatAttachment} from './chat'
import {voiceName} from './mediaPresentation'
import {remainingMentionBindings,readMentionBindings,type MentionBinding} from './groupMentions'

function verifiedBindings(text:string,uid:string,memberIds:readonly string[],bindings:readonly MentionBinding[]){
 const checked=readMentionBindings(bindings)
 if(checked.length!==bindings.length||remainingMentionBindings(text,checked).length!==checked.length||checked.some(b=>b.uid===uid||!memberIds.includes(b.uid)))throw Error('Mentioned member changed. Remove the mention and select the member again.')
 return checked.length?{mentionBindings:checked}:{}
}

export async function sendGroupMessage(db:Firestore,groupId:string,uid:string,text:string,replyToId?:string,attachment?:ChatAttachment,signal?:AbortSignal,expectedMembers?:readonly string[],forwarded=false,mentions:readonly MentionBinding[]=[]){
 const groupRef=doc(db,'groups',groupId)
 const ref=attachment?doc(db,'groups',groupId,'messages','att_'+attachment.ticketId):doc(collection(db,'groups',groupId,'messages'))
 const recipientCount=await runTransaction(db,async tx=>{
  if(signal)assertNotCancelled(signal)
  const group=await tx.get(groupRef),data=group.data(),ids=data?.memberIds
  if(!Array.isArray(ids)||!ids.includes(uid))throw Error('Group unavailable or you are no longer a member.')
  // A committed file may be acknowledged even when posting permissions changed
  // after its commit. No new write is made in that branch.
  if(attachment){
   const previous=await tx.get(ref)
   if(previous.exists()){
    const d=previous.data()
    if(d?.senderId===uid&&(d.attachment?.ticketId===attachment.ticketId||d.deletedAt))return !d.deletedAt&&Array.isArray(d.recipientIds)?d.recipientIds.length:0
    throw Error('The existing attachment reference could not be verified.')
   }
  }
  if(groupAdminsOnly(data)&&(!Array.isArray(data?.adminIds)||!data.adminIds.includes(uid)))throw Error('Only admins can send messages in this group.')
  // Avoid silently sending an in-progress batch to a changed member set.
  if(expectedMembers&&(ids.length!==expectedMembers.length||!expectedMembers.every(id=>ids.includes(id))))throw Error('Group membership changed. Review the group and send remaining files again.')
  if(signal)assertNotCancelled(signal)
  const summary=text||(attachment?(voiceName.test(attachment.name)&&attachment.mime.startsWith('audio/')?'Voice message':'Attachment: '+attachment.name):'')
  tx.set(ref,{senderId:uid,text,recipientIds:ids.filter(id=>id!==uid),createdAt:serverTimestamp(),...(attachment?{attachment}:{}),...(replyToId?{replyToId}:{}),...(forwarded?{forwarded:true}:verifiedBindings(text,uid,ids,mentions))})
  tx.update(groupRef,{lastMessageText:summary.replace(/\s+/g,' ').slice(0,180),lastMessageAt:serverTimestamp(),lastMessageId:ref.id,lastMessageOrigin:{id:ref.id,senderId:uid},updatedAt:serverTimestamp()})
  return ids.length-1
 })
 if(recipientCount>0)notifyMessageForAccount(uid,'group',groupId,ref.id,recipientCount)
}

/** The observed member set is included verbatim; the existing server rule
 * requires its exact equality to the current group and checks posting rights.
 * If membership changed, the whole batch is rejected, never auto-redirected. */
export async function sendConfirmedGroupText(db:Firestore,groupId:string,uid:string,text:string,replyToId:string|undefined,expectedMembers:readonly string[],signal:AbortSignal,mentions:readonly MentionBinding[]=[]){
 assertNotCancelled(signal)
 if(!text.trim()||text.length>4000||!expectedMembers.includes(uid)||expectedMembers.length>256||new Set(expectedMembers).size!==expectedMembers.length)throw Error('Group or message is unavailable.')
 if(typeof navigator!=='undefined'&&navigator.onLine===false)throw Error('You are offline. Connect and try sending again.')
 const group=doc(db,'groups',groupId)
 const ref=doc(collection(db,'groups',groupId,'messages'))
 const recipients=expectedMembers.filter(id=>id!==uid)
 const batch=writeBatch(db)
 batch.set(ref,{senderId:uid,text,recipientIds:recipients,...(replyToId?{replyToId}:{}),...verifiedBindings(text,uid,expectedMembers,mentions),createdAt:serverTimestamp()})
 batch.update(group,{lastMessageText:text.replace(/\s+/g,' ').slice(0,180),lastMessageId:ref.id,lastMessageOrigin:{id:ref.id,senderId:uid},lastMessageAt:serverTimestamp(),updatedAt:serverTimestamp()})
 assertNotCancelled(signal)
 await batch.commit()
 if(recipients.length)notifyMessageForAccount(uid,'group',groupId,ref.id,recipients.length)
}
