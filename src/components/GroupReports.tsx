import {useEffect,useLayoutEffect,useState,useRef,type FormEvent} from 'react'
import {ShieldCheck,Flag,X} from 'lucide-react'
import {collection,doc,getDocFromServer,limit,onSnapshot,orderBy,query,serverTimestamp,startAfter,updateDoc,where,writeBatch,type DocumentData,type QueryDocumentSnapshot} from 'firebase/firestore'
import {firestoreDb} from '../lib/firebase'
import {timestampToMillis} from '../lib/chat'
import {useModalKeyboardFocus} from '../lib/modalKeyboardFocus'
const reasons=['Harassment or bullying','Spam or scam','Hateful or abusive content','Inappropriate content','Other'] as const
type Reason=typeof reasons[number]
const isReason=(v:unknown):v is Reason=>reasons.includes(v as Reason)
type Target={id:string;senderId:string}
type ReportStatus='pending'|'reviewed'|'dismissed'
function ownReportStatus(d:DocumentData|undefined,uid:string,target:Target):ReportStatus|null{
 return d?.messageId===target.id&&d.reporterUid===uid&&d.reportedUid===target.senderId&&isReason(d.reason)&&timestampToMillis(d.createdAt)>0&&['pending','reviewed','dismissed'].includes(d.status)?d.status:null
}
const statusText:Record<ReportStatus,string>={
 pending:'Your report is awaiting administrator review.',
 reviewed:'Your report has been reviewed by a group administrator.',
 dismissed:'A group administrator dismissed your report.'
}
export function GroupReportDialog({groupId,uid,target,onClose,onReported}:{groupId:string;uid:string;target:Target;onClose:()=>void;onReported:(text:string)=>void}){
 const [reason,setReason]=useState<Reason|''>('')
 const [busy,setBusy]=useState<'checking'|'submitting'|null>(null)
 const [notice,setNotice]=useState('')
 const [existing,setExisting]=useState<ReportStatus|null>(null)
 const activity=useRef<object|null>(null)
 useLayoutEffect(()=>{return()=>{activity.current=null}},[groupId,uid,target.id,target.senderId])
 const modalRef=useModalKeyboardFocus(true,'[aria-label="Report reason"]',()=>{if(!busy)onClose()})
 const previous=async()=>{
  if(!firestoreDb||activity.current||target.senderId===uid)return
  const task={};activity.current=task
  setBusy('checking');setNotice('');setExisting(null)
  try{
   const snap=await getDocFromServer(doc(firestoreDb,'groups',groupId,'reports',target.id+'__'+uid))
   if(activity.current!==task)return
   const status=snap.exists()&&snap.metadata?.fromCache===false&&!snap.metadata.hasPendingWrites?ownReportStatus(snap.data(),uid,target):null
   if(status){setExisting(status);setNotice(statusText[status])}
   else setNotice('No previous report could be confirmed. You can submit a report if needed.')
  }catch{if(activity.current===task)setNotice('Could not confirm a previous report. Check your connection or submit a report if needed.')}
  finally{if(activity.current===task){activity.current=null;setBusy(null)}}
 }
 const save=async(event:FormEvent)=>{
  event.preventDefault()
  if(!firestoreDb||!reason||activity.current||existing||target.senderId===uid)return
  const task={};activity.current=task
  setBusy('submitting');setNotice('')
  const reportId=target.id+'__'+uid,ref=doc(firestoreDb,'groups',groupId,'reports',reportId)
  try{
   const batch=writeBatch(firestoreDb)
   batch.set(doc(firestoreDb,'users',uid,'settings','groupReportRate'),{groupId,reportId,lastAt:serverTimestamp()})
   batch.set(ref,{messageId:target.id,reporterUid:uid,reportedUid:target.senderId,reason,createdAt:serverTimestamp(),status:'pending'})
   await batch.commit()
   if(activity.current===task)onReported('Report sent privately to group administrators.')
  }catch{
   try{
    const snap=await getDocFromServer(ref)
    if(activity.current!==task)return
    const status=snap.exists()&&snap.metadata?.fromCache===false&&!snap.metadata.hasPendingWrites?ownReportStatus(snap.data(),uid,target):null
    if(status){setExisting(status);setNotice(statusText[status]);return}
   }catch{/* Fail closed if membership or connectivity changed. */}
   if(activity.current===task)setNotice('Could not confirm the report. Check your report status before retrying. Wait at least 30 seconds between new group reports; also check your connection and membership.')
  }
  finally{if(activity.current===task){activity.current=null;setBusy(null)}}
 }
 return <div className="chat-action-overlay"><section ref={modalRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Report group message" className="chat-action-sheet">
  <form className="group-editor" onSubmit={save}><h3><Flag size={18}/> Report message</h3><p>Current group administrators can see your report and review the message. Other group members cannot see your report. To prevent spam, wait at least 30 seconds between new reports across groups. Your existing report status remains available.</p>
   <label>Reason<select aria-label="Report reason" disabled={!!busy||!!existing} value={reason} onChange={e=>setReason(isReason(e.target.value)?e.target.value:'')} required><option value="">Choose a reason</option>{reasons.map(r=><option key={r} value={r}>{r}</option>)}</select></label>
   <button type="button" className="text-button" disabled={!!busy} onClick={()=>void previous()}>{busy==='checking'?'Checking your report…':existing?'Refresh my report status':'Check my report status'}</button>
   {notice&&<p role="status">{notice}</p>}{existing&&<small>A report decision does not automatically remove the message or member.</small>}
   <div className="group-row-actions"><button type="button" className="secondary-button" disabled={!!busy} onClick={onClose}>{existing?'Close':'Cancel'}</button><button type="submit" className="primary-button" disabled={!reason||!!busy||!!existing}>{busy==='submitting'?'Submitting…':'Submit report'}</button></div>
  </form></section></div>
}
type Report={id:string;messageId:string;reporterUid:string;reportedUid:string;reason:Reason;createdAt:number;status:'pending'|'reviewed'|'dismissed';reviewedBy:string}
type Cursor=QueryDocumentSnapshot<DocumentData>
type Props={groupId:string;uid:string;memberIds:string[];adminIds:string[];memberName:(id:string)=>string;onClose:()=>void;onJump:(id:string)=>void;loadedIds:string[]}
export function GroupReports({groupId,uid,memberIds,adminIds,memberName,onClose,onJump,loadedIds}:Props){
 const permitted=memberIds.includes(uid)&&adminIds.includes(uid),db=firestoreDb
 const [mode,setMode]=useState<'pending'|'all'>('pending')
 const [rows,setRows]=useState<Report[]>([])
 const [cursors,setCursors]=useState<Cursor[]>([])
 const [last,setLast]=useState<Cursor|null>(null)
 const [ready,setReady]=useState(false)
 const [loading,setLoading]=useState(true)
 const [notice,setNotice]=useState('')
 const [busy,setBusy]=useState(false)
 const [confirm,setConfirm]=useState<{id:string;status:'reviewed'|'dismissed'}|null>(null)
 const [preview,setPreview]=useState<{id:string;text:string}|null>(null)
 const readEpoch=useRef(0)
 const cursor=cursors.at(-1)
 useEffect(()=>{
  let active=true
  setRows([]);setLast(null);setReady(false);setLoading(true);setConfirm(null);setPreview(null)
  if(!db||!permitted){setLoading(false);return}
  const base=collection(db,'groups',groupId,'reports')
  const page=query(base,...(mode==='pending'?[where('status','==','pending')]:[orderBy('createdAt','desc')]),...(cursor?[startAfter(cursor)]:[]),limit(20))
  const stop=onSnapshot(page,{includeMetadataChanges:true},snapshot=>{
   if(!active)return
   setLoading(false)
   if(snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites){readEpoch.current++;setReady(false);setPreview(null);setConfirm(null);return}
   setRows(snapshot.docs.flatMap(item=>{
    const d=item.data(),createdAt=timestampToMillis(d.createdAt)
    return isReason(d.reason)&&createdAt>0&&typeof d.messageId==='string'&&typeof d.reporterUid==='string'&&typeof d.reportedUid==='string'&&['pending','reviewed','dismissed'].includes(d.status)?[{id:item.id,messageId:d.messageId,reporterUid:d.reporterUid,reportedUid:d.reportedUid,reason:d.reason,createdAt,status:d.status,reviewedBy:typeof d.reviewedBy==='string'?d.reviewedBy:''}]:[]
   }))
   setLast(snapshot.docs.length===20?snapshot.docs.at(-1)||null:null);setReady(true)
  },()=>{if(active){readEpoch.current++;setRows([]);setReady(false);setLoading(false);setPreview(null);setConfirm(null);setNotice('Could not load reports. Check connection and administrator permissions.')}})
  return()=>{active=false;readEpoch.current++;stop()}
 },[db,groupId,uid,permitted,mode,cursor])
 const chooseMessage=async(row:Report)=>{
  if(!db||!permitted||!ready)return
  const epoch=++readEpoch.current
  setPreview({id:row.id,text:'Loading current message…'})
  try{
   const snap=await getDocFromServer(doc(db,'groups',groupId,'messages',row.messageId)),d=snap.data()
   if(readEpoch.current!==epoch)return
   setPreview({id:row.id,text:!snap.exists()||d?.deletedAt?'The original message is no longer available.':(typeof d?.text==='string'&&d.text.trim()?d.text:'')+(d?.attachment?'\n[Attachment: '+String(d.attachment.name||'File')+']':'' )||'No text available.'})
  }catch{if(readEpoch.current===epoch)setPreview({id:row.id,text:'Could not load the current message.'})}
 }
 const resolve=async()=>{
  if(!db||!permitted||!ready||busy||!confirm||!rows.some(row=>row.id===confirm.id&&row.status==='pending'))return
  setBusy(true);setNotice('')
  try{await updateDoc(doc(db,'groups',groupId,'reports',confirm.id),{status:confirm.status,reviewedBy:uid,reviewedAt:serverTimestamp()});setConfirm(null);setNotice('Report decision saved. No message or membership was changed.')}
  catch{setNotice('Could not save this decision. The report may already have been reviewed.')}
  finally{setBusy(false)}
 }
 const changeMode=(next:'pending'|'all')=>{readEpoch.current++;setMode(next);setCursors([])}
 return <section className="group-polls group-reports" aria-label="Group reports"><div className="groups-heading"><div><p className="eyebrow">GROUP SAFETY</p><h2><ShieldCheck size={22}/>Group reports</h2></div><button type="button" className="icon-button" aria-label="Close group reports" onClick={onClose}><X size={22}/></button></div>
  {!permitted?<p>Only current group administrators can review reports.</p>:<>
   <p className="group-poll-help">Reports are private to group administrators and the reporter. The current message may have changed since reporting. A review decision does not delete a message or remove a member.</p>
   <div className="group-row-actions"><button type="button" className="secondary-button" aria-pressed={mode==='pending'} onClick={()=>changeMode('pending')}>Open reports</button><button type="button" className="secondary-button" aria-pressed={mode==='all'} onClick={()=>changeMode('all')}>All reports</button></div>
   {notice&&<p role="status">{notice}</p>}{loading?<p>Loading reports…</p>:!ready&&<p role="status">Waiting for a confirmed connection. Review is disabled.</p>}
   {ready&&!rows.length&&<p>No reports on this page.</p>}
   <div className="group-poll-list">{ready&&rows.map(row=><article className="group-poll-card group-announcement-card" key={row.id}><div className="group-poll-title"><h3>{row.reason}</h3><span>{row.status}</span></div><small>Reported by {memberName(row.reporterUid)} · {new Date(row.createdAt).toLocaleString()}</small><p>Message from {memberName(row.reportedUid)}</p>{row.reviewedBy&&<small>Reviewed by {memberName(row.reviewedBy)}</small>}
   <div className="group-row-actions"><button type="button" className="secondary-button" disabled={!ready} onClick={()=>void chooseMessage(row)}>View current message</button>{loadedIds.includes(row.messageId)&&<button type="button" className="text-button" onClick={()=>onJump(row.messageId)}>Open in chat</button>}</div>
   {preview?.id===row.id&&<p className="group-report-preview">{preview.text}</p>}{row.status==='pending'&&<div className="group-row-actions"><button type="button" className="secondary-button" disabled={!ready||busy} onClick={()=>setConfirm({id:row.id,status:'reviewed'})}>Mark reviewed</button><button type="button" className="text-button" disabled={!ready||busy} onClick={()=>setConfirm({id:row.id,status:'dismissed'})}>Dismiss report</button></div>}
   {confirm?.id===row.id&&row.status==='pending'&&<div className="group-editor"><strong>Confirm {confirm.status==='reviewed'?'review':'dismissal'}? This decision is final.</strong><div className="group-row-actions"><button type="button" className="secondary-button" onClick={()=>setConfirm(null)}>Cancel</button><button type="button" className="primary-button" disabled={!ready||busy} onClick={()=>void resolve()}>Confirm decision</button></div></div>}</article>)}</div>
   <div className="group-row-actions">{cursors.length>0&&<button type="button" className="secondary-button" disabled={loading||busy} onClick={()=>{readEpoch.current++;setCursors(c=>c.slice(0,-1))}}>Previous page</button>}{last&&<button type="button" className="secondary-button" disabled={!ready||busy} onClick={()=>{readEpoch.current++;setCursors(c=>[...c,last])}}>Next page</button>}</div>
  </>}
 </section>
}
