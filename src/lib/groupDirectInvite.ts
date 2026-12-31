import {doc,serverTimestamp,writeBatch,type Firestore} from 'firebase/firestore'

// Server rules require the same owner, invitation ID and server timestamp
// on both writes, and pace across all groups and recipients.
export async function sendDirectGroupInvite(db:Firestore,uid:string,groupId:string,name:string,recipientId:string){
 const inviteId=groupId+'__'+recipientId
 const batch=writeBatch(db)
 batch.set(doc(db,'users',uid,'settings','groupInviteRate'),{lastAt:serverTimestamp(),inviteId})
 batch.set(doc(db,'groupInvites',inviteId),{groupId,name,invitedBy:uid,recipientId,status:'pending',createdAt:serverTimestamp()})
 await batch.commit()
}

export function canDirectGroupInvite(uid:string,members:string[],admins:string[],memberInvitePeople:boolean,confirmed:boolean){
 return confirmed&&members.includes(uid)&&(admins.includes(uid)||memberInvitePeople===true)
}
