import {gatheredDescription,type CallSignal} from './calls'
import {timestampToMillis} from './chat'

export const ICE_RECOVERY_MS=45000
type RecoveryState='idle'|'requested'|'offering'|'waitingAnswer'|'answering'|'applyingAnswer'|'settled'
type Transport={
 request:()=>Promise<void>
 offer:(sdp:string)=>Promise<void>
 answer:(sdp:string)=>Promise<void>
}
export function supportsCallRestart(call:CallSignal|null){
 return !!call&&call.state==='accepted'&&call.iceRestart===true&&call.iceRestartAccepted===true&&
  timestampToMillis(call.callerConnectedAt)>0&&timestampToMillis(call.calleeConnectedAt)>0
}
/** One caller-led ICE restart on the existing peer, with optional callee
 * request. Observe only server-confirmed snapshots from the active call.
 * All asynchronous work is invalidated when the peer/account/call changes. */
export function createCallIceRecovery(peer:RTCPeerConnection,caller:boolean,transport:Transport,
 handlers:{current:()=>boolean;begin:()=>void;settle:()=>void;fail:()=>void}){
 let state:RecoveryState='idle',attempted=false,call:CallSignal|null=null,stopped=false,answeredOnce=false
 const live=()=>!stopped&&handlers.current()
 const pending=()=>state!=='idle'&&state!=='settled'
 const fail=()=>{if(live()){state='settled';handlers.fail()}}
 const settle=()=>{if(live()){state='settled';handlers.settle()}}
 const begin= (next:RecoveryState)=>{
  if(!live())return false
  if(!pending())handlers.begin()
  attempted=true;state=next
  return live()
 }
 const answerOffer=async(sdp:string)=>{
  if(!begin('answering'))return
  try{
   if(peer.signalingState!=='stable')throw Error('Call negotiation is busy')
   await peer.setRemoteDescription({type:'offer',sdp})
   if(!live())return
   const answer=await gatheredDescription(peer,'answer')
   if(!live())return
   await transport.answer(answer)
   if(live())settle()
  }catch{fail()}
 }
 const applyAnswer=async(sdp:string)=>{
  state='applyingAnswer'
  try{
   if(peer.signalingState!=='have-local-offer')throw Error('Missing restart offer')
   await peer.setRemoteDescription({type:'answer',sdp})
   if(live())settle()
  }catch{fail()}
 }
 const makeOffer=async()=>{
  if(!begin('offering'))return
  try{
   if(peer.signalingState!=='stable')throw Error('Call negotiation is busy')
   const offer=await gatheredDescription(peer,'offer',8000,true)
   if(!live())return
   // Set state before committing: the confirmed answer could arrive before
   // the write promise resolves on a fast connection.
   state='waitingAnswer'
   await transport.offer(offer)
  }catch{fail()}
 }
 const request=async()=>{
  if(!begin('requested'))return
  try{await transport.request()}catch{
   // A caller's offer may have won the race. Do not end that negotiation
   // or retry a denied write; only settle the still-requesting state.
   if(live()&&state==='requested')settle()
  }
 }
 return {
  pending,
  observe(next:CallSignal){
   if(!live()||next.state!=='accepted')return
   call=next
   if(!supportsCallRestart(call))return
   if(caller){
    if(state==='waitingAnswer'&&next.restartOfferAt!==undefined&&next.restartAnsweredAt!==undefined&&next.answer){void applyAnswer(next.answer);return}
    if(!attempted&&next.restartRequestedAt!==undefined&&next.restartOfferAt===undefined)void makeOffer()
   }else if((state==='idle'||state==='requested'||state==='settled')&&next.restartOfferAt!==undefined&&next.restartAnsweredAt===undefined&&next.offer){
    // A previous rejected request is permitted to receive a racing offer,
    // but an already processed offer must never be applied twice.
    if(state!=='settled'||!answeredOnce){answeredOnce=true;void answerOffer(next.offer)}
   }
  },
  start(){
   if(!live()||attempted||!supportsCallRestart(call)||call?.restartOfferAt!==undefined||peer.signalingState!=='stable')return false
   if(caller)void makeOffer();else void request()
   return true
  },
  stop(){stopped=true}
 }
}
