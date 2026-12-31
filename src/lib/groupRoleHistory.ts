import {arrayRemove,arrayUnion,doc,serverTimestamp,writeBatch,type Firestore} from 'firebase/firestore'
export type GroupRoleAction='adminPromoted'|'adminDemoted'|'ownershipTransferred'
const validId=(value:string)=>/^[A-Za-z0-9_-]{1,128}$/.test(value)

/** Atomic group role mutation and its immutable evidence. The rules verify
 * the exact before/after role set, owner, subject and commit timestamp.
 * No fetch of unrelated profiles, and no subsequent best-effort log write. */
export async function commitGroupRoleChange(db:Firestore,uid:string,groupId:string,subjectId:string,kind:GroupRoleAction){
 if(![uid,groupId,subjectId].every(validId)||subjectId===uid||!['adminPromoted','adminDemoted','ownershipTransferred'].includes(kind))throw Error('Invalid group role change.')
 const id=crypto.randomUUID()
 const group=doc(db,'groups',groupId)
 const event=doc(db,'groups',groupId,'roleHistory',id)
 const batch=writeBatch(db)
 batch.update(group,{
  ...(kind==='ownershipTransferred'?{ownerId:subjectId}:{}),
  adminIds:kind==='adminDemoted'?arrayRemove(subjectId):arrayUnion(subjectId),
  lastRoleEventId:id,updatedAt:serverTimestamp()
 })
 batch.set(event,{kind,actorId:uid,subjectId,createdAt:serverTimestamp()})
 await batch.commit()
}
