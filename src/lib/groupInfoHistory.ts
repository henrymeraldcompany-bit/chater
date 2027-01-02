import {doc,runTransaction,serverTimestamp,type Firestore} from 'firebase/firestore'

type GroupInfo={name:string;description:string}
const validId=(id:string)=>/^[A-Za-z0-9_-]{1,128}$/.test(id)

/** Reject a stale editor instead of overwriting concurrent group information.
 * The server rules bind the event to the exact changed fields at commit. */
export async function commitGroupInfoChange(db:Firestore,uid:string,groupId:string,before:GroupInfo,after:GroupInfo){
 if(!validId(uid)||!validId(groupId)||!after.name.trim()||after.name.length>80||after.description.length>500)throw Error('Invalid group information.')
 const nameChanged=before.name!==after.name,descriptionChanged=before.description!==after.description
 if(!nameChanged&&!descriptionChanged)return
 const id=crypto.randomUUID(),parent=doc(db,'groups',groupId),event=doc(db,'groups',groupId,'infoHistory',id)
 await runTransaction(db,async tx=>{
  const snapshot=await tx.get(parent),current=snapshot.data()
  if(!snapshot.exists()||!current||!Array.isArray(current.memberIds)||!current.memberIds.includes(uid)||!Array.isArray(current.adminIds)||(!current.adminIds.includes(uid)&&current.memberEditInfo!==true))throw Error('Group information editing is no longer permitted.')
  if(current.name!==before.name||current.description!==before.description)throw Error('Group information changed. Review the latest details before saving again.')
  tx.update(parent,{...(nameChanged?{name:after.name}:{}),...(descriptionChanged?{description:after.description}:{}),lastInfoEventId:id,updatedAt:serverTimestamp()})
  tx.set(event,{actorId:uid,nameChanged,descriptionChanged,createdAt:serverTimestamp()})
 })
}
