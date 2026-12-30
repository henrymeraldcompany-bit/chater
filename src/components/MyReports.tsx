import {useLayoutEffect,useRef,useState} from 'react'
import {ShieldCheck} from 'lucide-react'
import {getAuth} from 'firebase/auth'
import type {Firestore} from 'firebase/firestore'
import {firebaseApp} from '../lib/firebase'
import {fetchMyReports,type MyReportPage} from '../lib/myReports'

const statusLabels={submitted:'Submitted · review status unavailable',pending:'Awaiting group administrator review',reviewed:'Reviewed by a group administrator',dismissed:'Dismissed by a group administrator'}
type Props={db:Firestore;uid:string;groupId?:string}
export default function MyReports(props:Props){
 return <ReportPanel key={props.uid+':'+(props.groupId??'direct')} {...props}/>
}
function ReportPanel({db,uid,groupId}:Props){
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[page,setPage]=useState<MyReportPage|null>(null),[notice,setNotice]=useState('')
 const [cursors,setCursors]=useState<(string|null)[]>([null])
 const generation=useRef(0)
 useLayoutEffect(()=>()=>{generation.current++},[db,uid,groupId])
 const read=async(stack:(string|null)[])=>{
  const epoch=++generation.current
  const active=()=>generation.current===epoch&&!!firebaseApp&&getAuth(firebaseApp).currentUser?.uid===uid&&getAuth(firebaseApp).currentUser?.emailVerified===true
  setBusy(true);setPage(null);setNotice('');setCursors(stack)
  try{const p=await fetchMyReports(db,uid,groupId,stack.at(-1)??null,active);if(active())setPage(p)}
  catch{if(generation.current===epoch)setNotice('Could not confirm your reports. Check your connection and access, then refresh.')}
  finally{if(generation.current===epoch)setBusy(false)}
 }
 const close=()=>{generation.current++;setOpen(false);setBusy(false);setPage(null);setNotice('');setCursors([null])}
 return <section className="theme-settings" aria-label={groupId?'My reports in this group':'My user reports'}>
  <div className="accent-settings-heading"><h3>{groupId?'My group reports':'My user reports'}</h3><ShieldCheck size={18} aria-hidden="true"/></div>
  <p className="accent-help">{groupId?'See the reason and recorded decision for reports you submitted in this group. A decision does not automatically remove a message or member.':'See receipts for user reports you submitted. Individual review decisions are not yet available in Chater.'}</p>
  {!open?<button type="button" className="secondary-button" onClick={()=>{setOpen(true);void read([null])}}>View my reports</button>:<>
   <div className="group-row-actions"><button type="button" className="secondary-button" disabled={busy} onClick={()=>void read(cursors)}>Refresh reports</button><button type="button" className="text-button" onClick={close}>Close report history</button></div>
   {busy&&<p role="status" className="accent-help">Checking your reports…</p>}
   {notice&&<p role="alert" className="accent-help">{notice}</p>}
   {page&&<><p className="accent-help">Page {cursors.length}. Up to 20 receipts, sorted by date on this page.</p>
    {page.rows.length===0?<p role="status" className="accent-help">No reports found on this page.</p>:<div className="group-editor" role="list">{page.rows.map(row=><article key={row.id} role="listitem" className="group-member"><div><strong>{row.reason}</strong><small>{new Date(row.at).toLocaleString()}</small><small>{statusLabels[row.status]}</small>{row.reviewedAt&&<small>Decision: {new Date(row.reviewedAt).toLocaleString()}</small>}</div></article>)}</div>}
    <div className="group-row-actions"><button type="button" className="secondary-button" disabled={cursors.length===1} onClick={()=>void read(cursors.slice(0,-1))}>Previous page</button><button type="button" className="secondary-button" disabled={!page.next} onClick={()=>{if(page.next)void read([...cursors,page.next])}}>Next page</button></div>
   </>}
  </>}
 </section>
}
