import {clearStamp} from './chatClearState'
import {doc,runTransaction,serverTimestamp,type Firestore} from 'firebase/firestore'
export type Organization = {favorite?:boolean;pinned?:boolean;archived?:boolean}
export type InboxPreference = Organization & {readAt?:number;forceUnread?:boolean;clearedThrough?:number}
export type InboxPreferences = Record<string,InboxPreference>
export const organizationFields=['favorite','pinned','archived'] as const
export function organization(value:unknown):Organization {
 const result:Organization={}
 if(value&&typeof value==='object')for(const key of organizationFields){
  const field=(value as Record<string,unknown>)[key]
  if(typeof field==='boolean')result[key]=field
 }
 return result
}
export type InboxReadState={readAt:number;forceUnread:boolean}
export function inboxReadState(value:unknown):InboxReadState|null {
 if(!value||typeof value!=='object')return null
 const {readAt,forceUnread}=value as Partial<InboxReadState>
 return typeof readAt==='number'&&Number.isFinite(readAt)&&readAt>=0&&typeof forceUnread==='boolean'?{readAt,forceUnread}:null
}
export function mergeOrganization(local:InboxPreference|undefined,remote:unknown):InboxPreference {
 const {readAt,forceUnread}=local||{}
 const synced=inboxReadState(remote)
 // A confirmed remote action at the same position can toggle unread; a
 // lower position never erases newer local presentation evidence.
 const read=synced&&synced.readAt>=(readAt||0)?synced:{readAt,forceUnread}
 const clearedThrough=Math.max(local?.clearedThrough||0,clearStamp((remote as {clearedThrough?:unknown}|null)?.clearedThrough))
 return {...read,...organization(remote),...(clearedThrough?{clearedThrough}:{})}
}
const pendingReadSync=new Map<string,Promise<unknown>>()
/** Owner-private state, independent of the other participant's receipts.
 * Serialize actions from the same browser and use a transaction to protect
 * a newer position on another device. No history scan or extra listener. */
export function commitInboxReadState(db:Firestore,uid:string,peerUid:string,state:InboxReadState):Promise<boolean>{
 const valid=inboxReadState(state)
 if(!uid||uid===peerUid||!peerUid||uid.includes('/')||peerUid.includes('/')||uid.length>128||peerUid.length>128||!valid)return Promise.resolve(false)
 const key=JSON.stringify([uid,peerUid]),previous=pendingReadSync.get(key)
 const next=(previous??Promise.resolve()).catch(()=>undefined).then(()=>runTransaction(db,async tx=>{
  const ref=doc(db,'users',uid,'inboxPreferences',peerUid)
  const snap=await tx.get(ref),remote=inboxReadState(snap.exists()?snap.data():null)
  if(remote&&(remote.readAt>valid.readAt||(remote.readAt===valid.readAt&&remote.forceUnread===valid.forceUnread)))return false
  tx.set(ref,{...valid,updatedAt:serverTimestamp()},{merge:true})
  return true
 }))
 pendingReadSync.set(key,next)
 void next.finally(()=>{if(pendingReadSync.get(key)===next)pendingReadSync.delete(key)}).catch(()=>undefined)
 return next
}
export function loadInbox(uid:string|null):InboxPreferences {
 if(!uid)return {}
 try {
  const value:unknown=JSON.parse(localStorage.getItem('chater:inbox:'+uid)||'{}')
  if(!value||typeof value!=='object'||Array.isArray(value))return {}
  return Object.fromEntries(Object.entries(value).filter(([id,v])=>id!==uid&&id.length>0&&id.length<=128&&!id.includes('/')&&v&&typeof v==='object').map(([id,v])=>[id,{...organization(v),...((typeof v.readAt==='number'&&Number.isFinite(v.readAt))?{readAt:v.readAt}:{}),...(typeof v.forceUnread==='boolean'?{forceUnread:v.forceUnread}:{}),...(clearStamp(v.clearedThrough)?{clearedThrough:clearStamp(v.clearedThrough)}:{})}]))
 }catch{return {}}
}
export function saveInbox(uid:string|null,prefs:InboxPreferences){
 if(uid)try{localStorage.setItem('chater:inbox:'+uid,JSON.stringify(prefs))}catch{/* A cache is optional. */}
}

// The private inbox watermark is independent of the peer-facing receipt.
// It changes only on explicit inbox actions or a presented inbound row.
export const INBOX_PRESENTED_EVENT='chater:inbox-presented'
export type InboxPresentation={uid:string;peerUid:string;at:number}
function validPresentation(value:unknown):value is InboxPresentation{
 if(!value||typeof value!=='object')return false
 const {uid,peerUid,at}=value as Partial<InboxPresentation>
 return typeof uid==='string'&&uid.length>0&&uid.length<=128&&!uid.includes('/')&&
  typeof peerUid==='string'&&peerUid.length>0&&peerUid.length<=128&&!peerUid.includes('/')&&uid!==peerUid&&
  typeof at==='number'&&Number.isFinite(at)&&at>0
}
export function applyInboxPresentation(prefs:InboxPreferences,uid:string|null,value:unknown):InboxPreferences{
 if(!validPresentation(value)||value.uid!==uid)return prefs
 const prior=prefs[value.peerUid]||{}
 const old=prior.readAt||0
 // A stale presented row must not clear a manual unread mark on a newer row.
 if(value.at<old||(value.at===old&&!prior.forceUnread))return prefs
 return {...prefs,[value.peerUid]:{...prior,readAt:value.at,forceUnread:false}}
}
export function markInboxPresented(value:InboxPresentation){
 if(!validPresentation(value))return
 const before=loadInbox(value.uid),after=applyInboxPresentation(before,value.uid,value)
 if(after!==before)saveInbox(value.uid,after)
 // The inbox may be mounted underneath the thread; it should merge the
 // private marker with its live organization flags, not reload all flags.
 // If it is unmounted, the account-scoped saved marker is ready next time.
 window.dispatchEvent(new CustomEvent(INBOX_PRESENTED_EVENT,{detail:value}))
}
