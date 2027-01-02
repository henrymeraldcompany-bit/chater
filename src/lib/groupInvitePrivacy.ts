import {doc,getDocFromServer,runTransaction,serverTimestamp,type Firestore} from 'firebase/firestore'
import {timestampToMillis} from './chat'
export const GROUP_INVITE_MODES=['everyone','contacts','nobody'] as const
export type GroupInviteMode=typeof GROUP_INVITE_MODES[number]
export type GroupInvitePrivacyState={mode:GroupInviteMode;updatedAt:number|null}
const validId=(uid:string)=>/^[A-Za-z0-9_-]{1,128}$/.test(uid)
const validMode=(mode:unknown):mode is GroupInviteMode=>GROUP_INVITE_MODES.includes(mode as GroupInviteMode)
function parse(snapshot:{exists:()=>boolean;data:()=>Record<string,unknown>|undefined;metadata:{fromCache:boolean;hasPendingWrites:boolean}}):GroupInvitePrivacyState{
 if(snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites)throw Error('Invitation privacy could not be confirmed.')
 if(!snapshot.exists())return {mode:'everyone',updatedAt:null}
 const data=snapshot.data(),mode=data?.mode,updatedAt=timestampToMillis(data?.updatedAt)
 if(!validMode(mode)||updatedAt<=0)throw Error('Invitation privacy could not be confirmed.')
 return {mode,updatedAt}
}
const ref=(db:Firestore,uid:string)=>{if(!validId(uid))throw Error('Account unavailable.');return doc(db,'users',uid,'settings','groupInvitePrivacy')}
export async function readGroupInvitePrivacy(db:Firestore,uid:string){
 return parse(await getDocFromServer(ref(db,uid)))
}
/** Refuse overwriting an account setting changed by another client since
 * the confirmed read. No optimistic local consent; confirm from server. */
export async function saveGroupInvitePrivacy(db:Firestore,uid:string,baseline:GroupInvitePrivacyState,mode:GroupInviteMode,isCurrent:()=>boolean){
 if(!validMode(mode)||!isCurrent())throw Error('Invitation privacy could not be saved.')
 const setting=ref(db,uid)
 await runTransaction(db,async tx=>{
  if(!isCurrent())throw Error('Invitation privacy could not be saved.')
  const current=parse(await tx.get(setting))
  if(!isCurrent()||current.mode!==baseline.mode||current.updatedAt!==baseline.updatedAt)throw Error('Invitation privacy changed. Check again before saving.')
  if(current.mode!==mode)tx.set(setting,{mode,updatedAt:serverTimestamp()})
 },{maxAttempts:1})
 if(!isCurrent())throw Error('Invitation privacy could not be confirmed.')
 const saved=await readGroupInvitePrivacy(db,uid)
 if(!isCurrent()||saved.mode!==mode)throw Error('Invitation privacy changed. Check again before saving.')
 return saved
}
