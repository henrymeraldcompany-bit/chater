import {useEffect,useRef,useState} from 'react'
import {CalendarDays,FileText,Search,X} from 'lucide-react'
import {onSnapshot,type Firestore} from 'firebase/firestore'
import {confirmedDatePage,dateHistoryQuery,localDateInput,localDayBounds,visibleDateRows,type DateBounds,type DateRow} from '../lib/dateHistory'
import type {HistoryCursor,HistoryScope} from '../lib/directHistoryPaging'

type Props={db:Firestore;scope:HistoryScope;id:string;uid:string;allowed:boolean;hiddenIds:string[];clearBefore?:number;hiddenKey:string;clearKey?:string;senderName:(uid:string)=>string;onClose:()=>void}
type Request={day:string;bounds:DateBounds;after:HistoryCursor|null;page:number}
type Result={request:Request;rows:DateRow[];cursor:HistoryCursor|null;mayHaveOlder:boolean;ready:boolean;error:string}
export default function ChatDateSearch({db,scope,id,uid,allowed,hiddenIds,clearBefore=0,hiddenKey,clearKey,senderName,onClose}:Props){
 const [day,setDay]=useState(()=>localDateInput())
 const [term,setTerm]=useState('')
 const [req,setReq]=useState<Request|null>(null)
 const [result,setResult]=useState<Result|null>(null)
 const [extra,setExtra]=useState<{hidden:string[];clear:number}>({hidden:[],clear:0})
 const [invalid,setInvalid]=useState(false)
 const dialog=useRef<HTMLElement>(null)
 const close=useRef(onClose);close.current=onClose
 useEffect(()=>{
  dialog.current?.focus()
  const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();close.current()}}
  window.addEventListener('keydown',key,true)
  return()=>window.removeEventListener('keydown',key,true)
 },[])
 // Same-device hides/clear in another tab must not reappear in date results.
 useEffect(()=>{
  const refresh=()=>{
   let hidden:string[]=[],clear=0
   try{const value=JSON.parse(localStorage.getItem(hiddenKey)||'[]');const ids=Array.isArray(value)?value:value?.hidden
    if(Array.isArray(ids))hidden=ids.filter((v):v is string=>typeof v==='string')
   }catch{/* parent already applies its in-memory hides */}
   try{if(clearKey){const value=Number(localStorage.getItem(clearKey)||0);if(Number.isFinite(value)&&value>0)clear=value}}catch{/* parent clear applies */}
   setExtra(old=>({hidden:[...new Set([...old.hidden,...hidden])],clear:Math.max(old.clear,clear)}))
  }
  refresh()
  const storage=(e:StorageEvent)=>{if(e.key===null||e.key===hiddenKey||e.key===clearKey)refresh()}
  window.addEventListener('storage',storage)
  return()=>window.removeEventListener('storage',storage)
 },[hiddenKey,clearKey])
 useEffect(()=>{
  if(!allowed){setReq(null);setResult(null);return}
  if(!req)return
  let active=true
  const empty=(error:string)=>({request:req,rows:[],cursor:null,mayHaveOlder:false,ready:false,error})
  setResult(empty(''))
  const stop=onSnapshot(dateHistoryQuery(db,scope,id,req.bounds,req.after),{includeMetadataChanges:true},snapshot=>{
   if(!active)return
   const page=confirmedDatePage(snapshot,req.bounds)
   if(!page){setResult(empty('Connect to verify the date results.'));return}
   setResult({request:req,...page,ready:true,error:''})
  },()=>{if(active)setResult(empty('Could not load this date. Check your connection and chat access.'))})
  return()=>{active=false;stop()}
 },[db,scope,id,uid,req,allowed])
 const current=allowed&&result?.request===req?result:null
 const rows=current?.ready?visibleDateRows(current.rows,new Set([...hiddenIds,...extra.hidden]),Math.max(clearBefore,extra.clear),term):[]
 function chooseDate(value:string){setDay(value);setReq(null);setResult(null);setInvalid(false)}
 const start=(event:React.FormEvent)=>{
  event.preventDefault()
  if(!allowed)return
  const bounds=localDayBounds(day)
  if(!bounds){setInvalid(true);setReq(null);return}
  setInvalid(false);setReq({day,bounds,after:null,page:1})
 }
 return <div className="chat-action-overlay" onClick={e=>{if(e.target===e.currentTarget)onClose()}}>
  <section ref={dialog} tabIndex={-1} className="chat-action-sheet date-search-sheet" role="dialog" aria-modal="true" aria-label="Find messages by date">
   <header className="groups-heading"><h3><CalendarDays size={21}/> Find messages by date</h3><button className="icon-button" type="button" aria-label="Close date search" onClick={onClose}><X size={20}/></button></header>
   <p>Browse one date in this chat (your device's timezone). Only 60 messages at a time. This does not load intervening history or mark search results as read.</p>
   <form className="date-search-form" onSubmit={start}>
    <label>Date<input type="date" aria-label="Message date" value={day} onChange={e=>chooseDate(e.target.value)} required/></label>
    <button className="primary-button" type="submit" disabled={!allowed}>Search date</button>
   </form>
   {invalid&&<p role="alert">Choose a valid date.</p>}
   {!allowed?<p role="status">This chat's access is not confirmed. Close and retry when connected.</p>:req&&<>
    <label className="search-box"><Search size={16}/><input type="search" aria-label="Search selected date page" value={term} onChange={e=>setTerm(e.target.value)} placeholder="Search this page"/></label>
    {current?.error?<p role="status">{current.error} <button className="text-button" type="button" onClick={()=>setReq({...req})}>Retry</button></p>:!current?.ready?<p role="status">Loading selected date…</p>:<>
     <p role="status">Page {req.page} · {rows.length} visible {term.trim()?'matches':'messages'}{current.mayHaveOlder?' · Earlier messages may exist':''}</p>
     <div className="date-search-results">
      {rows.map(row=><article key={row.id} className="date-search-result"><div><strong>{row.senderId===uid?'You':senderName(row.senderId)}</strong><time>{new Date(row.stamp.toMillis()).toLocaleString()}</time></div>{row.text&&<p>{row.text}</p>}{row.fileName&&<small><FileText size={14}/> {row.fileName}</small>}{!row.text&&!row.fileName&&<small>Message content not available in search.</small>}</article>)}
      {!rows.length&&<p>No visible matches on this page.</p>}
     </div>
     <div className="group-row-actions">{req.page>1&&<button type="button" className="secondary-button" onClick={()=>setReq({...req,after:null,page:1})}>Newest page</button>}{current.mayHaveOlder&&current.cursor&&<button type="button" className="secondary-button" onClick={()=>setReq({...req,after:current.cursor,page:req.page+1})}>Earlier on this date</button>}</div>
    </>}
   </>}
  </section>
 </div>
}
