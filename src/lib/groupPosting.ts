import {doc,serverTimestamp,writeBatch,type Firestore} from 'firebase/firestore'
// Current adminOnly is authoritative once set by an admin. Legacy records
// use onlyAdminsCanSend. An absent/malformed permission never opens posting.
export function groupAdminsOnly(group:Record<string,unknown>|undefined){
 if(!group)return true
 if('adminOnly' in group)return group.adminOnly!==false
 return group.onlyAdminsCanSend!==false
}
export function hasLegacyGroupMetadata(group:Record<string,unknown>){
 return ['onlyAdminsCanSend','lastMessageSenderId','photoURL','photoUpdatedAt'].some(key=>key in group)
}

const validId=(id:string)=>/^[A-Za-z0-9_-]{1,128}$/.test(id)
/** One explicit posting change with an exact observed before/after value.
 * Group rules enforce the current administrator, transition and fresh event. */
export async function commitGroupPostingChange(db:Firestore,uid:string,groupId:string,before:boolean,after:boolean){
 if(!validId(uid)||!validId(groupId)||typeof before!=='boolean'||typeof after!=='boolean'||before===after)throw Error('Invalid posting change.')
 const id=crypto.randomUUID(),batch=writeBatch(db)
 batch.update(doc(db,'groups',groupId),{adminOnly:after,lastPostingEventId:id,updatedAt:serverTimestamp()})
 batch.set(doc(db,'groups',groupId,'postingHistory',id),{actorId:uid,before,after,createdAt:serverTimestamp()})
 await batch.commit()
}
