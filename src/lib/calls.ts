import {collection,deleteField,doc,runTransaction,serverTimestamp,updateDoc,writeBatch,type Firestore} from 'firebase/firestore'
import {createConversationId,timestampToMillis,type ChatUser} from './chat'
export type CallKind='voice'|'video'
export type CallSignalState='ringing'|'accepted'|'ended'|'declined'
export type CallSignal={id:string;callerId:string;calleeId:string;conversationId:string;kind:CallKind;state:CallSignalState;createdAt:unknown;answeredAt?:unknown;endedAt?:unknown;endReason?:'timeout';callerConnectedAt?:unknown;calleeConnectedAt?:unknown;offer?:string;answer?:string;iceRestart?:true;iceRestartAccepted?:true;restartRequestedAt?:unknown;restartOfferAt?:unknown;restartAnsweredAt?:unknown}
export type CallRequest={target:ChatUser;kind:CallKind;requestId:number;inviteCode?:string}
export const CALL_RING_MS=90000
export function callIsFresh(call:CallSignal,now=Date.now()){
 const stamp=timestampToMillis(call.createdAt)
 return call.state==='ringing'&&stamp>0&&stamp<=now+5000&&now-stamp<CALL_RING_MS
}
export function readCall(id:string,data:Record<string,unknown>):CallSignal|null{
 if(typeof data.callerId!=='string'||typeof data.calleeId!=='string'||typeof data.conversationId!=='string'||!['voice','video'].includes(String(data.kind))||!['ringing','accepted','ended','declined'].includes(String(data.state)))return null
 return {id,callerId:data.callerId,calleeId:data.calleeId,conversationId:data.conversationId,kind:data.kind as CallKind,state:data.state as CallSignalState,createdAt:data.createdAt,answeredAt:data.answeredAt,endedAt:data.endedAt,endReason:data.endReason==='timeout'?'timeout':undefined,callerConnectedAt:data.callerConnectedAt,calleeConnectedAt:data.calleeConnectedAt,offer:typeof data.offer==='string'?data.offer:undefined,answer:typeof data.answer==='string'?data.answer:undefined,iceRestart:data.iceRestart===true?true:undefined,iceRestartAccepted:data.iceRestartAccepted===true?true:undefined,restartRequestedAt:data.restartRequestedAt,restartOfferAt:data.restartOfferAt,restartAnsweredAt:data.restartAnsweredAt}
}
export async function createCallSignal(db:Firestore,callerId:string,calleeId:string,kind:CallKind,offer:string,inviteCode?:string){
 const ref=doc(collection(db,'calls'))
 const batch=writeBatch(db)
 batch.set(doc(db,'users',callerId,'settings','callRate'),{lastAt:serverTimestamp(),callId:ref.id})
 batch.set(ref,{callerId,calleeId,conversationId:createConversationId(callerId,calleeId),kind,state:'ringing',offer,iceRestart:true,createdAt:serverTimestamp(),...(inviteCode?{inviteCode}:{})})
 await batch.commit()
 return ref.id
}
export async function acceptCallSignal(db:Firestore,id:string,answer:string,restartCapable=false){
 await updateDoc(doc(db,'calls',id),{state:'accepted',answer,answeredAt:serverTimestamp(),...(restartCapable?{iceRestartAccepted:true}:{})})
}
// The existing offer/answer fields are reused so ending a call removes SDP
// even when an older client performs the hang-up. Server rules enforce actor,
// accepted call, one-shot markers, current access and the answer deadline.
export async function requestCallRestart(db:Firestore,id:string){
 await updateDoc(doc(db,'calls',id),{restartRequestedAt:serverTimestamp()})
}
export async function offerCallRestart(db:Firestore,id:string,offer:string){
 await updateDoc(doc(db,'calls',id),{offer,answer:deleteField(),restartOfferAt:serverTimestamp()})
}
export async function answerCallRestart(db:Firestore,id:string,answer:string){
 await updateDoc(doc(db,'calls',id),{answer,restartAnsweredAt:serverTimestamp()})
}
export async function endCallSignal(db:Firestore,id:string,state:'ended'|'declined'='ended'){
 await updateDoc(doc(db,'calls',id),{state,endedAt:serverTimestamp(),offer:deleteField(),answer:deleteField()})
}
/** A server transaction never overwrites an answer/decline/hang-up that won
 * the race. Firestore rules verify elapsed time using request.time, not the
 * device clock, and only permit the new marker on an unanswered ring. */
export async function expireCallSignal(db:Firestore,id:string,uid:string){
 const ref=doc(db,'calls',id)
 return runTransaction(db,async tx=>{
  const snap=await tx.get(ref),call=snap.exists()?readCall(snap.id,snap.data()):null
  if(!call||![call.callerId,call.calleeId].includes(uid)||call.state!=='ringing'||call.answeredAt!==undefined||call.callerConnectedAt!==undefined||call.calleeConnectedAt!==undefined||call.answer!==undefined||call.endedAt!==undefined||call.endReason!==undefined)return false
  tx.update(ref,{state:'ended',endReason:'timeout',endedAt:serverTimestamp(),offer:deleteField(),answer:deleteField()})
  return true
 })
}
export function confirmedMissedCall(call:CallSignal,uid:string,now=Date.now()){
 const start=timestampToMillis(call.createdAt),end=timestampToMillis(call.endedAt)
 return call.calleeId===uid&&call.callerId!==uid&&call.state==='ended'&&call.endReason==='timeout'&&
  call.answeredAt===undefined&&call.callerConnectedAt===undefined&&call.calleeConnectedAt===undefined&&call.offer===undefined&&call.answer===undefined&&
  start>0&&end-start>=CALL_RING_MS&&end<=now+5000&&now-end<=30000
}
// Only the device whose peer connection actually reports connected writes its own marker.
export async function confirmCallConnected(db:Firestore,id:string,caller:boolean){
 await updateDoc(doc(db,'calls',id),{[caller?'callerConnectedAt':'calleeConnectedAt']:serverTimestamp()})
}
export function callHistoryStatus(call:CallSignal,uid:string,now=Date.now()){
 const incoming=call.calleeId===uid
 const bothConnected=timestampToMillis(call.callerConnectedAt)>0&&timestampToMillis(call.calleeConnectedAt)>0
 if(call.state==='declined')return 'Declined'
 if(call.state==='ringing'&&callIsFresh(call,now))return 'Ringing'
 if(bothConnected)return call.state==='ended'?'Connected call':'Connection confirmed'
 if(timestampToMillis(call.answeredAt)>0||call.state==='accepted')return 'Answered · connection unconfirmed'
 return incoming?'Not answered':'No answer'
}
export function mergeCallHistory(calls:CallSignal[][],uid:string,max=60){
 const unique=new Map<string,CallSignal>()
 for(const call of calls.flat())if(call.callerId===uid||call.calleeId===uid)unique.set(call.id,call)
 return [...unique.values()].sort((a,b)=>timestampToMillis(b.createdAt)-timestampToMillis(a.createdAt)||b.id.localeCompare(a.id)).slice(0,max)
}
// Non-trickle ICE: gather available candidates into SDP before sending it.
// STUN supports many peer-to-peer networks, not all; no paid TURN is assumed.
export async function gatheredDescription(peer:RTCPeerConnection,type:'offer'|'answer',timeoutMs=8000,iceRestart=false){
 const description=type==='offer'?(iceRestart?await peer.createOffer({iceRestart:true}):await peer.createOffer()):await peer.createAnswer()
 await peer.setLocalDescription(description)
 if(peer.iceGatheringState!=='complete'){
  await new Promise<void>(resolve=>{
   const finish=()=>{clearTimeout(timer);peer.removeEventListener('icegatheringstatechange',check);resolve()}
   const check=()=>{if(peer.iceGatheringState==='complete'||peer.signalingState==='closed')finish()}
   const timer=setTimeout(finish,timeoutMs)
   peer.addEventListener('icegatheringstatechange',check);check()
  })
 }
 const sdp=peer.localDescription?.sdp
 if(!sdp||peer.signalingState==='closed')throw Error('Unable to prepare the call connection.')
 return sdp
}
