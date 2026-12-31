import {RESUME_PART,checkResumeAbort,fileDigest,resumeAttachment,resumeRequestTimeout,resumeTimeoutMessage,type ResumeSession,type ResumeTransport} from './resumableAttachment'
import { getAuth } from 'firebase/auth'
import { collection, doc, serverTimestamp, writeBatch } from 'firebase/firestore'
import { firebaseApp, firestoreDb } from './firebase'
import type { ChatAttachment } from './chat'
export const ATTACHMENT_LIMIT = 10*1024*1024
export const ATTACHMENT_EXTENSIONS='txt,pdf,doc,docx,odt,rtf,xls,xlsx,ods,csv,ppt,pptx,jpg,jpeg,png,gif,webp,mp3,wav,ogg,m4a,mp4,webm'.split(',')
export function supportedAttachmentName(name:string){return ATTACHMENT_EXTENSIONS.includes(name.split('.').pop()?.toLowerCase()||'')}
const API='https://chater-account-deletion.henrymeraldcompany.workers.dev'
async function tokenFor(uid?:string){
 const user=firebaseApp?getAuth(firebaseApp).currentUser:null
 if(!user||!user.emailVerified||(uid&&user.uid!==uid))throw new Error('Sign in to access private attachments.')
 return user.getIdToken()
}
export function fileSizeLabel(size:number){return size<1024?size+' B':size<1024*1024?(size/1024).toFixed(1)+' KB':(size/1024/1024).toFixed(1)+' MB'}
const resumeSessions=new WeakMap<File,ResumeSession>()
const activeResumes=new WeakSet<File>()
const resumableContext=(uid:string,scope:string,targetUid:string,conversationId:string)=>JSON.stringify([uid,scope,targetUid,conversationId])
async function createAttachmentTicket(file:File,uid:string,scope:'notes'|'direct'|'group',targetUid:string,conversationId:string):Promise<ChatAttachment>{
 const db=firestoreDb
 if(!db)throw new Error('Chater database is unavailable.')
 const ticket=doc(collection(db,'users',uid,'attachmentTickets'))
 const attachment={ticketId:ticket.id,name:file.name.length<=160?file.name:file.name.slice(0,150)+'.'+file.name.split('.').pop(),mime:/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i.test(file.type)&&file.type.length<=100?file.type:'application/octet-stream',size:file.size}
 const batch=writeBatch(db)
 batch.set(doc(db,'users',uid,'settings','uploadRate'),{lastAt:serverTimestamp(),ticketId:ticket.id})
 batch.set(ticket,{scope,targetUid,conversationId,name:attachment.name,mime:attachment.mime,size:attachment.size,createdAt:serverTimestamp()})
 await batch.commit()
 return attachment
}
function resumableTransport(uid:string):ResumeTransport{
 return async(operation,session,body,signal,onProgress)=>{
  checkResumeAbort(signal)
  const token=await tokenFor(uid)
  checkResumeAbort(signal)
  return new Promise((resolve,reject)=>{
   const xhr=new XMLHttpRequest()
   xhr.open(operation==='status'?'GET':'POST',API+'/attachment-resume-'+operation+'?ticket='+encodeURIComponent(session.attachment.ticketId))
   xhr.setRequestHeader('Authorization','Bearer '+token)
   xhr.setRequestHeader('X-Chater-File-Sha256',session.sha256)
   if(body)xhr.setRequestHeader('Content-Type','application/octet-stream')
   xhr.timeout=resumeRequestTimeout(operation,session.at)
   const abort=()=>xhr.abort();signal?.addEventListener('abort',abort,{once:true})
   xhr.upload.onprogress=e=>{if(e.lengthComputable&&body)onProgress?.(Math.min(body.size,e.loaded))}
   xhr.onload=()=>{try{const data=JSON.parse(xhr.responseText);if(xhr.status<200||xhr.status>=300||data.ok!==true)throw Error(data.error||'Private upload failed.');resolve(data)}catch(error){reject(error)}}
   xhr.onerror=()=>reject(Error('The upload could not connect. Retry the selected file.'))
   xhr.ontimeout=()=>reject(Error(resumeTimeoutMessage(operation,session.at)))
   xhr.onabort=()=>reject(new DOMException('Upload cancelled','AbortError'))
   xhr.onloadend=()=>signal?.removeEventListener('abort',abort)
   if(signal?.aborted){signal.removeEventListener('abort',abort);reject(new DOMException('Upload cancelled','AbortError'));return}
   xhr.send(body)
  })
 }
}
export async function uploadPrivateAttachment(file:File,uid:string,scope:'notes'|'direct'|'group',targetUid:string,conversationId:string,signal?:AbortSignal,onProgress?:(percent:number)=>void):Promise<ChatAttachment>{
 if(!firestoreDb)throw new Error('Chater database is unavailable.')
 if(!supportedAttachmentName(file.name))throw new Error('Choose a supported photo, audio, video, text or office document format.')
 if(file.size<=0 || file.size>ATTACHMENT_LIMIT)throw new Error('Choose a file between 1 byte and 10 MB.')
 checkResumeAbort(signal)
 const token=await tokenFor(uid)
 checkResumeAbort(signal)
 if(file.size>RESUME_PART&&globalThis.crypto?.subtle){
  if(activeResumes.has(file))throw Error('This selected file is already uploading.')
  activeResumes.add(file)
  try{
   const context=resumableContext(uid,scope,targetUid,conversationId)
   let session=resumeSessions.get(file)
   if(!session||session.context!==context){
    const sha256=await fileDigest(file);checkResumeAbort(signal)
    await tokenFor(uid);checkResumeAbort(signal)
    const at=Date.now() // conservative: never extend the server ticket lifetime by its commit delay
    const attachment=await createAttachmentTicket(file,uid,scope,targetUid,conversationId)
    session={attachment,sha256,at,context};resumeSessions.set(file,session)
   }
   const result=await resumeAttachment(file,session,resumableTransport(uid),signal,onProgress)
   resumeSessions.delete(file)
   return result
  }finally{activeResumes.delete(file)}
 }
 const attachment=await createAttachmentTicket(file,uid,scope,targetUid,conversationId)
 checkResumeAbort(signal)
 // XHR exposes real progress for this bounded, authenticated transfer.
 const result=await new Promise<ChatAttachment>((resolve,reject)=>{
  const xhr=new XMLHttpRequest()
  xhr.open('POST',API+'/attachment-upload?ticket='+encodeURIComponent(attachment.ticketId))
  xhr.setRequestHeader('Authorization','Bearer '+token)
  xhr.setRequestHeader('Content-Type','application/octet-stream')
  xhr.timeout=120000
  const abort=()=>xhr.abort();signal?.addEventListener('abort',abort,{once:true})
  xhr.upload.onprogress=event=>{if(event.lengthComputable)onProgress?.(Math.min(99,Math.floor(event.loaded/event.total*100)))}
  xhr.onload=()=>{try{const data=JSON.parse(xhr.responseText);if(xhr.status<200||xhr.status>=300||!data.ok)throw new Error(data.error||'Private upload failed.');onProgress?.(100);resolve(data.attachment)}catch(error){reject(error)}}
  xhr.onerror=()=>reject(new Error('The upload could not connect. Try again.'))
  xhr.ontimeout=()=>reject(new Error('The upload timed out. Try again.'))
  xhr.onabort=()=>reject(new DOMException('Upload cancelled','AbortError'))
  xhr.onloadend=()=>signal?.removeEventListener('abort',abort)
  xhr.send(file)
 })
 return result
}
export async function fetchPrivateAttachment(scope:'notes'|'direct'|'group',id:string,message?:string,signal?:AbortSignal,expectedUid?:string):Promise<Blob>{
 const token=await tokenFor(expectedUid)
 const params=new URLSearchParams({scope,id,...(message?{message}:{})})
 const response=await fetch(API+'/attachment-download?'+params,{headers:{Authorization:'Bearer '+token},cache:'no-store',signal})
 if(!response.ok)throw new Error('The attachment is unavailable or you do not have access.')
 return response.blob()
}
export async function deletePrivateNoteAttachment(noteId:string){
 const token=await tokenFor()
 const response=await fetch(API+'/attachment-delete-note?'+new URLSearchParams({scope:'notes',id:noteId}),{method:'POST',headers:{Authorization:'Bearer '+token}})
 if(!response.ok)throw new Error('The private file could not be deleted.')
}
