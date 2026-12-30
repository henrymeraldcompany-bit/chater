import {describe,expect,it,vi} from 'vitest'
import {createCallIceRecovery,supportsCallRestart} from './callIceRecovery'
import type {CallSignal} from './calls'
const accepted:CallSignal={id:'qa',callerId:'a',calleeId:'b',conversationId:'a__b',kind:'voice',state:'accepted',createdAt:1000,callerConnectedAt:2000,calleeConnectedAt:2000,iceRestart:true,iceRestartAccepted:true,offer:'old offer',answer:'old answer'}
const flush=async()=>{for(let i=0;i<20;i++)await Promise.resolve()}
function setup(caller:boolean){
 const peer={
  signalingState:'stable',iceGatheringState:'complete',localDescription:null as null|{sdp:string},
  createOffer:vi.fn(async()=>({type:'offer',sdp:'new offer'})),
  createAnswer:vi.fn(async()=>({type:'answer',sdp:'new answer'})),
  setLocalDescription:vi.fn(async(d:{type:string;sdp:string})=>{peer.localDescription=d;peer.signalingState=d.type==='offer'?'have-local-offer':'stable'}),
  setRemoteDescription:vi.fn(async(d:{type:string;sdp:string})=>{peer.signalingState=d.type==='offer'?'have-remote-offer':'stable'})
 }
 const transport={request:vi.fn(async()=>{}),offer:vi.fn<(sdp:string)=>Promise<void>>(async()=>{}),answer:vi.fn<(sdp:string)=>Promise<void>>(async()=>{})}
 const handlers={current:vi.fn(()=>true),begin:vi.fn(),settle:vi.fn(),fail:vi.fn()}
 const recovery=createCallIceRecovery(peer as unknown as RTCPeerConnection,caller,transport,handlers)
 return {peer,transport,handlers,recovery}
}
describe('one-shot negotiated ICE restart',()=>{
 it('requires support from both peers and confirmed prior connections',()=>{
  const {recovery,peer}=setup(true)
  for(const fixture of [null,{...accepted,iceRestart:undefined},{...accepted,iceRestartAccepted:undefined},{...accepted,calleeConnectedAt:undefined},{...accepted,state:'ringing' as const}]){
   expect(supportsCallRestart(fixture)).toBe(false)
   if(fixture)recovery.observe(fixture)
   expect(recovery.start()).toBe(false)
  }
  expect(peer.createOffer).not.toHaveBeenCalled()
 })
 it('caller creates a genuine restart offer once, then applies only a marked answer',async()=>{
  const {recovery,peer,transport,handlers}=setup(true)
  recovery.observe(accepted)
  expect(recovery.start()).toBe(true);expect(recovery.start()).toBe(false)
  await flush()
  expect(peer.createOffer).toHaveBeenCalledWith({iceRestart:true});expect(peer.createOffer).toHaveBeenCalledTimes(1)
  expect(transport.offer).toHaveBeenCalledWith('new offer');expect(transport.offer).toHaveBeenCalledTimes(1)
  expect(recovery.pending()).toBe(true)
  recovery.observe(accepted);recovery.observe({...accepted,restartOfferAt:3000,answer:undefined})
  expect(peer.setRemoteDescription).not.toHaveBeenCalled()
  const answer={...accepted,restartOfferAt:3000,restartAnsweredAt:4000,answer:'new answer'}
  recovery.observe(answer);recovery.observe(answer);await flush()
  expect(peer.setRemoteDescription).toHaveBeenCalledWith({type:'answer',sdp:'new answer'});expect(peer.setRemoteDescription).toHaveBeenCalledTimes(1)
  expect(handlers.begin).toHaveBeenCalledTimes(1);expect(handlers.settle).toHaveBeenCalledTimes(1)
  expect(recovery.pending()).toBe(false);expect(recovery.start()).toBe(false)
 })
 it('callee can request once, and caller reacts once to a confirmed request',async()=>{
  const receiver=setup(false),sender=setup(true)
  receiver.recovery.observe(accepted);expect(receiver.recovery.start()).toBe(true);expect(receiver.recovery.start()).toBe(false)
  await flush()
  expect(receiver.transport.request).toHaveBeenCalledTimes(1);expect(receiver.peer.createOffer).not.toHaveBeenCalled()
  const req={...accepted,restartRequestedAt:3000};sender.recovery.observe(req);sender.recovery.observe(req)
  await flush();expect(sender.transport.offer).toHaveBeenCalledTimes(1)
  const offered={...req,restartOfferAt:4000,answer:undefined,offer:'new offer'}
  receiver.recovery.observe(offered);receiver.recovery.observe(offered);await flush()
  receiver.recovery.observe(offered);await flush()
  expect(receiver.peer.setRemoteDescription).toHaveBeenCalledWith({type:'offer',sdp:'new offer'});expect(receiver.peer.setRemoteDescription).toHaveBeenCalledTimes(1)
  expect(receiver.transport.answer).toHaveBeenCalledWith('new answer');expect(receiver.transport.answer).toHaveBeenCalledTimes(1)
  expect(receiver.handlers.begin).toHaveBeenCalledTimes(1);expect(receiver.handlers.settle).toHaveBeenCalledTimes(1)
 })
 it('handles a caller-initiated offer racing a denied callee request',async()=>{
  const {recovery,transport,handlers}=setup(false)
  let reject=()=>{}
  transport.request.mockImplementation(()=>new Promise<void>((_,r)=>{reject=()=>r(Error('race'))}))
  recovery.observe(accepted);recovery.start()
  recovery.observe({...accepted,offer:'new offer',answer:undefined,restartOfferAt:3000});reject()
  await flush()
  expect(transport.answer).toHaveBeenCalledTimes(1);expect(handlers.fail).not.toHaveBeenCalled()
  expect(handlers.begin).toHaveBeenCalledTimes(1)
 })
 it('does not write late SDP after the call or account ends',async()=>{
  const {recovery,peer,transport,handlers}=setup(true)
  let complete=()=>{}
  peer.createOffer.mockImplementation(()=>new Promise(r=>{complete=()=>r({type:'offer',sdp:'late'})}))
  recovery.observe(accepted);recovery.start();recovery.stop();complete();await flush()
  expect(transport.offer).not.toHaveBeenCalled();expect(handlers.fail).not.toHaveBeenCalled();expect(handlers.settle).not.toHaveBeenCalled()
 })
 it('fails closed when renegotiation fails, without retrying',async()=>{
  const {recovery,peer,handlers}=setup(true)
  peer.createOffer.mockRejectedValue(Error('network'));recovery.observe(accepted);recovery.start();await flush()
  expect(handlers.fail).toHaveBeenCalledTimes(1);expect(recovery.start()).toBe(false)
 })
})
