import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest'
import ChaterCalls from './ChaterCalls'
import {createCallSignal,endCallSignal,expireCallSignal,acceptCallSignal,confirmCallConnected} from '../lib/calls'
const state=vi.hoisted(()=>({incoming:null as null|((snapshot:unknown)=>void),signal:null as null|((snapshot:unknown)=>void)}))
vi.mock('../lib/firebase',()=>({firestoreDb:{}}))
vi.mock('firebase/firestore',()=>({
 collection:vi.fn((...path:unknown[])=>({path})),doc:vi.fn((...path:unknown[])=>({path})),query:vi.fn((...path:unknown[])=>({path})),where:vi.fn((...path:unknown[])=>({path})),
 getDoc:vi.fn(async()=>({exists:()=>true,data:()=>({displayName:'QA member'})})),getDocFromServer:vi.fn(),
 onSnapshot:vi.fn((ref:unknown,options:unknown,next?:(s:unknown)=>void)=>{const callback=typeof options==='function'?options as (s:unknown)=>void:next!;if(JSON.stringify(ref).includes('calleeId'))state.incoming=callback;else state.signal=callback;return vi.fn()})
}))
vi.mock('../lib/calls',async original=>({...await original<typeof import('../lib/calls')>(),createCallSignal:vi.fn(async()=> 'qa-call'),confirmCallConnected:vi.fn(async()=>undefined),acceptCallSignal:vi.fn(async()=>undefined),endCallSignal:vi.fn(async()=>undefined),expireCallSignal:vi.fn(async()=>true),gatheredDescription:vi.fn(async()=> 'v=0 synthetic SDP')}))
const target={uid:'peer',username:'peer',displayName:'QA peer',photoURL:''}
const track={enabled:true,stop:vi.fn()}
let lastPeer:FakePeer|null=null
class FakeChannel {
 label='chater-camera-v1';readyState='open'
 onopen:(()=>void)|null=null;onmessage:((event:{data:unknown})=>void)|null=null;onclose:(()=>void)|null=null
 send=vi.fn();close=vi.fn()
}
const makeVideo=(id:string,facing:'user'|'environment')=>{
 const t=Object.assign(new EventTarget(),{enabled:true,kind:'video',muted:false,readyState:'live',getSettings:()=>({deviceId:id,facingMode:facing}),stop:vi.fn(),onended:null})
 return t
}
const videoStream=(audio:unknown|null,video:ReturnType<typeof makeVideo>|null)=>{
 const tracks:unknown[]=video?[...(audio?[audio]:[]),video]:(audio?[audio]:[])
 return {getTracks:()=>tracks.slice(),getAudioTracks:()=>tracks.filter(t=>t===audio),getVideoTracks:()=>tracks.filter(t=>t!==audio),removeTrack:(t:unknown)=>{const i=tracks.indexOf(t);if(i>=0)tracks.splice(i,1)},addTrack:(t:unknown)=>tracks.push(t)}
}

const rememberPeer=(value:FakePeer)=>{lastPeer=value}
class FakePeer{
 connectionState='new';signalingState='have-local-offer';remoteDescription:unknown=null
 ontrack:((event:unknown)=>void)|null=null;ondatachannel:((event:{channel:FakeChannel})=>void)|null=null;onconnectionstatechange:(()=>void)|null=null
 videoSender={replaceTrack:vi.fn<(track:unknown)=>Promise<void>>(async()=>undefined)}
 channel=new FakeChannel()
 createDataChannel=vi.fn(()=>this.channel)
 addTrack=vi.fn((track:unknown)=>(track as {kind?:string})?.kind==='video'?this.videoSender:{})
 close=vi.fn()
 setRemoteDescription=vi.fn(async(value:unknown)=>{this.remoteDescription=value})
 constructor(){rememberPeer(this)}
}
const media=vi.fn<(_constraints:MediaStreamConstraints)=>Promise<unknown>>(async()=>({getTracks:()=>[track],getAudioTracks:()=>[track],getVideoTracks:()=>[]}))
const signal=(data:Record<string,unknown>)=>({id:'qa-call',exists:()=>true,data:()=>data})
const call=(status='ringing')=>({callerId:'peer',calleeId:'alice',conversationId:'alice__peer',kind:'voice',state:status,createdAt:Date.now(),offer:'v=0 offer'})
describe('Chater call controls',()=>{
 beforeEach(()=>{vi.clearAllMocks();media.mockImplementation(async()=>({getTracks:()=>[track],getAudioTracks:()=>[track],getVideoTracks:()=>[]}));track.enabled=true;state.incoming=null;state.signal=null;lastPeer=null;Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:media}});vi.stubGlobal('RTCPeerConnection',FakePeer)})
 afterEach(()=>{cleanup();vi.useRealTimers();localStorage.clear();vi.unstubAllGlobals();Reflect.deleteProperty(navigator,'mediaDevices')})
 it('rings only after a real offer write and labels connected only after RTC connects',async()=>{
  const notifyCall=vi.fn()
  render(<ChaterCalls uid="alice" blocked={[]} request={{target,kind:'voice',requestId:1}} consume={vi.fn()} notifyCall={notifyCall}/>)
  await screen.findByText('Calling…')
  expect(notifyCall).toHaveBeenCalledWith('qa-call')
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
 it('routes connected call playback only, without restarting capture or signaling',async()=>{
  const sinks=new WeakMap<HTMLMediaElement,string>()
  const route=vi.fn(async function(this:HTMLMediaElement,id:string){sinks.set(this,id)})
  const pick=vi.fn(async()=>({kind:'audiooutput',deviceId:'headset',label:'Headset'}))
  Object.defineProperty(HTMLMediaElement.prototype,'setSinkId',{configurable:true,value:route})
  Object.defineProperty(HTMLMediaElement.prototype,'sinkId',{configurable:true,get:function(this:HTMLMediaElement){return sinks.get(this)||''}})
  Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:media,selectAudioOutput:pick}})
  try{
   const {container}=render(<ChaterCalls uid="alice" blocked={[]} request={{target,kind:'voice',requestId:1}} consume={vi.fn()}/>)
   await screen.findByText('Calling…')
   expect(screen.queryByRole('button',{name:'Audio output'})).not.toBeInTheDocument()
   act(()=>state.signal?.(signal({...call('accepted'),callerId:'alice',calleeId:'peer',answer:'v=0 answer'})))
   act(()=>{lastPeer!.connectionState='connected';lastPeer!.onconnectionstatechange?.()})
   fireEvent.click(screen.getByRole('button',{name:'Audio output'}))
   expect(pick).not.toHaveBeenCalled()
   fireEvent.click(screen.getByRole('button',{name:'Choose output'}))
   await screen.findByText('Audio output selected: Headset.')
   expect(route.mock.contexts[0]).toBe(container.querySelector('audio'))
   expect(route).toHaveBeenCalledWith('headset')
   expect(media).toHaveBeenCalledTimes(1);expect(createCallSignal).toHaveBeenCalledTimes(1)
   expect(track.stop).not.toHaveBeenCalled()
   fireEvent.click(screen.getByRole('button',{name:'End call'}))
   expect(screen.queryByRole('button',{name:'Audio output'})).not.toBeInTheDocument()
   expect(track.stop).toHaveBeenCalled()
  }finally{
   Reflect.deleteProperty(HTMLMediaElement.prototype,'setSinkId');Reflect.deleteProperty(HTMLMediaElement.prototype,'sinkId')
  }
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
 it('waits for a confirmed timeout marker before dismissing the incoming overlay, without a generic end write',async()=>{
  localStorage.setItem('chater:missed-call-alerts:alice','true')
  render(<ChaterCalls uid="alice" blocked={[]} request={null} consume={vi.fn()}/>)
  const ringing={...call(),createdAt:Date.now()-89000}
  act(()=>state.incoming?.({metadata:{fromCache:false},docs:[signal(ringing)]}))
  await screen.findByRole('button',{name:'Accept call'})
  const ended={...ringing,state:'ended',endReason:'timeout',endedAt:ringing.createdAt+90000,offer:undefined}
  act(()=>state.signal?.({...signal(ended),metadata:{fromCache:false,hasPendingWrites:true}}))
  expect(screen.getByRole('button',{name:'Accept call'})).toBeInTheDocument()
  act(()=>state.signal?.({...signal(ended),metadata:{fromCache:false,hasPendingWrites:false}}))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(endCallSignal).not.toHaveBeenCalled()
 })
 it('uses the timeout transaction rather than overwriting an answer with a generic ended signal',async()=>{
  vi.useFakeTimers()
  render(<ChaterCalls uid="alice" blocked={[]} request={null} consume={vi.fn()}/>)
  act(()=>state.incoming?.({metadata:{fromCache:false},docs:[signal({...call(),createdAt:Date.now()-89000})]}))
  await act(async()=>{await vi.advanceTimersByTimeAsync(6000)})
  expect(expireCallSignal).toHaveBeenCalledWith({},'qa-call','alice')
  expect(endCallSignal).not.toHaveBeenCalled()
  expect(screen.getByText('Missed call.')).toBeInTheDocument()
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
 it('switches the physical video track without touching the microphone and sends camera state',async()=>{
  const front=makeVideo('front','user'),rear=makeVideo('rear','environment'),backOn=makeVideo('rear','environment')
  const initial=videoStream(track,front)
  media.mockResolvedValueOnce(initial).mockResolvedValueOnce(videoStream(null,rear)).mockResolvedValueOnce(videoStream(null,backOn))
  render(<ChaterCalls uid="alice" blocked={[]} request={{target:{...target,photoURL:'https://example.test/avatar.png'},kind:'video',requestId:1}} consume={vi.fn()} selfPhoto="https://example.test/me.png"/>)
  await screen.findByText('Calling…')
  act(()=>state.signal?.(signal({...call('accepted'),callerId:'alice',calleeId:'peer',kind:'video',answer:'v=0 answer'})))
  act(()=>{lastPeer!.connectionState='connected';lastPeer!.onconnectionstatechange?.()})
  fireEvent.click(screen.getByRole('button',{name:'Switch camera'}))
  await waitFor(()=>expect(lastPeer?.videoSender.replaceTrack).toHaveBeenLastCalledWith(rear))
  expect(front.stop).toHaveBeenCalled()
  expect(media).toHaveBeenLastCalledWith({audio:false,video:expect.objectContaining({facingMode:{exact:'environment'}})})
  expect(track.stop).not.toHaveBeenCalled()
  expect(lastPeer?.channel.send).toHaveBeenLastCalledWith('camera:on')
  fireEvent.click(screen.getByRole('button',{name:'Turn camera off'}))
  await screen.findByLabelText('Your camera is off')
  expect(rear.stop).toHaveBeenCalled()
  expect(lastPeer?.videoSender.replaceTrack).toHaveBeenLastCalledWith(null)
  expect(lastPeer?.channel.send).toHaveBeenLastCalledWith('camera:off')
  expect(screen.getByLabelText('Your camera is off').querySelector('img')).toHaveAttribute('src','https://example.test/me.png')
  expect(track.stop).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'Turn camera on'}))
  await waitFor(()=>expect(lastPeer?.videoSender.replaceTrack).toHaveBeenLastCalledWith(backOn))
  expect(screen.queryByLabelText('Your camera is off')).not.toBeInTheDocument()
  expect(track.stop).not.toHaveBeenCalled()
 })
 it('shows the remote contact avatar when the peer signals camera off, and restores video on camera on',async()=>{
  const front=makeVideo('front','user'),remote=makeVideo('remote','user')
  media.mockResolvedValueOnce(videoStream(track,front))
  render(<ChaterCalls uid="alice" blocked={[]} request={{target:{...target,photoURL:'https://example.test/avatar.png'},kind:'video',requestId:1}} consume={vi.fn()}/>)
  await screen.findByText('Calling…')
  vi.spyOn(HTMLMediaElement.prototype,'play').mockResolvedValue(undefined)
  act(()=>lastPeer?.ontrack?.({track:remote,streams:[videoStream(null,remote)]}))
  expect(screen.queryByLabelText('Waiting for remote video')).not.toBeInTheDocument()
  act(()=>lastPeer?.channel.onmessage?.({data:'camera:off'}))
  expect(screen.getByLabelText('Remote camera off').querySelector('img')).toHaveAttribute('src','https://example.test/avatar.png')
  expect(document.querySelector('.chater-call-remote')).toHaveClass('hidden-picture')
  act(()=>lastPeer?.channel.onmessage?.({data:'camera:on'}))
  expect(screen.queryByLabelText('Remote camera off')).not.toBeInTheDocument()
  expect(document.querySelector('.chater-call-remote')).not.toHaveClass('hidden-picture')
  vi.restoreAllMocks()
 })
 it('releases a replacement camera that arrives after ending the call',async()=>{
  const front=makeVideo('front','user'),late=makeVideo('rear','environment')
  let resolveCamera:(stream:unknown)=>void=()=>undefined
  media.mockResolvedValueOnce(videoStream(track,front)).mockImplementationOnce(()=>new Promise(resolve=>{resolveCamera=resolve}))
  render(<ChaterCalls uid="alice" blocked={[]} request={{target,kind:'video',requestId:1}} consume={vi.fn()}/>)
  await screen.findByText('Calling…')
  act(()=>state.signal?.(signal({...call('accepted'),callerId:'alice',calleeId:'peer',kind:'video',answer:'v=0 answer'})))
  act(()=>{lastPeer!.connectionState='connected';lastPeer!.onconnectionstatechange?.()})
  fireEvent.click(screen.getByRole('button',{name:'Switch camera'}))
  await waitFor(()=>expect(media).toHaveBeenCalledTimes(2))
  fireEvent.click(screen.getByRole('button',{name:'End call'}))
  await act(async()=>resolveCamera(videoStream(null,late)))
  expect(late.stop).toHaveBeenCalled()
  expect(lastPeer?.videoSender.replaceTrack).not.toHaveBeenCalledWith(late)
  expect(track.stop).toHaveBeenCalled()
 })
 it('restores the previous camera safely if there is no rear camera',async()=>{
  const front=makeVideo('front','user'),restored=makeVideo('front','user')
  media.mockResolvedValueOnce(videoStream(track,front)).mockRejectedValueOnce(Object.assign(new Error('No rear camera'),{name:'OverconstrainedError'})).mockResolvedValueOnce(videoStream(null,restored))
  render(<ChaterCalls uid="alice" blocked={[]} request={{target,kind:'video',requestId:1}} consume={vi.fn()}/>)
  await screen.findByText('Calling…')
  act(()=>state.signal?.(signal({...call('accepted'),callerId:'alice',calleeId:'peer',kind:'video',answer:'v=0 answer'})))
  act(()=>{lastPeer!.connectionState='connected';lastPeer!.onconnectionstatechange?.()})
  fireEvent.click(screen.getByRole('button',{name:'Switch camera'}))
  expect(await screen.findByText('Could not switch cameras. The previous camera is still on.')).toBeInTheDocument()
  expect(lastPeer?.videoSender.replaceTrack).toHaveBeenLastCalledWith(restored)
  expect(track.stop).not.toHaveBeenCalled()
 })
 it('accepts the caller camera channel on the receiving side and displays the caller icon',async()=>{
  const front=makeVideo('front','user')
  media.mockResolvedValueOnce(videoStream(track,front))
  render(<ChaterCalls uid="alice" blocked={[]} request={null} consume={vi.fn()}/>)
  act(()=>state.incoming?.({metadata:{fromCache:false},docs:[signal({...call(),kind:'video'})]}))
  fireEvent.click(await screen.findByRole('button',{name:'Accept call'}))
  await waitFor(()=>expect(acceptCallSignal).toHaveBeenCalled())
  expect(lastPeer?.createDataChannel).not.toHaveBeenCalled()
  const channel=new FakeChannel()
  act(()=>lastPeer?.ondatachannel?.({channel}))
  expect(channel.send).toHaveBeenCalledWith('camera:on')
  act(()=>channel.onmessage?.({data:'camera:off'}))
  expect(await screen.findByLabelText('Remote camera off')).toBeInTheDocument()
  act(()=>channel.onmessage?.({data:'camera:on'}))
  expect(screen.queryByLabelText('Remote camera off')).not.toBeInTheDocument()
 })
})
