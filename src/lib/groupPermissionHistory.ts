import {doc,serverTimestamp,writeBatch,type Firestore} from 'firebase/firestore'
export const memberPermissionFields=['memberEditInfo','memberPinMessages','memberInvitePeople','memberCreatePolls','memberCreateEvents','memberCreateTasks'] as const
export type MemberPermissionField=typeof memberPermissionFields[number]
export function isMemberPermissionField(value:unknown):value is MemberPermissionField{
 return typeof value==='string'&&memberPermissionFields.some(field=>field===value)
}
const validId=(value:string)=>/^[A-Za-z0-9_-]{1,128}$/.test(value)

/** The historical before value is the actual observed effective permission.
 * A concurrent change invalidates this batch, rather than writing a false
 * history entry or silently turning the opposite permission on. */
export async function commitGroupPermissionChange(db:Firestore,uid:string,groupId:string,permission:MemberPermissionField,before:boolean,after:boolean){
 if(![uid,groupId].every(validId)||!isMemberPermissionField(permission)||typeof before!=='boolean'||typeof after!=='boolean'||before===after)throw Error('Invalid group permission change.')
 const id=crypto.randomUUID(),batch=writeBatch(db)
 batch.update(doc(db,'groups',groupId),{[permission]:after,lastPermissionEventId:id,updatedAt:serverTimestamp()})
 batch.set(doc(db,'groups',groupId,'permissionHistory',id),{permission,actorId:uid,before,after,createdAt:serverTimestamp()})
 await batch.commit()
}
export const permissionLabels={
 memberEditInfo:'Edit group information',memberPinMessages:'Pin messages',memberInvitePeople:'Send direct invitations',
 memberCreatePolls:'Create polls',memberCreateEvents:'Create events',memberCreateTasks:'Create tasks'
} as const satisfies Record<MemberPermissionField,string>
