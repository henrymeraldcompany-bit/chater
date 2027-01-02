import {arrayRemove,doc,serverTimestamp,writeBatch,type Firestore} from 'firebase/firestore'
import {hasLegacyGroupMetadata} from './groupPosting'
const validId=(id:string)=>/^[A-Za-z0-9_-]{1,128}$/.test(id)
export function groupHasAuditHistory(data:Record<string,unknown>){
 return ['lastRoleEventId','lastPermissionEventId','lastPostingEventId','lastDepartureEventId','lastInfoEventId','lastAvatarEventId'].some(k=>Object.prototype.hasOwnProperty.call(data,k))
}
export function canPhysicallyDeleteEmptyGroup(data:Record<string,unknown>){
 return data.lastMessageId===''&&!hasLegacyGroupMetadata(data)&&!groupHasAuditHistory(data)
}
/** An exact departure, not a standalone administrative event. Preserve the
 * previous role bit for the event; rules reject a concurrent demotion/promotion. */
export async function commitGroupDeparture(db:Firestore,uid:string,groupId:string,subjectId:string,wasAdmin:boolean){
 if(![uid,groupId,subjectId].every(validId)||typeof wasAdmin!=='boolean')throw Error('Invalid group departure.')
 const id=crypto.randomUUID(),batch=writeBatch(db)
 batch.update(doc(db,'groups',groupId),{memberIds:arrayRemove(subjectId),adminIds:arrayRemove(subjectId),lastDepartureEventId:id,updatedAt:serverTimestamp()})
 batch.set(doc(db,'groups',groupId,'departureHistory',id),{kind:uid===subjectId?'memberLeft':'memberRemoved',actorId:uid,subjectId,wasAdmin,createdAt:serverTimestamp()})
 await batch.commit()
}
