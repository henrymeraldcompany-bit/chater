// Only short-lived selection metadata, never file bytes or credentials.
// sessionStorage keeps this recoverable on a reload in the same browser tab.
import {RESUME_PART,RESUME_WINDOW_MS,type ResumeSession} from './resumableAttachment'
import {createConversationId,type ChatAttachment} from './chat'
export type ResumeContext={uid:string;scope:'notes'|'direct'|'group';targetUid:string;conversationId:string}
const PREFIX='chater:upload-resume-v1:'
const MAX_RECORDS=20
const validId=(x:unknown):x is string=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(x)
function validContext(c:ResumeContext){
 return validId(c.uid)&&validId(c.targetUid)&&(c.scope==='notes'?c.uid===c.targetUid&&c.conversationId==='':c.scope==='group'?c.targetUid===c.conversationId:c.scope==='direct'&&c.uid!==c.targetUid&&createConversationId(c.uid,c.targetUid)===c.conversationId)
}
export const resumeContextKey=(c:ResumeContext)=>JSON.stringify([c.uid,c.scope,c.targetUid,c.conversationId])
const prefix=(uid:string)=>PREFIX+uid+':'
const key=(c:ResumeContext)=>prefix(c.uid)+encodeURIComponent(resumeContextKey(c))
export function selectionMetadata(file:File):Omit<ChatAttachment,'ticketId'>{
 return {name:file.name.length<=160?file.name:file.name.slice(0,150)+'.'+file.name.split('.').pop(),mime:/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i.test(file.type)&&file.type.length<=100?file.type:'application/octet-stream',size:file.size}
}
export function sameResumeFile(file:File,record:ResumeSession){
 const m=selectionMetadata(file),a=record.attachment
 return m.name===a.name&&m.mime===a.mime&&m.size===a.size
}
function parse(raw:string|null,c?:ResumeContext):ResumeSession|null{
 if(!raw||raw.length>2500)return null
 try{
  const r=JSON.parse(raw),a=r?.attachment
  if(!r||!a||typeof r.context!=='string'||(c&&r.context!==resumeContextKey(c))||!Number.isFinite(r.at)||r.at>Date.now()||Date.now()-r.at>=RESUME_WINDOW_MS||
   !validId(a.ticketId)||typeof a.name!=='string'||!a.name||a.name.length>160||typeof a.mime!=='string'||a.mime.length>100||! /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i.test(a.mime)||
   !Number.isInteger(a.size)||a.size<=RESUME_PART||a.size>2*RESUME_PART||typeof r.sha256!=='string'||! /^[a-f0-9]{64}$/.test(r.sha256))return null
  return {attachment:{ticketId:a.ticketId,name:a.name,mime:a.mime,size:a.size},sha256:r.sha256,at:r.at,context:r.context}
 }catch{return null}
}
export function readTabUploadResume(c:ResumeContext):ResumeSession|null{
 if(!validContext(c))return null
 try{return parse(sessionStorage.getItem(key(c)),c)}catch{return null}
}
export function rememberTabUploadResume(c:ResumeContext,r:ResumeSession):boolean{
 if(!validContext(c))return false
 try{
  const raw=JSON.stringify(r),checked=parse(raw,c)
  if(!checked)return false
  // Prune only this account's own expired/invalid records; bound storage.
  const keys=Array.from({length:sessionStorage.length},(_,i)=>sessionStorage.key(i)).filter((k):k is string=>!!k&&k.startsWith(prefix(c.uid)))
  for(const k of keys)if(!parse(sessionStorage.getItem(k)))sessionStorage.removeItem(k)
  const live=keys.filter(k=>sessionStorage.getItem(k)!==null)
  if(live.length>=MAX_RECORDS&&!live.includes(key(c)))return false
  const value=JSON.stringify(checked)
  sessionStorage.setItem(key(c),value)
  return sessionStorage.getItem(key(c))===value
 }catch{return false}
}
export function clearTabUploadResume(c:ResumeContext,ticket:string){
 if(!validContext(c))return
 try{
  const current=readTabUploadResume(c)
  if(current?.attachment.ticketId===ticket)sessionStorage.removeItem(key(c))
 }catch{/* optional storage */}
}
export function clearAccountTabUploadResumes(uid:string){
 if(!validId(uid))return
 try{
  for(let i=sessionStorage.length-1;i>=0;i--){const k=sessionStorage.key(i);if(k?.startsWith(prefix(uid)))sessionStorage.removeItem(k)}
 }catch{/* optional storage */}
}
