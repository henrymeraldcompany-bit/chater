import {collection,deleteField,doc,serverTimestamp,updateDoc,writeBatch,type Firestore} from 'firebase/firestore'
import {createConversationId,timestampToMillis,type ChatUser} from './chat'
export type CallKind='voice'|'video'
export type CallSignalState='ringing'|'accepted'|'ended'|'declined'
export type CallSignal={id:string;callerId:string;calleeId:string;conversationId:string;kind:CallKind;state:CallSignalState;createdAt:unknown;offer?:string;answer?:string}
export type CallRequest={target:ChatUser;kind:CallKind;requestId:number}
export const CALL_RING_MS=90000
export function callIsFresh(call:CallSignal,now=Date.now()){
 const stamp=timestampToMillis(call.createdAt)
 return call.state==='ringing'&&stamp>0&&stamp<=now+5000&&now-stamp<CALL_RING_MS
}
export function readCall(id:string,data:Record<string,unknown>):CallSignal|null{
 if(typeof data.callerId!=='string'||typeof data.calleeId!=='string'||typeof data.conversationId!=='string'||!['voice','video'].includes(String(data.kind))||!['ringing','accepted','ended','declined'].includes(String(data.state)))return null
 return {id,callerId:data.callerId,calleeId:data.calleeId,conversationId:data.conversationId,kind:data.kind as CallKind,state:data.state as CallSignalState,createdAt:data.createdAt,offer:typeof data.offer==='string'?data.offer:undefined,answer:typeof data.answer==='string'?data.answer:undefined}
}
export async function createCallSignal(db:Firestore,callerId:string,calleeId:string,kind:CallKind,offer:string){
 const ref=doc(collection(db,'calls'))
 const batch=writeBatch(db)
 batch.set(doc(db,'users',callerId,'settings','callRate'),{lastAt:serverTimestamp(),callId:ref.id})
 batch.set(ref,{callerId,calleeId,conversationId:createConversationId(callerId,calleeId),kind,state:'ringing',offer,createdAt:serverTimestamp()})
 await batch.commit()
 return ref.id
}
export async function acceptCallSignal(db:Firestore,id:string,answer:string){
 await updateDoc(doc(db,'calls',id),{state:'accepted',answer,answeredAt:serverTimestamp()})
}
export async function endCallSignal(db:Firestore,id:string,state:'ended'|'declined'='ended'){
 await updateDoc(doc(db,'calls',id),{state,endedAt:serverTimestamp(),offer:deleteField(),answer:deleteField()})
}
// Non-trickle ICE: gather available candidates into SDP before sending it.
// STUN supports many peer-to-peer networks, not all; no paid TURN is assumed.
export async function gatheredDescription(peer:RTCPeerConnection,type:'offer'|'answer',timeoutMs=8000){
 const description=type==='offer'?await peer.createOffer():await peer.createAnswer()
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
