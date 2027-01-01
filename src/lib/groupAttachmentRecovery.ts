import {doc,getDocFromServer,type Firestore} from 'firebase/firestore'
import {normalizeChatMessage,timestampToMillis,type ChatAttachment} from './chat'
import {validRecoveredReplyId} from './groupDraftRecovery'
import {readMentionBindings,remainingMentionBindings,type MentionBinding} from './groupMentions'

export type GroupAttachmentRecovery={attachment:ChatAttachment;text:string;at:number;members:string[];replyToId?:string;mentions?:MentionBinding[]}
const PREFIX='chater:group-file-recovery-v1:'
const MAX_AGE=7*86400000
const ownerPrefix=(uid:string)=>PREFIX+encodeURIComponent(uid)+':'
const key=(uid:string,group:string)=>ownerPrefix(uid)+encodeURIComponent(group)
const validId=(id:unknown):id is string=>typeof id==='string'&&id.length>0&&id.length<=128&&!id.includes('/')
const sameIds=(value:unknown,ids:readonly string[])=>Array.isArray(value)&&value.length===ids.length&&new Set(value).size===value.length&&ids.every(id=>value.includes(id))
function valid(r:unknown,uid:string):r is GroupAttachmentRecovery{
 if(!r||typeof r!=='object')return false
 const x=r as Partial<GroupAttachmentRecovery>,a=x.attachment,now=Date.now()
 if(typeof x.text!=='string'||x.text.length>4000||x.text!==normalizeChatMessage(x.text)||typeof x.at!=='number'||!Number.isFinite(x.at)||x.at>now+60000||now-x.at>MAX_AGE||
 !a||typeof a.ticketId!=='string'||!/^[A-Za-z0-9_-]{1,160}$/.test(a.ticketId)||typeof a.name!=='string'||!a.name.length||a.name.length>160||typeof a.mime!=='string'||a.mime.length>100||!/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i.test(a.mime)||!Number.isInteger(a.size)||a.size<1||a.size>10*1024*1024||
 (x.replyToId!==undefined&&(!validRecoveredReplyId(x.replyToId)||x.replyToId==='att_'+a.ticketId))||
 !Array.isArray(x.members)||x.members.length<1||x.members.length>256||!x.members.every(validId)||!x.members.includes(uid)||new Set(x.members).size!==x.members.length)return false
 const bindings=readMentionBindings(x.mentions)
 return x.mentions===undefined||Array.isArray(x.mentions)&&bindings.length===x.mentions.length&&remainingMentionBindings(x.text,bindings).length===bindings.length&&bindings.every(b=>b.uid!==uid&&x.members!.includes(b.uid))
}
function sanitized(r:GroupAttachmentRecovery):GroupAttachmentRecovery{
 const {ticketId,name,mime,size}=r.attachment,mentions=readMentionBindings(r.mentions)
 return {attachment:{ticketId,name,mime,size},text:r.text,at:r.at,members:[...r.members],...(r.replyToId?{replyToId:r.replyToId}:{}),...(mentions.length?{mentions}:{})}
}
function same(a:GroupAttachmentRecovery,b:GroupAttachmentRecovery){
 return a.text===b.text&&a.replyToId===b.replyToId&&sameIds(a.members,b.members)&&JSON.stringify(a.mentions??[])===JSON.stringify(b.mentions??[])&&JSON.stringify(a.attachment)===JSON.stringify(b.attachment)
}
export function readGroupAttachmentRecovery(uid:string,group:string,prune=true):GroupAttachmentRecovery|null{
 if(!uid||!group)return null
 try{
  const k=key(uid,group),raw=sessionStorage.getItem(k)
  if(!raw)return null
  if(raw.length<=60000){const r:unknown=JSON.parse(raw);if(valid(r,uid))return sanitized(r)}
  if(prune)sessionStorage.removeItem(k)
 }catch{try{if(prune)sessionStorage.removeItem(key(uid,group))}catch{/* optional */}}
 return null
}
export function retainGroupAttachmentRecoveries(uid:string,groups:ReadonlySet<string>){
 try{
  const prefix=ownerPrefix(uid)
  for(const item of Object.keys(sessionStorage))if(item.startsWith(prefix)){
   let group:string
   try{group=decodeURIComponent(item.slice(prefix.length))}catch{sessionStorage.removeItem(item);continue}
   if(!groups.has(group))sessionStorage.removeItem(item)
   else readGroupAttachmentRecovery(uid,group)
  }
 }catch{/* optional */}
}
export function clearAccountGroupAttachmentRecoveries(uid:string){retainGroupAttachmentRecoveries(uid,new Set())}
export function saveGroupAttachmentRecovery(uid:string,group:string,row:GroupAttachmentRecovery):boolean{
 if(!uid||!group||group.includes('/')||!valid(row,uid))return false
 try{
  const old=readGroupAttachmentRecovery(uid,group),next=sanitized(row)
  if(old&&!same(old,next))return false
  if(!old){
   const prefix=ownerPrefix(uid)
   for(const item of Object.keys(sessionStorage))if(item.startsWith(prefix)){
    try{readGroupAttachmentRecovery(uid,decodeURIComponent(item.slice(prefix.length)))}catch{sessionStorage.removeItem(item)}
   }
   if(Object.keys(sessionStorage).filter(k=>k.startsWith(prefix)).length>=40)return false
  }
  sessionStorage.setItem(key(uid,group),JSON.stringify(next));return true
 }catch{return false}
}
export function clearGroupAttachmentRecovery(uid:string,group:string,ticketId:string):boolean{
 try{const old=readGroupAttachmentRecovery(uid,group);if(old&&old.attachment.ticketId!==ticketId)return false;sessionStorage.removeItem(key(uid,group));return true}catch{return false}
}
export async function checkGroupAttachmentRecovery(db:Firestore,uid:string,group:string,row:GroupAttachmentRecovery):Promise<'confirmed'|'missing'|'changed'>{
 if(!uid||!group||group.includes('/')||!valid(row,uid))throw Error('Invalid group file recovery.')
 const parent=await getDocFromServer(doc(db,'groups',group))
 if(parent.metadata.fromCache||parent.metadata.hasPendingWrites)throw Error('The group could not be confirmed by the server.')
 const current=parent.data()?.memberIds
 if(!parent.exists()||!Array.isArray(current)||!current.includes(uid))throw Error('The group is no longer available.')
 const snap=await getDocFromServer(doc(db,'groups',group,'messages','att_'+row.attachment.ticketId))
 if(snap.metadata.fromCache||snap.metadata.hasPendingWrites)throw Error('The file message could not be confirmed by the server.')
 if(!snap.exists())return 'missing'
 const d=snap.data(),a=row.attachment,mentions=row.mentions??[],originalRecipients=row.members.filter(id=>id!==uid)
 // Membership changes after sending do not alter the original recipient set.
 // Never re-resolve selected mention spellings; compare committed UID bindings.
 const cleanMentions=d?.mentionBindings===undefined?!mentions.length:Array.isArray(d.mentionBindings)&&d.mentionBindings.length===mentions.length&&JSON.stringify(readMentionBindings(d.mentionBindings))===JSON.stringify(mentions)
 if(!d||d.senderId!==uid||timestampToMillis(d.createdAt)<=0||d.forwarded===true||d.deletedAt||d.text!==row.text||(d.replyToId||undefined)!==row.replyToId||!sameIds(d.recipientIds,originalRecipients)||!cleanMentions||d.attachment?.ticketId!==a.ticketId||d.attachment.name!==a.name||d.attachment.mime!==a.mime||d.attachment.size!==a.size)return 'changed'
 return 'confirmed'
}
