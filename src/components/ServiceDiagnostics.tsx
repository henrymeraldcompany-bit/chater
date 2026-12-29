import {useEffect,useRef,useState} from 'react'
import type {Firestore} from 'firebase/firestore'
import {checkChaterServices,type DiagnosticResult,type DiagnosticStatus} from '../lib/serviceDiagnostics'

const labels:Record<DiagnosticResult['service'],string>={account:'Account database',media:'Media and Moments',attachments:'Private file sharing',notifications:'Message and call notifications'}
const descriptions:Record<DiagnosticStatus,string>={reachable:'Responded',incomplete:'Configuration incomplete',unconfirmed:'Could not confirm',skipped:'Sign in and verify your email to check'}
export default function ServiceDiagnostics({db,uid,online}:{db:Firestore|null;uid:string;online:boolean}){
 const [busy,setBusy]=useState(false),[error,setError]=useState(false)
 const [result,setResult]=useState<{rows:DiagnosticResult[];at:number}|null>(null)
 const request=useRef<AbortController|null>(null)
 useEffect(()=>()=>{request.current?.abort();request.current=null},[])
 useEffect(()=>{
  if(!online){request.current?.abort();request.current=null;setBusy(false);setResult(null);setError(false)}
 },[online])
 const run=async()=>{
  if(request.current||!online)return
  const current=new AbortController();request.current=current;setBusy(true);setResult(null);setError(false)
  try{
   const rows=await checkChaterServices(db,uid,current.signal)
   if(request.current===current&&!current.signal.aborted)setResult({rows,at:Date.now()})
  }catch{if(request.current===current&&!current.signal.aborted)setError(true)}finally{if(request.current===current){request.current=null;setBusy(false)}}
 }
 return <div className="service-diagnostics">
  <button type="button" className="secondary-button" disabled={busy||!online} onClick={()=>void run()}>{busy?'Checking connection…':result?'Check again':'Check connection'}</button>
  {busy&&<button type="button" className="text-button" onClick={()=>{request.current?.abort();request.current=null;setBusy(false)}}>Cancel check</button>}
  <p className="accent-help">Makes a read-only check from this device. No messages, files or notifications are sent.</p>
  {error&&<p role="alert" className="accent-help">Could not complete the connection check. Try again.</p>}
  {result&&<section aria-label="Connection check results" role="status">
   <p className="accent-help">Checked at {new Date(result.at).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'})}</p>
   <ul className="service-diagnostics-list">{result.rows.map(row=><li key={row.service}><strong>{labels[row.service]}</strong><span className={'service-diagnostics-status '+row.status}>{row.service==='account'&&row.status==='incomplete'?'Account profile missing':row.service==='account'&&row.status==='skipped'&&uid?'Database not configured':descriptions[row.status]}</span></li>)}</ul>
   <p className="accent-help">A response confirms basic reachability and configuration only, not uploads, message delivery, call quality or device notification permission. A failed check can also mean your network or browser blocked the request.</p>
  </section>}
 </div>
}
