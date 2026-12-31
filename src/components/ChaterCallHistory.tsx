import {useInterfaceLanguage} from '../lib/interfaceLanguage'
import {resolveChaterMedia} from '../lib/media'
import {useEffect,useMemo,useRef,useState} from 'react'
import {ArrowDownLeft,ArrowUpRight,Phone,Video,UserRound,Trash2} from 'lucide-react'
import {collection,doc,documentId,getDoc,limit,onSnapshot,orderBy,query,runTransaction,serverTimestamp,startAfter,where,Timestamp,type DocumentData,type QueryDocumentSnapshot} from 'firebase/firestore'
import {firestoreDb} from '../lib/firebase'
import {timestampToMillis,type ChatUser} from '../lib/chat'
import {callHistoryStatus,readCall,type CallKind,type CallSignal} from '../lib/calls'

import {hideCallHistoryEntry,removableCall,useHiddenCallPage} from '../lib/hiddenCallHistory'
import {CALL_HISTORY_PAGE_SIZE as PAGE,mergeCallHistoryPage} from '../lib/callHistoryPaging'
type HistoryDoc=QueryDocumentSnapshot<DocumentData>
type HistoryStream={docs:HistoryDoc[];confirmed:boolean}
type CallCursor={id:string;createdAt:unknown}
type HistoryProps={uid:string;blocked:string[];onCall:(target:ChatUser,kind:CallKind)=>void;onStartCall:()=>void}
type ClearPreference={cutoff:Timestamp|null;confirmed:boolean}
export default function ChaterCallHistory(props:HistoryProps){
 return <PersonalCallHistory key={props.uid} {...props}/>
}
function isLaterCutoff(cutoff:Timestamp,previousKey:string){
 const [seconds,nanos]=previousKey.split(':').map(Number)
 return cutoff.seconds>seconds||(cutoff.seconds===seconds&&cutoff.nanoseconds>nanos)
}
function PersonalCallHistory(props:HistoryProps){
 const {language,t,systemNotice}=useInterfaceLanguage()
 const {uid}=props
 const [preference,setPreference]=useState<ClearPreference|null>(null)
 const [error,setError]=useState('')
 const [waitingForServer,setWaitingForServer]=useState(false)
 const [reload,setReload]=useState(0)
 const [confirm,setConfirm]=useState(false)
 const [clearing,setClearing]=useState(false)
 const [awaitingCutoff,setAwaitingCutoff]=useState<string|null>(null)
 const [writeNotice,setWriteNotice]=useState('')
 const busy=useRef(false)
 useEffect(()=>{
  const db=firestoreDb
  if(!db){setError('Call history is unavailable.');return}
  let active=true
  const stop=onSnapshot(doc(db,'users',uid,'settings','callHistory'),{includeMetadataChanges:true},snap=>{
   if(!active)return
   if(snap.metadata.fromCache||snap.metadata.hasPendingWrites){
    setWaitingForServer(true)
    setPreference(old=>old?.confirmed?{...old,confirmed:false}:old)
    return
   }
   const cutoff=snap.exists()?snap.data()?.clearedThrough:null
   if(snap.exists()&&!(cutoff instanceof Timestamp)){
    setError('Could not verify your call history settings.');setPreference(null);return
   }
   setError('');setWaitingForServer(false)
   setPreference(old=>{
    const same=old&&(old.cutoff===cutoff||(old.cutoff&&cutoff&&old.cutoff.isEqual(cutoff)))
    return same?(old.confirmed?old:{...old,confirmed:true}):{cutoff,confirmed:true}
   })
  },()=>{if(active){setPreference(null);setError('Could not load your call history settings.')}})
  return()=>{active=false;stop()}
 },[uid,reload])
 const cutoff=preference?.cutoff
 const cutoffKey=cutoff?cutoff.seconds+':'+cutoff.nanoseconds:'all'
 useEffect(()=>{
  if(!clearing&&awaitingCutoff!==null&&preference?.confirmed&&cutoff&&(awaitingCutoff==='all'||isLaterCutoff(cutoff,awaitingCutoff))){
   setAwaitingCutoff(null);setConfirm(false);setWriteNotice('Call history cleared for your account.')
  }
 },[awaitingCutoff,clearing,preference,cutoff,cutoffKey])
 async function clearHistory(){
  const db=firestoreDb
  if(!db||!preference?.confirmed||!confirm||busy.current)return
  busy.current=true;setClearing(true);setAwaitingCutoff(cutoffKey);setWriteNotice('')
  try{
   const ref=doc(db,'users',uid,'settings','callHistory')
   // Transactions fail offline rather than queueing a destructive preference
   // change for an unexpected later date. Server time is the exact boundary.
   const previousKey=await runTransaction(db,async tx=>{
    const previous=await tx.get(ref)
    const old=previous.exists()?previous.data()?.clearedThrough:null
    if(old!==null&&!(old instanceof Timestamp))throw Error('Invalid history setting')
    tx.set(ref,{clearedThrough:serverTimestamp()})
    return old?old.seconds+':'+old.nanoseconds:'all'
   })
   setAwaitingCutoff(previousKey)
   setConfirm(false);setWriteNotice('Waiting for the confirmed history update…')
  }catch{setAwaitingCutoff(null);setWriteNotice('Could not clear history. Reconnect and try again.')}
  finally{busy.current=false;setClearing(false)}
 }
 if(error)return <div className="recent-calls-empty" lang={language}><p role="alert">{systemNotice(error)}</p><button className="secondary-button" type="button" onClick={()=>{setError('');setPreference(null);setReload(n=>n+1)}}>{t("Retry")}</button></div>
 if(!preference)return <div className="recent-calls-empty" lang={language}><p className="accent-help" role="status">{waitingForServer?t("Connect to verify your current call history…"):t("Loading recent calls…")}</p>{waitingForServer&&<button className="secondary-button" type="button" onClick={()=>setReload(n=>n+1)}>{t("Retry")}</button>}</div>
 return <>
  <div className="call-clear-tools" lang={language}>
   <button type="button" className="text-button" disabled={!preference.confirmed||clearing||awaitingCutoff!==null||confirm} onClick={()=>{setWriteNotice('');setConfirm(true)}}>{t("Clear call history")}</button>
   {confirm&&<section className="call-clear-confirm" aria-label={t("Confirm clearing call history")}>
    <strong>{t("Clear your call history?")}</strong>
    <p className="accent-help">{t("Calls started before confirmation will be hidden from your call list on all your devices. Other participants' records, active calls and scheduled calls are unchanged. This does not erase shared call records.")}</p>
    <div className="call-history-filters"><button type="button" disabled={clearing} onClick={()=>{setConfirm(false);setWriteNotice('')}}>{t("Cancel")}</button><button type="button" disabled={clearing||!preference.confirmed} onClick={()=>void clearHistory()}>{clearing?t("Clearing…"):t("Clear for me")}</button></div>
   </section>}
   {writeNotice&&<p className="accent-help" role="status">{systemNotice(writeNotice)}</p>}
  </div>
  {clearing||awaitingCutoff!==null?<p className="accent-help" role="status" lang={language}>{t("Updating your call history…")}</p>:<CallHistoryPage key={cutoffKey} {...props} cutoff={cutoff??null} preferencesConfirmed={preference.confirmed}/>}
 </>
}
function CallHistoryPage({uid,blocked,onCall,onStartCall,cutoff,preferencesConfirmed}:HistoryProps&{cutoff:Timestamp|null;preferencesConfirmed:boolean}){
 const {language,t,systemNotice}=useInterfaceLanguage()
 const [streams,setStreams]=useState<[HistoryStream|null,HistoryStream|null]>([null,null])
 const [cursors,setCursors]=useState<(CallCursor|null)[]>([null])
 const cursor=cursors[cursors.length-1]
 const pageNumber=cursors.length
 const [notice,setNotice]=useState('')
 const [profiles,setProfiles]=useState<Record<string,ChatUser|null>>({})
 const [onlyUnanswered,setOnlyUnanswered]=useState(false)
 const [reload,setReload]=useState(0)
 const [now,setNow]=useState(Date.now())
 const [hideTarget,setHideTarget]=useState<string|null>(null)
 const [pendingHide,setPendingHide]=useState<string|null>(null)
 const [hideReceipt,setHideReceipt]=useState<string|null>(null)
 const [hideNotice,setHideNotice]=useState('')
 const busyHide=useRef(false)
 const mounted=useRef(true)
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[])
 useEffect(()=>{
  if(!firestoreDb){setNotice('Call history is unavailable.');return}
  const db=firestoreDb
  setNotice('');setStreams([null,null])
  let active=true
  const stop=(['callerId','calleeId'] as const).map((field,i)=>onSnapshot(query(
   collection(db,'calls'),where(field,'==',uid),...(cutoff?[where('createdAt','>',cutoff)]:[]),orderBy('createdAt','desc'),orderBy(documentId(),'desc'),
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
 },[uid,reload,cursor,cutoff])
 useEffect(()=>{const t=setInterval(()=>setNow(Date.now()),15000);return()=>clearInterval(t)},[])
 const page=useMemo(()=>mergeCallHistoryPage(streams.map(s=>s?.docs??[])),[streams])
 const entries=useMemo(()=>page.rows.map(item=>readCall(item.id,item.data())).filter((c):c is CallSignal=>!!c&&(c.callerId===uid||c.calleeId===uid)),[page,uid])
 const confirmed=streams.every(s=>s?.confirmed)&&preferencesConfirmed
 const hidden=useHiddenCallPage(firestoreDb,uid,entries.map(c=>c.id),reload)
 const rowsReady=hidden.ready&&preferencesConfirmed
 const shown=useMemo(()=>rowsReady?entries.filter(c=>!hidden.ids.has(c.id)):[],[entries,hidden.ids,rowsReady])
 const jump=(next:(CallCursor|null)[])=>{setStreams([null,null]);setNotice('');setHideTarget(null);setHideNotice('');setCursors(next)}
 useEffect(()=>{
  if(hideReceipt&&hidden.ready&&confirmed&&(hidden.ids.has(hideReceipt)||!entries.some(c=>c.id===hideReceipt))){
   setHideReceipt(null);setHideTarget(null);setHideNotice('Call removed from your history on all devices.')
  }
 },[hideReceipt,hidden,confirmed,entries])
 async function removeCall(){
  const db=firestoreDb,target=shown.find(c=>c.id===hideTarget)
  if(!db||!target||!removableCall(target,uid)||!confirmed||!hidden.ready||busyHide.current||hideReceipt)return
  busyHide.current=true;setPendingHide(target.id);setHideNotice('')
  try{
   await hideCallHistoryEntry(db,uid,target.id)
   if(mounted.current){setHideReceipt(target.id);setHideTarget(null);setHideNotice('Waiting for the confirmed history update…')}
  }catch{if(mounted.current)setHideNotice('Could not remove the call. Reconnect and try again.')}
  finally{busyHide.current=false;if(mounted.current)setPendingHide(null)}
 }
 const ids=useMemo(()=>[...new Set(shown.map(c=>c.callerId===uid?c.calleeId:c.callerId))],[shown,uid])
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
 const visible=shown.filter(c=>!onlyUnanswered||(c.calleeId===uid&&['Not answered','Declined'].includes(callHistoryStatus(c,uid,now))))
 if(hidden.error)return <div className="recent-calls-empty" lang={language}><p role="alert">{t("Could not verify removed calls. Your history is hidden until it syncs.")}</p><button type="button" className="secondary-button" onClick={()=>{setReload(n=>n+1);setHideReceipt(null);setHideTarget(null)}}>{t("Retry")}</button></div>
 if(notice)return <div className="recent-calls-empty" lang={language}><p role="alert">{systemNotice(notice)}</p><button type="button" className="secondary-button" onClick={()=>{setStreams([null,null]);setNotice('');setReload(n=>n+1)}}>{t("Retry")}</button>{pageNumber>1&&<button type="button" className="text-button" onClick={()=>jump([null])}>{t("Back to recent calls")}</button>}</div>
 if(streams.some(s=>s===null))return <div className="recent-calls-empty" lang={language}><p className="accent-help" role="status">{pageNumber===1?t("Loading recent calls…"):t("Loading older calls…")}</p>{pageNumber>1&&<button type="button" className="text-button" onClick={()=>jump([null])}>{t("Back to recent calls")}</button>}</div>
 if(!rowsReady)return <div className="recent-calls-empty" lang={language}><p className="accent-help" role="status">{t("Verifying your private call history…")}</p><button type="button" className="secondary-button" onClick={()=>{setReload(n=>n+1);setHideTarget(null);setHideReceipt(null);setHideNotice('')}}>{t("Retry")}</button></div>
 if(!page.rows.length&&pageNumber===1&&confirmed)return <div className="recent-calls-empty" lang={language}><div className="recent-calls-icon"><Phone size={26}/></div><strong>{t("No recent calls")}</strong><p>{t("Voice and video calls with Chater contacts will appear here.")}</p><button type="button" className="secondary-button" onClick={onStartCall}>{t("Make a call")}</button></div>
 return <div className="call-history" lang={language}>
  <div className="call-history-filters" role="group" aria-label={t("Filter call history")}><button type="button" aria-pressed={!onlyUnanswered} onClick={()=>setOnlyUnanswered(false)}>{language==='fr'?'Tous':t("All")}</button><button type="button" aria-pressed={onlyUnanswered} onClick={()=>setOnlyUnanswered(true)}>{t("Unanswered incoming")}</button></div>
  {hideNotice&&<p className="accent-help" role="status">{systemNotice(hideNotice)}</p>}
  {hideTarget&&<section className="call-clear-confirm" aria-label={t("Confirm removing call")}><strong>{t("Remove this call from your history?")}</strong><p className="accent-help">{t("It will be hidden on all your devices. Other participants' history and the shared call record stay unchanged.")}</p><div className="call-history-filters"><button type="button" disabled={!!pendingHide} onClick={()=>{setHideTarget(null);setHideNotice('')}}>{t("Cancel")}</button><button type="button" disabled={!confirmed||!hidden.ready||!!pendingHide||!shown.some(c=>c.id===hideTarget&&removableCall(c,uid))} onClick={()=>void removeCall()}>{pendingHide?t("Removing…"):t("Remove for me")}</button></div></section>}
  {!visible.length?<p className="accent-help">{onlyUnanswered?t("No unanswered incoming calls on this page."):t("No visible calls on this page.")}</p>:visible.map(c=>{
   const incoming=c.calleeId===uid;const id=incoming?c.callerId:c.calleeId;const profile=profiles[id]
   const name=profile?.displayName||'Chater member';const Direction=incoming?ArrowDownLeft:ArrowUpRight;const Kind=c.kind==='video'?Video:Phone
   const label=callHistoryStatus(c,uid,now);const stamp=timestampToMillis(c.createdAt)
   return <div className="call-history-row" key={c.id}>
    <span className="profile-avatar">{profile?.photoURL?<img src={resolveChaterMedia(profile.photoURL)} alt=""/>:<UserRound size={20}/>}</span>
    <span className="call-history-copy"><strong>{name}</strong><small><Direction size={15} aria-hidden="true"/>{incoming?t("Incoming"):t("Outgoing")} · {c.kind==='video'?t("Video"):t("Voice")} · {t(label)}</small><small>{stamp?new Date(stamp).toLocaleString(language==='fr'?'fr-FR':undefined): t('Time pending')}</small></span>
    <button type="button" className="icon-button" aria-label={t(c.kind==='video'?'Return video call to ':'Return voice call to ')+name} title={t('Call ')+name} disabled={!profile||blocked.includes(id)||label==='Ringing'} onClick={()=>{if(profile&&!blocked.includes(id))onCall(profile,c.kind)}}><Kind size={20}/></button>
    {removableCall(c,uid)&&<button type="button" className="icon-button call-hide-button" aria-label={t(incoming?(c.kind==='video'?'Remove incoming video call with ':'Remove incoming voice call with '):(c.kind==='video'?'Remove outgoing video call with ':'Remove outgoing voice call with '))+name+t(' from history')} title={t("Remove from history")} disabled={!confirmed||!hidden.ready||!!pendingHide||!!hideReceipt||!!hideTarget} onClick={()=>{setHideTarget(c.id);setHideNotice('')}}><Trash2 size={18}/></button>}
   </div>
  })}
  <nav className="call-history-filters" aria-label={t("Call history pages")}>
   {pageNumber>1&&<button type="button" disabled={!!pendingHide||!!hideReceipt} onClick={()=>jump(cursors.slice(0,-1))}>{t("Newer calls")}</button>}
   {pageNumber>1&&<button type="button" disabled={!!pendingHide||!!hideReceipt} onClick={()=>jump([null])}>{t("Back to recent calls")}</button>}
   {page.hasOlder&&<button type="button" disabled={!confirmed||!page.cursor||!!pendingHide||!!hideReceipt} onClick={()=>{if(confirmed&&page.cursor)jump([...cursors,{id:page.cursor.id,createdAt:page.cursor.data().createdAt}])}}>{t("Older calls")}</button>}
   </nav>
   <p className="accent-help" role="status">{t('Page')} {pageNumber}{t(' · Up to ')}{PAGE}{t(' calls')}{confirmed?'':t(' · Waiting for server confirmation')}{t('. Connection is confirmed only when both devices reported it.')}</p>
 </div>
}
