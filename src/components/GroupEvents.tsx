import {useEffect,useState,type FormEvent} from 'react'
import {CalendarDays,MapPin,Plus,X} from 'lucide-react'
import {addDoc,collection,deleteField,doc,FieldPath,limit,onSnapshot,orderBy,query,serverTimestamp,updateDoc} from 'firebase/firestore'
import {firestoreDb} from '../lib/firebase'
import {EVENT_RSVPS,eventAttendees,prepareGroupEvent,readGroupEvent,type EventRsvp,type GroupEvent} from '../lib/groupEvents'
const labels={going:'Going',maybe:'Maybe',declined:"Can't go"}
type Props={groupId:string;uid:string;memberIds:string[];adminIds:string[];adminOnly:boolean;memberName:(id:string)=>string;onClose:()=>void}
export default function GroupEvents({groupId,uid,memberIds,adminIds,adminOnly,memberName,onClose}:Props){
 const db=firestoreDb
 const [events,setEvents]=useState<GroupEvent[]>([])
 const [ready,setReady]=useState(false)
 const [loading,setLoading]=useState(true)
 const [notice,setNotice]=useState('')
 const [creating,setCreating]=useState(false)
 const [title,setTitle]=useState('')
 const [description,setDescription]=useState('')
 const [location,setLocation]=useState('')
 const [date,setDate]=useState('')
 const [busy,setBusy]=useState(false)
 const [confirmCancel,setConfirmCancel]=useState('')
 const [showAttendees,setShowAttendees]=useState('')
 const [now,setNow]=useState(Date.now())
 const isAdmin=adminIds.includes(uid)
 const canCreate=memberIds.includes(uid)&&(!adminOnly||isAdmin)
 useEffect(()=>{const timer=window.setInterval(()=>setNow(Date.now()),30000);return()=>clearInterval(timer)},[])
 useEffect(()=>{
  if(!db){setLoading(false);return}
  return onSnapshot(query(collection(db,'groups',groupId,'events'),orderBy('createdAt','desc'),limit(20)),{includeMetadataChanges:true},snapshot=>{
   setLoading(false)
   if(snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites){setReady(false);return}
   setReady(true);setEvents(snapshot.docs.map(item=>readGroupEvent(item.id,item.data())).filter((item):item is GroupEvent=>!!item))
  },()=>{setLoading(false);setReady(false);setEvents([]);setNotice('Could not load group events. Check your connection or membership.')})
 },[db,groupId])
 const run=async(fn:()=>Promise<unknown>,success:string)=>{
  if(!ready||busy||!memberIds.includes(uid))return
  setBusy(true);setNotice('')
  try{await fn();setNotice(success)}catch{setNotice('Could not save this event change. Check your connection and permissions.')}finally{setBusy(false)}
 }
 const create=(event:FormEvent)=>{
  event.preventDefault()
  const data=prepareGroupEvent(title,description,location,date)
  if(!data){setNotice('Choose a title and a future date within the next year.');return}
  if(!db||!canCreate)return
  void run(async()=>{
   await addDoc(collection(db,'groups',groupId,'events'),{...data,createdBy:uid,createdAt:serverTimestamp(),cancelled:false,rsvps:{}})
   setTitle('');setDescription('');setLocation('');setDate('');setCreating(false)
  },'Group event created.')
 }
 const respond=(event:GroupEvent,choice:EventRsvp|null)=>{
  if(!db||event.cancelled||event.startAt<=Date.now())return
  void run(()=>updateDoc(doc(db,'groups',groupId,'events',event.id),new FieldPath('rsvps',uid),choice===null?deleteField():choice),choice===null?'Response removed.':'Response saved.')
 }
 const cancel=(event:GroupEvent)=>{
  if(!db||event.cancelled||(!isAdmin&&event.createdBy!==uid)||event.startAt<=Date.now())return
  void run(async()=>{await updateDoc(doc(db,'groups',groupId,'events',event.id),{cancelled:true,cancelledAt:serverTimestamp()});setConfirmCancel('')},'Event cancelled.')
 }
 const sorted=[...events].sort((a,b)=>Number(a.cancelled||a.startAt<=now)-Number(b.cancelled||b.startAt<=now)||a.startAt-b.startAt)
 return <section className="group-polls group-events" role="region" aria-label="Group events">
  <div className="groups-heading"><div><p className="eyebrow">MAKE PLANS</p><h2><CalendarDays size={22}/>Group events</h2></div><button type="button" className="icon-button" aria-label="Close group events" onClick={onClose}><X size={22}/></button></div>
  <p className="group-poll-help">Plan a meetup or activity. Attendance responses are visible to group members. Times appear in your device's time zone.</p>
  {notice&&<p role="status" className="conversation-list-notice">{notice}</p>}
  {loading?<p>Loading group events…</p>:!ready&&<p role="status">Waiting for a confirmed connection. Event changes are disabled.</p>}
  {canCreate&&!creating&&<button type="button" className="primary-button" disabled={!ready||busy} onClick={()=>setCreating(true)}><Plus size={18}/>Create event</button>}
  {creating&&canCreate&&<form className="group-editor" onSubmit={create}>
   <h3>New event</h3><label>Event title<input aria-label="Event title" value={title} maxLength={120} required onChange={e=>setTitle(e.target.value)}/></label>
   <label>Start date and time<input aria-label="Start date and time" type="datetime-local" value={date} required onChange={e=>setDate(e.target.value)}/></label>
   <label>Location (optional)<input aria-label="Event location" value={location} maxLength={160} onChange={e=>setLocation(e.target.value)}/></label>
   <label>Description (optional)<textarea aria-label="Event description" value={description} maxLength={500} rows={2} onChange={e=>setDescription(e.target.value)}/></label>
   <div className="group-row-actions"><button type="button" className="secondary-button" onClick={()=>setCreating(false)}>Cancel</button><button type="submit" className="primary-button" disabled={!ready||busy||!prepareGroupEvent(title,description,location,date,now)}>Publish event</button></div>
  </form>}
  {ready&&!events.length&&!creating&&<div className="empty-state"><CalendarDays size={36}/><h3>No events yet</h3><p>Make your next group plan here.</p></div>}
  <div className="group-poll-list">{sorted.map(event=>{
   const past=event.startAt<=now,closed=event.cancelled||past,mine=event.rsvps[uid]
   const formatted=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'}).format(new Date(event.startAt))
   return <article className="group-poll-card" key={event.id}>
    <div className="group-poll-title"><h3>{event.title}</h3><span>{event.cancelled?'Cancelled':past?'Past':'Upcoming'}</span></div>
    <div className="group-event-detail"><CalendarDays size={17}/><time dateTime={new Date(event.startAt).toISOString()}>{formatted}</time></div>
    {event.location&&<div className="group-event-detail"><MapPin size={17}/><span>{event.location}</span></div>}
    {event.description&&<p className="group-event-description">{event.description}</p>}
    <small>Organized by {memberName(event.createdBy)}</small>
    <div className="group-event-rsvps">{EVENT_RSVPS.map(choice=><button key={choice} type="button" className="secondary-button" aria-pressed={mine===choice} disabled={!ready||busy||closed} onClick={()=>respond(event,choice)}>{labels[choice]} <strong>{eventAttendees(event,memberIds,choice).length}</strong></button>)}</div>
    <div className="group-row-actions">
    {!closed&&mine&&<button type="button" className="text-button" disabled={!ready||busy} onClick={()=>respond(event,null)}>Remove response</button>}
    <button type="button" className="text-button" onClick={()=>setShowAttendees(showAttendees===event.id?'':event.id)}>{showAttendees===event.id?'Hide attendance':'View attendance'}</button>
    {!closed&&(isAdmin||event.createdBy===uid)&&<button type="button" className="text-button" disabled={!ready||busy} onClick={()=>setConfirmCancel(event.id)}>Cancel event</button>}
    </div>
    {showAttendees===event.id&&<div className="group-poll-voters">{EVENT_RSVPS.map(choice=><div key={choice}><strong>{labels[choice]}</strong><p>{eventAttendees(event,memberIds,choice).map(memberName).join(', ')||'No responses'}</p></div>)}</div>}
    {confirmCancel===event.id&&!closed&&(isAdmin||event.createdBy===uid)&&<div className="group-editor"><strong>Cancel this event for everyone?</strong><div className="group-row-actions"><button type="button" className="secondary-button" onClick={()=>setConfirmCancel('')}>Keep event</button><button type="button" className="primary-button" disabled={!ready||busy} onClick={()=>cancel(event)}>Confirm cancellation</button></div></div>}
   </article>
  })}</div>
  {events.length===20&&<small>Showing the 20 most recently created events.</small>}
 </section>
}
