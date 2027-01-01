import {doc,getDocFromServer,type Firestore} from 'firebase/firestore'
import {getAuth} from 'firebase/auth'
import {firebaseApp} from './firebase'
import {fetchPrivateAttachment} from './attachments'
import {createConversationId,timestampToMillis,type ChatAttachment} from './chat'
import {hiddenStateKey} from './hiddenMessageSync'
import {readChatClearBefore} from './chatClearState'
import {fetchChatExportPrivacy} from './recentChatExport'
import {fetchGroupExportPrivacy} from './recentGroupExport'
import {encryptMediaArchive,validateMediaArchiveSelection,wipeArchivedFiles,type ArchivedFile} from './mediaArchive'

export type MediaArchiveTarget={id:string;senderId:string;attachment:ChatAttachment}
export type MediaArchiveContext={db:Firestore;uid:string;scope:'direct'|'group'|'notes';id:string;peer?:string}
const validId=(id:string)=>/^[A-Za-z0-9_-]{1,160}$/.test(id)
export function sameArchiveTarget(a:MediaArchiveTarget,b:MediaArchiveTarget){
 return a.id===b.id&&a.senderId===b.senderId&&a.attachment.ticketId===b.attachment.ticketId&&a.attachment.name===b.attachment.name&&a.attachment.mime===b.attachment.mime&&a.attachment.size===b.attachment.size
}
function devicePrivacy(context:MediaArchiveContext){
 if(context.scope==='notes')throw Error('Invalid chat privacy scope.')
 const {uid,scope,id}=context
 const first=scope==='direct'?JSON.parse(localStorage.getItem('chater:message-actions:'+uid+':'+id)||'{}').hidden??[]:JSON.parse(localStorage.getItem('chater:group-hidden:'+uid+':'+id)||'[]')
 const pending=JSON.parse(localStorage.getItem('chater:hidden-pending:'+uid+':'+hiddenStateKey(scope,id))||'[]')
 if(!Array.isArray(first)||!Array.isArray(pending)||[...first,...pending].some(v=>typeof v!=='string'))throw Error('Device privacy could not be verified.')
 return {hidden:new Set<string>([...first,...pending]),clearBefore:scope==='direct'?readChatClearBefore(uid,id):0}
}
/** Exact current authorized message records only, never cached previews or
 * local blobs. Check both before download and after encryption. */
export async function prepareMediaArchive(context:MediaArchiveContext,targets:readonly MediaArchiveTarget[],secret:string,signal:AbortSignal,visible:()=>boolean,onProgress:(done:number,total:number)=>void){
 const {db,uid,scope,id,peer}=context
 if(!['direct','group','notes'].includes(scope)||!validId(uid)||!validId(id)||scope==='notes'&&(id!==uid||peer!==undefined||targets.some(t=>t.senderId!==uid||t.id!==t.attachment.ticketId))||scope==='direct'&&(!peer||!validId(peer)||peer===uid||createConversationId(uid,peer)!==id)||new Set(targets.map(t=>t.id)).size!==targets.length||targets.some(t=>!validId(t.id)||!validId(t.senderId)||!validId(t.attachment.ticketId)))throw Error('Invalid archive selection.')
 validateMediaArchiveSelection(targets.map(t=>t.attachment))
 const active=()=>!signal.aborted&&visible()&&!!firebaseApp&&getAuth(firebaseApp).currentUser?.uid===uid&&getAuth(firebaseApp).currentUser?.emailVerified===true&&navigator.onLine!==false
 const check=()=>{if(!active())throw Error('Archive cancelled or chat access changed.')}
 const verify=async()=>{
  check()
  if(scope==='notes'){
   // Saved notes are immutable owner-only records. Their ID is the
   // attachment ticket, not a chat/message pair; never query other accounts.
   for(const selected of targets){
    check()
    const snap=await getDocFromServer(doc(db,'users',uid,'notes',selected.id));check()
    const row=snap.data(),current=row?.attachment
    const createdAt=timestampToMillis(row?.createdAt)
    if(!snap.exists()||snap.metadata?.fromCache!==false||snap.metadata?.hasPendingWrites!==false||!row||row.deletedAt||typeof row.text!=='string'||!Number.isFinite(createdAt)||createdAt<=0||!current||current.ticketId!==snap.id||!sameArchiveTarget(selected,{id:snap.id,senderId:uid,attachment:current}))throw Error('A selected saved file is no longer available.')
   }
   return
  }
  const privacy=scope==='direct'?await fetchChatExportPrivacy(db,uid,peer!,active):await fetchGroupExportPrivacy(db,uid,id,active)
  check()
  const local=devicePrivacy(context),hidden=new Set([...privacy.hiddenIds,...local.hidden])
  const floor=Math.max(local.clearBefore,'clearBefore' in privacy?privacy.clearBefore:0)
  for(const selected of targets){
   check()
   const snap=await getDocFromServer(doc(db,scope==='direct'?'conversations':'groups',id,'messages',selected.id))
   check()
   const row=snap.data(),current=row?.attachment
   // A legacy/malformed message cannot authorize a backup.
   if(!snap.exists()||snap.metadata.fromCache!==false||snap.metadata.hasPendingWrites!==false||!row||row.deletedAt||hidden.has(selected.id)||!Number.isFinite(timestampToMillis(row.createdAt))||timestampToMillis(row.createdAt)<=Math.max(0,floor)||!current||!sameArchiveTarget(selected,{id:snap.id,senderId:row.senderId,attachment:current})||scope==='direct'&&!((row.senderId===uid&&row.recipientId===peer)||(row.senderId===peer&&row.recipientId===uid)))throw Error('A selected file is no longer available or visible.')
  }
  // A device-local hide in another tab during those reads cannot be ignored.
  const last=scope==='direct'?await fetchChatExportPrivacy(db,uid,peer!,active):await fetchGroupExportPrivacy(db,uid,id,active)
  const now=devicePrivacy(context)
  if(targets.some(t=>now.hidden.has(t.id)||last.hiddenIds.includes(t.id))||now.clearBefore!==local.clearBefore||('clearBefore' in last&&last.clearBefore!==('clearBefore' in privacy?privacy.clearBefore:0)))throw Error('Chat visibility changed.')
  check()
 }
 const files:ArchivedFile[]=[]
 try{
  await verify()
  for(const selected of targets){
   check()
   const blob=scope==='notes'?await fetchPrivateAttachment('notes',selected.id,undefined,signal,uid):await fetchPrivateAttachment(scope,id,selected.id,signal,uid);check()
   if(blob.size!==selected.attachment.size)throw Error('The file could not be verified.')
   const bytes=new Uint8Array(await blob.arrayBuffer())
   files.push({name:selected.attachment.name,bytes});check();onProgress(files.length,targets.length)
  }
  const sealed=await encryptMediaArchive(files,secret,signal)
  await verify();check()
  return sealed
 }finally{wipeArchivedFiles(files)}
}
