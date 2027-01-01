import {doc,getDocFromServer,type Firestore} from 'firebase/firestore'
import {createConversationId,normalizeChatMessage,timestampToMillis,type ChatAttachment} from './chat'
import {validRecoveredReplyId} from './groupDraftRecovery'

export type DirectAttachmentRecovery={attachment:ChatAttachment;text:string;at:number;replyToId?:string}
const PREFIX='chater:direct-file-recovery-v1:'
const MAX_AGE=7*86400000
const ownerPrefix=(uid:string)=>PREFIX+encodeURIComponent(uid)+':'
const key=(uid:string,peer:string)=>ownerPrefix(uid)+encodeURIComponent(peer)
function valid(r:unknown):r is DirectAttachmentRecovery{
 if(!r||typeof r!=='object')return false
 const x=r as Partial<DirectAttachmentRecovery>,a=x.attachment,now=Date.now()
 return typeof x.text==='string'&&x.text.length<=4000&&x.text===normalizeChatMessage(x.text)&&typeof x.at==='number'&&Number.isFinite(x.at)&&x.at<=now+60000&&now-x.at<=MAX_AGE&&
 !!a&&typeof a.ticketId==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(a.ticketId)&&typeof a.name==='string'&&a.name.length>0&&a.name.length<=160&&typeof a.mime==='string'&&a.mime.length<=100&&/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i.test(a.mime)&&Number.isInteger(a.size)&&a.size>0&&a.size<=10*1024*1024&&
 (x.replyToId===undefined||(validRecoveredReplyId(x.replyToId)&&x.replyToId!=='att_'+a.ticketId))
}
function sanitized(r:DirectAttachmentRecovery):DirectAttachmentRecovery{
 const {ticketId,name,mime,size}=r.attachment
 return {attachment:{ticketId,name,mime,size},text:r.text,at:r.at,...(r.replyToId?{replyToId:r.replyToId}:{})}
}
function same(a:DirectAttachmentRecovery,b:DirectAttachmentRecovery){
 return a.text===b.text&&a.replyToId===b.replyToId&&JSON.stringify(sanitized(a).attachment)===JSON.stringify(sanitized(b).attachment)
}
export function readDirectAttachmentRecovery(uid:string,peer:string,prune=true):DirectAttachmentRecovery|null{
 if(!uid||!peer||uid===peer)return null
 try{
  const k=key(uid,peer),raw=sessionStorage.getItem(k)
  if(!raw)return null
  if(raw.length<=30000){const r:unknown=JSON.parse(raw);if(valid(r))return sanitized(r)}
  if(prune)sessionStorage.removeItem(k)
 }catch{try{if(prune)sessionStorage.removeItem(key(uid,peer))}catch{/* optional */}}
 return null
}
export function saveDirectAttachmentRecovery(uid:string,peer:string,row:DirectAttachmentRecovery):boolean{
 if(!uid||!peer||uid===peer||!valid(row))return false
 try{
  const old=readDirectAttachmentRecovery(uid,peer)
  if(old&&!same(old,row))return false
  if(!old){
   const prefix=ownerPrefix(uid)
   for(const item of Object.keys(sessionStorage))if(item.startsWith(prefix)){
    try{readDirectAttachmentRecovery(uid,decodeURIComponent(item.slice(prefix.length)))}catch{sessionStorage.removeItem(item)}
   }
   if(Object.keys(sessionStorage).filter(k=>k.startsWith(prefix)).length>=40)return false
  }
  sessionStorage.setItem(key(uid,peer),JSON.stringify(sanitized(row)));return true
 }catch{return false}
}
export function clearDirectAttachmentRecovery(uid:string,peer:string,ticketId:string):boolean{
 try{const old=readDirectAttachmentRecovery(uid,peer);if(old&&old.attachment.ticketId!==ticketId)return false;sessionStorage.removeItem(key(uid,peer));return true}catch{return false}
}
export function clearAccountDirectAttachmentRecovery(uid:string){
 try{for(const item of Object.keys(sessionStorage))if(item.startsWith(ownerPrefix(uid)))sessionStorage.removeItem(item)}catch{/* optional */}
}
export async function checkDirectAttachmentRecovery(db:Firestore,uid:string,peer:string,row:DirectAttachmentRecovery):Promise<'confirmed'|'missing'|'changed'>{
 if(!uid||!peer||uid===peer||!valid(row))throw Error('Invalid file recovery.')
 const parent=doc(db,'conversations',createConversationId(uid,peer))
 const thread=await getDocFromServer(parent)
 if(thread.metadata.fromCache||thread.metadata.hasPendingWrites)throw Error('The conversation could not be confirmed by the server.')
 if(!thread.exists())return 'missing'
 const ids=thread.data()?.participants
 if(!Array.isArray(ids)||ids.length!==2||!ids.includes(uid)||!ids.includes(peer))throw Error('The conversation is not available.')
 const snap=await getDocFromServer(doc(db,'conversations',createConversationId(uid,peer),'messages','att_'+row.attachment.ticketId))
 if(snap.metadata.fromCache||snap.metadata.hasPendingWrites)throw Error('The file message could not be confirmed by the server.')
 if(!snap.exists())return 'missing'
 const d=snap.data(),a=row.attachment
 if(!d||d.senderId!==uid||d.recipientId!==peer||timestampToMillis(d.createdAt)<=0||d.forwarded===true||d.deletedAt||d.text!==row.text||(d.replyToId||undefined)!==row.replyToId||d.attachment?.ticketId!==a.ticketId||d.attachment.name!==a.name||d.attachment.mime!==a.mime||d.attachment.size!==a.size)return 'changed'
 return 'confirmed'
}
