import {useEffect,useState} from 'react'
import {collection,doc,limit,onSnapshot,orderBy,query,serverTimestamp,setDoc} from 'firebase/firestore'
import {firestoreDb} from './firebase'
import {timestampToMillis} from './chat'

// Keep Firestore Spark usage modest: at most one unchanged heartbeat per
// two foreground minutes. A clean hide/close updates last seen immediately;
// an abruptly disconnected device expires rather than staying online forever.
export const HEARTBEAT_MS=120000
export const ONLINE_TTL_MS=155000
export type AvailabilitySignal={online:boolean;lastSeenAt:unknown}
export type AvailabilityStatus={online:boolean;lastSeen:number}
export function availabilityStatus(signals:AvailabilitySignal[],now=Date.now()):AvailabilityStatus|null{
 let lastSeen=0,online=false
 for(const signal of signals){
  const stamp=timestampToMillis(signal.lastSeenAt)
  if(!stamp||stamp>now+10000)continue
  lastSeen=Math.max(lastSeen,Math.min(stamp,now))
  if(signal.online===true&&now-stamp<=ONLINE_TTL_MS)online=true
 }
 return lastSeen?{online,lastSeen}:null
}
export function formatAvailability(status:AvailabilityStatus|null,now=Date.now(),language:"en"|"fr"="en"){
 if(!status)return ''
 if(status.online)return language==='fr'?'en ligne':'online'
 const day=new Date(status.lastSeen),today=new Date(now),yesterday=new Date(now);yesterday.setDate(today.getDate()-1)
 const time=new Intl.DateTimeFormat(language==='fr'?'fr':undefined,{hour:'numeric',minute:'2-digit'}).format(day)
 if(language==='fr'){
  const label=day.toDateString()===today.toDateString()?'aujourd’hui':day.toDateString()===yesterday.toDateString()?'hier':day.toLocaleDateString('fr',{month:'short',day:'numeric',...(day.getFullYear()!==today.getFullYear()?{year:'numeric'}:{})})
  return 'vu '+label+' à '+time
 }
 const label=day.toDateString()===today.toDateString()?'today':day.toDateString()===yesterday.toDateString()?'yesterday':day.toLocaleDateString(undefined,{month:'short',day:'numeric',...(day.getFullYear()!==today.getFullYear()?{year:'numeric'}:{})})
 return 'last seen '+label+' at '+time
}
type PublisherInputs={visible:()=>boolean;write:(online:boolean,clientAt:number)=>Promise<void>;documentTarget:EventTarget;windowTarget:EventTarget;now?:()=>number}
export function startAvailabilityPublisher({visible,write,documentTarget,windowTarget,now=()=>Date.now()}:PublisherInputs){
 let stopped=false,lastState:boolean|null=null,lastAt=0,version=0
 function publish(online:boolean){
  if(stopped||(!online&&lastState===null)||lastState===online&&(!online||now()-lastAt<HEARTBEAT_MS))return
  const stamp=now(),epoch=++version
  lastState=online;lastAt=stamp
  void write(online,stamp).catch(()=>{if(epoch===version&&!stopped){lastState=null;lastAt=0}})
 }
 const visibility=()=>publish(visible())
 const hide=()=>publish(false)
 const reconnect=()=>{if(visible())publish(true)}
 documentTarget.addEventListener('visibilitychange',visibility)
 windowTarget.addEventListener('pagehide',hide)
 windowTarget.addEventListener('pageshow',reconnect)
 windowTarget.addEventListener('online',reconnect)
 const timer=setInterval(()=>{if(visible())publish(true)},15000)
 if(visible())publish(true)
 return()=>{if(stopped)return;publish(false);stopped=true;clearInterval(timer);documentTarget.removeEventListener('visibilitychange',visibility);windowTarget.removeEventListener('pagehide',hide);windowTarget.removeEventListener('pageshow',reconnect);windowTarget.removeEventListener('online',reconnect)}
}
function sessionId(uid:string){
 const key='chater:presence-session:'+uid
 try{const prior=sessionStorage.getItem(key);if(prior&&/^[a-zA-Z0-9_-]{1,80}$/.test(prior))return prior;const fresh=crypto.randomUUID();sessionStorage.setItem(key,fresh);return fresh}
 catch{return crypto.randomUUID()}
}
export function useForegroundAvailability(uid:string|null,enabled:boolean){
 useEffect(()=>{
  const db=firestoreDb
  if(!uid||!enabled||!db)return
  let stopped=false,cleanup:(()=>void)|undefined,release:(()=>void)|undefined
  const begin=(id:string)=>{
   if(stopped)return
   const ref=doc(db,'users',uid,'availability',id)
   cleanup=startAvailabilityPublisher({
    visible:()=>document.visibilityState==='visible'&&navigator.onLine!==false,
    documentTarget:document,windowTarget:window,
    write:(online,clientAt)=>setDoc(ref,{online,lastSeenAt:serverTimestamp(),clientAt})
   })
  }
  const original=sessionId(uid)
  // Duplicated tabs can receive a copied sessionStorage id. Where the browser
  // supports locks, each live tab holds its own id; reloads reuse the same id.
  const claim=(id:string)=>{
   if(stopped)return
   if(!navigator.locks){begin(id);return}
   void navigator.locks.request('chater-presence:'+uid+':'+id,{ifAvailable:true},async lock=>{
    if(stopped)return
    if(!lock){const fresh=crypto.randomUUID();try{sessionStorage.setItem('chater:presence-session:'+uid,fresh)}catch{/* optional */}claim(fresh);return}
    begin(id);await new Promise<void>(resolve=>{release=resolve})
   }).catch(()=>{if(!stopped&&!cleanup)begin(id)})
  }
  claim(original)
  return()=>{stopped=true;cleanup?.();release?.()}
 },[uid,enabled])
}
export function usePeerAvailability(peerId:string,enabled:boolean,viewerUid:string){
 const key=JSON.stringify([viewerUid,peerId,enabled])
 const [state,setState]=useState<{key:string;signals:AvailabilitySignal[]}>({key:'',signals:[]})
 const [now,setNow]=useState(Date.now())
 useEffect(()=>{
  setState({key,signals:[]});setNow(Date.now())
  const db=firestoreDb
  if(!enabled||!db||!peerId||!viewerUid)return
  let active=true
  const q=query(collection(db,'users',peerId,'availability'),orderBy('lastSeenAt','desc'),limit(12))
  let stop:(()=>void)|undefined,retry:ReturnType<typeof setTimeout>|undefined,needsRetry=false
  const subscribe=()=>{
   if(!active)return
   needsRetry=false;stop?.()
   stop=onSnapshot(q,{includeMetadataChanges:true},snapshot=>{
    if(!active)return
    // Cache-only information cannot prove someone is online after a refresh.
    if(snapshot.metadata?.fromCache!==false||snapshot.metadata?.hasPendingWrites===true){setState({key,signals:[]});return}
    setState({key,signals:snapshot.docs.filter(item=>!item.metadata?.hasPendingWrites).map(item=>{const data=item.data();return {online:data.online===true,lastSeenAt:data.lastSeenAt}})})
    setNow(Date.now())
   },()=>{
    if(!active)return
    setState({key,signals:[]});needsRetry=true
    // Privacy changes can close the listener. Recheck only while the current
    // chat is open; never poll all contacts or show denied information.
    if(retry===undefined)retry=setTimeout(()=>{retry=undefined;if(document.visibilityState==='visible')subscribe()},HEARTBEAT_MS)
   })
  }
  subscribe()
  const timer=setInterval(()=>setNow(Date.now()),5000)
  const visible=()=>{if(document.visibilityState==='visible'&&needsRetry){if(retry!==undefined)clearTimeout(retry);retry=undefined;subscribe()}}
  document.addEventListener('visibilitychange',visible)
  return()=>{active=false;stop?.();clearInterval(timer);if(retry!==undefined)clearTimeout(retry);document.removeEventListener('visibilitychange',visible)}
 },[peerId,enabled,viewerUid,key])
 return enabled&&state.key===key?availabilityStatus(state.signals,now):null
}
