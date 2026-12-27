import {useEffect,useRef,useState} from 'react'
import {collection,doc,getDocFromServer,limit,onSnapshot,orderBy,query,Timestamp,where,type DocumentSnapshot,type DocumentData} from 'firebase/firestore'
import {firestoreDb} from './firebase'
import {timestampToMillis} from './chat'
import {CALL_RING_MS,callIsFresh,confirmedMissedCall,expireCallSignal,readCall,type CallSignal} from './calls'
import {dismissCallPush} from './callPush'
import {claimMissedCall} from './missedCallClaim'

const PREF_EVENT='chater:missed-call-preference'
const prefKey=(uid:string)=>'chater:missed-call-alerts:'+uid
export function wantsMissedCallAlerts(uid:string){
 try{return !!uid&&localStorage.getItem(prefKey(uid))==='true'}catch{return false}
}
export function setMissedCallAlerts(uid:string,enabled:boolean){
 if(!uid)return false
 try{localStorage.setItem(prefKey(uid),String(enabled));window.dispatchEvent(new Event(PREF_EVENT));return true}catch{return false}
}
export function useMissedCallPreference(uid:string){
 const [value,setValue]=useState(()=>({uid,enabled:wantsMissedCallAlerts(uid)}))
 useEffect(()=>{
  const refresh=()=>setValue({uid,enabled:wantsMissedCallAlerts(uid)})
  refresh();window.addEventListener(PREF_EVENT,refresh);window.addEventListener('storage',refresh);window.addEventListener('focus',refresh)
  return()=>{window.removeEventListener(PREF_EVENT,refresh);window.removeEventListener('storage',refresh);window.removeEventListener('focus',refresh)}
 },[uid])
 return value.uid===uid&&value.enabled
}
export type MissedCallAlert={id:string;kind:'voice'|'video';callerId:string;created:number}
type Observed={callerId:string;created:number;timer:ReturnType<typeof setTimeout>|null}
const visible=()=>document.visibilityState==='visible'
const confirmed=(snapshot:{metadata?:{fromCache:boolean;hasPendingWrites:boolean}})=>snapshot.metadata?.fromCache===false&&!snapshot.metadata.hasPendingWrites
function cutoffFrom(snap:DocumentSnapshot<DocumentData>):number|null|undefined{
 if(!confirmed(snap))return undefined
 if(!snap.exists())return null
 const cutoff=snap.data()?.clearedThrough
 return cutoff instanceof Timestamp?timestampToMillis(cutoff):undefined
}
export function useMissedCallAlerts(uid:string,blockedReady:boolean,blocked:string[]){
 const enabled=useMissedCallPreference(uid),db=firestoreDb,blockKey=JSON.stringify([...blocked].sort())
 const [alert,setAlert]=useState<{uid:string;value:MissedCallAlert}|null>(null)
 const current=useRef({uid,enabled,blockedReady,blocked});current.current={uid,enabled,blockedReady,blocked}
 useEffect(()=>{
  setAlert(null)
  if(!db||!uid||!enabled)return
  let active=true,revision=0,cutoff:number|null|undefined
  let rows=new Map<string,CallSignal>(),rowsConfirmed=false
  const observed=new Map<string,Observed>(),inFlight=new Set<string>()
  const clearObserved=()=>{for(const o of observed.values())if(o.timer!==null)clearTimeout(o.timer);observed.clear();inFlight.clear()}
  const invalidate=()=>{revision++;rowsConfirmed=false;rows=new Map();clearObserved();setAlert(null)}
  const allowed=(caller:string,created:number)=>active&&current.current.uid===uid&&current.current.enabled&&wantsMissedCallAlerts(uid)&&current.current.blockedReady&&!current.current.blocked.includes(caller)&&visible()&&cutoff!==undefined&&(cutoff===null||created>cutoff)
  const expire=(call:CallSignal)=>{
   const o=observed.get(call.id),latest=rows.get(call.id)
   if(!rowsConfirmed||!o||!latest||latest.state!=='ringing'||!allowed(o.callerId,o.created))return
   // Server rules enforce exact deadline and two-way block status. A
   // transaction cannot write over an answer/decline from another device.
   void expireCallSignal(db,call.id,uid).catch(()=>undefined)
  }
  const verify=async(call:CallSignal,o:Observed)=>{
   if(inFlight.has(call.id)||!allowed(o.callerId,o.created))return
   inFlight.add(call.id)
   const rev=revision
   const still=()=>active&&rev===revision&&rowsConfirmed&&allowed(o.callerId,o.created)&&rows.get(call.id)?.endReason==='timeout'&&observed.get(call.id)===o
   try{
    const [exact,pref,access,hidden]=await Promise.all([
     getDocFromServer(doc(db,'calls',call.id)),
     getDocFromServer(doc(db,'users',uid,'settings','callHistory')),
     // A permission-only read checks both participants are still unblocked;
     // do not use or display presence data and do not read private blocks.
     getDocFromServer(doc(db,'conversations',call.conversationId,'presence',uid)),
     getDocFromServer(doc(db,'users',uid,'hiddenCalls',call.id))
    ])
    const cutoffNow=cutoffFrom(pref),data=exact.exists()?readCall(exact.id,exact.data()):null
    if(!still()||!confirmed(exact)||!confirmed(access)||!confirmed(hidden)||hidden.exists()||cutoffNow===undefined||cutoffNow!==null&&o.created<=cutoffNow||!data||data.callerId!==o.callerId||timestampToMillis(data.createdAt)!==o.created||!confirmedMissedCall(data,uid))return
    // Remove the obsolete incoming OS card, never show a new OS alert.
    void dismissCallPush(call.id)
    if(!await claimMissedCall(uid,call.id)||!still()||!confirmedMissedCall(data,uid))return
    setAlert({uid,value:{id:call.id,kind:data.kind,callerId:data.callerId,created:o.created}})
   }catch{/* denied, offline or ambiguous calls do not alert */}
   finally{if(rev===revision){inFlight.delete(call.id);observed.delete(call.id)}}
  }
  const observeRows=()=>{
   if(!rowsConfirmed||!visible())return
   for(const [id,o] of observed){
    const call=rows.get(id)
    if(!call||!allowed(o.callerId,o.created)||call.callerId!==o.callerId||timestampToMillis(call.createdAt)!==o.created||call.state!=='ringing'&&!confirmedMissedCall(call,uid)){
     if(o.timer!==null)clearTimeout(o.timer)
     observed.delete(id)
    }else if(confirmedMissedCall(call,uid)){
     if(o.timer!==null){clearTimeout(o.timer);o.timer=null}
     void verify(call,o)
    }
   }
   for(const call of rows.values()){
    const created=timestampToMillis(call.createdAt)
    if(!observed.has(call.id)&&call.offer&&callIsFresh(call)&&allowed(call.callerId,created)){
     const o:Observed={callerId:call.callerId,created,timer:null}
     observed.set(call.id,o)
     o.timer=setTimeout(()=>{o.timer=null;expire(call)},Math.max(1000,created+CALL_RING_MS+5000-Date.now()))
    }
   }
  }
  const stopPref=onSnapshot(doc(db,'users',uid,'settings','callHistory'),{includeMetadataChanges:true},snap=>{
   if(!active)return
   cutoff=cutoffFrom(snap)
   if(cutoff===undefined){invalidate();return}
   for(const [id,o] of observed)if(cutoff!==null&&o.created<=cutoff){if(o.timer!==null)clearTimeout(o.timer);observed.delete(id)}
   setAlert(old=>old?.uid===uid&&cutoff!==null&&cutoff!==undefined&&old.value.created<=cutoff?null:old)
   observeRows()
  },()=>{if(active){cutoff=undefined;invalidate()}})
  const stopCalls=onSnapshot(query(collection(db,'calls'),where('calleeId','==',uid),orderBy('createdAt','desc'),limit(20)),{includeMetadataChanges:true},snap=>{
   if(!active)return
   if(snap.metadata?.fromCache!==false||!visible()){invalidate();return}
   if(snap.metadata.hasPendingWrites){
    // An own timeout transaction may briefly publish an optimistic ended
    // snapshot. Ignore it but retain the prior confirmed ring so the real
    // server acknowledgement can still qualify.
    rowsConfirmed=false;return
   }
   rowsConfirmed=true
   rows=new Map(snap.docs.flatMap(item=>{
    const call=readCall(item.id,item.data())
    return call&&call.calleeId===uid&&!item.metadata?.hasPendingWrites?[[call.id,call] as const]:[]
   }))
   observeRows()
  },()=>{if(active)invalidate()})
  const visibility=()=>{if(!visible())invalidate()}
  document.addEventListener('visibilitychange',visibility)
  return()=>{active=false;revision++;clearObserved();stopCalls();stopPref();document.removeEventListener('visibilitychange',visibility)}
 },[db,uid,enabled,blockedReady,blockKey])
 const visibleAlert=alert?.uid===uid&&enabled&&blockedReady&&!blocked.includes(alert.value.callerId)&&visible()?alert.value:null
 useEffect(()=>{if(alert&&!visibleAlert)setAlert(null)},[alert,visibleAlert])
 useEffect(()=>{if(!alert)return;const timer=setTimeout(()=>setAlert(old=>old===alert?null:old),15000);return()=>clearTimeout(timer)},[alert])
 return {alert:visibleAlert,dismiss:()=>setAlert(null)}
}
