import {doc,getDocFromServer,runTransaction,serverTimestamp,type Firestore} from 'firebase/firestore'
import {normalizeChatMessage,timestampToMillis,type ChatAttachment} from './chat'

export type SavedNoteRecovery=
 | {kind:'draft';text:string;at:number;attachmentRequired?:true}
 | {kind:'pending';id:string;text:string;at:number;attachment?:ChatAttachment}

const PREFIX='chater:saved-note-recovery-v1:'
const MAX_AGE=7*24*60*60*1000
const key=(uid:string)=>PREFIX+encodeURIComponent(uid)
function validAttachment(a:unknown,id:string):a is ChatAttachment{
 if(!a||typeof a!=='object')return false
 const x=a as Partial<ChatAttachment>
 return x.ticketId===id&&typeof x.name==='string'&&x.name.length>0&&x.name.length<=160&&typeof x.mime==='string'&&x.mime.length<=100&&/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i.test(x.mime)&&typeof x.size==='number'&&Number.isInteger(x.size)&&x.size>0&&x.size<=10*1024*1024
}
function valid(r:unknown):r is SavedNoteRecovery{
 if(!r||typeof r!=='object')return false
 const row=r as Partial<SavedNoteRecovery>,now=Date.now()
 if(typeof row.text!=='string'||row.text.length>4000||typeof row.at!=='number'||!Number.isFinite(row.at)||row.at>now+60000||now-row.at>MAX_AGE)return false
 if(row.kind==='draft')return !!row.text.trim()&&(row.attachmentRequired===undefined||row.attachmentRequired===true)
 if(row.kind!=='pending'||typeof row.id!=='string'||!/^[A-Za-z0-9_-]{1,160}$/.test(row.id)||row.text!==normalizeChatMessage(row.text))return false
 return row.attachment===undefined?!!row.text&&/^[A-Za-z0-9]{20}$/.test(row.id):validAttachment(row.attachment,row.id)
}
export function readSavedNoteRecovery(uid:string,prune=true):SavedNoteRecovery|null{
 if(!uid)return null
 try{
  const k=key(uid),raw=sessionStorage.getItem(k)
  if(!raw)return null
  if(raw.length>30000){if(prune)sessionStorage.removeItem(k);return null}
  const r:unknown=JSON.parse(raw)
  if(valid(r)){
   if(r.kind==='draft')return {kind:'draft',text:r.text,at:r.at,...(r.attachmentRequired?{attachmentRequired:true}:{})}
   const a=r.attachment
   return {kind:'pending',id:r.id,text:r.text,at:r.at,...(a?{attachment:{ticketId:a.ticketId,name:a.name,mime:a.mime,size:a.size}}:{})}
  }
  if(prune)sessionStorage.removeItem(k)
 }catch{try{if(prune)sessionStorage.removeItem(key(uid))}catch{/* storage unavailable */}}
 return null
}
function samePending(a:Extract<SavedNoteRecovery,{kind:'pending'}>,b:Extract<SavedNoteRecovery,{kind:'pending'}>){
 return a.id===b.id&&a.text===b.text&&JSON.stringify(a.attachment??null)===JSON.stringify(b.attachment??null)
}
export function storeSavedNoteRecovery(uid:string,row:SavedNoteRecovery):boolean{
 if(!uid||!valid(row))return false
 try{
  const old=readSavedNoteRecovery(uid)
  if(old?.kind==='pending'&&(row.kind!=='pending'||!samePending(old,row)))return false
  sessionStorage.setItem(key(uid),JSON.stringify(row));return true
 }catch{return false}
}
export function clearSavedNoteRecovery(uid:string,id?:string):boolean{
 try{
  const row=readSavedNoteRecovery(uid)
  if(id&&(row?.kind!=='pending'||row.id!==id))return false
  sessionStorage.removeItem(key(uid));return true
 }catch{return false}
}
export function clearSavedNoteDraft(uid:string){
 const row=readSavedNoteRecovery(uid)
 if(row?.kind==='draft')clearSavedNoteRecovery(uid)
}
// Only a fresh explicit save uses a transaction; never call it for an
// ambiguous recovered ID. Transactions fail offline instead of queueing.
// The existing rules deny updates; recovery verification is read-only.
export async function createSavedTextNote(db:Firestore,uid:string,row:Extract<SavedNoteRecovery,{kind:'pending'}>,signal?:AbortSignal){
 if(!valid(row)||row.attachment)throw Error('Invalid saved text note.')
 const ref=doc(db,'users',uid,'notes',row.id)
 const check=()=>{if(signal?.aborted)throw new DOMException('Saving cancelled','AbortError')}
 await runTransaction(db,async tx=>{check();const snap=await tx.get(ref);check();if(snap.exists())throw Error('This note identity already exists. Check the saved note.');tx.set(ref,{text:row.text,createdAt:serverTimestamp()})},{maxAttempts:1})
}
export type SavedNoteCheck='confirmed'|'missing'|'mismatch'
export async function checkSavedNote(db:Firestore,uid:string,row:Extract<SavedNoteRecovery,{kind:'pending'}>):Promise<SavedNoteCheck>{
 if(!uid||!valid(row))throw Error('Invalid saved note recovery.')
 const snap=await getDocFromServer(doc(db,'users',uid,'notes',row.id))
 if(snap.metadata.fromCache||snap.metadata.hasPendingWrites)throw Error('The saved note could not be confirmed by the server.')
 if(!snap.exists())return 'missing'
 const d=snap.data()
 if(!d||d.text!==row.text||timestampToMillis(d.createdAt)<=0)return 'mismatch'
 if(!row.attachment)return 'attachment' in d?'mismatch':'confirmed'
 if(!validAttachment(d.attachment,row.id))return 'mismatch'
 const a=d.attachment,b=row.attachment
 return a.ticketId===b.ticketId&&a.name===b.name&&a.mime===b.mime&&a.size===b.size?'confirmed':'mismatch'
}
