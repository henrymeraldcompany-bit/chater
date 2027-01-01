import {normalizeChatMessage} from './chat'
import {validRecoveredMessageId,validRecoveredReplyId} from './groupDraftRecovery'
export type DirectRecovery={messageId:string;text:string;at:number;parentSeen:boolean;replyToId?:string}
const PREFIX='chater:direct-recovery-v1:'
const CAPTION_PREFIX='chater:direct-caption-v1:'
const captionOwner=(uid:string)=>CAPTION_PREFIX+encodeURIComponent(uid)+':'
const captionKey=(uid:string,peer:string)=>captionOwner(uid)+encodeURIComponent(peer)
export type DirectCaption={text:string;at:number}
const MAX_AGE=7*24*60*60*1000
const MAX_RECORDS=40
const ownerPrefix=(uid:string)=>PREFIX+encodeURIComponent(uid)+':'
const key=(uid:string,peer:string)=>ownerPrefix(uid)+encodeURIComponent(peer)
function valid(row:unknown):row is DirectRecovery{
 if(!row||typeof row!=='object')return false
 const r=row as Partial<DirectRecovery>,now=Date.now()
 return validRecoveredMessageId(r.messageId)&&typeof r.text==='string'&&r.text.length>0&&r.text.length<=4000&&r.text===normalizeChatMessage(r.text)&&typeof r.parentSeen==='boolean'&&(r.replyToId===undefined||(r.parentSeen===true&&validRecoveredReplyId(r.replyToId)&&r.replyToId!==r.messageId))&&typeof r.at==='number'&&Number.isFinite(r.at)&&r.at<=now+60000&&now-r.at<=MAX_AGE
}
export function readDirectRecovery(uid:string,peer:string,prune=true):DirectRecovery|null{
 if(!uid||!peer||uid===peer)return null
 try{
  const k=key(uid,peer),raw=sessionStorage.getItem(k)
  if(!raw)return null
  if(raw.length>25000){if(prune)sessionStorage.removeItem(k);return null}
  let row:unknown
  try{row=JSON.parse(raw)}catch{if(prune)sessionStorage.removeItem(k);return null}
  if(valid(row))return {messageId:row.messageId,text:row.text,at:row.at,parentSeen:row.parentSeen,...(row.replyToId?{replyToId:row.replyToId}:{})}
  if(prune)sessionStorage.removeItem(k)
 }catch{/* optional tab storage */}
 return null
}
export function saveDirectRecovery(uid:string,peer:string,row:DirectRecovery):boolean{
 if(!uid||!peer||uid===peer||!valid(row))return false
 try{
  const k=key(uid,peer),prefix=ownerPrefix(uid)
  const old=readDirectRecovery(uid,peer)
  // Don't replace an unresolved identity or downgrade a previously observed parent.
  if(old&&(old.messageId!==row.messageId||old.text!==row.text||old.replyToId!==row.replyToId||old.parentSeen&&!row.parentSeen))return false
  if(!old){
   for(const item of Object.keys(sessionStorage))if(item.startsWith(prefix)){
    try{readDirectRecovery(uid,decodeURIComponent(item.slice(prefix.length)))}catch{sessionStorage.removeItem(item)}
   }
   if(Object.keys(sessionStorage).filter(x=>x.startsWith(prefix)).length>=MAX_RECORDS)return false
  }
  sessionStorage.setItem(k,JSON.stringify(row));return true
 }catch{return false}
}
export function clearDirectRecovery(uid:string,peer:string,messageId?:string):boolean{
 try{
  if(messageId){const old=readDirectRecovery(uid,peer);if(old&&old.messageId!==messageId)return false}
  sessionStorage.removeItem(key(uid,peer));return true
 }catch{return false}
}
// An unsent attachment caption is a different intent from a text message.
export function readDirectCaption(uid:string,peer:string,prune=true):DirectCaption|null{
 if(!uid||!peer||uid===peer)return null
 try{
  const k=captionKey(uid,peer),raw=sessionStorage.getItem(k)
  if(!raw)return null
  let row;try{row=raw.length<=25000?JSON.parse(raw):null}catch{row=null}
  const now=Date.now()
  if(row&&typeof row.text==='string'&&row.text.length<=4000&&row.text.trim()&&typeof row.at==='number'&&Number.isFinite(row.at)&&row.at<=now+60000&&now-row.at<=MAX_AGE)return {text:row.text,at:row.at}
  if(prune)sessionStorage.removeItem(k)
 }catch{/* No recovery from malformed or inaccessible storage. */}
 return null
}
export function saveDirectCaption(uid:string,peer:string,text:string):boolean{
 if(!uid||!peer||uid===peer||text.length>4000)return false
 if(!text.trim())return clearDirectCaption(uid,peer)
 try{
  const k=captionKey(uid,peer),prefix=captionOwner(uid)
  if(!readDirectCaption(uid,peer)){
   for(const item of Object.keys(sessionStorage))if(item.startsWith(prefix)){
    try{readDirectCaption(uid,decodeURIComponent(item.slice(prefix.length)))}catch{/* optional */}
   }
   if(Object.keys(sessionStorage).filter(x=>x.startsWith(prefix)).length>=MAX_RECORDS)return false
  }
  sessionStorage.setItem(k,JSON.stringify({text,at:Date.now()}));return true
 }catch{return false}
}
export function clearDirectCaption(uid:string,peer:string):boolean{
 try{sessionStorage.removeItem(captionKey(uid,peer));return true}catch{return false}
}
export function clearAccountDirectCaptions(uid:string){
 try{for(const k of Object.keys(sessionStorage))if(k.startsWith(captionOwner(uid)))sessionStorage.removeItem(k)}catch{/* optional */}
}
// Remove only the old account's local drafts and this tab's recovery records.
export function clearAccountDirectDrafts(uid:string){
 try{for(const k of Object.keys(sessionStorage))if(k.startsWith(ownerPrefix(uid))||k.startsWith(captionOwner(uid)))sessionStorage.removeItem(k)}catch{/* optional */}
 try{for(const k of Object.keys(localStorage))if(k.startsWith('chater:draft:'+uid+':'))localStorage.removeItem(k)}catch{/* optional */}
}
