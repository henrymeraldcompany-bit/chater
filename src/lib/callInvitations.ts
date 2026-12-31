import {doc,getDocFromServer,runTransaction,serverTimestamp,type Firestore} from 'firebase/firestore'
import {createConversationId,timestampToMillis,type ChatUser} from './chat'
import type {CallKind} from './calls'
import {newInviteCode} from './groupInviteLinks'
export const CALL_LINK_MS=3600000
export const validCallLink=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{48}$/.test(value)
export function callLinkFromHash(hash:string){
 const fields=new URLSearchParams(hash.replace(/^#/,''))
 const code=fields.get('call')
 return [...fields].length===1&&validCallLink(code)?code:''
}
export function callInvitationUrl(code:string){
 if(!validCallLink(code))throw Error('Invalid call link.')
 const url=new URL(import.meta.env.BASE_URL,window.location.origin);url.hash='call='+code;return url.href
}
export type CallInvitation={code:string;ownerUid:string;recipientUid:string;conversationId:string;kind:CallKind;createdAt:number;recipientName?:string}
const validUid=(id:unknown):id is string=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(id)
export function readCallInvitation(code:string,d:Record<string,unknown>|undefined):CallInvitation|null{
 if(!validCallLink(code)||!d||!validUid(d.ownerUid)||!validUid(d.recipientUid)||d.ownerUid===d.recipientUid||d.conversationId!==createConversationId(d.ownerUid,d.recipientUid)||!['voice','video'].includes(String(d.kind)))return null
 const createdAt=timestampToMillis(d.createdAt)
 return createdAt>0?{code,ownerUid:d.ownerUid,recipientUid:d.recipientUid,conversationId:d.conversationId as string,kind:d.kind as CallKind,createdAt}:null
}
export async function loadOwnCallInvitation(db:Firestore,uid:string){
 const p=await getDocFromServer(doc(db,'callInviteSettings',uid))
 const code=p.data()?.code
 if(!code)return null
 if(!validCallLink(code))throw Error('Invalid stored link.')
 const l=await getDocFromServer(doc(db,'callInviteLinks',code)),link=readCallInvitation(code,l.data())
 if(!link||link.ownerUid!==uid)throw Error('Call link changed. Refresh and try again.')
 try{const p=await getDocFromServer(doc(db,'users',link.recipientUid));const d=p.data();if(d?.uid===link.recipientUid)link.recipientName=String(d.displayName||d.username||'Selected contact')}catch{/* Management and revocation remain available if profile is unavailable. */}
 return link
}
export async function replaceCallInvitation(db:Firestore,uid:string,expectedCode:string,target:ChatUser|null,kind:CallKind='voice'){
 if(!validUid(uid)||(expectedCode!==''&&!validCallLink(expectedCode))||target&&(!validUid(target.uid)||target.uid===uid||!['voice','video'].includes(kind)))throw Error('Invalid invitation.')
 const current=doc(db,'callInviteSettings',uid),code=target?newInviteCode():''
 await runTransaction(db,async tx=>{
  const prior=await tx.get(current)
  if((prior.data()?.code||'')!==expectedCode)throw Error('Call link changed. Refresh and try again.')
  if(target)tx.set(doc(db,'callInviteLinks',code),{ownerUid:uid,recipientUid:target.uid,conversationId:createConversationId(uid,target.uid),kind,createdAt:serverTimestamp()})
  if(target||prior.exists())tx.set(current,{code,updatedAt:serverTimestamp()})
 })
 return code
}
export async function loadReceivedCallInvitation(db:Firestore,uid:string,code:string){
 if(!validUid(uid)||!validCallLink(code))throw Error('Invalid call link.')
 const snap=await getDocFromServer(doc(db,'callInviteLinks',code)),link=readCallInvitation(code,snap.data())
 if(!link||link.recipientUid!==uid||Date.now()-link.createdAt>=CALL_LINK_MS)throw Error('This invitation is unavailable.')
 const profile=await getDocFromServer(doc(db,'users',link.ownerUid)),d=profile.data()
 if(!d||d.uid!==link.ownerUid)throw Error('This invitation is unavailable.')
 return {link,target:{uid:link.ownerUid,displayName:String(d.displayName||d.username||'Chater member'),username:String(d.username||''),photoURL:String(d.photoURL||'')} as ChatUser}
}
