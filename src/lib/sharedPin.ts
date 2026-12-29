import {useEffect,useState} from 'react'
import {doc,onSnapshot,runTransaction,serverTimestamp,type Firestore} from 'firebase/firestore'
import {firestoreDb} from './firebase'
import {timestampToMillis,type ChatAttachment} from './chat'

export type SharedPin={messageId:string;pinnedBy:string;pinnedAt:unknown}
type Pinnable={id:string;text:string;attachment?:ChatAttachment;deletedAt?:unknown;pending?:boolean}
export type PinScope='direct'|'group'
const root=(scope:PinScope)=>scope==='group'?'groups':'conversations'
function readPin(data:unknown):SharedPin|null{
 if(!data||typeof data!=='object')return null
 const p=data as Partial<SharedPin>
 return typeof p.messageId==='string'&&!!p.messageId&&typeof p.pinnedBy==='string'&&!!p.pinnedBy&&timestampToMillis(p.pinnedAt)>0?{messageId:p.messageId,pinnedBy:p.pinnedBy,pinnedAt:p.pinnedAt}:null
}
export function canManageGroupPin(group:unknown,uid:string):boolean{
 if(!group||typeof group!=='object'||!uid)return false
 const g=group as {memberIds?:unknown;adminIds?:unknown;memberPinMessages?:unknown}
 return Array.isArray(g.memberIds)&&g.memberIds.includes(uid)&&Array.isArray(g.adminIds)
  && (g.adminIds.includes(uid)||g.memberPinMessages===true)
}
export function sameSharedPin(a:SharedPin|null,b:SharedPin|null){
 if(!a||!b)return a===b
 return a.messageId===b.messageId&&a.pinnedBy===b.pinnedBy&&timestampToMillis(a.pinnedAt)===timestampToMillis(b.pinnedAt)
}
export function visiblePinnedMessage<T extends Pinnable>(pin:SharedPin|null,messages:T[],canSee:(m:T)=>boolean):T|null{
 return pin?messages.find(m=>m.id===pin.messageId&&!m.deletedAt&&!m.pending&&canSee(m))||null:null
}
export function useSharedPin(scope:PinScope,id:string,enabled:boolean){
 const key=scope+':'+id
 const [state,setState]=useState<{key:string;ready:boolean;pin:SharedPin|null}>({key:'',ready:false,pin:null})
 useEffect(()=>{
  const db=firestoreDb
  setState({key,ready:false,pin:null})
  if(!db||!enabled||!id)return
  let active=true
  const stop=onSnapshot(doc(db,root(scope),id,'pins','current'),{includeMetadataChanges:true},snapshot=>{
   if(!active||typeof snapshot.exists!=='function')return
   if(snapshot.metadata?.fromCache||snapshot.metadata?.hasPendingWrites){setState({key,ready:false,pin:null});return}
   setState({key,ready:true,pin:snapshot.exists()?readPin(snapshot.data()):null})
  },()=>{if(active)setState({key,ready:false,pin:null})})
  return()=>{active=false;stop()}
 },[scope,id,enabled,key])
 return enabled&&state.key===key?state:{key,ready:false,pin:null}
}
/** A transaction compares the actual pointer before replacement/unpin so
 * a stale menu cannot remove a newer pin from another participant. */
export async function changeSharedPin(db:Firestore,scope:PinScope,id:string,uid:string,expected:SharedPin|null,messageId:string|null){
 const ref=doc(db,root(scope),id,'pins','current')
 await runTransaction(db,async tx=>{
  if(scope==='group'){
   const group=await tx.get(doc(db,'groups',id))
   if(!group.exists()||!canManageGroupPin(group.data(),uid))throw Error('You no longer have permission to pin messages in this group.')
  }
  const snapshot=await tx.get(ref)
  const actual=snapshot.exists()?readPin(snapshot.data()):null
  if(snapshot.exists()&&!actual)throw Error('Pinned message data is unavailable. Refresh and try again.')
  if(!sameSharedPin(actual,expected))throw Error('The pinned message changed. Try again.')
  if(messageId)tx.set(ref,{messageId,pinnedBy:uid,pinnedAt:serverTimestamp()})
  else if(snapshot.exists())tx.delete(ref)
 })
}
