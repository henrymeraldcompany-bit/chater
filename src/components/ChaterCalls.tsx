import {useInterfaceLanguage} from '../lib/interfaceLanguage'
import {resolveChaterMedia} from '../lib/media'
import CallAudioOutput from './CallAudioOutput'
import CallVideoDataSaver from './CallVideoDataSaver'
import CallAudioDataSaver from './CallAudioDataSaver'
import {useCallConnectionQuality} from '../lib/callConnectionQuality'
import CallConnectionPanel from './CallConnectionPanel'
import {useCallback,useEffect,useRef,useState} from 'react'
import {SwitchCamera,RefreshCw,MonitorUp,MonitorOff,Mic,MicOff,Phone,PhoneOff,Video,VideoOff,X} from 'lucide-react'
import {collection,doc,getDoc,getDocFromServer,onSnapshot,query,where} from 'firebase/firestore'
import {timestampToMillis} from '../lib/chat'
import {firestoreDb} from '../lib/firebase'
import {acceptCallSignal,confirmCallConnected,requestCallRestart,offerCallRestart,answerCallRestart,callIsFresh,createCallSignal,endCallSignal,expireCallSignal,confirmedMissedCall,CALL_RING_MS,gatheredDescription,readCall,type CallKind,type CallRequest,type CallSignal} from '../lib/calls'

import {createCallIceRecovery,ICE_RECOVERY_MS} from '../lib/callIceRecovery'
import {dismissCallPush} from '../lib/callPush'
import {wantsMissedCallAlerts} from '../lib/missedCallAlerts'
import {CAMERA_CHANNEL,SCREEN_ON,cameraSelection,decodeCameraState,openCallCamera,oppositeCamera,publishCameraState,type CameraSelection} from '../lib/callCamera'

const trackEnded=(track:MediaStreamTrack)=>track.readyState==='ended'
type Phase='incoming'|'preparing'|'ringing'|'connecting'|'connected'|'ended'
type Session={id:string|null;peerId:string;name:string;photo:string;kind:CallKind;phase:Phase;incoming?:CallSignal;notice?:string}
export default function ChaterCalls({uid,request,consume,blocked,selfPhoto='',selfName='You',notifyCall,notifyMissed}:{uid:string;request:CallRequest|null;consume:()=>void;blocked:string[];selfPhoto?:string;selfName?:string;notifyCall?:(id:string)=>void;notifyMissed?:(id:string)=>void}){
 const {language,t,systemNotice}=useInterfaceLanguage()
 const db=firestoreDb
 const [session,setSession]=useState<Session|null>(null)
 const active=useRef<Session|null>(null)
 const peer=useRef<RTCPeerConnection|null>(null)
 const local=useRef<MediaStream|null>(null)
 const remote=useRef<MediaStream|null>(null)
 const cameraSender=useRef<RTCRtpSender|null>(null)
 const audioSender=useRef<RTCRtpSender|null>(null)
 const cameraTrack=useRef<MediaStreamTrack|null>(null)
 const shareTrack=useRef<MediaStreamTrack|null>(null)
 const screenActive=useRef(false)
 const cameraChoice=useRef<CameraSelection>({facing:'user'})
 const cameraState=useRef(true)
 const cameraOperation=useRef(false)
 const cameraChannel=useRef<RTCDataChannel|null>(null)
 const unwatchVideo=useRef<(()=>void)|null>(null)
 const unsubscribe=useRef<(()=>void)|null>(null)
 const remoteAnswerApplied=useRef(false)
 const connectionConfirmed=useRef(false)
 const accepting=useRef(false)
 const timer=useRef<ReturnType<typeof setTimeout>|null>(null)
 const generation=useRef(0)
 const disconnectDeadline=useRef(0)
 const recovery=useRef<ReturnType<typeof createCallIceRecovery>|null>(null)
 const recoveryGrace=useRef<ReturnType<typeof setTimeout>|null>(null)
 const clearRecoveryGrace=useCallback(()=>{if(recoveryGrace.current!==null){clearTimeout(recoveryGrace.current);recoveryGrace.current=null}},[])
 const connectionQuality=useCallConnectionQuality(peer,session?.id||'',session?.phase==='connected')
 const [connectedAt,setConnectedAt]=useState(0)
 const [now,setNow]=useState(Date.now())
 const [muted,setMuted]=useState(false)
 const [cameraOff,setCameraOff]=useState(true)
 const [cameraBusy,setCameraBusy]=useState(false)
 const [cameraFacing,setCameraFacing]=useState<CameraSelection['facing']>('user')
 const [cameraNotice,setCameraNotice]=useState('')
 const [sharing,setSharing]=useState(false)
 const [sharePending,setSharePending]=useState(false)
 const [remoteSharing,setRemoteSharing]=useState(false)
 const [remoteCameraOff,setRemoteCameraOff]=useState<boolean|null>(null)
 const [remoteVideoReady,setRemoteVideoReady]=useState(false)
 const [mediaVersion,setMediaVersion]=useState(0)
 const localVideo=useRef<HTMLVideoElement|null>(null)
 const remoteMedia=useRef<HTMLVideoElement|HTMLAudioElement|null>(null)
 const blockedRef=useRef(blocked);blockedRef.current=blocked
 const consumeRef=useRef(consume);consumeRef.current=consume
 const notifyRef=useRef(notifyCall);notifyRef.current=notifyCall
 const missedNotifyRef=useRef(notifyMissed);missedNotifyRef.current=notifyMissed
 const notifiedTimeout=useRef(new Set<string>())
 const notifyConfirmedTimeout=useCallback((id:string)=>{if(notifiedTimeout.current.has(id))return;notifiedTimeout.current.add(id);missedNotifyRef.current?.(id)},[])
 const update=useCallback((value:Session|null)=>{active.current=value;setSession(value)},[])
 const patch=useCallback((data:Partial<Session>)=>{if(active.current)update({...active.current,...data})},[update])
 const changeCameraState=useCallback((off:boolean)=>{
  cameraState.current=off;setCameraOff(off);publishCameraState(cameraChannel.current,off,screenActive.current)
 },[])
 const installCameraChannel=useCallback((channel:RTCDataChannel,epoch:number)=>{
  if(channel.label!==CAMERA_CHANNEL||epoch!==generation.current||cameraChannel.current){channel.close();return}
  cameraChannel.current=channel
  channel.onopen=()=>{if(epoch===generation.current)publishCameraState(channel,cameraState.current,screenActive.current)}
  channel.onmessage=event=>{if(epoch!==generation.current)return;const value=decodeCameraState(event.data);if(value!==null){setRemoteCameraOff(value);setRemoteSharing(false)}else if(event.data===SCREEN_ON){setRemoteCameraOff(false);setRemoteSharing(true)}}
  channel.onclose=()=>{if(epoch===generation.current&&cameraChannel.current===channel){cameraChannel.current=null;setRemoteCameraOff(null);setRemoteSharing(false)}}
  if(channel.readyState==='open')publishCameraState(channel,cameraState.current,screenActive.current)
 },[])
 const watchRemoteVideo=useCallback((track:MediaStreamTrack,epoch:number)=>{
  unwatchVideo.current?.()
  const refresh=()=>{if(epoch===generation.current)setRemoteVideoReady(track.readyState!=='ended'&&!track.muted)}
  track.addEventListener('mute',refresh);track.addEventListener('unmute',refresh);track.addEventListener('ended',refresh)
  unwatchVideo.current=()=>{track.removeEventListener('mute',refresh);track.removeEventListener('unmute',refresh);track.removeEventListener('ended',refresh)}
  refresh()
 },[])
 const observeLocalCamera=useCallback((track:MediaStreamTrack,epoch:number)=>{
  track.onended=()=>{if(epoch===generation.current&&cameraTrack.current===track){cameraTrack.current=null;local.current?.removeTrack(track);changeCameraState(true);setCameraNotice('Your camera stopped. Tap Camera on to reconnect it.');setMediaVersion(v=>v+1)}}
 },[changeCameraState])
 const clearTimer=useCallback(()=>{if(timer.current!==null){clearTimeout(timer.current);timer.current=null}},[])
 const stopMedia=useCallback(()=>{
  clearTimer();clearRecoveryGrace();recovery.current?.stop();recovery.current=null;disconnectDeadline.current=0;unsubscribe.current?.();unsubscribe.current=null
  if(cameraChannel.current){cameraChannel.current.onopen=null;cameraChannel.current.onmessage=null;cameraChannel.current.onclose=null;cameraChannel.current.close();cameraChannel.current=null}
  unwatchVideo.current?.();unwatchVideo.current=null
  if(peer.current){peer.current.ontrack=null;peer.current.ondatachannel=null;peer.current.onconnectionstatechange=null;peer.current.close();peer.current=null}
  if(cameraTrack.current)cameraTrack.current.onended=null
  if(shareTrack.current){shareTrack.current.onended=null;shareTrack.current.enabled=false;shareTrack.current.stop();local.current?.removeTrack(shareTrack.current);shareTrack.current=null}
  screenActive.current=false
  cameraSender.current=null;audioSender.current=null;cameraTrack.current=null;cameraOperation.current=false;cameraState.current=true
  local.current?.getTracks().forEach(track=>track.stop());local.current=null;remote.current=null;remoteAnswerApplied.current=false;connectionConfirmed.current=false;accepting.current=false
 },[clearTimer,clearRecoveryGrace])
 const finish=useCallback((notice:string,sendState?:'ended'|'declined')=>{
  const id=active.current?.id
  generation.current++;stopMedia()
  if(id)void dismissCallPush(id)
  if(db&&id&&sendState)void endCallSignal(db,id,sendState).catch(()=>undefined)
  patch({phase:'ended',notice})
 },[db,stopMedia,patch])
 const close=useCallback(()=>{generation.current++;stopMedia();update(null)},[stopMedia,update])
 const timeoutRing=useCallback(()=>{
  const call=active.current,id=call?.id
  if(!db||!id||!call||!['ringing','incoming'].includes(call.phase))return
  const epoch=generation.current
  void expireCallSignal(db,id,uid).then(changed=>{
   if(epoch!==generation.current||active.current?.id!==id)return
   if(changed){
    // The confirmed timeout closes a callee's ringing overlay; the separate
    // opt-in foreground alert can then show the actual missed call.
    if(call.incoming){if(wantsMissedCallAlerts(uid)){void dismissCallPush(id);close()}else finish('Missed call.')}
    else {notifyConfirmedTimeout(id);finish('No answer.')}
   }
   // Another participant may have answered or ended first; track() owns
   // that result. Never turn a lost timeout race into a generic end write.
  }).catch(()=>{
   if(epoch===generation.current&&active.current?.id===id&&['ringing','incoming'].includes(active.current.phase))finish('Call expired or could not be confirmed.')
  })
 },[db,uid,close,finish,notifyConfirmedTimeout])
 const arm=useCallback((ms:number,message:string)=>{clearTimer();timer.current=setTimeout(()=>finish(message,'ended'),ms)},[clearTimer,finish])
 const track=useCallback((id:string,caller:boolean)=>{
  if(!db)return
  unsubscribe.current?.()
  unsubscribe.current=onSnapshot(doc(db,'calls',id),{includeMetadataChanges:true},snapshot=>{
   if(active.current?.id!==id)return
   const call=snapshot.exists()?readCall(snapshot.id,snapshot.data()):null
   if(!call||call.callerId!==(caller?uid:active.current.peerId)||call.calleeId!==(caller?active.current.peerId:uid)){finish('This call is no longer available.');return}
   if(call.state==='ended'||call.state==='declined'){
    if(call.endReason==='timeout'){
     if(snapshot.metadata?.fromCache!==false||snapshot.metadata.hasPendingWrites)return
     if(!caller&&confirmedMissedCall(call,uid)){if(wantsMissedCallAlerts(uid)){void dismissCallPush(id);close()}else finish('Missed call.');return}
     if(caller&&confirmedMissedCall(call,call.calleeId)){notifyConfirmedTimeout(id);finish('No answer.');return}
    }
    finish(call.state==='declined'?'Call declined.':'Call ended.');return
   }
   if(!caller&&call.state==='accepted'&&!accepting.current&&active.current?.phase==='incoming'){finish('Answered on another device.');return}
   if(call.state==='accepted'&&snapshot.metadata?.fromCache===false&&!snapshot.metadata.hasPendingWrites&&connectionConfirmed.current){
    recovery.current?.observe(call)
   }
   if(caller&&call.state==='accepted'&&call.answer&&peer.current&&!remoteAnswerApplied.current){
    remoteAnswerApplied.current=true
    patch({phase:'connecting'});arm(35000,'Could not connect. This network may require a call relay.')
    const current=peer.current
    void current.setRemoteDescription({type:'answer',sdp:call.answer}).catch(()=>finish('Unable to connect to the other device.','ended'))
   }
  },()=>finish('Call signaling lost. Check your connection.'))
 },[db,uid,finish,patch,arm,close,notifyConfirmedTimeout])
 const confirmConnection=useCallback(()=>{
  const current=active.current
  if(!db||!current?.id||connectionConfirmed.current||accepting.current||peer.current?.connectionState!=='connected')return
  connectionConfirmed.current=true
  void confirmCallConnected(db,current.id,!current.incoming).catch(()=>{if(active.current?.id===current.id)connectionConfirmed.current=false})
 },[db])
 const prepare=useCallback(async(kind:CallKind,epoch:number)=>{
  if(!navigator.mediaDevices?.getUserMedia||typeof RTCPeerConnection==='undefined')throw Error('Voice and video calls are not supported in this browser.')
  const stream=await navigator.mediaDevices.getUserMedia({audio:true,video:kind==='video'?{facingMode:'user',width:{ideal:640},height:{ideal:480}}:false})
  if(epoch!==generation.current){stream.getTracks().forEach(t=>t.stop());throw Error('Call cancelled.')}
  local.current=stream;setMuted(false);setCameraBusy(false);setCameraNotice('');setRemoteCameraOff(null);setRemoteVideoReady(false);setSharing(false);setSharePending(false);setRemoteSharing(false)
  const initialCamera=stream.getVideoTracks()[0]
  if(kind==='video'&&!initialCamera)throw Error('No video camera is available.')
  cameraTrack.current=initialCamera??null
  cameraChoice.current=initialCamera?cameraSelection(initialCamera,'user'):{facing:'user'}
  setCameraFacing(cameraChoice.current.facing);changeCameraState(!initialCamera)
  if(initialCamera)observeLocalCamera(initialCamera,epoch)
  setMediaVersion(v=>v+1)
  const pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]})
  peer.current=pc
  const audioTracks=stream.getAudioTracks()
  stream.getTracks().forEach(t=>{const sender=pc.addTrack(t,stream);if(t===initialCamera)cameraSender.current=sender;else if(audioTracks.length===1&&t===audioTracks[0])audioSender.current=sender})
  if(kind==='video'){
   pc.ondatachannel=event=>installCameraChannel(event.channel,epoch)
   // Only the caller creates the negotiated reliable ordered channel.
   // Older clients may not send it; remote track mute/unmute is the fallback.
   if(!active.current?.incoming&&typeof pc.createDataChannel==='function'){
    try{installCameraChannel(pc.createDataChannel(CAMERA_CHANNEL),epoch)}catch{/* media can still connect */}
   }
  }
  pc.ontrack=event=>{
   if(epoch!==generation.current)return
   if(event.streams[0])remote.current=event.streams[0]
   else{if(!remote.current)remote.current=new MediaStream();remote.current.addTrack(event.track)}
   if(event.track.kind==='video')watchRemoteVideo(event.track,epoch)
   setMediaVersion(v=>v+1)
  }
  let everConnected=false
  const currentId=()=>{const id=active.current?.id;if(!db||!id||epoch!==generation.current||peer.current!==pc)throw Error('Call cancelled.');return id}
  if(db)recovery.current=createCallIceRecovery(pc,!active.current?.incoming,{
   request:()=>requestCallRestart(db,currentId()),
   offer:sdp=>offerCallRestart(db,currentId(),sdp),
   answer:sdp=>answerCallRestart(db,currentId(),sdp)
  },{
   current:()=>epoch===generation.current&&peer.current===pc&&!!active.current?.id&&everConnected,
   begin:()=>{clearRecoveryGrace();disconnectDeadline.current=Date.now()+ICE_RECOVERY_MS;patch({phase:'connecting',notice:'Reconnecting…'});arm(ICE_RECOVERY_MS,'Connection lost after a reconnection attempt.')},
   settle:()=>{if(pc.connectionState==='connected')pc.onconnectionstatechange?.(new Event('connectionstatechange'))},
   fail:()=>finish('Unable to reconnect. Try a stronger network.','ended')
  })
  pc.onconnectionstatechange=()=>{
   if(epoch!==generation.current)return
   if(pc.connectionState==='connected'){everConnected=true;if(recovery.current?.pending())return;disconnectDeadline.current=0;clearRecoveryGrace();clearTimer();patch({phase:'connected',notice:undefined});setConnectedAt(previous=>previous||Date.now());setNow(Date.now());confirmConnection()}
   else if(pc.connectionState==='closed')finish('Connection closed.','ended')
   else if(pc.connectionState==='disconnected'||pc.connectionState==='failed'){
    if(recovery.current?.pending())return
    if(pc.connectionState==='failed'&&everConnected&&recovery.current?.start())return
    // Legacy peers retain the bounded passive recovery. Compatible peers may
    // negotiate once after a short grace period, using the same media tracks.
    if(everConnected&&!disconnectDeadline.current&&pc.connectionState==='disconnected'){
     disconnectDeadline.current=Date.now()+15000;patch({phase:'connecting',notice:'Reconnecting…'});arm(15000,'Connection lost.')
     recoveryGrace.current=setTimeout(()=>{recoveryGrace.current=null;if(epoch===generation.current&&peer.current===pc&&['disconnected','failed'].includes(pc.connectionState))recovery.current?.start()},3000)
    }else if(pc.connectionState==='failed'&&!disconnectDeadline.current)finish('Connection failed. Try another network; some networks require a relay.','ended')
   }
  }
  return pc
 },[db,arm,clearTimer,clearRecoveryGrace,finish,patch,confirmConnection,changeCameraState,observeLocalCamera,installCameraChannel,watchRemoteVideo])
 const outgoing=useCallback(async(req:CallRequest)=>{
  if(!db||active.current){return}
  if(blockedRef.current.includes(req.target.uid))return
  const epoch=++generation.current
  setConnectedAt(0);setCameraOff(true);setRemoteCameraOff(null);setRemoteVideoReady(false);setCameraNotice('');update({id:null,peerId:req.target.uid,name:req.target.displayName,photo:req.target.photoURL,kind:req.kind,phase:'preparing'})
  try{
   const pc=await prepare(req.kind,epoch)
   const offer=await gatheredDescription(pc,'offer')
   if(epoch!==generation.current)return
   const id=await (req.inviteCode?createCallSignal(db,uid,req.target.uid,req.kind,offer,req.inviteCode):createCallSignal(db,uid,req.target.uid,req.kind,offer))
   if(epoch!==generation.current){void endCallSignal(db,id).catch(()=>undefined);return}
   patch({id,phase:'ringing'});track(id,true);clearTimer();timer.current=setTimeout(timeoutRing,CALL_RING_MS+250);notifyRef.current?.(id)
  }catch(error){if(epoch===generation.current)finish(error instanceof Error?error.message:'Unable to make this call.')}
 },[db,uid,prepare,patch,update,track,clearTimer,timeoutRing,finish])
 useEffect(()=>{if(request){consumeRef.current();void outgoing(request)}},[request,outgoing])
 useEffect(()=>{
  if(!db)return
  const q=query(collection(db,'calls'),where('calleeId','==',uid),where('state','==','ringing'))
  let alive=true
  const stop=onSnapshot(q,snapshot=>{
   if(!alive||active.current)return
   const candidates=snapshot.docs.map(d=>readCall(d.id,d.data())).filter((c):c is CallSignal=>!!c&&!!c.offer&&callIsFresh(c)&&!blockedRef.current.includes(c.callerId))
   const candidate=candidates[0];if(!candidate)return
   const present=(call:CallSignal)=>{
   if(!alive||active.current||!call.offer||!callIsFresh(call)||blockedRef.current.includes(call.callerId))return
   const epoch=++generation.current
   setConnectedAt(0);setCameraOff(true);setRemoteCameraOff(null);setRemoteVideoReady(false);setCameraNotice('');update({id:call.id,peerId:call.callerId,name:'Chater member',photo:'',kind:call.kind,phase:'incoming',incoming:call})
   track(call.id,false);clearTimer();timer.current=setTimeout(timeoutRing,Math.max(1000,CALL_RING_MS+5000-(Date.now()-timestampToMillis(call.createdAt))))
   void getDoc(doc(db,'users',call.callerId)).then(profile=>{if(epoch===generation.current&&profile.exists()){const d=profile.data();patch({name:String(d.displayName||d.username||'Chater member'),photo:String(d.photoURL||'')})}}).catch(()=>undefined)
   }
   if(snapshot.metadata?.fromCache){void getDocFromServer(doc(db,'calls',candidate.id)).then(snap=>{const call=snap.exists()?readCall(snap.id,snap.data()):null;if(call)present(call)}).catch(()=>undefined)}
   else present(candidate)
  },()=>undefined)
  return()=>{alive=false;stop()}
 },[db,uid,update,track,patch,clearTimer,timeoutRing])
 const accept=async()=>{
  const current=active.current
  if(!db||current?.phase!=='incoming'||!current.incoming?.offer||!current.id)return
  if(!callIsFresh(current.incoming)){timeoutRing();return}
  const epoch=generation.current
  accepting.current=true;patch({phase:'preparing'});void dismissCallPush(current.id)
  try{
   const pc=await prepare(current.kind,epoch)
   await pc.setRemoteDescription({type:'offer',sdp:current.incoming.offer})
   const answer=await gatheredDescription(pc,'answer')
   if(generation.current!==epoch)return
   if(current.incoming.iceRestart===true)await acceptCallSignal(db,current.id,answer,true)
   else await acceptCallSignal(db,current.id,answer)
   accepting.current=false
   if(generation.current!==epoch)return
   if(pc.connectionState==='connected')confirmConnection()
   else{patch({phase:'connecting'});arm(35000,'Could not connect. This network may require a call relay.')}
  }catch(error){if(epoch===generation.current){
    try {const latest=await getDocFromServer(doc(db,'calls',current.id));if(latest.data()?.state==='accepted'){finish('Answered on another device.');return}}catch{/* Existing call can be closed if it is still ringing. */}
    finish(error instanceof Error?error.message:'Could not accept the call.','declined')
  }}
 }
 // The sender is retained while the physical camera is stopped/replaced;
 // no new microphone permission or SDP renegotiation is needed.
 const changeCamera=async(action:'toggle'|'switch')=>{
  const sender=cameraSender.current,stream=local.current
  if(!sender||!stream||cameraOperation.current||screenActive.current||active.current?.phase!=='connected')return
  const epoch=generation.current
  const stillCurrent=()=>generation.current===epoch&&local.current===stream&&cameraSender.current===sender
  const previous=cameraChoice.current
  const turnOff=action==='toggle'&&!cameraState.current
  if(action==='switch'&&cameraState.current)return
  cameraOperation.current=true;setCameraBusy(true);setCameraNotice('')
  const old=cameraTrack.current
  if(old){old.onended=null;old.enabled=false;stream.removeTrack(old);old.stop();cameraTrack.current=null}
  changeCameraState(true);setMediaVersion(v=>v+1)
  try{
   await sender.replaceTrack(null)
   if(!stillCurrent()||turnOff)return
   const requested:CameraSelection=action==='switch'?{facing:oppositeCamera(previous.facing)}:previous
   const attach=async(selection:CameraSelection,from?:CameraSelection)=>{
    const result=await openCallCamera(navigator.mediaDevices,selection,from)
    if(!stillCurrent()){result.track.stop();return false}
    try{await sender.replaceTrack(result.track)}catch(error){result.track.stop();throw error}
    if(!stillCurrent()){result.track.stop();return false}
    cameraTrack.current=result.track;cameraChoice.current=result.selection;stream.addTrack(result.track)
    observeLocalCamera(result.track,epoch);setCameraFacing(result.selection.facing);changeCameraState(false);setMediaVersion(v=>v+1)
    return true
   }
   try{await attach(requested,action==='switch'?previous:undefined)}
   catch(error){
    if(!stillCurrent())return
    if(action==='switch'&&error instanceof Error&&['NotAllowedError','SecurityError'].includes(error.name))setCameraNotice('Camera permission was denied. Your camera is off.')
    else if(action==='switch'){
     try{const restored=await attach(previous);if(restored)setCameraNotice('Could not switch cameras. The previous camera is still on.')}
     catch{if(stillCurrent())setCameraNotice('Could not switch cameras. Your camera is off; tap Camera on to retry.')}
    }else setCameraNotice(error instanceof Error&&error.name==='NotAllowedError'?'Camera permission was denied. Your camera is off.':'Could not turn on the camera. Tap Camera on to retry.')
   }
  }catch{if(stillCurrent())setCameraNotice('Your camera is off. The video connection could not be changed; try again.')}
  finally{if(stillCurrent()){cameraOperation.current=false;setCameraBusy(false)}}
 }
 // Stop capture immediately, including during reconnect. No camera is
 // reopened automatically; the user may explicitly turn it on afterwards.
 const stopSharing=async()=>{
  const track=shareTrack.current,sender=cameraSender.current,stream=local.current
  if(!track||!sender||!stream||!screenActive.current)return
  const epoch=generation.current
  const current=()=>epoch===generation.current&&local.current===stream&&cameraSender.current===sender
  screenActive.current=false;shareTrack.current=null;track.onended=null;track.enabled=false;track.stop();stream.removeTrack(track)
  cameraOperation.current=true;setCameraBusy(true);setSharing(false);changeCameraState(true);setMediaVersion(v=>v+1)
  setCameraNotice('Screen sharing stopped. Your camera is off.')
  try{await sender.replaceTrack(null)}catch{if(current())setCameraNotice('Screen capture stopped. The video connection could not be cleared; your camera remains off.')}
  finally{if(current()){cameraOperation.current=false;setCameraBusy(false)}}
 }
 const startSharing=async()=>{
  const sender=cameraSender.current,stream=local.current
  const devices=navigator.mediaDevices
  if(!sender||!stream||!devices?.getDisplayMedia||cameraOperation.current||screenActive.current||active.current?.kind!=='video'||active.current.phase!=='connected')return
  const epoch=generation.current
  const current=()=>epoch===generation.current&&local.current===stream&&cameraSender.current===sender
  cameraOperation.current=true;setCameraBusy(true);setSharePending(true);setCameraNotice('')
  let captured:MediaStreamTrack|null=null
  let replaced=false
  let captureEnded=false
  try{
   // This must run directly from the user's button click. The browser
   // chooses the surface; never request system audio or persist its identity.
   const display=await devices.getDisplayMedia({video:{width:{ideal:1280},height:{ideal:720},frameRate:{ideal:15,max:24}},audio:false})
   captured=display.getVideoTracks()[0]??null
   display.getTracks().filter(t=>t!==captured).forEach(t=>t.stop())
   if(!captured)throw Error('No screen video was available.')
   if(!current()||active.current?.phase!=='connected'){captured.stop();if(current())setCameraNotice('Screen sharing did not start while the call was reconnecting.');return}
   const track=captured
   // Do not transmit any frames before replacement and lifecycle checks.
   track.enabled=false;shareTrack.current=track
   track.onended=()=>{captureEnded=true;if(current()&&shareTrack.current===track&&screenActive.current)void stopSharing()}
   if(trackEnded(track))throw Error('Screen sharing ended before it started.')
   await sender.replaceTrack(track);replaced=true
   if(!current()){track.stop();return}
   const camera=cameraTrack.current
   if(camera){camera.onended=null;camera.enabled=false;stream.removeTrack(camera);camera.stop();cameraTrack.current=null}
   if(captureEnded||trackEnded(track)||active.current?.phase!=='connected'){
    track.onended=null;track.stop();shareTrack.current=null;changeCameraState(true);setMediaVersion(v=>v+1)
    await sender.replaceTrack(null)
    if(current())setCameraNotice('Screen sharing did not start. Your camera is off.')
    return
   }
   stream.addTrack(track);screenActive.current=true;track.enabled=true;setSharing(true);changeCameraState(false);setMediaVersion(v=>v+1)
  }catch(error){
   if(captured){captured.onended=null;captured.enabled=false;captured.stop();if(shareTrack.current===captured)shareTrack.current=null}
   if(current()){
    if(replaced){screenActive.current=false;setSharing(false);changeCameraState(true);setMediaVersion(v=>v+1);setCameraNotice('Screen capture stopped. Your camera is off.')}
    else setCameraNotice(error instanceof Error&&['NotAllowedError','AbortError'].includes(error.name)?'Screen sharing was cancelled or denied.':'Could not share this screen. Your camera setting is unchanged.')
   }
  }finally{if(current()){cameraOperation.current=false;setCameraBusy(false);setSharePending(false)}}
 }
 useEffect(()=>{if(session&&blocked.includes(session.peerId)&&session.phase!=='ended')finish('This account is blocked.','ended')},[blocked,session,finish])
 useEffect(()=>{if(!session)return;const back=(event:Event)=>{event.preventDefault();if(active.current?.phase==='ended')close();else finish('Call ended.',active.current?.incoming&&['incoming','preparing'].includes(active.current.phase)?'declined':'ended')};window.addEventListener('chater:android-back',back,true);return()=>window.removeEventListener('chater:android-back',back,true)},[session,close,finish])
 useEffect(()=>{if(session?.phase!=='connected')return;const interval=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(interval)},[session?.phase])
 useEffect(()=>{
  if(localVideo.current&&local.current)localVideo.current.srcObject=local.current
  if(remoteMedia.current&&remote.current){remoteMedia.current.srcObject=remote.current;void remoteMedia.current.play().catch(()=>undefined)}
 },[mediaVersion,session?.phase])
 // Page navigation/reload stops capture promptly. Network writes during pagehide
 // are best-effort only; the remote peer still has its bounded disconnect timeout.
 useEffect(()=>{
  const pagehide=()=>{if(active.current&&active.current.phase!=='ended')finish('Call ended when this page closed.','ended')}
  window.addEventListener('pagehide',pagehide)
  return()=>window.removeEventListener('pagehide',pagehide)
 },[finish])
 useEffect(()=>()=>{const id=active.current?.id;generation.current++;stopMedia();if(db&&id&&active.current?.phase!=='ended')void endCallSignal(db,id).catch(()=>undefined)},[db,stopMedia])
 if(!session)return null
 const duration=connectedAt?Math.max(0,Math.floor((now-connectedAt)/1000)):0
 const status=session.notice||({incoming:'Incoming '+session.kind+' call',preparing:'Preparing call…',ringing:'Calling…',connecting:'Connecting…',connected:Math.floor(duration/60)+':'+String(duration%60).padStart(2,'0'),ended:'Call ended.'}[session.phase])
 return <section className="chater-call-overlay" role="dialog" aria-modal="true" aria-label={t(session.kind==='video'?'video call':'voice call')} lang={language}>
  <div className="chater-call-main">{session.kind==='video'&&session.phase!=='incoming'&&session.phase!=='ended'?<div className="chater-call-video"><video className={remoteCameraOff===true||!remoteVideoReady?'chater-call-remote hidden-picture':'chater-call-remote'} ref={el=>{remoteMedia.current=el}} autoPlay playsInline/>{(remoteCameraOff===true||!remoteVideoReady)&&<div className="chater-call-remote-placeholder" aria-label={remoteCameraOff===true?t("Remote camera off"):t("Waiting for remote video")}><span className="chater-call-avatar">{session.photo?<img src={resolveChaterMedia(session.photo)} alt=""/>:session.name.slice(0,1)}</span><small>{remoteCameraOff===true?t("Camera off"):t("Waiting for video")}</small></div>}{remoteSharing&&remoteVideoReady&&remoteCameraOff!==true&&<span className="chater-screen-label remote" role="status">{t("Sharing screen")}</span>}<div className="chater-call-self-tile"><video className={!sharing&&cameraFacing==='user'?'mirror':''} ref={localVideo} autoPlay playsInline muted style={{visibility:cameraOff?'hidden':'visible'}}/>{sharing&&<span className="chater-screen-label local">{t("Your screen")}</span>}{cameraOff&&<div className="chater-call-self-placeholder" aria-label={t("Your camera is off")}>{selfPhoto?<img src={resolveChaterMedia(selfPhoto)} alt=""/>:selfName.slice(0,1)}<VideoOff size={14}/></div>}</div></div>:<><span className="chater-call-avatar">{session.photo?<img src={resolveChaterMedia(session.photo)} alt=""/>:session.name.slice(0,1)}</span>{session.kind==='voice'&&<audio ref={el=>{remoteMedia.current=el}} autoPlay/>}</>}
   <h2>{session.name}</h2><p role="status" lang={session.notice&&systemNotice(session.notice)===session.notice?undefined:language}>{session.notice?systemNotice(session.notice):session.phase==='incoming'?t(session.kind==='video'?'Incoming video call':'Incoming voice call'):systemNotice(status)}</p>{connectionQuality.weak&&session.phase==='connected'&&<p className="chater-connection-warning" role="status">{t("Connection may be weak. ")}{session.kind==='video'?t("Try Low-data video or turn off your camera."):t("Try a stronger network if audio breaks up.")}</p>}{sharing&&session.phase!=='ended'&&<p className="chater-sharing-indicator" role="status">{t("You are sharing your screen")}</p>}{cameraNotice&&session.phase!=='ended'&&<p className="chater-camera-notice" role="alert">{systemNotice(cameraNotice)}</p>}
   {session.phase==='connected'&&<button className="text-button" type="button" onClick={()=>void remoteMedia.current?.play().catch(()=>patch({notice:'Audio playback was blocked by this browser.'}))}>{t("Enable audio playback")}</button>}
  </div>
  {session.phase==='connected'&&session.id&&<CallConnectionPanel key={session.id+':network'} details={connectionQuality.details} video={session.kind==='video'}/>}
  {session.phase!=='incoming'&&session.phase!=='ended'&&<CallAudioOutput mediaRef={remoteMedia} enabled={session.phase==='connected'}/>}
  {session.id&&connectedAt>0&&session.phase!=='ended'&&audioSender.current&&<CallAudioDataSaver key={session.id+':audio'} sender={audioSender.current} enabled={session.phase==='connected'}/>}
  {session.kind==='video'&&session.id&&connectedAt>0&&session.phase!=='ended'&&cameraSender.current&&<CallVideoDataSaver key={session.id} sender={cameraSender.current} enabled={session.phase==='connected'&&!cameraBusy}/>}
  <div className={'chater-call-actions'+(session.kind==='video'&&typeof navigator.mediaDevices?.getDisplayMedia==='function'?' screen-share-capable':'')}>
   {session.phase==='incoming'?<><button className="call-end" type="button" aria-label={t("Decline call")} onClick={()=>finish('Call declined.','declined')}><PhoneOff size={26}/><span>{t("Decline")}</span></button><button className="call-accept" type="button" aria-label={t("Accept call")} onClick={()=>void accept()}><Phone size={26}/><span>{t("Accept")}</span></button></>:session.phase==='ended'?<button type="button" aria-label={t("Close call")} onClick={close}><X size={26}/><span>{t("Close")}</span></button>:<>{local.current&&<button type="button" aria-label={muted?t("Unmute microphone"):t("Mute microphone")} onClick={()=>{local.current?.getAudioTracks().forEach(t=>t.enabled=muted);setMuted(!muted)}}>{muted?<MicOff size={24}/>:<Mic size={24}/>}<span>{muted?t("Unmute"):t("Mute")}</span></button>}{session.kind==='video'&&local.current&&<>{!sharing&&<><button type="button" disabled={sharing||cameraBusy||session.phase!=='connected'} aria-label={cameraOff?t("Turn camera on"):t("Turn camera off")} onClick={()=>void changeCamera('toggle')}>{cameraOff?<VideoOff size={24}/>:<Video size={24}/>}<span>{cameraOff?t("Camera on"):t("Camera off")}</span></button><button type="button" aria-label={t("Switch camera")} disabled={sharing||cameraBusy||cameraOff||session.phase!=='connected'} onClick={()=>void changeCamera('switch')}>{cameraBusy?<RefreshCw size={22}/>:<SwitchCamera size={24}/>}<span>{cameraBusy&&!sharePending?t("Switching…"):t("Flip camera")}</span></button></>}{(sharing||typeof navigator.mediaDevices?.getDisplayMedia==='function')&&<button type="button" aria-label={sharing?t("Stop screen sharing"):t("Share screen")} disabled={!sharing&&(cameraBusy||session.phase!=='connected')} onClick={()=>void (sharing?stopSharing():startSharing())}>{sharing?<MonitorOff size={24}/>:<MonitorUp size={24}/>}<span>{sharing?t("Stop share"):sharePending?t("Choose screen…"):t("Share screen")}</span></button>}</>}<button className="call-end" type="button" aria-label={t("End call")} onClick={()=>finish('Call ended.',session.incoming&&session.phase==='preparing'?'declined':'ended')}><PhoneOff size={26}/><span>{t("End")}</span></button></>}
  </div>
 </section>
}
