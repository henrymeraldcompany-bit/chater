// Same-tab storage only; no background send or account synchronization.
// Persist exact text, selected mention identities and outgoing ID before send.
import {readMentionBindings,remainingMentionBindings,type MentionBinding} from "./groupMentions"
export type GroupDraftRecovery =
 | {kind:'draft';text:string;at:number;mentions?:MentionBinding[];attachmentRequired?:true}
 | {kind:'pending';text:string;at:number;messageId:string;members:string[];replyToId?:string;mentions?:MentionBinding[]}
const PREFIX='chater:group-draft-v1:'
const MAX_AGE=7*24*60*60*1000
const MAX_RECORDS=40
const ownerPrefix=(uid:string)=>PREFIX+encodeURIComponent(uid)+':'
const key=(uid:string,group:string)=>ownerPrefix(uid)+encodeURIComponent(group)
export const validRecoveredMessageId=(value:unknown):value is string=>typeof value==='string'&&/^[A-Za-z0-9]{20}$/.test(value)
export const validRecoveredReplyId=(value:unknown):value is string=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,200}$/.test(value)
function valid(row:unknown,uid:string,now:number):row is GroupDraftRecovery{
 if(!row||typeof row!=='object')return false
 const r=row as Partial<GroupDraftRecovery>
 if(typeof r.text!=='string'||!r.text.trim()||r.text.length>4000||typeof r.at!=='number'||!Number.isFinite(r.at)||r.at>now+60000||now-r.at>MAX_AGE)return false
 const mentions=readMentionBindings(r.mentions)
 if(r.mentions!==undefined&&(!Array.isArray(r.mentions)||mentions.length!==r.mentions.length||remainingMentionBindings(r.text,mentions).length!==mentions.length||mentions.some(b=>b.uid===uid)))return false
 if(r.kind==='draft')return r.attachmentRequired===undefined||r.attachmentRequired===true
 if(r.kind!=='pending'||!validRecoveredMessageId(r.messageId)||(r.replyToId!==undefined&&(!validRecoveredReplyId(r.replyToId)||r.replyToId===r.messageId))||!Array.isArray(r.members)||r.members.length<1||r.members.length>256)return false
 return r.members.every(id=>typeof id==='string'&&id.length>0&&id.length<=128&&!id.includes('/'))&&new Set(r.members).size===r.members.length&&r.members.includes(uid)&&mentions.every(b=>r.members!.includes(b.uid))
}
export function readGroupDraft(uid:string,group:string,prune=true):GroupDraftRecovery|null{
 if(!uid||!group)return null
 try{
  const k=key(uid,group),raw=sessionStorage.getItem(k)
  if(!raw)return null
  if(raw.length>45000){if(prune)sessionStorage.removeItem(k);return null}
  let row:unknown
  try{row=JSON.parse(raw)}catch{if(prune)sessionStorage.removeItem(k);return null}
  if(valid(row,uid,Date.now()))return row
  if(prune)sessionStorage.removeItem(k)
 }catch{/* optional local recovery */}
 return null
}
export function clearGroupDraft(uid:string,group:string):boolean{
 try{sessionStorage.removeItem(key(uid,group));return true}catch{return false}
}
export function saveGroupDraft(uid:string,group:string,row:GroupDraftRecovery):boolean{
 if(!uid||!group||!valid(row,uid,Date.now()))return false
 try{
  const k=key(uid,group)
  const old=readGroupDraft(uid,group)
  if(old?.kind==='pending'&&(row.kind!=='pending'||old.messageId!==row.messageId||old.text!==row.text||old.replyToId!==row.replyToId||JSON.stringify(old.mentions??[])!==JSON.stringify(row.mentions??[])||old.members.length!==row.members.length||!old.members.every(id=>row.members.includes(id))))return false
  if(!sessionStorage.getItem(k)&&Object.keys(sessionStorage).filter(x=>x.startsWith(ownerPrefix(uid))).length>=MAX_RECORDS)return false
  sessionStorage.setItem(k,JSON.stringify(row));return true
 }catch{return false}
}
// Only call with a server-confirmed complete group membership list.
export function retainGroupDrafts(uid:string,groups:ReadonlySet<string>){
 try{
  const prefix=ownerPrefix(uid)
  for(const k of Object.keys(sessionStorage))if(k.startsWith(prefix)){
   let group:string
   try{group=decodeURIComponent(k.slice(prefix.length))}catch{sessionStorage.removeItem(k);continue}
   if(!groups.has(group))sessionStorage.removeItem(k)
   else readGroupDraft(uid,group) // prune expired or invalid entries
  }
 }catch{/* storage unavailable */}
}
export function clearAccountGroupDrafts(uid:string){retainGroupDrafts(uid,new Set())}
