import {resolveChaterMedia} from '../lib/media'
import {useEffect,useMemo,useState} from 'react'
import {ArrowDownLeft,ArrowUpRight,Phone,Video,UserRound} from 'lucide-react'
import {collection,doc,getDoc,limit,onSnapshot,orderBy,query,where} from 'firebase/firestore'
import {firestoreDb} from '../lib/firebase'
import {timestampToMillis,type ChatUser} from '../lib/chat'
import {callHistoryStatus,mergeCallHistory,readCall,type CallKind,type CallSignal} from '../lib/calls'

const PAGE=40
export default function ChaterCallHistory({uid,blocked,onCall,onStartCall}:{uid:string;blocked:string[];onCall:(target:ChatUser,kind:CallKind)=>void;onStartCall:()=>void}){
 const [streams,setStreams]=useState<[CallSignal[]|null,CallSignal[]|null]>([null,null])
 const [notice,setNotice]=useState('')
 const [profiles,setProfiles]=useState<Record<string,ChatUser|null>>({})
 const [onlyUnanswered,setOnlyUnanswered]=useState(false)
 const [reload,setReload]=useState(0)
 const [now,setNow]=useState(Date.now())
 useEffect(()=>{
  if(!firestoreDb){setNotice('Call history is unavailable.');return}
  const db=firestoreDb
  setNotice('');setStreams([null,null])
  const stop=(['callerId','calleeId'] as const).map((field,i)=>onSnapshot(query(collection(db,'calls'),where(field,'==',uid),orderBy('createdAt','desc'),limit(PAGE)),{includeMetadataChanges:true},snapshot=>{
   // Initial cache data is not enough to claim an empty history.
   if(snapshot.metadata?.fromCache&&snapshot.empty)return
   const rows=snapshot.docs.map(item=>readCall(item.id,item.data())).filter((c):c is CallSignal=>!!c)
   setStreams(previous=>i===0?[rows,previous[1]]:[previous[0],rows])
   setNow(Date.now())
  },()=>setNotice('Could not load call history. Check your connection and retry.')))
  return()=>stop.forEach(fn=>fn())
 },[uid,reload])
 useEffect(()=>{const t=setInterval(()=>setNow(Date.now()),15000);return()=>clearInterval(t)},[])
 const entries=useMemo(()=>mergeCallHistory(streams.map(s=>s??[]),uid),[streams,uid])
 const ids=useMemo(()=>[...new Set(entries.map(c=>c.callerId===uid?c.calleeId:c.callerId))],[entries,uid])
 useEffect(()=>{
  const db=firestoreDb
  if(!db)return
  let alive=true
  const missing=ids.filter(id=>!(id in profiles))
  if(missing.length)void Promise.all(missing.map(async id=>{
   try{const p=await getDoc(doc(db,'users',id));const d=p.data();return [id,p.exists()&&d?{uid:id,username:String(d.username||''),displayName:String(d.displayName||d.username||'Chater member'),photoURL:String(d.photoURL||'')}:null] as const}
   catch{return [id,null] as const}
  })).then(rows=>{if(alive)setProfiles(previous=>({...previous,...Object.fromEntries(rows)}))})
  return()=>{alive=false}
 },[ids,profiles])
 const visible=entries.filter(c=>!onlyUnanswered||(c.calleeId===uid&&['Not answered','Declined'].includes(callHistoryStatus(c,uid,now))))
 if(notice)return <div className="recent-calls-empty"><p role="alert">{notice}</p><button type="button" className="secondary-button" onClick={()=>setReload(n=>n+1)}>Retry</button></div>
 if(streams.some(s=>s===null))return <p className="accent-help" role="status">Loading recent calls…</p>
 if(!entries.length)return <div className="recent-calls-empty"><div className="recent-calls-icon"><Phone size={26}/></div><strong>No recent calls</strong><p>Voice and video calls with Chater contacts will appear here.</p><button type="button" className="secondary-button" onClick={onStartCall}>Make a call</button></div>
 return <div className="call-history">
  <div className="call-history-filters" role="group" aria-label="Filter call history"><button type="button" aria-pressed={!onlyUnanswered} onClick={()=>setOnlyUnanswered(false)}>All</button><button type="button" aria-pressed={onlyUnanswered} onClick={()=>setOnlyUnanswered(true)}>Unanswered incoming</button></div>
  {!visible.length?<p className="accent-help">No unanswered incoming calls in recent history.</p>:visible.map(c=>{
   const incoming=c.calleeId===uid;const id=incoming?c.callerId:c.calleeId;const profile=profiles[id]
   const name=profile?.displayName||'Chater member';const Direction=incoming?ArrowDownLeft:ArrowUpRight;const Kind=c.kind==='video'?Video:Phone
   const label=callHistoryStatus(c,uid,now);const stamp=timestampToMillis(c.createdAt)
   return <div className="call-history-row" key={c.id}>
    <span className="profile-avatar">{profile?.photoURL?<img src={resolveChaterMedia(profile.photoURL)} alt=""/>:<UserRound size={20}/>}</span>
    <span className="call-history-copy"><strong>{name}</strong><small><Direction size={15} aria-hidden="true"/>{incoming?'Incoming':'Outgoing'} · {c.kind==='video'?'Video':'Voice'} · {label}</small><small>{stamp?new Date(stamp).toLocaleString(): 'Time pending'}</small></span>
    <button type="button" className="icon-button" aria-label={`Return ${c.kind} call to ${name}`} title={`Call ${name}`} disabled={!profile||blocked.includes(id)||label==='Ringing'} onClick={()=>{if(profile&&!blocked.includes(id))onCall(profile,c.kind)}}><Kind size={20}/></button>
   </div>
  })}
  <p className="accent-help">Showing up to 60 recent calls. Connection is confirmed only when both devices reported it.</p>
 </div>
}
