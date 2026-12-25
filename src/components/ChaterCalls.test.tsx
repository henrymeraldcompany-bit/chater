import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest'
import ChaterCalls from './ChaterCalls'
import {createCallSignal,endCallSignal,acceptCallSignal,confirmCallConnected} from '../lib/calls'
const state=vi.hoisted(()=>({incoming:null as null|((snapshot:unknown)=>void),signal:null as null|((snapshot:unknown)=>void)}))
vi.mock('../lib/firebase',()=>({firestoreDb:{}}))
vi.mock('firebase/firestore',()=>({
 collection:vi.fn((...path:unknown[])=>({path})),doc:vi.fn((...path:unknown[])=>({path})),query:vi.fn((...path:unknown[])=>({path})),where:vi.fn((...path:unknown[])=>({path})),
 getDoc:vi.fn(async()=>({exists:()=>true,data:()=>({displayName:'QA member'})})),getDocFromServer:vi.fn(),
 onSnapshot:vi.fn((ref:unknown,next:(s:unknown)=>void)=>{if(JSON.stringify(ref).includes('calleeId'))state.incoming=next;else state.signal=next;return vi.fn()})
}))
vi.mock('../lib/calls',async original=>({...await original<typeof import('../lib/calls')>(),createCallSignal:vi.fn(async()=> 'qa-call'),confirmCallConnected:vi.fn(async()=>undefined),acceptCallSignal:vi.fn(async()=>undefined),endCallSignal:vi.fn(async()=>undefined),gatheredDescription:vi.fn(async()=> 'v=0 synthetic SDP')}))
const target={uid:'peer',username:'peer',displayName:'QA peer',photoURL:''}
const track={enabled:true,stop:vi.fn()}
let lastPeer:FakePeer|null=null
const rememberPeer=(value:FakePeer)=>{lastPeer=value}
class FakePeer{
 connectionState='new';signalingState='have-local-offer';remoteDescription:unknown=null
 ontrack:unknown=null;onconnectionstatechange:(()=>void)|null=null
 addTrack=vi.fn()
 close=vi.fn()
 setRemoteDescription=vi.fn(async(value:unknown)=>{this.remoteDescription=value})
 constructor(){rememberPeer(this)}
}
const media=vi.fn(async()=>({getTracks:()=>[track],getAudioTracks:()=>[track],getVideoTracks:()=>[]}))
const signal=(data:Record<string,unknown>)=>({id:'qa-call',exists:()=>true,data:()=>data})
const call=(status='ringing')=>({callerId:'peer',calleeId:'alice',conversationId:'alice__peer',kind:'voice',state:status,createdAt:Date.now(),offer:'v=0 offer'})
describe('Chater call controls',()=>{
 beforeEach(()=>{vi.clearAllMocks();state.incoming=null;state.signal=null;lastPeer=null;Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:media}});vi.stubGlobal('RTCPeerConnection',FakePeer)})
 afterEach(()=>{cleanup();vi.unstubAllGlobals();Reflect.deleteProperty(navigator,'mediaDevices')})
 it('rings only after a real offer write and labels connected only after RTC connects',async()=>{
  render(<ChaterCalls uid="alice" blocked={[]} request={{target,kind:'voice',requestId:1}} consume={vi.fn()}/>)
  await screen.findByText('Calling…')
  expect(createCallSignal).toHaveBeenCalledWith({},'alice','peer','voice','v=0 synthetic SDP')
  expect(media).toHaveBeenCalledWith({audio:true,video:false})
  act(()=>state.signal?.(signal({...call('accepted'),callerId:'alice',calleeId:'peer',answer:'v=0 answer'})))
  await screen.findByText('Connecting…')
  expect(lastPeer?.setRemoteDescription).toHaveBeenCalledWith({type:'answer',sdp:'v=0 answer'})
  act(()=>{lastPeer!.connectionState='connected';lastPeer!.onconnectionstatechange?.()})
  await screen.findByText('0:0'+'0')
  expect(confirmCallConnected).toHaveBeenCalledWith({},'qa-call',true)
  fireEvent.click(screen.getByRole('button',{name:'Mute microphone'}))
  expect(track.enabled).toBe(false)
  fireEvent.click(screen.getByRole('button',{name:'End call'}))
  await screen.findByText('Call ended.')
  expect(track.stop).toHaveBeenCalled()
  expect(endCallSignal).toHaveBeenCalledWith({},'qa-call','ended')
 })
 it('does not access the microphone for an incoming call until an explicit accept',async()=>{
  render(<ChaterCalls uid="alice" blocked={[]} request={null} consume={vi.fn()}/>)
  act(()=>state.incoming?.({metadata:{fromCache:false},docs:[signal(call())]}))
  await screen.findByRole('button',{name:'Accept call'})
  expect(media).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'Accept call'}))
  await waitFor(()=>expect(acceptCallSignal).toHaveBeenCalledWith({},'qa-call','v=0 synthetic SDP'))
  expect(media).toHaveBeenCalled()
 })
 it('declines an incoming invitation without accessing microphone or camera',async()=>{
  render(<ChaterCalls uid="alice" blocked={[]} request={null} consume={vi.fn()}/>)
  act(()=>state.incoming?.({metadata:{fromCache:false},docs:[signal(call())]}))
  fireEvent.click(await screen.findByRole('button',{name:'Decline call'}))
  await screen.findByText('Call declined.')
  expect(media).not.toHaveBeenCalled()
  expect(endCallSignal).toHaveBeenCalledWith({},'qa-call','declined')
 })

 it('releases old account tracks and ends the signal on a keyed account switch',async()=>{
 const {rerender}=render(<ChaterCalls key="alice" uid="alice" blocked={[]} request={{target,kind:'voice',requestId:1}} consume={vi.fn()}/>)
 await screen.findByText('Calling…')
 rerender(<ChaterCalls key="bob" uid="bob" blocked={[]} request={null} consume={vi.fn()}/>)
 expect(track.stop).toHaveBeenCalled()
 expect(endCallSignal).toHaveBeenCalledWith({},'qa-call')
 expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

 it('releases active capture on page navigation without waiting for the network',async()=>{
  render(<ChaterCalls uid="alice" blocked={[]} request={{target,kind:'voice',requestId:1}} consume={vi.fn()}/>)
  await screen.findByText('Calling…')
  act(()=>window.dispatchEvent(new Event('pagehide')))
  expect(track.stop).toHaveBeenCalled()
  expect(endCallSignal).toHaveBeenCalledWith({},'qa-call','ended')
  expect(screen.getByText('Call ended when this page closed.')).toBeInTheDocument()
 })
})
