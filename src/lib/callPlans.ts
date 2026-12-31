import type {ChatUser} from './chat'
import type {CallKind} from './calls'
import {buildEventCalendar,calendarCallPlanUid,calendarLeadAvailable,type CalendarLead} from './groupEventCalendar'
export type ScheduledCall={id:string;target:ChatUser;kind:CallKind;at:string}
const safeId=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v)
export function callPlanTime(at:string):number{
 const ms=Date.parse(at)
 return Number.isSafeInteger(ms)&&new Date(ms).toISOString()===at?ms:NaN
}
export function readCallPlans(owner:string|null):ScheduledCall[]{
 if(!owner)return []
 try{
  const raw=JSON.parse(localStorage.getItem('chater:scheduled-chater-calls:'+owner)||'[]')
  if(!Array.isArray(raw))return []
  const seen=new Set<string>()
  return raw.filter(row=>{
   if(!row||!safeId(row.id)||seen.has(row.id)||!safeId(row.target?.uid)||row.target.uid===owner||typeof row.target.displayName!=='string'||typeof row.target.username!=='string'||typeof row.target.photoURL!=='string'||!['voice','video'].includes(row.kind)||typeof row.at!=='string'||!Number.isFinite(callPlanTime(row.at)))return false
   seen.add(row.id);return true
  })
 }catch{return []}
}
export async function prepareCallPlanCalendar(owner:string,plan:Pick<ScheduledCall,'id'|'at'>,lead:CalendarLead,language:'en'|'fr',active:()=>boolean){
 const startAt=callPlanTime(plan.at)
 if(!active()||!calendarLeadAvailable(lead,startAt))throw Error('Call plan calendar reminder is unavailable.')
 const uid=await calendarCallPlanUid(owner,plan.id)
 if(!active()||!calendarLeadAvailable(lead,startAt))throw Error('Call plan calendar reminder is unavailable.')
 // No contact name, username, photo, phone number, account ID, URL,
 // call link, attendees, or automatic request to the calendar provider.
 return buildEventCalendar({title:language==='fr'?'Appel Chater':'Chater call',startAt,cancelled:false},uid,lead,Date.now(),'call')
}
