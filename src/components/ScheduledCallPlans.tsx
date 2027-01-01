import {useEffect,useLayoutEffect,useRef,useState} from 'react'
import {CalendarDays,Phone,Video,X} from 'lucide-react'
import {useInterfaceLanguage} from '../lib/interfaceLanguage'
import type {ChatUser} from '../lib/chat'
import type {CallKind} from '../lib/calls'
import {CALENDAR_LEADS,calendarLeadAvailable,downloadEventCalendar,type CalendarLead} from '../lib/groupEventCalendar'
import CalendarManualDetails from './CalendarManualDetails'
import {callPlanTime,prepareCallPlanCalendar,type ScheduledCall} from '../lib/callPlans'

export default function ScheduledCallPlans({uid,rows,blocked,onCall,onRemove}:{uid:string;rows:ScheduledCall[];blocked:string[];onCall:(target:ChatUser,kind:CallKind)=>void;onRemove:(id:string)=>void}){
 const {language,t}=useInterfaceLanguage()
 const [selected,setSelected]=useState('')
 const [lead,setLead]=useState<CalendarLead>(15)
 const [now,setNow]=useState(Date.now)
 const [busy,setBusy]=useState(false)
 const [notice,setNotice]=useState('')
 const [manualKey,setManualKey]=useState('')
 const manualIdentity=(plan:ScheduledCall)=>JSON.stringify([uid,plan.id,plan.target.uid,plan.at,plan.kind,lead])
 const request=useRef<object|null>(null)
 const latest=useRef({uid,rows,blocked,selected,language})
 useLayoutEffect(()=>{latest.current={uid,rows,blocked,selected,language}},[uid,rows,blocked,selected,language])
 useLayoutEffect(()=>()=>{request.current=null},[uid])
 useEffect(()=>{if(!selected)return;setNow(Date.now());const id=window.setInterval(()=>setNow(Date.now()),1000);return()=>window.clearInterval(id)},[selected])
 const close=()=>{request.current=null;setBusy(false);setSelected('');setNotice('');setManualKey('')}
 const selectedRow=rows.find(row=>row.id===selected)
 useEffect(()=>{if(selected&&(!selectedRow||blocked.includes(selectedRow.target.uid))){request.current=null;setBusy(false);setSelected('');setNotice('');setManualKey('')}},[selected,selectedRow,blocked])
 const save=async(plan:ScheduledCall)=>{
  const startAt=callPlanTime(plan.at)
  if(request.current||selected!==plan.id||blocked.includes(plan.target.uid)||!calendarLeadAvailable(lead,startAt))return
  const operation={};request.current=operation;setBusy(true);setNotice('')
  const active=()=>{const l=latest.current;return request.current===operation&&l.uid===uid&&l.language===language&&l.selected===plan.id&&!l.blocked.includes(plan.target.uid)&&l.rows.some(row=>row.id===plan.id&&row.at===plan.at&&row.target.uid===plan.target.uid&&row.kind===plan.kind)}
  try{
   const file=await prepareCallPlanCalendar(uid,plan,lead,language,active)
   if(!active()||!calendarLeadAvailable(lead,startAt))return
   downloadEventCalendar(file,'call')
   setNotice(t('Calendar file prepared. If your browser downloaded it, open it in your calendar app.'))
  }catch{if(active())setNotice(t('Could not prepare the calendar file. Try again.'))}
  finally{if(request.current===operation){request.current=null;setBusy(false)}}
 }
 if(!rows.length)return null
 return <div className="scheduled-calls-list" lang={language}><h3>{t('Scheduled calls')}</h3>
  <p className="accent-help">{t('These are personal call plans saved on this device. Chater does not automatically ring, call or notify anyone at the scheduled time.')}</p>
  {rows.map(item=>{
   const startAt=callPlanTime(item.at),allowed=!blocked.includes(item.target.uid),upcoming=calendarLeadAvailable(0,startAt,now)
   return <div key={item.id}><div className="scheduled-call-item"><span><strong>{item.target.displayName}</strong><small>{item.kind==='voice'?t('Voice'):t('Video')} · {new Date(item.at).toLocaleString(language==='fr'?'fr-FR':undefined)}</small></span>
   <div className="scheduled-call-actions"><button className="icon-button" type="button" disabled={!allowed} aria-label={t('Call ')+item.target.displayName} onClick={()=>onCall(item.target,item.kind)}>{item.kind==='video'?<Video size={19}/>:<Phone size={19}/>}</button><button className="icon-button" type="button" aria-label={t('Remove reminder for ')+item.target.displayName} onClick={()=>{if(selected===item.id)close();onRemove(item.id)}}><X size={18}/></button></div></div>
   {allowed&&!upcoming&&startAt>now&&<p className="accent-help">{t('Calendar reminders are available for plans within the next year.')}</p>}
   {allowed&&upcoming&&selected!==item.id&&<button type="button" className="text-button" onClick={()=>{close();setSelected(item.id);setNow(Date.now());setLead(CALENDAR_LEADS.slice().reverse().find(n=>n<=15&&calendarLeadAvailable(n,startAt))??0)}}><CalendarDays size={15}/>{t('Calendar reminder')}</button>}
   {selected===item.id&&allowed&&<section className="group-editor call-plan-calendar" aria-label={t('Save call plan to your calendar')}>
   <strong>{t('Save call plan to your calendar')}</strong><p className="accent-help">{t('The calendar file contains a generic Chater call title, time and optional reminder, without the contact name or call link. Import it into your calendar app. Your calendar provider may sync the event. Removing the plan in Chater does not remove the imported event.')}</p>
   <label>{t('Calendar reminder time')}<select value={lead} disabled={busy} onChange={e=>{const next=Number(e.target.value) as CalendarLead;if(CALENDAR_LEADS.includes(next)){setLead(next);setManualKey('')}}}>{CALENDAR_LEADS.map(n=><option key={n} value={n} disabled={!calendarLeadAvailable(n,startAt,now)}>{n===0?t('No reminder'):n===1440?t('1 day before'):n===60?t('1 hour before'):n+' '+t('min before')}</option>)}</select></label>
   <div className="group-row-actions"><button type="button" className="secondary-button" onClick={close}>{t(busy?'Cancel':'Close')}</button><button type="button" className="primary-button" disabled={busy||!calendarLeadAvailable(lead,startAt,now)} onClick={()=>void save(item)}>{t(busy?'Preparing calendar file…':'Download calendar file')}</button></div>{notice&&<p role="status">{notice}</p>}
   <button type="button" className="text-button" disabled={busy||!calendarLeadAvailable(lead,startAt,now)} onClick={()=>{if(calendarLeadAvailable(lead,startAt))setManualKey(manualIdentity(item))}}>{t('Show manual setup')}</button>
   {manualKey===manualIdentity(item)&&<CalendarManualDetails kind="call" startAt={startAt} lead={lead}/>}

   </section>}
   </div>
  })}
 </div>
}
