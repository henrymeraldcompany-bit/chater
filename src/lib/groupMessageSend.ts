import {validRecoveredMessageId,validRecoveredReplyId} from './groupDraftRecovery'
import {groupAdminsOnly} from './groupPosting'
import {notifyMessageForAccount} from './callPush'
import {collection,doc,runTransaction,writeBatch,serverTimestamp,type Firestore} from 'firebase/firestore'
import {assertNotCancelled} from './attachmentQueue'
import {timestampToMillis,type ChatAttachment} from './chat'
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
 },attachment?{maxAttempts:1}:undefined)
 if(recipientCount>0)notifyMessageForAccount(uid,'group',groupId,ref.id,recipientCount)
}

const sameMembers=(a:unknown,b:readonly string[])=>Array.isArray(a)&&a.length===b.length&&new Set(a).size===a.length&&b.every(id=>a.includes(id))
const sameMentions=(a:unknown,b:readonly MentionBinding[])=>a===undefined?!b.length:Array.isArray(a)&&a.length===b.length&&JSON.stringify(readMentionBindings(a))===JSON.stringify(b)

/** One explicit text-send attempt for one group, account, recipient snapshot,
 * reply and selected mentions. Fast initial batch stays read-free; on a
 * deliberate retry, a transaction verifies the same message ID before a
 * potential new write. Never re-create an already committed text or overwrite
 * a newer preview. A validated same-tab text recovery ID starts in
 * transaction-only retry mode; never uses the read-free first-send path. */
export function createGroupTextSend(db:Firestore,groupId:string,uid:string,text:string,replyToId:string|undefined,expectedMembers:readonly string[],mentions:readonly MentionBinding[]=[],resumeMessageId?:string){
 const members=[...expectedMembers]
 if(!text.trim()||text.length>4000||!members.includes(uid)||members.length>256||new Set(members).size!==members.length||members.some(id=>typeof id!=='string'||!id))throw Error('Group or message is unavailable.')
 const bindings=readMentionBindings(mentions)
 const bindingFields=verifiedBindings(text,uid,members,mentions)
 const recipients=members.filter(id=>id!==uid)
 const groupRef=doc(db,'groups',groupId)
 if(resumeMessageId!==undefined&&(!validRecoveredMessageId(resumeMessageId)||(replyToId!==undefined&&(!validRecoveredReplyId(replyToId)||replyToId===resumeMessageId))))throw Error('The saved message reference is unavailable.')
 const ref=resumeMessageId?doc(db,'groups',groupId,'messages',resumeMessageId):doc(collection(db,'groups',groupId,'messages'))
 const payload=()=>({senderId:uid,text,recipientIds:recipients,...(replyToId?{replyToId}:{}),...bindingFields,createdAt:serverTimestamp()})
 const latest=()=>({lastMessageText:text.replace(/\s+/g,' ').slice(0,180),lastMessageId:ref.id,lastMessageOrigin:{id:ref.id,senderId:uid},lastMessageAt:serverTimestamp(),updatedAt:serverTimestamp()})
 let attempted=!!resumeMessageId,inFlight=false,confirmed=false
 const matches=(nextText:string,nextReply:string|undefined,nextMentions:readonly MentionBinding[])=>text===nextText&&replyToId===nextReply&&sameMentions(nextMentions,bindings)&&nextMentions.length===bindings.length
 const send=async(signal:AbortSignal,fast:boolean)=>{
  assertNotCancelled(signal)
  if(confirmed)return
  if(inFlight)throw Error('This group message is already being sent.')
  if(typeof navigator!=='undefined'&&navigator.onLine===false)throw Error('You are offline. Connect and try sending again.')
  inFlight=true
  try{
   let notify=true
   if(fast&&!attempted){
    const batch=writeBatch(db)
    batch.set(ref,payload());batch.update(groupRef,latest())
    assertNotCancelled(signal)
    // The backend can commit even if the response later fails.
    attempted=true
    await batch.commit()
   }else{
    attempted=true
    notify=await runTransaction(db,async tx=>{
     assertNotCancelled(signal)
     const snapshot=await tx.get(groupRef),data=snapshot.data(),ids=data?.memberIds
     if(!Array.isArray(ids)||!ids.includes(uid))throw Error('Group unavailable or you are no longer a member.')
     const prior=await tx.get(ref)
     assertNotCancelled(signal)
     if(prior.exists()){
      const d=prior.data()
      const changed=!!d?.editedAt||!!d?.deletedAt
      if(d?.senderId!==uid||!sameMembers(d.recipientIds,recipients)||d.forwarded===true||!!d.attachment||timestampToMillis(d.createdAt)<=0||
         (d.replyToId||undefined)!==replyToId||(!changed&&(d.text!==text||!sameMentions(d.mentionBindings,bindings))))throw Error('The previous message could not be verified. No new message was sent.')
      // A commit acknowledgement can be recovered even after the admin or
      // original recipient set changed. Never repeat the write or retry a
      // notification for an edited/retracted message.
      return !changed
     }
     if(!sameMembers(ids,members))throw Error('Group membership changed. Review the group and edit the draft before sending it as a new message.')
     if(groupAdminsOnly(data)&&(!Array.isArray(data?.adminIds)||!data.adminIds.includes(uid)))throw Error('Only admins can send messages in this group.')
     if(replyToId){
      const original=await tx.get(doc(db,'groups',groupId,'messages',replyToId))
      assertNotCancelled(signal)
      if(!original.exists()||original.data()?.deletedAt)throw Error('The original reply message is no longer available. Discard recovery to compose a new message.')
     }
     assertNotCancelled(signal)
     tx.set(ref,payload());tx.update(groupRef,latest())
     return true
    })
   }
   confirmed=true
   if(notify&&recipients.length)notifyMessageForAccount(uid,'group',groupId,ref.id,recipients.length)
  }finally{inFlight=false}
 }
 return {matches,send,messageId:ref.id,memberIds:[...members]}
}

/** Compatibility helper for a single read-free send. The composer uses the
 * session directly so explicit retries reuse the same reference. */
export async function sendConfirmedGroupText(db:Firestore,groupId:string,uid:string,text:string,replyToId:string|undefined,expectedMembers:readonly string[],signal:AbortSignal,mentions:readonly MentionBinding[]=[]){
 assertNotCancelled(signal)
 await createGroupTextSend(db,groupId,uid,text,replyToId,expectedMembers,mentions).send(signal,true)
}
