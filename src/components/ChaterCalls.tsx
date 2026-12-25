import {useCallback,useEffect,useRef,useState} from 'react'
import {Mic,MicOff,Phone,PhoneOff,Video,VideoOff,X} from 'lucide-react'
import {collection,doc,getDoc,getDocFromServer,onSnapshot,query,where} from 'firebase/firestore'
import {timestampToMillis} from '../lib/chat'
import {firestoreDb} from '../lib/firebase'
import {acceptCallSignal,confirmCallConnected,callIsFresh,createCallSignal,endCallSignal,gatheredDescription,readCall,type CallKind,type CallRequest,type CallSignal} from '../lib/calls'

type Phase='incoming'|'preparing'|'ringing'|'connecting'|'connected'|'ended'
type Session={id:string|null;peerId:string;name:string;photo:string;kind:CallKind;phase:Phase;incoming?:CallSignal;notice?:string}
export default function ChaterCalls({uid,request,consume,blocked}:{uid:string;request:CallRequest|null;consume:()=>void;blocked:string[]}){
 const db=firestoreDb
 const [session,setSession]=useState<Session|null>(null)
 const active=useRef<Session|null>(null)
 const peer=useRef<RTCPeerConnection|null>(null)
 const local=useRef<MediaStream|null>(null)
 const remote=useRef<MediaStream|null>(null)
 const unsubscribe=useRef<(()=>void)|null>(null)
 const remoteAnswerApplied=useRef(false)
 const connectionConfirmed=useRef(false)
 const accepting=useRef(false)
 const timer=useRef<ReturnType<typeof setTimeout>|null>(null)
 const generation=useRef(0)
 const [connectedAt,setConnectedAt]=useState(0)
 const [now,setNow]=useState(Date.now())
 const [muted,setMuted]=useState(false)
 const [cameraOff,setCameraOff]=useState(false)
 const [mediaVersion,setMediaVersion]=useState(0)
 const localVideo=useRef<HTMLVideoElement|null>(null)
 const remoteMedia=useRef<HTMLVideoElement|HTMLAudioElement|null>(null)
 const blockedRef=useRef(blocked);blockedRef.current=blocked
 const consumeRef=useRef(consume);consumeRef.current=consume
 const update=useCallback((value:Session|null)=>{active.current=value;setSession(value)},[])
 const patch=useCallback((data:Partial<Session>)=>{if(active.current)update({...active.current,...data})},[update])
 const clearTimer=useCallback(()=>{if(timer.current!==null){clearTimeout(timer.current);timer.current=null}},[])
 const stopMedia=useCallback(()=>{
  clearTimer();unsubscribe.current?.();unsubscribe.current=null
  if(peer.current){peer.current.ontrack=null;peer.current.onconnectionstatechange=null;peer.current.close();peer.current=null}
  local.current?.getTracks().forEach(track=>track.stop());local.current=null;remote.current=null;remoteAnswerApplied.current=false;connectionConfirmed.current=false;accepting.current=false
 },[clearTimer])
 const finish=useCallback((notice:string,sendState?:'ended'|'declined')=>{
  const id=active.current?.id
  generation.current++;stopMedia()
  if(db&&id&&sendState)void endCallSignal(db,id,sendState).catch(()=>undefined)
  patch({phase:'ended',notice})
 },[db,stopMedia,patch])
 const close=useCallback(()=>{generation.current++;stopMedia();update(null)},[stopMedia,update])
 const arm=useCallback((ms:number,message:string)=>{clearTimer();timer.current=setTimeout(()=>finish(message,'ended'),ms)},[clearTimer,finish])
 const track=useCallback((id:string,caller:boolean)=>{
  if(!db)return
  unsubscribe.current?.()
  unsubscribe.current=onSnapshot(doc(db,'calls',id),snapshot=>{
   const call=snapshot.exists()?readCall(snapshot.id,snapshot.data()):null
   if(!call){finish('This call is no longer available.');return}
   if(call.state==='ended'||call.state==='declined'){finish(call.state==='declined'?'Call declined.':'Call ended.');return}
   if(!caller&&call.state==='accepted'&&!accepting.current&&active.current?.phase==='incoming'){finish('Answered on another device.');return}
   if(caller&&call.state==='accepted'&&call.answer&&peer.current&&!remoteAnswerApplied.current){
    remoteAnswerApplied.current=true
    patch({phase:'connecting'});arm(35000,'Could not connect. This network may require a call relay.')
    const current=peer.current
    void current.setRemoteDescription({type:'answer',sdp:call.answer}).catch(()=>finish('Unable to connect to the other device.','ended'))
   }
  },()=>finish('Call signaling lost. Check your connection.'))
 },[db,finish,patch,arm])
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
  local.current=stream;setMuted(false);setCameraOff(false);setMediaVersion(v=>v+1)
  const pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]})
  peer.current=pc
  stream.getTracks().forEach(t=>pc.addTrack(t,stream))
  pc.ontrack=event=>{
   if(epoch!==generation.current)return
   if(event.streams[0])remote.current=event.streams[0]
   else{if(!remote.current)remote.current=new MediaStream();remote.current.addTrack(event.track)}
   setMediaVersion(v=>v+1)
  }
  pc.onconnectionstatechange=()=>{
   if(epoch!==generation.current)return
   if(pc.connectionState==='connected'){clearTimer();patch({phase:'connected',notice:undefined});setConnectedAt(previous=>previous||Date.now());setNow(Date.now());confirmConnection()}
   else if(pc.connectionState==='closed')finish('Connection closed.','ended')
   else if(pc.connectionState==='failed')finish('Connection failed. Try another network; some networks require a relay.','ended')
   else if(pc.connectionState==='disconnected'){patch({phase:'connecting',notice:'Reconnecting…'});arm(15000,'Connection lost.')}
  }
  return pc
 },[arm,clearTimer,finish,patch,confirmConnection])
 const outgoing=useCallback(async(req:CallRequest)=>{
  if(!db||active.current){return}
  if(blockedRef.current.includes(req.target.uid))return
  const epoch=++generation.current
  setConnectedAt(0);update({id:null,peerId:req.target.uid,name:req.target.displayName,photo:req.target.photoURL,kind:req.kind,phase:'preparing'})
  try{
   const pc=await prepare(req.kind,epoch)
   const offer=await gatheredDescription(pc,'offer')
   if(epoch!==generation.current)return
   const id=await createCallSignal(db,uid,req.target.uid,req.kind,offer)
   if(epoch!==generation.current){void endCallSignal(db,id).catch(()=>undefined);return}
   patch({id,phase:'ringing'});track(id,true);arm(90000,'No answer.')
  }catch(error){if(epoch===generation.current)finish(error instanceof Error?error.message:'Unable to make this call.')}
 },[db,uid,prepare,patch,update,track,arm,finish])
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
   setConnectedAt(0);update({id:call.id,peerId:call.callerId,name:'Chater member',photo:'',kind:call.kind,phase:'incoming',incoming:call})
   track(call.id,false);clearTimer();timer.current=setTimeout(()=>finish('Missed call.','ended'),Math.max(1000,90000-(Date.now()-timestampToMillis(call.createdAt))))
   void getDoc(doc(db,'users',call.callerId)).then(profile=>{if(epoch===generation.current&&profile.exists()){const d=profile.data();patch({name:String(d.displayName||d.username||'Chater member'),photo:String(d.photoURL||'')})}}).catch(()=>undefined)
   }
   if(snapshot.metadata?.fromCache){void getDocFromServer(doc(db,'calls',candidate.id)).then(snap=>{const call=snap.exists()?readCall(snap.id,snap.data()):null;if(call)present(call)}).catch(()=>undefined)}
   else present(candidate)
  },()=>undefined)
  return()=>{alive=false;stop()}
 },[db,uid,update,track,patch,clearTimer,finish])
 const accept=async()=>{
  const current=active.current
  if(!db||current?.phase!=='incoming'||!current.incoming?.offer||!current.id)return
  if(!callIsFresh(current.incoming)){finish('This call has expired.','ended');return}
  const epoch=generation.current
  accepting.current=true;patch({phase:'preparing'})
  try{
   const pc=await prepare(current.kind,epoch)
   await pc.setRemoteDescription({type:'offer',sdp:current.incoming.offer})
   const answer=await gatheredDescription(pc,'answer')
   if(generation.current!==epoch)return
   await acceptCallSignal(db,current.id,answer)
   accepting.current=false
   if(generation.current!==epoch)return
   if(pc.connectionState==='connected')confirmConnection()
   else{patch({phase:'connecting'});arm(35000,'Could not connect. This network may require a call relay.')}
  }catch(error){if(epoch===generation.current){
    try {const latest=await getDocFromServer(doc(db,'calls',current.id));if(latest.data()?.state==='accepted'){finish('Answered on another device.');return}}catch{/* Existing call can be closed if it is still ringing. */}
    finish(error instanceof Error?error.message:'Could not accept the call.','declined')
  }}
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
 return <section className="chater-call-overlay" role="dialog" aria-modal="true" aria-label={session.kind+' call'}>
  <div className="chater-call-main">{session.kind==='video'&&session.phase!=='incoming'&&session.phase!=='ended'?<div className="chater-call-video"><video ref={el=>{remoteMedia.current=el}} autoPlay playsInline/><video className="chater-call-self" ref={localVideo} autoPlay playsInline muted/></div>:<><span className="chater-call-avatar">{session.photo?<img src={session.photo} alt=""/>:session.name.slice(0,1)}</span>{session.kind==='voice'&&<audio ref={el=>{remoteMedia.current=el}} autoPlay/>}</>}
   <h2>{session.name}</h2><p role="status">{status}</p>
   {session.phase==='connected'&&<button className="text-button" type="button" onClick={()=>void remoteMedia.current?.play().catch(()=>patch({notice:'Audio playback was blocked by this browser.'}))}>Enable audio playback</button>}
  </div>
  <div className="chater-call-actions">
   {session.phase==='incoming'?<><button className="call-end" type="button" aria-label="Decline call" onClick={()=>finish('Call declined.','declined')}><PhoneOff size={26}/><span>Decline</span></button><button className="call-accept" type="button" aria-label="Accept call" onClick={()=>void accept()}><Phone size={26}/><span>Accept</span></button></>:session.phase==='ended'?<button type="button" aria-label="Close call" onClick={close}><X size={26}/><span>Close</span></button>:<>{local.current&&<button type="button" aria-label={muted?'Unmute microphone':'Mute microphone'} onClick={()=>{local.current?.getAudioTracks().forEach(t=>t.enabled=muted);setMuted(!muted)}}>{muted?<MicOff size={24}/>:<Mic size={24}/>}<span>{muted?'Unmute':'Mute'}</span></button>}{session.kind==='video'&&local.current&&<button type="button" aria-label={cameraOff?'Turn camera on':'Turn camera off'} onClick={()=>{local.current?.getVideoTracks().forEach(t=>t.enabled=cameraOff);setCameraOff(!cameraOff)}}>{cameraOff?<VideoOff size={24}/>:<Video size={24}/>}<span>{cameraOff?'Camera on':'Camera off'}</span></button>}<button className="call-end" type="button" aria-label="End call" onClick={()=>finish('Call ended.',session.incoming&&session.phase==='preparing'?'declined':'ended')}><PhoneOff size={26}/><span>End</span></button></>}
  </div>
 </section>
}
