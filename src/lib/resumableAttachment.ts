import type {ChatAttachment} from './chat'
export const RESUME_PART=5*1024*1024
export const RESUME_WINDOW_MS=14*60_000
export const RESUME_BODY_TIMEOUT_MS=180_000
const RESUME_STATUS_TIMEOUT_MS=120_000
export const RESUME_EXPIRED='The resumable upload expired. Remove and select the file again.'
/** Keep every request inside the original conservative client-side ticket window. */
export function resumeRequestTimeout(operation:ResumeOperation,startedAt:number,now=Date.now()){
 const remaining=RESUME_WINDOW_MS-(now-startedAt)
 if(remaining<=0)throw Error(RESUME_EXPIRED)
 return Math.min(remaining,operation==='status'?RESUME_STATUS_TIMEOUT_MS:RESUME_BODY_TIMEOUT_MS)
}
export function resumeTimeoutMessage(operation:ResumeOperation,startedAt:number,now=Date.now()){
 if(now-startedAt>=RESUME_WINDOW_MS)return RESUME_EXPIRED
 const detail=operation==='status'?'Upload status check timed out.':operation==='first'?'The first upload part timed out.':'The final upload part timed out.'
 return detail+' Try a steadier connection, then retry the selected file before 14 minutes from the original upload start. Chater checks which bytes were confirmed before sending again.'
}
export type ResumeStage='empty'|'half'|'complete'
export type ResumeReply={ok:true;stage:ResumeStage;attachment?:ChatAttachment}
export type ResumeSession={attachment:ChatAttachment;sha256:string;at:number;context:string}
export type ResumeOperation='status'|'first'|'finish'
export type ResumeTransport=(operation:ResumeOperation,session:ResumeSession,body:Blob|undefined,signal?:AbortSignal,onProgress?:(bytes:number)=>void)=>Promise<ResumeReply>
export const checkResumeAbort=(signal?:AbortSignal)=>{if(signal?.aborted)throw new DOMException('Upload cancelled','AbortError')}
export async function fileDigest(file:Blob){
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('')
}
function matchingAttachment(a:ChatAttachment|undefined,b:ChatAttachment){
 return !!a&&a.ticketId===b.ticketId&&a.name===b.name&&a.mime===b.mime&&a.size===b.size
}
/** Re-check R2 state at every explicit retry; a lost response is not proof
 * that a confirmed part must be sent again. Never commit the message here. */
export async function resumeAttachment(file:File,session:ResumeSession,transport:ResumeTransport,signal?:AbortSignal,onProgress?:(percent:number)=>void):Promise<ChatAttachment>{
 if(file.size!==session.attachment.size||file.size<=RESUME_PART||file.size>2*RESUME_PART)throw Error('Selected file does not match the resumable upload.')
 const guard=()=>{checkResumeAbort(signal);if(Date.now()-session.at>=RESUME_WINDOW_MS)throw Error(RESUME_EXPIRED)}
 const percent=(bytes:number)=>Math.min(99,Math.floor(bytes/file.size*100))
 const complete=(reply:ResumeReply)=>{if(reply.stage!=='complete'||!matchingAttachment(reply.attachment,session.attachment))throw Error('The completed file could not be verified.');onProgress?.(100);return session.attachment}
 guard()
 const initial=await transport('status',session,undefined,signal);guard()
 if(initial.stage==='complete')return complete(initial)
 if(initial.stage!=='half'&&initial.stage!=='empty')throw Error('Invalid upload status.')
 if(initial.stage==='empty'){
  const reply=await transport('first',session,file.slice(0,RESUME_PART),signal,n=>onProgress?.(percent(n)));guard()
  if(reply.stage==='complete')return complete(reply)
  if(reply.stage!=='half')throw Error('The first upload part could not be verified.')
 }
 onProgress?.(percent(RESUME_PART))
 guard()
 const reply=await transport('finish',session,file.slice(RESUME_PART),signal,n=>onProgress?.(percent(RESUME_PART+n)))
 guard()
 return complete(reply)
}
