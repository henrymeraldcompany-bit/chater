import {useEffect,useLayoutEffect,useRef,useState,type FormEvent} from 'react'
import {ListChecks,Plus,X,CalendarDays,Download} from 'lucide-react'
import {addDoc,collection,doc,limit,onSnapshot,orderBy,query,serverTimestamp,startAfter,updateDoc,runTransaction,type QueryDocumentSnapshot,type DocumentData} from 'firebase/firestore'
import {firebaseApp,firestoreDb} from '../lib/firebase'
import {localTaskDate,parseTaskDeadline,prepareGroupTask,readGroupTask,type GroupTask} from '../lib/groupTasks'

import {getAuth} from 'firebase/auth'
import {useInterfaceLanguage} from '../lib/interfaceLanguage'
import CalendarManualDetails from './CalendarManualDetails'
import {CALENDAR_LEADS,calendarLeadAvailable,downloadEventCalendar,prepareVerifiedTaskCalendar,type CalendarLead} from '../lib/groupEventCalendar'
import {canCreateGroupActivity} from '../lib/groupActivityPermissions'
type Props={groupId:string;uid:string;memberIds:string[];adminIds:string[];adminOnly:boolean;memberCanCreate?:boolean;confirmed:boolean;choices:{id:string;label:string}[];memberName:(id:string)=>string;onClose:()=>void}
const labels={open:'Open',completed:'Completed',cancelled:'Cancelled'}
export default function GroupTasks({groupId,uid,memberIds,adminIds,adminOnly,memberCanCreate=true,confirmed,choices,memberName,onClose}:Props){
 const {t:translate}=useInterfaceLanguage()
 const db=firestoreDb
 const allowed=confirmed&&memberIds.includes(uid)
 const isAdmin=adminIds.includes(uid)
 const canCreate=canCreateGroupActivity(uid,memberIds,adminIds,adminOnly,memberCanCreate,confirmed)
 const [rows,setRows]=useState<GroupTask[]>([])
 const [ready,setReady]=useState(false)
 const [loading,setLoading]=useState(true)
 const [notice,setNotice]=useState('')
 const [pages,setPages]=useState<QueryDocumentSnapshot<DocumentData>[]>([])
 const [last,setLast]=useState<QueryDocumentSnapshot<DocumentData>|null>(null)
 const [hasMore,setHasMore]=useState(false)
 const [creating,setCreating]=useState(false)
 const [title,setTitle]=useState('')
 const [description,setDescription]=useState('')
 const [assignee,setAssignee]=useState(uid)
 const [dueDate,setDueDate]=useState('')
 const [deadlineId,setDeadlineId]=useState(''),[deadlineDate,setDeadlineDate]=useState('')
 const [calendarId,setCalendarId]=useState(''),[calendarLead,setCalendarLead]=useState<CalendarLead>(15),[calendarBusy,setCalendarBusy]=useState(false)
 const [manualKey,setManualKey]=useState('')
 const manualIdentity=(task:GroupTask)=>JSON.stringify([uid,groupId,task.id,task.title,task.dueAt,calendarLead])
 const request=useRef<object|null>(null)
 const deadlineBaseline=useRef<number|null>(null)
 const [now,setNow]=useState(Date.now())
 const latest=useRef({uid,groupId,allowed,ready,rows,calendarId});latest.current={uid,groupId,allowed,ready,rows,calendarId}
 const closeCalendar=()=>{request.current=null;setCalendarId('');setManualKey('');setCalendarBusy(false)}
 useLayoutEffect(()=>{request.current=null;setCalendarBusy(false);setCalendarId('');setManualKey('');setDeadlineId('');return()=>{request.current=null}},[uid,groupId])
 useEffect(()=>{const timer=window.setInterval(()=>setNow(Date.now()),30000);return()=>clearInterval(timer)},[])
 useEffect(()=>{
  if(calendarId&&(!allowed||!ready||!rows.some(t=>t.id===calendarId&&t.status==='open'&&t.assigneeId===uid&&t.dueAt&&t.dueAt>now))){request.current=null;setCalendarId('');setManualKey('');setCalendarBusy(false)}
  if(deadlineId&&(!allowed||!ready||!rows.some(t=>t.id===deadlineId&&t.status==='open'&&(t.dueAt??null)===deadlineBaseline.current&&(isAdmin||t.createdBy===uid))))setDeadlineId('')
 },[allowed,ready,rows,calendarId,deadlineId,uid,isAdmin,now])
 const [confirm,setConfirm]=useState('')
 const [reassign,setReassign]=useState('')
 const [nextAssignee,setNextAssignee]=useState('')
 const [busy,setBusy]=useState(false)
 const lock=useRef(false)
 const [retry,setRetry]=useState(0)
 useEffect(()=>{
  if(!db||!allowed){setRows([]);setReady(false);setLoading(false);return}
  setRows([]);setReady(false);setLoading(true)
  const cursor=pages.at(-1)
  return onSnapshot(query(collection(db,'groups',groupId,'tasks'),orderBy('createdAt','desc'),...(cursor?[startAfter(cursor)]:[]),limit(20)),{includeMetadataChanges:true},snapshot=>{
   setLoading(false)
   if(snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites){setReady(false);setRows([]);return}
   setReady(true);setLast(snapshot.docs.at(-1)??null);setHasMore(snapshot.docs.length===20)
   setRows(snapshot.docs.map(d=>readGroupTask(d.id,d.data())).filter((d):d is GroupTask=>!!d))
  },()=>{setReady(false);setRows([]);setLoading(false);setNotice('Could not load tasks. Check your connection or membership.')})
 },[db,groupId,allowed,pages,retry])
 const run=async(fn:()=>Promise<unknown>,success:string)=>{
  if(!allowed||!ready||lock.current||request.current)return
  lock.current=true;setBusy(true);setNotice('')
  try{await fn();setNotice(success)}catch{setNotice('Could not save this task change. Check your connection and permissions.')}finally{lock.current=false;setBusy(false)}
 }
 const create=(e:FormEvent)=>{
  e.preventDefault()
  const data=prepareGroupTask(title,description,assignee,memberIds,dueDate)
  if(!canCreate||!db||!data)return
  void run(async()=>{await addDoc(collection(db,'groups',groupId,'tasks'),{...data,status:'open',createdBy:uid,createdAt:serverTimestamp()});setCreating(false);setTitle('');setDescription('');setAssignee(uid);setDueDate('');if(pages.length){setRows([]);setReady(false);setLoading(true);setPages([])}},'Task created.')
 }
 const manages=(task:GroupTask)=>isAdmin||task.createdBy===uid
 const change=(task:GroupTask,status:'completed'|'cancelled')=>{
  if(!db||task.status!=='open'||(status==='completed'?task.assigneeId!==uid:!manages(task)))return
  void run(async()=>{await updateDoc(doc(db,'groups',groupId,'tasks',task.id),{status,closedBy:uid,closedAt:serverTimestamp()});setConfirm('');setReassign('')},status==='completed'?'Task completed.':'Task cancelled.')
 }
 const assign=(task:GroupTask)=>{
  if(!db||task.status!=='open'||!manages(task)||!memberIds.includes(nextAssignee)||nextAssignee===task.assigneeId)return
  void run(async()=>{await updateDoc(doc(db,'groups',groupId,'tasks',task.id),{assigneeId:nextAssignee});setReassign('')},'Task reassigned.')
 }
 const saveDeadline=(task:GroupTask)=>{
  const dueAt=parseTaskDeadline(deadlineDate)
  if(!db||!firebaseApp||task.status!=='open'||!manages(task)||deadlineId!==task.id||dueAt===undefined||dueAt===(task.dueAt??null)||(task.dueAt??null)!==deadlineBaseline.current)return
  const expected=deadlineBaseline.current,auth=getAuth(firebaseApp),path=doc(db,'groups',groupId,'tasks',task.id)
  void run(async()=>{await runTransaction(db,async tx=>{
   const current=await tx.get(path),raw=current.data(),fresh=raw&&readGroupTask(task.id,raw),l=latest.current,u=auth.currentUser
   if(u?.uid!==uid||!u.emailVerified||l.uid!==uid||l.groupId!==groupId||!l.allowed||!current.exists()||!fresh||fresh.status!=='open'||(fresh.dueAt??null)!==expected||(dueAt!==null&&dueAt<=Date.now()))throw Error('Deadline changed or task unavailable.')
   tx.update(path,{dueAt})
  });setDeadlineId('')},dueAt===null?'Deadline removed.':'Deadline updated.')
 }
 const saveCalendar=async(task:GroupTask,manual=false)=>{
  if(!db||!firebaseApp||request.current||busy||!allowed||!ready||calendarId!==task.id||task.status!=='open'||task.assigneeId!==uid||!task.dueAt||!calendarLeadAvailable(calendarLead,task.dueAt))return
  const auth=getAuth(firebaseApp),operation={}
  const active=()=>{
   const l=latest.current,u=auth.currentUser
   return request.current===operation&&u?.uid===uid&&u.emailVerified&&l.uid===uid&&l.groupId===groupId&&l.allowed&&l.ready&&l.calendarId===task.id&&l.rows.some(t=>t.id===task.id&&t.status==='open'&&t.assigneeId===uid&&t.title===task.title&&t.dueAt===task.dueAt)&&!!task.dueAt&&calendarLeadAvailable(calendarLead,task.dueAt)
  }
  request.current=operation;setCalendarBusy(true);setNotice('');setManualKey('')
  try{
   const content=await prepareVerifiedTaskCalendar(db,uid,groupId,task,calendarLead,active)
   if(!active())return
   if(manual){setManualKey(manualIdentity(task));return}
   downloadEventCalendar(content,'task')
   setNotice('Calendar file prepared. Import it into your calendar app to receive its reminder. Task changes do not sync to the downloaded file.')
   closeCalendar()
  }catch{if(request.current===operation)setNotice('Could not confirm or download this task. Check your connection and try again.')}
  finally{if(request.current===operation){request.current=null;setCalendarBusy(false)}}
 }
 const page=(forward:boolean)=>{
  if(!ready||busy||calendarBusy||(forward?(!last||!hasMore):!pages.length))return
  closeCalendar();setDeadlineId('');setRows([]);setReady(false);setLoading(true);setCreating(false);setConfirm('');setReassign('')
  setPages(p=>forward?[...p,last!]:p.slice(0,-1))
 }
 const options=[{id:uid,label:'Me'},...choices.filter(c=>c.id!==uid&&memberIds.includes(c.id))]
 return <section className="group-polls group-events" role="region" aria-label="Group tasks">
  <div className="groups-heading"><div><p className="eyebrow">WORK TOGETHER</p><h2><ListChecks size={22}/>Group tasks</h2></div><button type="button" className="icon-button" aria-label="Close group tasks" onClick={onClose}><X size={22}/></button></div>
  <p className="group-poll-help">Assign tasks to group members. Only the assignee can mark a task complete. The creator or an admin can reassign or cancel open tasks. Task details and optional deadlines are visible to current members only.</p>
  {notice&&<p role="status" className="conversation-list-notice">{notice}</p>}
  {loading?<p>Loading group tasks…</p>:(!allowed||!ready)&&<p role="status">Waiting for a confirmed connection. Task details and changes are unavailable. {allowed&&<button className="text-button" onClick={()=>setRetry(n=>n+1)}>Retry</button>}</p>}
  {!isAdmin&&(adminOnly||!memberCanCreate)&&<p className="accent-help">Only admins can create tasks. You can still complete your assigned tasks.</p>}{canCreate&&!creating&&<button type="button" className="primary-button" disabled={!ready||busy||calendarBusy} onClick={()=>{closeCalendar();setDeadlineId('');setCreating(true)}}><Plus size={18}/>Create task</button>}
  {creating&&canCreate&&ready&&<form className="group-editor" onSubmit={create}>
   <h3>New task</h3><label>Task title<input value={title} maxLength={120} required onChange={e=>setTitle(e.target.value)}/></label>
   <label>Description (optional)<textarea value={description} maxLength={500} rows={2} onChange={e=>setDescription(e.target.value)}/></label>
   <label>Assign to<select value={assignee} onChange={e=>setAssignee(e.target.value)}>{options.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
   <label>Deadline (optional)<input type="datetime-local" value={dueDate} onChange={e=>setDueDate(e.target.value)}/></label>
   {dueDate&&parseTaskDeadline(dueDate,now)===undefined&&<p className="accent-help">Choose a valid future date within the next year.</p>}
   {options.length<memberIds.length&&<p className="accent-help">Member names are loading. Available members appear here.</p>}
   <div className="group-row-actions"><button type="button" className="secondary-button" onClick={()=>setCreating(false)}>Cancel</button><button type="submit" className="primary-button" disabled={busy||!prepareGroupTask(title,description,assignee,memberIds,dueDate)}>Publish task</button></div>
  </form>}
  {allowed&&ready&&!rows.length&&!creating&&<div className="empty-state"><ListChecks size={36}/><h3>No tasks on this page</h3><p>Create a task to coordinate work in this group.</p></div>}
  {allowed&&ready&&<div className="group-poll-list">{rows.map(task=><article className="group-poll-card" key={task.id}>
   <div className="group-poll-title"><h3>{task.title}</h3><span>{labels[task.status]}</span></div>
   {task.description&&<p className="group-event-description">{task.description}</p>}
   <small>Assigned to {task.assigneeId===uid?'you':memberIds.includes(task.assigneeId)?memberName(task.assigneeId):'Former member'} · Created by {task.createdBy===uid?'you':memberIds.includes(task.createdBy)?memberName(task.createdBy):'Former member'}</small>
   {task.dueAt!=null&&<p className="group-event-description"><CalendarDays size={15}/> Due {new Date(task.dueAt).toLocaleString()}{task.status==='open'&&task.dueAt<=now?' · Overdue':''}</p>}
   {task.status==='open'&&<div className="group-row-actions">
    {task.assigneeId===uid&&<button type="button" className="secondary-button" disabled={busy||calendarBusy} onClick={()=>{closeCalendar();setDeadlineId('');setConfirm('complete:'+task.id);setReassign('')}}>Mark complete</button>}
    {manages(task)&&<><button type="button" className="text-button" disabled={busy||calendarBusy} onClick={()=>{closeCalendar();setDeadlineId('');setReassign(task.id);setNextAssignee('');setConfirm('')}}>Reassign</button><button type="button" className="text-button" disabled={busy||calendarBusy} onClick={()=>{closeCalendar();setDeadlineId('');setConfirm('cancel:'+task.id);setReassign('')}}>Cancel task</button><button type="button" className="text-button" disabled={busy||calendarBusy} onClick={()=>{closeCalendar();setConfirm('');setReassign('');deadlineBaseline.current=task.dueAt??null;setDeadlineId(task.id);setDeadlineDate(task.dueAt?localTaskDate(task.dueAt):'')}}>{task.dueAt?'Change deadline':'Set deadline'}</button></>}
    {task.assigneeId===uid&&task.dueAt!=null&&task.dueAt>now&&<button type="button" className="text-button" disabled={busy||calendarBusy} onClick={()=>{closeCalendar();setConfirm('');setReassign('');setDeadlineId('');setCalendarId(task.id);setCalendarLead(CALENDAR_LEADS.slice().reverse().find(lead=>lead<=15&&calendarLeadAvailable(lead,task.dueAt!))??0)}}><Download size={15}/>Calendar reminder</button>}
   </div>}
   {task.status==='open'&&deadlineId===task.id&&manages(task)&&<div className="group-editor"><label>New deadline<input type="datetime-local" value={deadlineDate} onChange={e=>setDeadlineDate(e.target.value)}/></label><p className="accent-help">Leave the date empty to remove the deadline. Dates are entered in your local time.</p>{deadlineDate&&parseTaskDeadline(deadlineDate,now)===undefined&&<p className="accent-help">Choose a valid future date within the next year.</p>}<div className="group-row-actions"><button type="button" className="secondary-button" onClick={()=>setDeadlineId('')}>Back</button><button type="button" className="primary-button" disabled={busy||parseTaskDeadline(deadlineDate,now)===undefined||parseTaskDeadline(deadlineDate,now)===(task.dueAt??null)} onClick={()=>saveDeadline(task)}>Save deadline</button></div></div>}
   {calendarId===task.id&&task.status==='open'&&task.assigneeId===uid&&task.dueAt!=null&&task.dueAt>now&&<div className="group-editor"><strong>Save task to your calendar</strong><p className="accent-help">The file contains only the task title, deadline and selected reminder. Import it in your calendar app. Your calendar may sync the title to its provider. Changes, reassignment or completion in Chater do not update the downloaded file.</p><label>Calendar reminder time<select value={calendarLead} disabled={calendarBusy} onChange={e=>{const lead=Number(e.target.value) as CalendarLead;if(CALENDAR_LEADS.includes(lead)){setCalendarLead(lead);setManualKey('')}}}>{CALENDAR_LEADS.map(lead=><option key={lead} value={lead} disabled={!calendarLeadAvailable(lead,task.dueAt!,now)}>{lead===0?'No reminder':lead===1440?'1 day before':lead===60?'1 hour before':lead+' min before'}</option>)}</select></label><div className="group-row-actions"><button type="button" className="secondary-button" onClick={closeCalendar}>{calendarBusy?'Cancel':'Close'}</button><button type="button" className="primary-button" disabled={calendarBusy||!calendarLeadAvailable(calendarLead,task.dueAt,now)} onClick={()=>void saveCalendar(task)}>{calendarBusy?'Checking task…':'Download calendar file'}</button></div><button type="button" className="text-button" disabled={calendarBusy||!allowed||!ready||!calendarLeadAvailable(calendarLead,task.dueAt,now)} onClick={()=>void saveCalendar(task,true)}>{translate('Show manual setup')}</button>{allowed&&ready&&task.status==='open'&&task.assigneeId===uid&&task.dueAt!=null&&manualKey===manualIdentity(task)&&<CalendarManualDetails kind="task" startAt={task.dueAt} lead={calendarLead}/>}</div>}
   {task.status==='open'&&reassign===task.id&&manages(task)&&<div className="group-editor"><label>New assignee<select value={nextAssignee} onChange={e=>setNextAssignee(e.target.value)}><option value="">Choose member</option>{options.filter(c=>c.id!==task.assigneeId).map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</select></label><div className="group-row-actions"><button type="button" className="secondary-button" onClick={()=>setReassign('')}>Back</button><button type="button" className="primary-button" disabled={busy||!memberIds.includes(nextAssignee)||nextAssignee===task.assigneeId} onClick={()=>assign(task)}>Confirm reassignment</button></div></div>}
   {task.status==='open'&&((confirm==='complete:'+task.id&&task.assigneeId===uid)||(confirm==='cancel:'+task.id&&manages(task)))&&<div className="group-editor"><strong>{confirm.startsWith('complete:')?'Mark this task complete?':'Cancel this task for everyone?'}</strong><div className="group-row-actions"><button type="button" className="secondary-button" onClick={()=>setConfirm('')}>Back</button><button type="button" className="primary-button" disabled={busy} onClick={()=>change(task,confirm.startsWith('complete:')?'completed':'cancelled')}>{confirm.startsWith('complete:')?'Confirm completion':'Confirm cancellation'}</button></div></div>}
  </article>)}</div>}
  {(pages.length>0||hasMore)&&<div className="group-row-actions"><button type="button" className="secondary-button" disabled={!ready||busy||calendarBusy||!pages.length} onClick={()=>page(false)}>Previous page</button><small>Page {pages.length+1}</small><button type="button" className="secondary-button" disabled={!ready||busy||calendarBusy||!hasMore} onClick={()=>page(true)}>Next page</button></div>}
 </section>
}
