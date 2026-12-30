import {normalizeChatMessage} from './chat'
import {validRecoveredMessageId,validRecoveredReplyId} from './groupDraftRecovery'
export type DirectRecovery={messageId:string;text:string;at:number;parentSeen:boolean;replyToId?:string}
const PREFIX='chater:direct-recovery-v1:'
const MAX_AGE=7*24*60*60*1000
const MAX_RECORDS=40
const ownerPrefix=(uid:string)=>PREFIX+encodeURIComponent(uid)+':'
const key=(uid:string,peer:string)=>ownerPrefix(uid)+encodeURIComponent(peer)
function valid(row:unknown):row is DirectRecovery{
 if(!row||typeof row!=='object')return false
 const r=row as Partial<DirectRecovery>,now=Date.now()
 return validRecoveredMessageId(r.messageId)&&typeof r.text==='string'&&r.text.length>0&&r.text.length<=4000&&r.text===normalizeChatMessage(r.text)&&typeof r.parentSeen==='boolean'&&(r.replyToId===undefined||(r.parentSeen===true&&validRecoveredReplyId(r.replyToId)&&r.replyToId!==r.messageId))&&typeof r.at==='number'&&Number.isFinite(r.at)&&r.at<=now+60000&&now-r.at<=MAX_AGE
}
export function readDirectRecovery(uid:string,peer:string):DirectRecovery|null{
 if(!uid||!peer||uid===peer)return null
 try{
  const k=key(uid,peer),raw=sessionStorage.getItem(k)
  if(!raw)return null
  if(raw.length>25000){sessionStorage.removeItem(k);return null}
  let row:unknown
  try{row=JSON.parse(raw)}catch{sessionStorage.removeItem(k);return null}
  if(valid(row))return {messageId:row.messageId,text:row.text,at:row.at,parentSeen:row.parentSeen,...(row.replyToId?{replyToId:row.replyToId}:{})}
  sessionStorage.removeItem(k)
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
// Remove only the old account's local drafts and this tab's recovery records.
export function clearAccountDirectDrafts(uid:string){
 try{for(const k of Object.keys(sessionStorage))if(k.startsWith(ownerPrefix(uid)))sessionStorage.removeItem(k)}catch{/* optional */}
 try{for(const k of Object.keys(localStorage))if(k.startsWith('chater:draft:'+uid+':'))localStorage.removeItem(k)}catch{/* optional */}
}
