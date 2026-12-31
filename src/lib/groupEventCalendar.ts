import {doc,getDocFromServer,type Firestore} from 'firebase/firestore'
import {readGroupEvent,type GroupEvent} from './groupEvents'
import {readGroupTask,type GroupTask} from './groupTasks'

export const CALENDAR_LEADS=[0,1,5,15,30,60,1440] as const
export type CalendarLead=typeof CALENDAR_LEADS[number]
const day=86400000
const validId=(value:string)=>/^[A-Za-z0-9_-]{1,128}$/.test(value)
const validStart=(startAt:number,now:number)=>Number.isSafeInteger(startAt)&&startAt>now&&startAt<=now+366*day
export const calendarLeadAvailable=(lead:CalendarLead,startAt:number,now=Date.now())=>CALENDAR_LEADS.includes(lead)&&validStart(startAt,now)&&startAt-lead*60000>now
const encoder=new TextEncoder()
const utc=(ms:number)=>new Date(ms).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z')
// RFC 5545 TEXT values: escape delimiters and newlines; reject control
// characters, never interpolate a raw property line from an event.
const escapeText=(text:string)=>Array.from(text).filter(char=>{const code=char.charCodeAt(0);return code>=32&&code!==127||char==='\t'||char==='\r'||char==='\n'}).join('').replace(/\\/g,'\\\\').replace(/\r\n|\r|\n/g,'\\n').replace(/;/g,'\\;').replace(/,/g,'\\,')
export function foldCalendarLine(line:string){
 let result='',bytes=0
 for(const char of line){
  const size=encoder.encode(char).length
  if(bytes+size>75){result+='\r\n ';bytes=1}
  result+=char;bytes+=size
 }
 return result
}
async function calendarUid(namespace:string,groupId:string,eventId:string){
 if(!validId(groupId)||!validId(eventId)||!globalThis.crypto?.subtle)throw Error('Calendar export is unavailable.')
 const hash=await crypto.subtle.digest('SHA-256',encoder.encode(namespace+':'+groupId+'/'+eventId))
 return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')+'@chater'
}
export const calendarEventUid=(groupId:string,eventId:string)=>calendarUid('chater-event-v1',groupId,eventId)
export const calendarTaskUid=(groupId:string,taskId:string)=>calendarUid('chater-task-v1',groupId,taskId)
export const calendarCallPlanUid=(owner:string,planId:string)=>calendarUid('chater-call-plan-v1',owner,planId)
export function buildEventCalendar(event:Pick<GroupEvent,'title'|'startAt'|'cancelled'>,uid:string,lead:CalendarLead,now=Date.now(),kind:'event'|'task'|'call'='event'){
 if(event.cancelled||typeof event.title!=='string'||!event.title.trim()||event.title.length>120||!calendarLeadAvailable(lead,event.startAt,now)||!/^[a-f0-9]{64}@chater$/.test(uid))throw Error('This calendar reminder is no longer available.')
 const title=escapeText(event.title.trim())
 if(!title.trim())throw Error('The event title is invalid.')
 const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//GOZIE//Chater Calendar//EN','CALSCALE:GREGORIAN','BEGIN:VEVENT','UID:'+uid,'DTSTAMP:'+utc(now),'DTSTART:'+utc(event.startAt),'SUMMARY:'+title,'CLASS:PRIVATE','TRANSP:TRANSPARENT']
 // Chater events have no end-time field; do not invent one. The reminder
 // is a display alarm, never an email/invite or a URL to private data.
 if(lead)lines.push('BEGIN:VALARM','ACTION:DISPLAY','TRIGGER:-PT'+lead+'M',kind==='call'?'DESCRIPTION:Chater personal call reminder':'DESCRIPTION:Chater group '+kind+' reminder','END:VALARM')
 lines.push('END:VEVENT','END:VCALENDAR')
 return lines.map(foldCalendarLine).join('\r\n')+'\r\n'
}
const confirmed=(s:{metadata:{fromCache:boolean;hasPendingWrites:boolean}})=>s.metadata.fromCache===false&&s.metadata.hasPendingWrites===false
export async function prepareVerifiedEventCalendar(db:Firestore,owner:string,groupId:string,shown:GroupEvent,lead:CalendarLead,active:()=>boolean){
 const check=()=>{if(!active())throw Error('Calendar export cancelled.')}
 check()
 if(!validId(owner)||!validId(groupId)||!validId(shown.id)||shown.cancelled||!calendarLeadAvailable(lead,shown.startAt))throw Error('Calendar reminder unavailable.')
 const uid=await calendarEventUid(groupId,shown.id)
 check()
 const [group,snapshot]=await Promise.all([getDocFromServer(doc(db,'groups',groupId)),getDocFromServer(doc(db,'groups',groupId,'events',shown.id))])
 check()
 const members=group.data()?.memberIds,raw=snapshot.data(),event=raw&&readGroupEvent(shown.id,raw)
 if(!confirmed(group)||!confirmed(snapshot)||!group.exists()||!Array.isArray(members)||!members.includes(owner)||!snapshot.exists()||!event||event.cancelled||event.title!==shown.title||event.startAt!==shown.startAt)throw Error('Could not confirm the event or current membership. Reopen the event and try again.')
 return buildEventCalendar(event,uid,lead)
}
export function downloadEventCalendar(content:string,kind:'event'|'task'|'call'='event'){
 const url=URL.createObjectURL(new Blob([content],{type:'text/calendar;charset=utf-8'}))
 const link=document.createElement('a')
 try{link.href=url;link.download='chater-'+kind+'.ics';document.body.appendChild(link);link.click()}
 finally{link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),30000)}
}

export async function prepareVerifiedTaskCalendar(db:Firestore,owner:string,groupId:string,shown:GroupTask,lead:CalendarLead,active:()=>boolean){
 const check=()=>{if(!active())throw Error('Calendar export cancelled.')}
 check()
 if(!validId(owner)||!validId(groupId)||!validId(shown.id)||shown.status!=='open'||shown.assigneeId!==owner||!shown.dueAt||!calendarLeadAvailable(lead,shown.dueAt))throw Error('Task reminder unavailable.')
 const uid=await calendarTaskUid(groupId,shown.id)
 check()
 const [group,snapshot]=await Promise.all([getDocFromServer(doc(db,'groups',groupId)),getDocFromServer(doc(db,'groups',groupId,'tasks',shown.id))])
 check()
 const members=group.data()?.memberIds,raw=snapshot.data(),task=raw&&readGroupTask(shown.id,raw)
 if(!confirmed(group)||!confirmed(snapshot)||!group.exists()||!Array.isArray(members)||!members.includes(owner)||!snapshot.exists()||!task||task.status!=='open'||task.assigneeId!==owner||task.title!==shown.title||task.dueAt!==shown.dueAt||!task.dueAt)throw Error('Could not confirm the task, assignment or deadline. Refresh and try again.')
 return buildEventCalendar({title:task.title,startAt:task.dueAt,cancelled:false},uid,lead,Date.now(),'task')
}
