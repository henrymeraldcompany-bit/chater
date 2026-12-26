import {resolveChaterMedia} from '../lib/media'
import {useEffect,useMemo,useState} from 'react'
import {ArrowDownLeft,ArrowUpRight,Phone,Video,UserRound} from 'lucide-react'
import {collection,doc,documentId,getDoc,limit,onSnapshot,orderBy,query,startAfter,where,type DocumentData,type QueryDocumentSnapshot} from 'firebase/firestore'
import {firestoreDb} from '../lib/firebase'
import {timestampToMillis,type ChatUser} from '../lib/chat'
import {callHistoryStatus,readCall,type CallKind,type CallSignal} from '../lib/calls'

import {CALL_HISTORY_PAGE_SIZE as PAGE,mergeCallHistoryPage} from '../lib/callHistoryPaging'
type HistoryDoc=QueryDocumentSnapshot<DocumentData>
type HistoryStream={docs:HistoryDoc[];confirmed:boolean}
type CallCursor={id:string;createdAt:unknown}
export default function ChaterCallHistory({uid,blocked,onCall,onStartCall}:{uid:string;blocked:string[];onCall:(target:ChatUser,kind:CallKind)=>void;onStartCall:()=>void}){
 const [streams,setStreams]=useState<[HistoryStream|null,HistoryStream|null]>([null,null])
 const [cursors,setCursors]=useState<(CallCursor|null)[]>([null])
 const cursor=cursors[cursors.length-1]
 const pageNumber=cursors.length
 const [notice,setNotice]=useState('')
 const [profiles,setProfiles]=useState<Record<string,ChatUser|null>>({})
 const [onlyUnanswered,setOnlyUnanswered]=useState(false)
 const [reload,setReload]=useState(0)
 const [now,setNow]=useState(Date.now())
 useEffect(()=>{
  if(!firestoreDb){setNotice('Call history is unavailable.');return}
  const db=firestoreDb
  setNotice('');setStreams([null,null])
  let active=true
  const stop=(['callerId','calleeId'] as const).map((field,i)=>onSnapshot(query(
   collection(db,'calls'),where(field,'==',uid),orderBy('createdAt','desc'),orderBy(documentId(),'desc'),
   ...(cursor?[startAfter(cursor.createdAt,cursor.id)]:[]),limit(PAGE+1)
  ),{includeMetadataChanges:true},snapshot=>{
   if(!active)return
   const confirmed=!snapshot.metadata?.fromCache&&!snapshot.metadata?.hasPendingWrites
   // Cache can show a nonempty recent page, but cannot establish older-page
   // boundaries or an empty history. Pending timestamps are never cursors.
   if(!confirmed&&(cursor||snapshot.empty)){
    setStreams(previous=>{const old=previous[i];if(!old||!old.confirmed)return previous;const next={...old,confirmed:false};return i===0?[next,previous[1]]:[previous[0],next]});return
   }
   const next={docs:snapshot.docs,confirmed}
   setStreams(previous=>i===0?[next,previous[1]]:[previous[0],next])
   setNow(Date.now())
  },()=>{if(active)setNotice('Could not load call history. Check your connection and retry.')}))
  return()=>{active=false;stop.forEach(fn=>fn())}
 },[uid,reload,cursor])
 useEffect(()=>{const t=setInterval(()=>setNow(Date.now()),15000);return()=>clearInterval(t)},[])
 const page=useMemo(()=>mergeCallHistoryPage(streams.map(s=>s?.docs??[])),[streams])
 const entries=useMemo(()=>page.rows.map(item=>readCall(item.id,item.data())).filter((c):c is CallSignal=>!!c&&(c.callerId===uid||c.calleeId===uid)),[page,uid])
 const confirmed=streams.every(s=>s?.confirmed)
 const jump=(next:(CallCursor|null)[])=>{setStreams([null,null]);setNotice('');setCursors(next)}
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
 if(notice)return <div className="recent-calls-empty"><p role="alert">{notice}</p><button type="button" className="secondary-button" onClick={()=>{setStreams([null,null]);setNotice('');setReload(n=>n+1)}}>Retry</button>{pageNumber>1&&<button type="button" className="text-button" onClick={()=>jump([null])}>Back to recent calls</button>}</div>
 if(streams.some(s=>s===null))return <div className="recent-calls-empty"><p className="accent-help" role="status">{pageNumber===1?'Loading recent calls…':'Loading older calls…'}</p>{pageNumber>1&&<button type="button" className="text-button" onClick={()=>jump([null])}>Back to recent calls</button>}</div>
 if(!page.rows.length&&pageNumber===1&&confirmed)return <div className="recent-calls-empty"><div className="recent-calls-icon"><Phone size={26}/></div><strong>No recent calls</strong><p>Voice and video calls with Chater contacts will appear here.</p><button type="button" className="secondary-button" onClick={onStartCall}>Make a call</button></div>
 return <div className="call-history">
  <div className="call-history-filters" role="group" aria-label="Filter call history"><button type="button" aria-pressed={!onlyUnanswered} onClick={()=>setOnlyUnanswered(false)}>All</button><button type="button" aria-pressed={onlyUnanswered} onClick={()=>setOnlyUnanswered(true)}>Unanswered incoming</button></div>
  {!visible.length?<p className="accent-help">{onlyUnanswered?'No unanswered incoming calls on this page.':'No calls on this page.'}</p>:visible.map(c=>{
   const incoming=c.calleeId===uid;const id=incoming?c.callerId:c.calleeId;const profile=profiles[id]
   const name=profile?.displayName||'Chater member';const Direction=incoming?ArrowDownLeft:ArrowUpRight;const Kind=c.kind==='video'?Video:Phone
   const label=callHistoryStatus(c,uid,now);const stamp=timestampToMillis(c.createdAt)
   return <div className="call-history-row" key={c.id}>
    <span className="profile-avatar">{profile?.photoURL?<img src={resolveChaterMedia(profile.photoURL)} alt=""/>:<UserRound size={20}/>}</span>
    <span className="call-history-copy"><strong>{name}</strong><small><Direction size={15} aria-hidden="true"/>{incoming?'Incoming':'Outgoing'} · {c.kind==='video'?'Video':'Voice'} · {label}</small><small>{stamp?new Date(stamp).toLocaleString(): 'Time pending'}</small></span>
    <button type="button" className="icon-button" aria-label={`Return ${c.kind} call to ${name}`} title={`Call ${name}`} disabled={!profile||blocked.includes(id)||label==='Ringing'} onClick={()=>{if(profile&&!blocked.includes(id))onCall(profile,c.kind)}}><Kind size={20}/></button>
   </div>
  })}
  <nav className="call-history-filters" aria-label="Call history pages">
   {pageNumber>1&&<button type="button" onClick={()=>jump(cursors.slice(0,-1))}>Newer calls</button>}
   {pageNumber>1&&<button type="button" onClick={()=>jump([null])}>Back to recent calls</button>}
   {page.hasOlder&&<button type="button" disabled={!confirmed||!page.cursor} onClick={()=>{if(confirmed&&page.cursor)jump([...cursors,{id:page.cursor.id,createdAt:page.cursor.data().createdAt}])}}>Older calls</button>}
   </nav>
   <p className="accent-help" role="status">Page {pageNumber} · Up to {PAGE} calls{confirmed?'':' · Waiting for server confirmation'}. Connection is confirmed only when both devices reported it.</p>
 </div>
}
