import {createConversationId} from './chat'
import {readDirectCaption,readDirectRecovery} from './directDraftRecovery'
import {readDirectAttachmentRecovery} from './directAttachmentRecovery'
import {readGroupDraft} from './groupDraftRecovery'
import {readGroupAttachmentRecovery} from './groupAttachmentRecovery'
import {readSavedNoteRecovery} from './savedNoteRecovery'

export type DraftScope='direct'|'group'|'saved'
export type DraftStatus='draft'|'caption'|'text-check'|'file-check'|'saved-check'
export type DraftTarget={scope:DraftScope;id:string;name:string}
export type DraftEntry=DraftTarget&{status:DraftStatus;at:number}
const MAX_VISIBLE=100
export type DraftReview={entries:DraftEntry[];limited:boolean;unavailable:boolean}
const validId=(id:string)=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(id)
// Only use caller-supplied current verified targets. No local IDs, draft text,
// ticket IDs, filenames or member snapshots are exposed or used for navigation.
function statusFor(uid:string,target:DraftTarget):{status:DraftStatus;at:number}|null{
 if(target.scope==='direct'){
  if(target.id===uid)return null
  const file=readDirectAttachmentRecovery(uid,target.id,false)
  if(file)return {status:'file-check',at:file.at}
  const pending=readDirectRecovery(uid,target.id,false)
  if(pending)return {status:'text-check',at:pending.at}
  const caption=readDirectCaption(uid,target.id,false)
  if(caption)return {status:'caption',at:caption.at}
  const draft=localStorage.getItem('chater:draft:'+uid+':'+createConversationId(uid,target.id))
  return draft&&draft.length<=4000&&draft.trim()?{status:'draft',at:0}:null
 }
 if(target.scope==='group'){
  const file=readGroupAttachmentRecovery(uid,target.id,false)
  if(file)return {status:'file-check',at:file.at}
  const draft=readGroupDraft(uid,target.id,false)
  if(!draft)return null
  return {status:draft.kind==='pending'?'text-check':draft.attachmentRequired?'caption':'draft',at:draft.at}
 }
 if(target.scope==='saved'&&target.id===uid){
  const saved=readSavedNoteRecovery(uid,false)
  if(!saved)return null
  return {status:saved.kind==='pending'?'saved-check':saved.attachmentRequired?'caption':'draft',at:saved.at}
 }
 return null
}
export function reviewUnfinishedChats(uid:string,targets:readonly DraftTarget[]):DraftReview{
 const result:DraftReview={entries:[],limited:false,unavailable:false}
 if(!validId(uid))return result
 try{
  // A storage-denied browser should not report a confirmed empty result.
  // Enumerate keys only: no values belonging to other accounts are read.
  const sessionKeys=new Set(Object.keys(sessionStorage))
  const localKeys=new Set(Object.keys(localStorage))
  const owner=encodeURIComponent(uid),seen=new Set<string>()
  for(const target of targets){
   if(!validId(target.id)||!['direct','group','saved'].includes(target.scope))continue
   const identity=target.scope+':'+target.id
   if(seen.has(identity))continue;seen.add(identity)
   const id=encodeURIComponent(target.id)
   const scopedSession=target.scope==='direct'&&target.id!==uid?
    ['chater:direct-file-recovery-v1:','chater:direct-recovery-v1:','chater:direct-caption-v1:'].map(prefix=>prefix+owner+':'+id):
    target.scope==='group'?['chater:group-file-recovery-v1:','chater:group-draft-v1:'].map(prefix=>prefix+owner+':'+id):
    target.scope==='saved'&&target.id===uid?['chater:saved-note-recovery-v1:'+owner]:[]
   const scopedLocal=target.scope==='direct'&&target.id!==uid?'chater:draft:'+uid+':'+createConversationId(uid,target.id):''
   const keys=scopedSession.filter(k=>sessionKeys.has(k))
   if(!keys.length&&(!scopedLocal||!localKeys.has(scopedLocal)))continue
   // Detect denied reads before the existing tolerant recovery helpers.
   for(const k of keys)sessionStorage.getItem(k)
   if(scopedLocal&&localKeys.has(scopedLocal))localStorage.getItem(scopedLocal)
   const status=statusFor(uid,target)
   if(status)result.entries.push({...target,...status})
  }
 }catch{result.unavailable=true}
 result.entries.sort((a,b)=>b.at-a.at||a.name.localeCompare(b.name))
 result.limited=result.entries.length>MAX_VISIBLE
 result.entries=result.entries.slice(0,MAX_VISIBLE)
 return result
}

// An individual, explicitly selected unsent draft only. Read exact scoped
// slots before confirmation and again immediately before removal. A raw
// interrupted-send slot (even malformed/expired) prevents disposal here.
type DraftDiscardResult='discarded'|'changed'|'unavailable'
export type DraftDiscard={confirm:()=>DraftDiscardResult}
export function prepareDraftDiscard(uid:string,target:DraftTarget,expected:DraftStatus):DraftDiscard|null{
 if(!validId(uid)||!validId(target.id)||!['draft','caption'].includes(expected))return null
 try{
  const scope=target.scope,id=encodeURIComponent(target.id),owner=encodeURIComponent(uid)
  const s=(key:string)=>({storage:sessionStorage,key})
  const l=(key:string)=>({storage:localStorage,key})
  let slots:{storage:Storage;key:string}[],selected:number
  if(scope==='direct'&&target.id!==uid){
   slots=[s('chater:direct-file-recovery-v1:'+owner+':'+id),s('chater:direct-recovery-v1:'+owner+':'+id),s('chater:direct-caption-v1:'+owner+':'+id),l('chater:draft:'+uid+':'+createConversationId(uid,target.id))]
   selected=expected==='caption'?2:3
  }else if(scope==='group'){
   slots=[s('chater:group-file-recovery-v1:'+owner+':'+id),s('chater:group-draft-v1:'+owner+':'+id)]
   selected=1
  }else if(scope==='saved'&&target.id===uid){
   slots=[s('chater:saved-note-recovery-v1:'+owner)]
   selected=0
  }else return null
  const snapshot=slots.map(({storage,key})=>storage.getItem(key))
  // Never delete more than one record, or uncover a hidden older plain
  // draft behind a caption. Reopen ambiguous records in the original chat.
  if(!snapshot[selected]||snapshot.some((raw,i)=>i!==selected&&raw!==null)||statusFor(uid,target)?.status!==expected)return null
  const matches=()=>slots.every(({storage,key},i)=>storage.getItem(key)===snapshot[i])
  if(!matches())return null
  let used=false
  return {confirm:()=>{
   if(used)return 'changed'
   used=true
   try{
    if(!matches()||statusFor(uid,target)?.status!==expected||!matches())return 'changed'
    const {storage,key}=slots[selected]
    storage.removeItem(key)
    return storage.getItem(key)===null?'discarded':'changed'
   }catch{return 'unavailable'}
  }}
 }catch{return null}
}
