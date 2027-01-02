import {doc,runTransaction,serverTimestamp,type Firestore} from 'firebase/firestore'
const safeId=/^[A-Za-z0-9_-]{1,128}$/
const safeKey=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.(jpg|png|webp)$/
export const isGroupAvatarKey=(value:unknown):value is string=>typeof value==='string'&&safeKey.test(value)
export type AvatarChangeKind='avatarAdded'|'avatarReplaced'|'avatarRemoved'
export function avatarChangeKind(before:string,after:string):AvatarChangeKind|null{
 if(before===after)return null
 return !before?'avatarAdded':!after?'avatarRemoved':'avatarReplaced'
}
// The event describes only the committed private photo reference transition.
// It never stores image bytes, keys, old URLs, or copies.
export async function commitGroupAvatarReference(db:Firestore,uid:string,groupId:string,before:string,after:string,signal?:AbortSignal){
 if(!safeId.test(uid)||!safeId.test(groupId)||(before!==''&&!isGroupAvatarKey(before))||(after!==''&&!isGroupAvatarKey(after)))throw Error('Invalid group photo.')
 const kind=avatarChangeKind(before,after)
 if(!kind)throw Error('The group photo is unchanged.')
 const id=crypto.randomUUID(),parent=doc(db,'groups',groupId),event=doc(db,'groups',groupId,'avatarHistory',id)
 const check=()=>{if(signal?.aborted)throw new DOMException('Cancelled','AbortError')}
 await runTransaction(db,async tx=>{
  check()
  const snapshot=await tx.get(parent),g=snapshot.data()
  check()
  if(!g||!Array.isArray(g.memberIds)||!g.memberIds.includes(uid)||!Array.isArray(g.adminIds)||!g.adminIds.includes(uid))throw Error('Only group admins can change the photo.')
  if((g.avatarKey||'')!==before)throw Error('The group photo changed. Please try again.')
  tx.update(parent,{avatarKey:after,lastAvatarEventId:id,updatedAt:serverTimestamp()})
  tx.set(event,{kind,actorId:uid,createdAt:serverTimestamp()})
 })
}
