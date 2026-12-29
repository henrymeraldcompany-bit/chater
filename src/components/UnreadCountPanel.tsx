import {useEffect,useLayoutEffect,useRef,useState} from 'react'
import {X} from 'lucide-react'
import type {Firestore} from 'firebase/firestore'
import {checkUnreadCount,UNREAD_SCAN_LIMIT,type UnreadCount,type UnreadCountTarget} from '../lib/unreadCount'
export default function UnreadCountPanel({db,uid,target,onClose}:{db:Firestore;uid:string;target:UnreadCountTarget;onClose:()=>void}){
 const [result,setResult]=useState<UnreadCount|null>(null)
 const [busy,setBusy]=useState(false),[error,setError]=useState('')
 const active=useRef(false),running=useRef(false),panel=useRef<HTMLElement>(null)
 useLayoutEffect(()=>{active.current=true;panel.current?.focus();return()=>{active.current=false}},[])
 useEffect(()=>{
  const back=(e:Event)=>{if(!e.defaultPrevented){e.preventDefault();onClose()}}
  window.addEventListener('chater:android-back',back);return()=>window.removeEventListener('chater:android-back',back)
 },[onClose])
 const refresh=async()=>{
  if(running.current)return
  running.current=true;setBusy(true);setError('');setResult(null)
  try{const next=await checkUnreadCount(db,uid,target,()=>active.current);if(active.current)setResult(next)}
  catch{if(active.current)setError('Could not confirm the count. Check your connection or try again if the chat changed.')}
  finally{running.current=false;if(active.current)setBusy(false)}
 }
 return <section ref={panel} tabIndex={-1} className="group-editor" aria-label="Unread message details">
  <div className="groups-heading"><div><p className="eyebrow">UNREAD MESSAGES</p><h2>{target.name}</h2></div><button type="button" className="icon-button" aria-label="Close unread details" onClick={onClose}><X size={18}/></button></div>
  <p className="accent-help">Check incoming messages since your read position without opening the chat or marking anything as read. Checks up to {UNREAD_SCAN_LIMIT} recent message records.</p>
  {result&&<div role="status"><strong>{result.limited?(result.count>0?'At least '+result.count+' unread':'No unread messages found in this check'):(result.count+' unread message'+(result.count===1?'':'s'))}</strong>{result.limited&&<p className="accent-help">The check is incomplete: there are older records or messages with unknown recipients.</p>}{result.manualUnread&&<p className="accent-help">This chat was also manually marked unread.</p>}<p className="accent-help">Count at the time of this check. Refresh to check again.</p></div>}
  {error&&<p role="alert" className="conversation-list-notice">{error}</p>}
  <button type="button" className="secondary-button" onClick={()=>void refresh()} disabled={busy}>{busy?'Checking…':result||error?'Refresh count':'Check count'}</button>
 </section>
}
