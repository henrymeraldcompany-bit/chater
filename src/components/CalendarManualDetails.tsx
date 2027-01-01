import {useEffect,useState} from 'react'
import {calendarLeadAvailable,type CalendarLead} from '../lib/groupEventCalendar'
import {useInterfaceLanguage} from '../lib/interfaceLanguage'

export type CalendarManualKind='call'|'event'|'task'
/** Manual entry is deliberately generic: never include a contact, group,
 * private title, attendee, location, account identifier or call URL. */
export default function CalendarManualDetails({kind,startAt,lead}:{kind:CalendarManualKind;startAt:number;lead:CalendarLead}){
 const {language,t}=useInterfaceLanguage()
 const [now,setNow]=useState(Date.now)
 useEffect(()=>{setNow(Date.now());const timer=window.setInterval(()=>setNow(Date.now()),1000);return()=>window.clearInterval(timer)},[startAt,lead])
 const format=(at:number)=>new Intl.DateTimeFormat(language==='fr'?'fr-FR':undefined,{year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',...(at%60000?{second:'2-digit' as const}:{}),timeZoneName:'short'}).format(at)
 if(!calendarLeadAvailable(lead,startAt,Math.max(now,Date.now())))return <p role="status" className="accent-help">{t('This reminder time is no longer available. Choose a future reminder.')}</p>
 const title=t(kind==='call'?'Chater call':kind==='event'?'Chater group event':'Chater group task')
 const alert=lead===0?t('No reminder'):lead===1440?t('1 day before'):lead===60?t('1 hour before'):lead+' '+t('min before')
 return <section className="calendar-manual-details" aria-label={t('Manual calendar setup')}>
  <strong>{t('Manual calendar setup')}</strong>
  <p>{t('If your phone cannot open the calendar file, create a new event in your calendar app using these details.')}</p>
  <dl>
   <dt>{t('Event title')}</dt><dd>{title}</dd>
   <dt>{t('Date and time')}</dt><dd><time dateTime={new Date(startAt).toISOString()}>{format(startAt)}</time></dd>
   <dt>{t('Calendar reminder time')}</dt><dd>{alert}{lead>0&&<> · <time dateTime={new Date(startAt-lead*60000).toISOString()}>{format(startAt-lead*60000)}</time></>}</dd>
  </dl>
  <p className="accent-help">{t('Use your calendar app to save the event and check its notification settings. Chater has not created an event or set an alarm. Your calendar may sync these details; changes in Chater will not update your calendar.')}</p>
  <p className="accent-help">{t('Google Calendar file imports are available from Import & export on a computer. On iPhone you may add the event manually in Calendar.')}</p>
 </section>
}
