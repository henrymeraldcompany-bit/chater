import {useLayoutEffect,useRef,useState} from 'react'
import {History} from 'lucide-react'
import type {Firestore} from 'firebase/firestore'
import {fetchGroupAdminActivity,type AdminActivity,type AdminActivityResult} from '../lib/groupAdminActivity'
const titles:Record<AdminActivity['kind'],string>={
 joinApproved:'Join request approved',joinDeclined:'Join request declined',
 reportReviewed:'Message report reviewed',reportDismissed:'Message report dismissed',
 announcementPublished:'Announcement published',announcementArchived:'Announcement archived',
 adminPromoted:'Admin promoted',adminDemoted:'Admin demoted',ownershipTransferred:'Ownership transferred'
}
export default function GroupAdminActivity({db,uid,groupId,memberName}:{db:Firestore;uid:string;groupId:string;memberName:(id:string)=>string}){
 const [result,setResult]=useState<AdminActivityResult|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(false),[count,setCount]=useState(20)
 const session=useRef<object|null>(null)
 useLayoutEffect(()=>()=>{session.current=null},[])
 const load=async()=>{
  if(session.current)return
  const current={};session.current=current;setBusy(true);setResult(null);setError(false);setCount(20)
  try{const next=await fetchGroupAdminActivity(db,uid,groupId,()=>session.current===current);if(session.current===current)setResult(next)}
  catch{if(session.current===current)setError(true)}
  finally{if(session.current===current){session.current=null;setBusy(false)}}
 }
 const hide=()=>{session.current=null;setBusy(false);setResult(null);setError(false)}
 return <section className="group-editor" aria-label="Group administration activity">
  <h3><History size={18}/>Admin activity</h3>
  <p className="accent-help">Recent join decisions, report reviews, announcements and explicit role changes, visible to current admins. Role history starts with the first recorded change; earlier changes, member departures and other permissions are not included.</p>
  <div className="group-row-actions"><button type="button" className="secondary-button" disabled={busy} onClick={()=>void load()}>{busy?'Loading activity…':result||error?'Refresh activity':'Load recent activity'}</button>{(busy||result||error)&&<button type="button" className="text-button" onClick={hide}>{busy?'Cancel':'Hide activity'}</button>}</div>
  {error&&<p role="alert" className="accent-help">Could not confirm administrator activity. Check access and connection, then retry.</p>}
  {result&&<div role="status" aria-label="Recent admin activity">
   {!result.rows.length&&<p>No recorded activity in these recent results.</p>}
   {result.rows.slice(0,count).map(row=><article className="group-member" key={row.key}><div><strong>{titles[row.kind]}</strong><small>By {row.actorId?memberName(row.actorId):'Former or unavailable member'} · {new Date(row.at).toLocaleString()}</small>{row.subjectId?<small>Member: {memberName(row.subjectId)}</small>:['adminPromoted','adminDemoted','ownershipTransferred'].includes(row.kind)?<small>Member: Former or unavailable member</small>:null}</div></article>)}
   {result.rows.length>count&&<button type="button" className="secondary-button" onClick={()=>setCount(n=>n+20)}>Show more ({result.rows.length-count})</button>}
   {result.possiblyMore&&<p className="accent-help">Showing up to 20 records per source; older or replaced records may not be included.</p>}
   <p className="accent-help">Activity at the time of this check. Report details and invitation codes are not shown here.</p>
  </div>}
 </section>
}
