import {useCallback,useEffect,useRef,useState} from 'react'
import {collection,doc,getDocFromServer,limit,onSnapshot,orderBy,query,where,Timestamp} from 'firebase/firestore'
import {firestoreDb} from './firebase'
import {claimMomentAlert} from './missedCallClaim'

const EVENT='chater:moment-alert-preference',FRESH=30_000
const key=(uid:string)=>'chater:moment-alerts:'+uid
const visible=()=>document.visibilityState==='visible'
export function wantsMomentAlerts(uid:string){try{return !!uid&&localStorage.getItem(key(uid))==='true'}catch{return false}}
export function setMomentAlerts(uid:string,enabled:boolean){try{if(!uid)return false;localStorage.setItem(key(uid),String(enabled));window.dispatchEvent(new Event(EVENT));return true}catch{return false}}
export function useMomentAlertPreference(uid:string){
 const [state,setState]=useState(()=>({uid,enabled:wantsMomentAlerts(uid)}))
 useEffect(()=>{const refresh=()=>setState({uid,enabled:wantsMomentAlerts(uid)});refresh();window.addEventListener(EVENT,refresh);window.addEventListener('storage',refresh);window.addEventListener('focus',refresh);return()=>{window.removeEventListener(EVENT,refresh);window.removeEventListener('storage',refresh);window.removeEventListener('focus',refresh)}},[uid])
 return state.uid===uid&&state.enabled
}
export type MomentAlert={id:string;owner:string;created:number;expires:number}
const validId=(s:string)=>/^[A-Za-z0-9_-]{1,128}$/.test(s)
export function readMomentAlert(id:string,data:Record<string,unknown>,owner:string):MomentAlert|null{
 if(!validId(id)||data.uid!==owner||!(data.createdAt instanceof Timestamp)||typeof data.expiresAt!=='number'||!Number.isFinite(data.expiresAt)||!['audio','image','video'].includes(String(data.mediaType)))return null
 const created=data.createdAt.toMillis()
 return created>0&&data.expiresAt>created&&data.expiresAt<=created+86400000+60000?{id,owner,created,expires:data.expiresAt}:null
}
export function newMomentCandidates(previous:Set<string>|null,rows:MomentAlert[],baseline:number,now=Date.now()){
 return previous?rows.filter(r=>!previous.has(r.id)&&r.created>=baseline&&r.created<=now+2000&&now-r.created<=FRESH&&r.expires>now).sort((a,b)=>b.created-a.created):[]
}
const confirmed=(s:{metadata?:{fromCache:boolean;hasPendingWrites:boolean}})=>s.metadata?.fromCache===false&&!s.metadata.hasPendingWrites
type Options={uid:string;peers:string[];peersReady:boolean;blocked:string[];blockedReady:boolean;muted:string[];mutedReady:boolean;momentsOpen:boolean;seen:string[]}
export function useMomentNotifications(options:Options){
 const {uid,peersReady,blockedReady,mutedReady,momentsOpen}=options,db=firestoreDb
 const enabled=useMomentAlertPreference(uid),[foreground,setForeground]=useState(visible),[alert,setAlert]=useState<{uid:string;value:MomentAlert}|null>(null)
 const current=useRef({...options,enabled});current.current={...options,enabled}
 useEffect(()=>{const onChange=()=>{setForeground(visible());if(!visible())setAlert(null)};document.addEventListener('visibilitychange',onChange);return()=>document.removeEventListener('visibilitychange',onChange)},[])
 const allowed=useCallback((row:MomentAlert)=>{
  const c=current.current
  return c.uid===uid&&c.enabled&&wantsMomentAlerts(uid)&&c.peersReady&&c.blockedReady&&c.mutedReady&&!c.momentsOpen&&visible()&&c.peers.includes(row.owner)&&!c.blocked.includes(row.owner)&&!c.muted.includes(row.owner)&&!c.seen.includes(row.id)&&row.expires>Date.now()&&Date.now()-row.created<=FRESH
 },[uid])
 const ownerKey=JSON.stringify(options.peers.filter(x=>x!==uid&&validId(x)&&!options.blocked.includes(x)&&!options.muted.includes(x)).slice(0,12).sort())
 const ownerKeyRef=useRef(ownerKey);ownerKeyRef.current=ownerKey
 const reconcileRef=useRef<((owners:string[])=>void)|null>(null)
 useEffect(()=>{
  setAlert(null)
  if(!db||!uid||!enabled||!foreground||momentsOpen||!peersReady||!blockedReady||!mutedReady)return
  let active=true
  const stops=new Map<string,()=>void>()
  // One bounded candidate verification at a time across all owners.
  let verifying=false
  const subscribe=(owner:string)=>{
   let subscribed=true
   let previous:Set<string>|null=null,baseline=0,revision=0,present=new Set<string>()
   const clear=()=>{revision++;previous=null;present=new Set();setAlert(old=>old?.uid===uid&&old.value.owner===owner?null:old)}
   const stop=onSnapshot(query(collection(db,'moments'),where('uid','==',owner),orderBy('createdAt','desc'),limit(20)),{includeMetadataChanges:true},snap=>{
    if(!active||!subscribed)return
    if(!confirmed(snap)||!visible()){clear();return}
    const rows=snap.docs.flatMap(d=>{const row=readMomentAlert(d.id,d.data(),owner);return row&&!d.metadata?.hasPendingWrites?[row]:[]})
    const hits=newMomentCandidates(previous,rows,baseline)
    if(!previous)baseline=Date.now()
    previous=new Set(rows.map(x=>x.id));present=previous
    setAlert(old=>old?.uid===uid&&old.value.owner===owner&&!present.has(old.value.id)?null:old)
    const candidate=hits.find(allowed)
    if(!candidate||verifying)return
    verifying=true;const rev=revision
    const still=()=>active&&subscribed&&rev===revision&&present.has(candidate.id)&&allowed(candidate)
    void (async()=>{
     try{
      // Exact authorized Moment and existing viewer record; never download
      // media or write a view. Exact owner-mute read prevents a stale UI choice.
      const [exact,view,mute]=await Promise.all([
       getDocFromServer(doc(db,'moments',candidate.id)),
       getDocFromServer(doc(db,'moments',candidate.id,'views',uid)),
       getDocFromServer(doc(db,'users',uid,'mutedMoments',owner))
      ])
      const row=exact.exists()?readMomentAlert(exact.id,exact.data(),owner):null
      if(!still()||!confirmed(exact)||!confirmed(view)||!confirmed(mute)||!row||row.created!==candidate.created||row.expires!==candidate.expires||view.exists()||mute.exists())return
      if(!await claimMomentAlert(uid,row.id)||!still())return
      // A generic toast holds only the identifier and eligibility timestamps.
      setAlert({uid,value:row})
     }catch{/* Permission denial, offline or revoked audience is not an alert. */}
     finally{verifying=false}
    })()
   },()=>{if(active&&subscribed)clear()})
   stops.set(owner,()=>{subscribed=false;clear();stop()})
  }
  const reconcile=(owners:string[])=>{
   if(!active)return
   const wanted=new Set(owners)
   for(const [owner,stop] of stops)if(!wanted.has(owner)){stops.delete(owner);stop()}
   for(const owner of wanted)if(!stops.has(owner))subscribe(owner)
  }
  reconcileRef.current=reconcile
  reconcile(JSON.parse(ownerKeyRef.current))
  return()=>{active=false;if(reconcileRef.current===reconcile)reconcileRef.current=null;stops.forEach(stop=>stop());stops.clear()}
 },[db,uid,enabled,foreground,momentsOpen,peersReady,blockedReady,mutedReady,allowed])
 useEffect(()=>{reconcileRef.current?.(JSON.parse(ownerKey))},[ownerKey])
 const value=alert?.uid===uid&&allowed(alert.value)?alert.value:null
 useEffect(()=>{if(alert&&!value)setAlert(null)},[alert,value])
 useEffect(()=>{if(!alert)return;const timer=setTimeout(()=>setAlert(old=>old===alert?null:old),Math.min(10000,Math.max(0,alert.value.expires-Date.now())));return()=>clearTimeout(timer)},[alert])
 return {alert:value,dismiss:()=>setAlert(null)}
}
