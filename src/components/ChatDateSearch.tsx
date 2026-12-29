import {useEffect,useRef,useState} from 'react'
import {useModalKeyboardFocus} from '../lib/modalKeyboardFocus'
import {CalendarDays,FileText,Search,X} from 'lucide-react'
import {onSnapshot,type Firestore} from 'firebase/firestore'
import {confirmedDatePage,dateHistoryQuery,localDateInput,localDayBounds,visibleDateRows,type DateBounds,type DateRow} from '../lib/dateHistory'
import type {HistoryCursor,HistoryScope} from '../lib/directHistoryPaging'

type Props={db:Firestore;scope:HistoryScope;id:string;uid:string;allowed:boolean;hiddenIds:string[];clearBefore?:number;hiddenKey:string;clearKey?:string;senderName:(uid:string)=>string;onClose:()=>void}
type Request={bounds:DateBounds|null;after:HistoryCursor|null;page:number;scanRemaining:number;scanTerm:string}
type Result={request:Request;rows:DateRow[];cursor:HistoryCursor|null;mayHaveOlder:boolean;ready:boolean;error:string}
export default function ChatDateSearch({db,scope,id,uid,allowed,hiddenIds,clearBefore=0,hiddenKey,clearKey,senderName,onClose}:Props){
 const [day,setDay]=useState(()=>localDateInput())
 const [term,setTerm]=useState('')
 const [allDates,setAllDates]=useState(false)
 const [req,setReq]=useState<Request|null>(null)
 const [result,setResult]=useState<Result|null>(null)
 const [extra,setExtra]=useState<{hidden:string[];clear:number}>({hidden:[],clear:0})
 const [invalid,setInvalid]=useState(false)
 const stoppedScan=useRef<Request|null>(null)
 const dialog=useModalKeyboardFocus(true,'[aria-label="Close history search"]',onClose)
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
   if(!page){if(snapshot.metadata.fromCache===false)stoppedScan.current=req;setResult(empty('Connect to verify the history results.'));return}
   setResult({request:req,...page,ready:true,error:''})
  },()=>{if(active){active=false;stoppedScan.current=req;setResult(empty('Could not load this history page. Check your connection and chat access.'))}})
  return()=>{active=false;stop()}
 },[db,scope,id,uid,req,allowed])
 const current=allowed&&result?.request===req?result:null
 const rows=current?.ready?visibleDateRows(current.rows,new Set([...hiddenIds,...extra.hidden]),Math.max(clearBefore,extra.clear),term):[]
 // An explicit keyword search can advance through at most three pages.
 // Never accumulate old snapshots or skip a page on cached/pending data.
 // Stop on the first confirmed visible match, error, user edit or tail.
 const scanning=!!req&&req.scanRemaining>0&&req.scanTerm===term.trim()&&!!term.trim()
 useEffect(()=>{
  if(!allowed||!req||!current?.ready||!scanning||stoppedScan.current===req)return
  if(rows.length||!current.mayHaveOlder||!current.cursor||req.scanRemaining<=1){stoppedScan.current=req;return}
  setReq(old=>old===req?{...old,after:current.cursor,page:old.page+1,scanRemaining:old.scanRemaining-1}:old)
 },[allowed,req,current,scanning,rows.length])
 function chooseDate(value:string){setDay(value);setReq(null);setResult(null);setInvalid(false)}
 const start=(event:React.FormEvent)=>{
  event.preventDefault()
  if(!allowed)return
  const bounds=allDates?null:localDayBounds(day)
  if(!allDates&&!bounds){setInvalid(true);setReq(null);return}
  setInvalid(false);setReq({bounds,after:null,page:1,scanRemaining:term.trim()?3:0,scanTerm:term.trim()})
 }
 return <div className="chat-action-overlay" onClick={e=>{if(e.target===e.currentTarget)onClose()}}>
  <section ref={dialog} tabIndex={-1} className="chat-action-sheet date-search-sheet" role="dialog" aria-modal="true" aria-label="Search message history">
   <header className="groups-heading"><h3><CalendarDays size={21}/> Search message history</h3><button className="icon-button" type="button" aria-label="Close history search" onClick={onClose}><X size={20}/></button></header>
   <p>Search all dates or a specific day in your device’s timezone. With a keyword, each search checks up to three 60-message pages and stops at the first page with matches. It never marks results as read.</p>
   <form className="date-search-form" onSubmit={start}>
    <label>Search period<select aria-label="Search period" value={allDates?'all':'day'} onChange={e=>{setAllDates(e.target.value==='all');setReq(null);setResult(null);setInvalid(false)}}><option value="day">Specific date</option><option value="all">All dates</option></select></label>
    {!allDates&&<label>Date<input type="date" aria-label="Message date" value={day} onChange={e=>chooseDate(e.target.value)} required/></label>}
    {!req&&<label>Keyword (optional)<input type="search" aria-label="History keyword" value={term} onChange={e=>setTerm(e.target.value)} placeholder="Message or file name"/></label>}
    <button className="primary-button" type="submit" disabled={!allowed}>{allDates?'Search all dates':'Search date'}</button>
    {req&&<button className="secondary-button" type="button" onClick={()=>{stoppedScan.current=req;setReq(null);setResult(null)}}>Stop search</button>}
   </form>
   {invalid&&<p role="alert">Choose a valid date.</p>}
   {!allowed?<p role="status">This chat's access is not confirmed. Close and retry when connected.</p>:req&&<>
    <label className="search-box"><Search size={16}/><input type="search" aria-label="Search current page" value={term} onChange={e=>{stoppedScan.current=req;setTerm(e.target.value)}} placeholder="Search this page"/></label>
    {current?.error?<p role="status">{current.error} <button className="text-button" type="button" onClick={()=>setReq({...req,scanRemaining:0})}>Retry</button></p>:!current?.ready?<p role="status">Loading page {req.page}…</p>:<>
     <p role="status">Page {req.page} · {rows.length} visible {term.trim()?'matches':'messages'}{current.mayHaveOlder?' · Earlier messages may exist':''}</p>
     <div className="date-search-results">
      {rows.map(row=><article key={row.id} className="date-search-result"><div><strong>{row.senderId===uid?'You':senderName(row.senderId)}</strong><time>{new Date(row.stamp.toMillis()).toLocaleString()}</time></div>{row.text&&<p>{row.text}</p>}{row.fileName&&<small><FileText size={14}/> {row.fileName}</small>}{!row.text&&!row.fileName&&<small>Message content not available in search.</small>}</article>)}
      {!rows.length&&<p>No visible matches on this page.</p>}
     </div>
     <div className="group-row-actions">{req.page>1&&<button type="button" className="secondary-button" onClick={()=>setReq({...req,after:null,page:1,scanRemaining:0})}>Newest page</button>}{current.mayHaveOlder&&current.cursor&&<button type="button" className="secondary-button" onClick={()=>setReq({...req,after:current.cursor,page:req.page+1,scanRemaining:term.trim()?3:0,scanTerm:term.trim()})}>{term.trim()?'Find earlier matches':allDates?'Earlier messages':'Earlier on this date'}</button>}</div>
    </>}
   </>}
  </section>
 </div>
}
