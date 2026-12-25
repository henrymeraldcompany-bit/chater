import {arrayUnion,doc,getDocFromServer,runTransaction,serverTimestamp,setDoc,updateDoc,writeBatch} from 'firebase/firestore'
import {firestoreDb} from './firebase'
const CODE=/^[a-f0-9]{48}$/
const GROUP=/^[A-Za-z0-9_-]{1,128}$/
export const isInviteCode=(v:unknown):v is string=>typeof v==='string'&&CODE.test(v)
export function newInviteCode(){return Array.from(crypto.getRandomValues(new Uint8Array(24)),part=>part.toString(16).padStart(2,'0')).join('')}
export function inviteCodeFromHash(hash:string){const code=new URLSearchParams(hash.replace(/^#/, '')).get('invite');return isInviteCode(code)?code:''}
export function invitationUrl(code:string){if(!isInviteCode(code))throw Error('Invalid invitation.');const url=new URL(import.meta.env.BASE_URL,window.location.origin);url.search='';url.hash='invite='+code;return url.href}
const canonicalInviteBase='https://henrymeraldcompany-bit.github.io/chater/'
export function inviteCodeFromScannedUrl(raw:string,currentBase= new URL(import.meta.env.BASE_URL,window.location.origin).href){
 try{
  const url=new URL(raw.trim())
  if(url.username||url.password)return ''
  const path=(v:URL)=>v.pathname.replace(/\/+$/,'')||'/'
  const allowed=[new URL(currentBase),new URL(canonicalInviteBase)].some(base=>base.origin===url.origin&&path(base)===path(url))
  return allowed?inviteCodeFromHash(url.hash):''
 }catch{return ''}
}
export type GroupLink={groupId:string;groupName:string;expiresAt:number;createdBy:string}
export function readGroupLink(d:Record<string,unknown>|undefined):GroupLink|null{
 if(!d||typeof d.groupId!=='string'||!GROUP.test(d.groupId)||typeof d.groupName!=='string'||!d.groupName||typeof d.createdBy!=='string'||typeof d.expiresAt!=='number'||!Number.isFinite(d.expiresAt))return null
 return {groupId:d.groupId,groupName:d.groupName,createdBy:d.createdBy,expiresAt:d.expiresAt}
}
export async function loadGroupLink(code:string){
 if(!firestoreDb||!isInviteCode(code))throw Error('Invalid group link.')
 const snap=await getDocFromServer(doc(firestoreDb,'groupInviteLinks',code))
 const link=readGroupLink(snap.data())
 if(!link||link.expiresAt<=Date.now())throw Error('This invitation expired or was revoked.')
 return link
}
export async function setGroupInviteLink(groupId:string,uid:string,name:string,expectedCode:string,rotate:boolean){
 const db=firestoreDb;if(!db||!GROUP.test(groupId))throw Error('Group unavailable.')
 const code=rotate?newInviteCode():'',expiresAt=rotate?Date.now()+7*86400000:0
 const settings=doc(db,'groups',groupId,'inviteSettings','current')
 await runTransaction(db,async tx=>{
  const current=await tx.get(settings)
  if((current.data()?.code||'')!==expectedCode)throw Error('The link changed. Reopen settings and retry.')
  if(rotate)tx.set(doc(db,'groupInviteLinks',code),{groupId,groupName:name,createdBy:uid,createdAt:serverTimestamp(),expiresAt})
  tx.set(settings,{code,expiresAt,createdBy:rotate?uid:'',updatedAt:serverTimestamp()})
 })
 return {code,expiresAt}
}
export async function requestGroupJoin(uid:string,link:GroupLink,code:string){
 if(!firestoreDb||!isInviteCode(code)||!GROUP.test(link.groupId)||link.expiresAt<=Date.now())throw Error('Invitation unavailable.')
 await setDoc(doc(firestoreDb,'groups',link.groupId,'joinRequests',uid),{requesterId:uid,code,status:'pending',requestedAt:serverTimestamp()})
}
export async function withdrawGroupJoin(uid:string,groupId:string){
 if(!firestoreDb||!GROUP.test(groupId))throw Error('Group unavailable.')
 await updateDoc(doc(firestoreDb,'groups',groupId,'joinRequests',uid),{status:'withdrawn',respondedAt:serverTimestamp(),respondedBy:uid})
}
export async function resolveGroupJoin(uid:string,groupId:string,requesterId:string,approve:boolean){
 const db=firestoreDb;if(!db||!GROUP.test(groupId)||!GROUP.test(requesterId))throw Error('Request unavailable.')
 const batch=writeBatch(db)
 batch.update(doc(db,'groups',groupId,'joinRequests',requesterId),{status:approve?'approved':'declined',respondedBy:uid,respondedAt:serverTimestamp()})
 if(approve)batch.update(doc(db,'groups',groupId),{memberIds:arrayUnion(requesterId),updatedAt:serverTimestamp()})
 await batch.commit()
}
