import {doc,getDocFromServer,runTransaction,serverTimestamp,type Firestore} from 'firebase/firestore'
import {createConversationId,timestampToMillis} from './chat'
export const clearKey=(uid:string,conversationId:string)=>'chater:chat-cleared-at:'+uid+':'+conversationId
const legacyKey=(conversationId:string)=>'chater:chat-cleared-at:'+conversationId
function localStamp(key:string){try{const n=Number(localStorage.getItem(key)||0);return Number.isFinite(n)&&n>0?n:0}catch{return 0}}
/** Legacy cutoffs were device-wide and cannot be assigned to a particular
 * participant safely. Keep their local floor, never upload them for either. */
export function readChatClearBefore(uid:string,conversationId:string){
 return Math.max(localStamp(clearKey(uid,conversationId)),localStamp(legacyKey(conversationId)))
}
export function clearStamp(value:unknown):number{
 const n=timestampToMillis(value)
 return Number.isFinite(n)&&n>0?n:0
}
export function rememberChatClear(uid:string,peerUid:string,stamp:number){
 if(!Number.isFinite(stamp)||stamp<=0)return
 const key=clearKey(uid,createConversationId(uid,peerUid))
 try{localStorage.setItem(key,String(Math.max(stamp,localStamp(key))))}catch{/* Optional offline cache. */}
}
export async function clearChatForAccount(db:Firestore,uid:string,peerUid:string){
 if(!uid||!peerUid||uid===peerUid||uid.includes('/')||peerUid.includes('/')||peerUid.length>128)throw Error('This chat is unavailable.')
 const ref=doc(db,'users',uid,'inboxPreferences',peerUid)
 // A transaction requires server access; don't queue a destructive view
 // action offline for an unexpected later time.
 await runTransaction(db,async tx=>{
  await tx.get(ref)
  tx.set(ref,{clearedThrough:serverTimestamp(),updatedAt:serverTimestamp()},{merge:true})
 })
 const confirmed=await getDocFromServer(ref)
 const stamp=clearStamp(confirmed.data()?.clearedThrough)
 if(!confirmed.exists()||confirmed.metadata.fromCache||confirmed.metadata.hasPendingWrites||!stamp)throw Error('The clear action could not be confirmed.')
 rememberChatClear(uid,peerUid,stamp)
 return stamp
}
