import {groupAdminsOnly} from './groupPosting'
import {collection,doc,runTransaction,serverTimestamp,type Firestore} from 'firebase/firestore'
import {notifyMessageForAccount} from './callPush'
import {assertNotCancelled} from './attachmentQueue'
import {createConversationId,isValidChatMessage,normalizeChatMessage} from './chat'
import type {ForwardDestination} from './forwarding'

export const MAX_FORWARD_TEXTS=5
export type TextForwardRow={id:string;senderId:string;text:string}
export type TextForwardSelection={scope:'direct'|'group';id:string;initialId:string;choices:TextForwardRow[]}
type Candidate=TextForwardRow&{pending?:boolean;deletedAt?:unknown;attachment?:unknown}
const validId=(id:string)=>typeof id==='string'&&id.length>0&&id.length<=160&&!id.includes('/')
export function textForwardChoices(rows:readonly Candidate[],initialId:string):TextForwardRow[]{
 const eligible=rows.filter(row=>!row.pending&&!row.deletedAt&&!row.attachment&&validId(row.id)&&isValidChatMessage(row.text))
 const at=eligible.findIndex(row=>row.id===initialId)
 if(at<0)return []
 // Keep the original row in a bounded, chronological window of loaded text.
 const start=Math.max(0,Math.min(at-10,eligible.length-21))
 return eligible.slice(start,start+21).map(({id,senderId,text})=>({id,senderId,text}))
}
export function sameTextForwardRow(a:TextForwardRow,b:TextForwardRow){return a.id===b.id&&a.senderId===b.senderId&&a.text===b.text}

/** One picker is one immutable destination and sequence. Each message has a
 * preallocated ID; a failed acknowledgement is checked at that exact ID
 * before retrying. Separate transactions are required by the latest-row
 * rules. No source IDs or reply metadata cross into the destination. */
export function createTextForwardBatch(db:Firestore,uid:string,source:TextForwardSelection,rows:readonly TextForwardRow[],destination:ForwardDestination,options?:{members?:{ids?:readonly string[]}}){
 if(rows.length<1||rows.length>MAX_FORWARD_TEXTS||new Set(rows.map(row=>row.id)).size!==rows.length||!validId(source.id)||!validId(destination.id)||rows.some(row=>!validId(row.id)||!isValidChatMessage(row.text)||!source.choices.some(candidate=>sameTextForwardRow(candidate,row))))throw Error('Select up to five available text messages.')
 const peer=destination.peerId
 if(destination.kind==='direct'&&(!peer||peer===uid||createConversationId(uid,peer)!==destination.id))throw Error('This chat is unavailable.')
 const destPath=destination.kind==='direct'?'conversations':'groups'
 const sourcePath=source.scope==='direct'?'conversations':'groups'
 const thread=doc(db,destPath,destination.id)
 const entries=rows.map(row=>({row:{...row},ref:doc(collection(thread,'messages'))}))
 const members=options?.members??{}
 let confirmed=0,inFlight=false
 const send=async(signal:AbortSignal,stillAvailable:(row:TextForwardRow)=>boolean,onProgress:(done:number,total:number)=>void)=>{
  if(inFlight)throw Error('Forwarding is already in progress.')
  inFlight=true
  try{
   onProgress(confirmed,entries.length)
   while(confirmed<entries.length){
    assertNotCancelled(signal)
    const {row,ref}=entries[confirmed],text=normalizeChatMessage(row.text)
    const result=await runTransaction(db,async tx=>{
     assertNotCancelled(signal)
     const target=await tx.get(thread),previous=await tx.get(ref)
     assertNotCancelled(signal)
     if(!target.exists())throw Error('The destination is unavailable.')
     const data=target.data()
     if(previous.exists()){
      const existing=previous.data()
      if(existing.senderId!==uid||existing.forwarded!==true||existing.attachment||(!existing.deletedAt&&!existing.editedAt&&existing.text!==text)||(destination.kind==='direct'&&existing.recipientId!==peer))throw Error('Previous delivery could not be verified.')
      return {sent:false,recipients:0}
     }
     if(!stillAvailable(row))throw Error('A selected message is no longer available or has changed.')
     const sourceThread=await tx.get(doc(db,sourcePath,source.id))
     const original=await tx.get(doc(db,sourcePath,source.id,'messages',row.id))
     assertNotCancelled(signal)
     const sourceMembers=sourceThread.data()?.[source.scope==='direct'?'participants':'memberIds']
     if(!sourceThread.exists()||!Array.isArray(sourceMembers)||!sourceMembers.includes(uid))throw Error('The source chat is unavailable.')
     const d=original.data()
     if(!original.exists()||d?.deletedAt||d?.attachment||d?.senderId!==row.senderId||d?.text!==row.text||!stillAvailable(row))throw Error('A selected message is no longer available or has changed.')
     const summary=text.replace(/\s+/g,' ').slice(0,180)
     if(destination.kind==='direct'){
      const ids=data.participants
      if(!Array.isArray(ids)||ids.length!==2||!ids.includes(uid)||!ids.includes(peer))throw Error('This chat is unavailable.')
      tx.set(ref,{senderId:uid,recipientId:peer,text,forwarded:true,createdAt:serverTimestamp()})
      tx.update(thread,{lastMessageText:summary,lastMessageSenderId:uid,lastMessageId:ref.id,lastMessageAt:serverTimestamp(),updatedAt:serverTimestamp()})
      return {sent:true,recipients:1}
     }
     const ids=data.memberIds
     if(!Array.isArray(ids)||!ids.includes(uid)||ids.length>256||new Set(ids).size!==ids.length||ids.some(id=>typeof id!=='string')||groupAdminsOnly(data)&&(!Array.isArray(data?.adminIds)||!data.adminIds.includes(uid)))throw Error('You cannot post to this group.')
     if(members.ids&&(ids.length!==members.ids.length||!members.ids.every(id=>ids.includes(id))))throw Error('Group membership changed. Review the destination before forwarding again.')
     members.ids=[...ids]
     tx.set(ref,{senderId:uid,text,forwarded:true,recipientIds:ids.filter(id=>id!==uid),createdAt:serverTimestamp()})
     tx.update(thread,{lastMessageText:summary,lastMessageId:ref.id,lastMessageAt:serverTimestamp(),lastMessageOrigin:{id:ref.id,senderId:uid},updatedAt:serverTimestamp()})
     return {sent:true,recipients:ids.length-1}
    })
    confirmed++
    if(result.sent&&result.recipients>0)notifyMessageForAccount(uid,destination.kind,destination.id,ref.id,destination.kind==='group'?result.recipients:undefined)
    onProgress(confirmed,entries.length)
   }
  }finally{inFlight=false}
 }
 return {send,confirmedCount:()=>confirmed,total:entries.length}
}
