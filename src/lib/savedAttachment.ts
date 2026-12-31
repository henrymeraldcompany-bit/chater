import {doc,runTransaction,serverTimestamp,type Firestore} from 'firebase/firestore'
import type {ChatAttachment} from './chat'

// A saved attachment's note ID is already defined by the immutable ticket in
// the security rules. Re-read that exact owner-only note on an ambiguous retry.
export async function commitSavedAttachment(db:Firestore,uid:string,attachment:ChatAttachment,text:string,signal?:AbortSignal){
 const ref=doc(db,'users',uid,'notes',attachment.ticketId)
 const check=()=>{if(signal?.aborted)throw new DOMException('Saving cancelled','AbortError')}
 await runTransaction(db,async tx=>{
  check()
  const snapshot=await tx.get(ref)
  if(snapshot.exists()){
   const prior=snapshot.data()?.attachment
   if(snapshot.data()?.text===text&&prior?.ticketId===attachment.ticketId&&prior.name===attachment.name&&prior.mime===attachment.mime&&prior.size===attachment.size)return
   throw new Error('The existing saved file could not be verified.')
  }
  check()
  tx.set(ref,{text,attachment,createdAt:serverTimestamp()})
 },{maxAttempts:1})
}
