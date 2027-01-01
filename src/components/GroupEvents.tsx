import {useEffect,useLayoutEffect,useRef,useState,type FormEvent} from 'react'
import {CalendarDays,MapPin,Plus,X,Bell,Download} from 'lucide-react'
import {addDoc,collection,deleteField,doc,FieldPath,limit,onSnapshot,orderBy,query,serverTimestamp,updateDoc,where,startAfter,type QueryDocumentSnapshot,type DocumentData} from 'firebase/firestore'
import {firebaseApp,firestoreDb} from '../lib/firebase'
import {getAuth} from 'firebase/auth'
import {useInterfaceLanguage} from '../lib/interfaceLanguage'
import CalendarManualDetails from './CalendarManualDetails'
import {CALENDAR_LEADS,calendarLeadAvailable,downloadEventCalendar,prepareVerifiedEventCalendar,type CalendarLead} from '../lib/groupEventCalendar'
import type {ReminderController} from '../lib/groupEventReminders'
import {prepareReminder} from '../lib/groupReminderStore'
import {EVENT_RSVPS,eventAttendees,prepareGroupEvent,readGroupEvent,type EventRsvp,type GroupEvent} from '../lib/groupEvents'
const labels={going:'Going',maybe:'Maybe',declined:"Can't go"}
type EventView='upcoming'|'past'|'cancelled'
import {canCreateGroupActivity} from '../lib/groupActivityPermissions'
type Props={groupId:string;uid:string;memberIds:string[];adminIds:string[];adminOnly:boolean;memberCanCreate?:boolean;permissionReady?:boolean;memberName:(id:string)=>string;onClose:()=>void;reminders?:ReminderController;confirmed?:boolean}
export default function GroupEvents({groupId,uid,memberIds,adminIds,adminOnly,memberCanCreate=true,permissionReady=true,memberName,onClose,reminders,confirmed=false}:Props){
 const {t:translate}=useInterfaceLanguage()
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
 const [reminderBusy,setReminderBusy]=useState('')
 const [calendarId,setCalendarId]=useState(''),[calendarLead,setCalendarLead]=useState<CalendarLead>(15),[calendarBusy,setCalendarBusy]=useState(false)
 const [manualKey,setManualKey]=useState('')
 const manualIdentity=(event:GroupEvent)=>JSON.stringify([uid,groupId,event.id,event.title,event.startAt,calendarLead])
 const calendarRequest=useRef<object|null>(null)
 const [confirmCancel,setConfirmCancel]=useState('')
 const [showAttendees,setShowAttendees]=useState('')
 const [now,setNow]=useState(Date.now())
 const [view,setView]=useState<EventView>('upcoming')
 const [cutoff,setCutoff]=useState(Date.now)
 const [pages,setPages]=useState<QueryDocumentSnapshot<DocumentData>[]>([])
 const [last,setLast]=useState<QueryDocumentSnapshot<DocumentData>|null>(null)
 const [hasMore,setHasMore]=useState(false)
 const latestCalendar=useRef({uid,groupId,confirmed,ready,view,events,memberIds,calendarId});latestCalendar.current={uid,groupId,confirmed,ready,view,events,memberIds,calendarId}
 useLayoutEffect(()=>{calendarRequest.current=null;setCalendarBusy(false);setCalendarId('');setManualKey('');return()=>{calendarRequest.current=null}},[uid,groupId])
 useEffect(()=>{if(calendarId&&(!confirmed||!memberIds.includes(uid)||view!=='upcoming'||!ready||!events.some(event=>event.id===calendarId&&!event.cancelled&&event.startAt>now))){calendarRequest.current=null;setCalendarId('');setManualKey('');setCalendarBusy(false)}},[calendarId,confirmed,memberIds,uid,view,ready,events,now])
 const closeCalendar=()=>{calendarRequest.current=null;setCalendarId('');setManualKey('');setCalendarBusy(false)}
 const isAdmin=adminIds.includes(uid)
 const canCreate=canCreateGroupActivity(uid,memberIds,adminIds,adminOnly,memberCanCreate,permissionReady)
 useEffect(()=>{const timer=window.setInterval(()=>setNow(Date.now()),30000);return()=>clearInterval(timer)},[])
 useEffect(()=>{
  if(view==='upcoming'&&events.some(event=>event.startAt<=now)){
   setCutoff(now);setPages([]);setEvents([]);setReady(false);setLoading(true)
  }
 },[view,events,now])
 const changeView=(next:EventView)=>{
  if(next===view)return
  closeCalendar()
  const current=Date.now();setNow(current);setView(next);setCutoff(current);setPages([]);setEvents([]);setReady(false);setLoading(true);setNotice('');setShowAttendees('');setConfirmCancel('');setCreating(false)
 }
 useEffect(()=>{
  if(!db){setLoading(false);return}
  const path=collection(db,'groups',groupId,'events')
  const filters=view==='upcoming'?[where('cancelled','==',false),where('startAt','>',cutoff),orderBy('startAt','asc')]:view==='past'?[where('startAt','<=',cutoff),orderBy('startAt','desc')]:[orderBy('cancelledAt','desc')]
  const cursor=pages.at(-1)
  return onSnapshot(query(path,...filters,...(cursor?[startAfter(cursor)]:[]),limit(20)),{includeMetadataChanges:true},snapshot=>{
   setLoading(false)
   if(snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites){setReady(false);return}
   setReady(true);setHasMore(snapshot.docs.length===20);setLast(snapshot.docs.at(-1)??null);setEvents(snapshot.docs.map(item=>readGroupEvent(item.id,item.data())).filter((item):item is GroupEvent=>!!item))
  },()=>{setLoading(false);setReady(false);setEvents([]);setNotice('Could not load group events. Check your connection or membership.')})
 },[db,groupId,view,cutoff,pages])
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
  if(!db||view!=='upcoming'||event.cancelled||event.startAt<=Date.now())return
  void run(()=>updateDoc(doc(db,'groups',groupId,'events',event.id),new FieldPath('rsvps',uid),choice===null?deleteField():choice),choice===null?'Response removed.':'Response saved.')
 }
 const cancel=(event:GroupEvent)=>{
  if(!db||event.cancelled||(!isAdmin&&event.createdBy!==uid)||event.startAt<=Date.now())return
  void run(async()=>{await updateDoc(doc(db,'groups',groupId,'events',event.id),{cancelled:true,cancelledAt:serverTimestamp()});setConfirmCancel('')},'Event cancelled.')
 }
 const changeReminder=async(event:GroupEvent)=>{
  if(!reminders?.ready||reminderBusy||!ready||!memberIds.includes(uid))return
  setReminderBusy(event.id);setNotice('')
  try{
   const existing=reminders.rows.find(r=>r.groupId===groupId&&r.eventId===event.id)
   if(existing){await reminders.remove(existing);setNotice('Reminder removed from this device.')}
   else if(!event.cancelled&&event.startAt>Date.now()){await reminders.add(groupId,event.id,event.startAt);setNotice('Reminder saved for this device while Chater is open.')}
  }catch(error){setNotice(error instanceof Error?error.message:'Could not save this reminder.')}
  finally{setReminderBusy('')}
 }
 const saveCalendar=async(event:GroupEvent,manual=false)=>{
  if(!db||!firebaseApp||calendarRequest.current||!confirmed||!ready||calendarId!==event.id||!calendarLeadAvailable(calendarLead,event.startAt))return
  const auth=getAuth(firebaseApp),operation={}
  const active=()=>{
   const l=latestCalendar.current,u=auth.currentUser
   return calendarRequest.current===operation&&u?.uid===uid&&u.emailVerified&&l.uid===uid&&l.groupId===groupId&&l.confirmed&&l.ready&&l.view==='upcoming'&&l.memberIds.includes(uid)&&l.calendarId===event.id&&l.events.some(row=>row.id===event.id&&!row.cancelled&&row.startAt===event.startAt&&row.title===event.title)&&calendarLeadAvailable(calendarLead,event.startAt)
  }
  calendarRequest.current=operation;setCalendarBusy(true);setNotice('');setManualKey('')
  try{
   const file=await prepareVerifiedEventCalendar(db,uid,groupId,event,calendarLead,active)
   if(!active())return
   if(manual){setManualKey(manualIdentity(event));return}
   downloadEventCalendar(file)
   setNotice('Calendar file prepared. Open it in your calendar app and confirm the reminder. Event changes do not sync to the downloaded file.')
   closeCalendar()
  }catch{if(calendarRequest.current===operation)setNotice('Could not confirm or download this event. Check your connection and try again.')}
  finally{if(calendarRequest.current===operation){calendarRequest.current=null;setCalendarBusy(false)}}
 }
 const sorted=events.filter(event=>view==='upcoming'?!event.cancelled&&event.startAt>now:view==='past'?event.startAt<=cutoff:event.cancelled)
 const nextPage=()=>{
  if(!ready||!last||!hasMore)return
  closeCalendar()
  setPages(previous=>[...previous,last]);setReady(false);setLoading(true);setEvents([]);setShowAttendees('');setConfirmCancel('')
 }
 const previousPage=()=>{
  if(!ready||!pages.length)return
  closeCalendar()
  setPages(previous=>previous.slice(0,-1));setReady(false);setLoading(true);setEvents([]);setShowAttendees('');setConfirmCancel('')
 }
 return <section className="group-polls group-events" role="region" aria-label="Group events">
  <div className="groups-heading"><div><p className="eyebrow">MAKE PLANS</p><h2><CalendarDays size={22}/>Group events</h2></div><button type="button" className="icon-button" aria-label="Close group events" onClick={onClose}><X size={22}/></button></div>
  <p className="group-poll-help">Plan a meetup or activity. Attendance responses are visible to group members. Times appear in your device's time zone.</p>{reminders&&<p className="group-poll-help">Personal reminders are private to your account on this browser and appear only while Chater is visible and online; not during calls or dialogs.</p>}
  {notice&&<p role="status" className="conversation-list-notice">{notice}</p>}
  {loading?<p>Loading group events…</p>:!ready&&<p role="status">Waiting for a confirmed connection. Event changes are disabled.</p>}
  <div className="group-row-actions" aria-label="Event lists">
   {(['upcoming','past','cancelled'] as const).map(item=><button type="button" className="secondary-button" aria-pressed={view===item} key={item} onClick={()=>changeView(item)}>{item==='upcoming'?'Upcoming':item==='past'?'Past':'Cancelled'}</button>)}
  </div>
  {!isAdmin&&(adminOnly||!memberCanCreate)&&<p className="accent-help">Only admins can create events. You can still RSVP to existing events.</p>}
  {view==='upcoming'&&canCreate&&!creating&&<button type="button" className="primary-button" disabled={!ready||busy} onClick={()=>setCreating(true)}><Plus size={18}/>Create event</button>}
  {creating&&canCreate&&<form className="group-editor" onSubmit={create}>
   <h3>New event</h3><label>Event title<input aria-label="Event title" value={title} maxLength={120} required onChange={e=>setTitle(e.target.value)}/></label>
   <label>Start date and time<input aria-label="Start date and time" type="datetime-local" value={date} required onChange={e=>setDate(e.target.value)}/></label>
   <label>Location (optional)<input aria-label="Event location" value={location} maxLength={160} onChange={e=>setLocation(e.target.value)}/></label>
   <label>Description (optional)<textarea aria-label="Event description" value={description} maxLength={500} rows={2} onChange={e=>setDescription(e.target.value)}/></label>
   <div className="group-row-actions"><button type="button" className="secondary-button" onClick={()=>setCreating(false)}>Cancel</button><button type="submit" className="primary-button" disabled={!ready||busy||!prepareGroupEvent(title,description,location,date,now)}>Publish event</button></div>
  </form>}
  {ready&&!sorted.length&&!creating&&<div className="empty-state"><CalendarDays size={36}/><h3>{view==='upcoming'?'No upcoming events':view==='past'?'No past events':'No cancelled events'}</h3><p>{view==='upcoming'?'Make your next group plan here.':'Older events appear here when available.'}</p></div>}
  <div className="group-poll-list">{sorted.map(event=>{
   const past=view==='past'||event.startAt<=Math.max(now,cutoff),closed=view!=='upcoming'||event.cancelled||past,mine=event.rsvps[uid]
   const existingReminder=reminders?.rows.find(r=>r.groupId===groupId&&r.eventId===event.id),planned=prepareReminder(groupId,event.id,event.startAt,now)
   const formatted=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'}).format(new Date(event.startAt))
   return <article className="group-poll-card" key={event.id}>
    <div className="group-poll-title"><h3>{event.title}</h3><span>{event.cancelled?'Cancelled':past?'Past':'Upcoming'}</span></div>
    <div className="group-event-detail"><CalendarDays size={17}/><time dateTime={new Date(event.startAt).toISOString()}>{formatted} (local time)</time></div>
    {event.location&&<div className="group-event-detail"><MapPin size={17}/><span>{event.location}</span></div>}
    {event.description&&<p className="group-event-description">{event.description}</p>}
    <small>Organized by {memberName(event.createdBy)}</small>
    <div className="group-event-rsvps">{EVENT_RSVPS.map(choice=><button key={choice} type="button" className="secondary-button" aria-pressed={mine===choice} disabled={!ready||busy||closed} onClick={()=>respond(event,choice)}>{labels[choice]} <strong>{eventAttendees(event,memberIds,choice).length}</strong></button>)}</div>
    <div className="group-row-actions">
    {reminders&&(existingReminder||(!closed&&planned))&&<button type="button" className="text-button" disabled={!ready||!reminders.ready||!!reminderBusy} onClick={()=>void changeReminder(event)}><Bell size={15}/>{existingReminder?'Remove reminder':'Remind me '+Math.round((planned!.startAt-planned!.remindAt)/60000)+' min before'}</button>}
    {!closed&&confirmed&&memberIds.includes(uid)&&<button type="button" className="text-button" disabled={!ready||calendarBusy} onClick={()=>{closeCalendar();setCalendarId(event.id);setCalendarLead(CALENDAR_LEADS.slice().reverse().find(lead=>lead<=15&&calendarLeadAvailable(lead,event.startAt))??0)}}><Download size={15}/>Calendar reminder</button>}
    {!closed&&mine&&<button type="button" className="text-button" disabled={!ready||busy} onClick={()=>respond(event,null)}>Remove response</button>}
    <button type="button" className="text-button" onClick={()=>setShowAttendees(showAttendees===event.id?'':event.id)}>{showAttendees===event.id?'Hide attendance':'View attendance'}</button>
    {!closed&&(isAdmin||event.createdBy===uid)&&<button type="button" className="text-button" disabled={!ready||busy} onClick={()=>setConfirmCancel(event.id)}>Cancel event</button>}
    </div>
    {calendarId===event.id&&!closed&&confirmed&&memberIds.includes(uid)&&<div className="group-editor"><strong>Save to your calendar</strong><p className="accent-help">Download an .ics file with only the event title, time, and your chosen reminder. Import it into your calendar app to receive its alerts, if supported. Your calendar may sync the title to its provider. The file will not update if the event changes or is cancelled in Chater.</p><label>Calendar reminder time<select value={calendarLead} disabled={calendarBusy} onChange={e=>{const lead=Number(e.target.value) as CalendarLead;if(CALENDAR_LEADS.includes(lead)){setCalendarLead(lead);setManualKey('')}}}>{CALENDAR_LEADS.map(lead=><option key={lead} value={lead} disabled={!calendarLeadAvailable(lead,event.startAt,now)}>{lead===0?'No reminder':lead===1440?'1 day before':lead===60?'1 hour before':lead+' min before'}</option>)}</select></label><div className="group-row-actions"><button type="button" className="secondary-button" onClick={closeCalendar}>{calendarBusy?'Cancel':'Close'}</button><button type="button" className="primary-button" disabled={calendarBusy||!ready||!calendarLeadAvailable(calendarLead,event.startAt,now)} onClick={()=>void saveCalendar(event)}>{calendarBusy?'Checking event…':'Download calendar file'}</button></div><button type="button" className="text-button" disabled={calendarBusy||!ready||!calendarLeadAvailable(calendarLead,event.startAt,now)} onClick={()=>void saveCalendar(event,true)}>{translate('Show manual setup')}</button>{!closed&&confirmed&&ready&&memberIds.includes(uid)&&manualKey===manualIdentity(event)&&<CalendarManualDetails kind="event" startAt={event.startAt} lead={calendarLead}/>}</div>}
    {showAttendees===event.id&&<div className="group-poll-voters">{EVENT_RSVPS.map(choice=><div key={choice}><strong>{labels[choice]}</strong><p>{eventAttendees(event,memberIds,choice).map(memberName).join(', ')||'No responses'}</p></div>)}</div>}
    {confirmCancel===event.id&&!closed&&(isAdmin||event.createdBy===uid)&&<div className="group-editor"><strong>Cancel this event for everyone?</strong><div className="group-row-actions"><button type="button" className="secondary-button" onClick={()=>setConfirmCancel('')}>Keep event</button><button type="button" className="primary-button" disabled={!ready||busy} onClick={()=>cancel(event)}>Confirm cancellation</button></div></div>}
   </article>
  })}</div>
  {(pages.length>0||hasMore)&&<div className="group-row-actions"><button type="button" className="secondary-button" disabled={!ready||!pages.length} onClick={previousPage}>Previous page</button><small>Page {pages.length+1}</small><button type="button" className="secondary-button" disabled={!ready||!hasMore} onClick={nextPage}>Next page</button></div>}
 </section>
}
