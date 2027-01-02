import BackgroundMessageStyleSettings from './BackgroundMessageStyleSettings'
import {canUseBackgroundStyle} from '../lib/backgroundMessageStyle'
import ForegroundMessageAlertSettings from './ForegroundMessageAlertSettings'
import {useEffect,useRef,useState} from 'react'
import {Bell,BellOff,Moon} from 'lucide-react'
import type {User} from 'firebase/auth'
import {callPushSupported,enableMessagePush,disableMessagePush,getMessagePushStatus,type CallPushStatus} from '../lib/callPush'
import {canUseMessageQuiet,formatQuietTime,parseQuietTime,setMessageQuiet,setMessageQuietSchedule,useMessageQuiet,type MessageQuietSchedule} from '../lib/messageQuiet'
import {useInterfaceLanguage} from '../lib/interfaceLanguage'
export default function MessageNotificationSettings({user}:{user:User|null}){
 const {t}=useInterfaceLanguage()
 const [readiness,setReadiness]=useState<{uid:string;status:CallPushStatus}|null>(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
 const quiet=useMessageQuiet(user?.uid||''),[quietBusy,setQuietBusy]=useState<string>(''),[quietNotice,setQuietNotice]=useState<{uid:string;text:string}|null>(null)
 const [start,setStart]=useState('22:00'),[end,setEnd]=useState('07:00')
 const savedStart=quiet.schedule?.start,savedEnd=quiet.schedule?.end
 useEffect(()=>{setStart(savedStart===undefined?'22:00':formatQuietTime(savedStart));setEnd(savedEnd===undefined?'07:00':formatQuietTime(savedEnd))},[user?.uid,savedStart,savedEnd])
 const startMinute=parseQuietTime(start),endMinute=parseQuietTime(end)
 const validSchedule=startMinute!==null&&endMinute!==null&&startMinute!==endMinute
 const changed=!quiet.schedule||quiet.schedule.start!==startMinute||quiet.schedule.end!==endMinute
 const currentUid=useRef(user?.uid);currentUid.current=user?.uid
 const changeSchedule=async(schedule:MessageQuietSchedule|null)=>{
  const uid=user?.uid;if(!uid||quietBusy===uid||!quiet.ready)return
  setQuietBusy(uid);setQuietNotice(null)
  try{await setMessageQuietSchedule(uid,schedule)}
  catch{if(currentUid.current===uid)setQuietNotice({uid,text:'Could not save the daily quiet hours. Try again.'})}
  finally{setQuietBusy(previous=>previous===uid?'':previous)}
 }
 const changeQuiet=async(hours:0|1|8)=>{
  const uid=user?.uid;if(!uid||quietBusy===uid||!quiet.ready)return
  setQuietBusy(uid);setQuietNotice(null)
  try{await setMessageQuiet(uid,hours)}
  catch{if(currentUid.current===uid)setQuietNotice({uid,text:'Could not save the quiet period. Try again.'})}
  finally{setQuietBusy(previous=>previous===uid?'':previous)}
 }
 const status=readiness&&readiness.uid===user?.uid?readiness.status:undefined,supported=callPushSupported()
 useEffect(()=>{
  let active=true,revision=0
  const refresh=()=>{const version=++revision;if(!user){setReadiness(null);return}void getMessagePushStatus(user.uid).then(value=>{if(active&&version===revision)setReadiness({uid:user.uid,status:value})})}
  const visible=()=>{if(document.visibilityState==='visible')refresh()}
  refresh();window.addEventListener('chater:call-push-changed',refresh);window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',visible)
  return()=>{active=false;window.removeEventListener('chater:call-push-changed',refresh);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',visible)}
 },[user])
 const change=async(disable:boolean)=>{if(!user||busy)return;setBusy(true);setNotice('')
  try{await (disable?disableMessagePush(user):enableMessagePush(user));setReadiness({uid:user.uid,status:await getMessagePushStatus(user.uid)})}
  catch(error){setNotice(error instanceof Error?error.message:'Could not update notifications.')}
  finally{setBusy(false)}
 }
 return <section className="call-notification-settings" aria-label="Background message notifications">
  <div className="call-notification-heading"><span>{status==='on'?<Bell size={22}/>:<BellOff size={22}/>}</span><div><strong>Message notifications</strong><p>{status==='on'?'Private alerts for new direct and group messages, even when Chater is closed.':status==='repair'?'Your preference is saved. Waiting for notification and privacy sync.':'Get notified about new direct and group messages outside Chater.'}</p></div></div>
  {user&&supported?<><button type="button" className="secondary-button" disabled={busy||!status} onClick={()=>void change(status==='on')}>{busy?'Updating…':!status?'Checking notifications…':status==='on'?'Turn off message notifications':status==='repair'?'Repair message notifications':'Enable message notifications'}</button>{status==='repair'&&<button type="button" className="text-button" disabled={busy} onClick={()=>void change(true)}>Turn off message notifications</button>}</>:<p className="accent-help">{user?'On iPhone, install Chater on the Home Screen first. On Android, use a supported browser and allow notifications.':'Sign in to enable message notifications.'}</p>}
  <p className="accent-help">Only this device and active account. Muted and blocked chats are excluded. Notification text never shows private message contents.</p>
  {user&&<ForegroundMessageAlertSettings key={'foreground:'+user.uid} uid={user.uid}/>}
  {user&&supported&&canUseBackgroundStyle()&&<BackgroundMessageStyleSettings key={'background:'+user.uid} uid={user.uid}/>}
  {user&&canUseMessageQuiet()&&<div className="call-missed-setting" aria-label="Quiet message alerts">
   <div className="call-notification-heading"><span><Moon size={20}/></span><div><strong>Quiet message alerts</strong><p>{quiet.temporaryQuiet?'Quiet until '+new Date(quiet.until).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})+'.':quiet.scheduledQuiet?t('Daily quiet hours are active.'):quiet.failed?'Quiet settings could not be read.':quiet.ready?'Message alerts use normal sound settings.':'Checking quiet settings…'}</p></div></div>
   <p className="accent-help">Temporarily hide in-app message banners and request silent background message alerts. Messages and unread counts still arrive. Incoming calls and other alerts are unchanged. Your device controls notification sound.</p>
   {quiet.temporaryQuiet?<button type="button" className="secondary-button" disabled={!quiet.ready||quietBusy===user.uid} onClick={()=>void changeQuiet(0)}>{quiet.scheduledQuiet?t('End temporary quiet period'):'Resume normal message alerts'}</button>:<div className="quiet-message-actions"><button type="button" className="secondary-button" disabled={!quiet.ready||quietBusy===user.uid} onClick={()=>void changeQuiet(1)}>Quiet for 1 hour</button><button type="button" className="secondary-button" disabled={!quiet.ready||quietBusy===user.uid} onClick={()=>void changeQuiet(8)}>Quiet for 8 hours</button></div>}
   <div className="daily-quiet-settings" aria-label={t('Daily quiet hours')}>
    <strong>{t('Daily quiet hours')}</strong>
    <p className="accent-help">{t('Automatically quiet message alerts every day during this time on this device. Times follow your device clock, including travel and daylight saving. Calls are unchanged.')}</p>
    <p role="status" className="accent-help">{quiet.failed?t('Daily quiet hours could not be confirmed.'):!quiet.ready?t('Checking daily quiet hours…'):quiet.schedule?(quiet.scheduledQuiet?t('Daily quiet hours are active.'):t('Daily quiet hours are scheduled.'))+' '+formatQuietTime(quiet.schedule.start)+'–'+formatQuietTime(quiet.schedule.end):t('Daily quiet hours are off.')}</p>
    <div className="daily-quiet-times">
     <label>{t('Quiet from')}<input type="time" aria-label={t('Quiet from')} value={start} disabled={!quiet.ready||quietBusy===user.uid} onChange={e=>setStart(e.target.value)}/></label>
     <label>{t('Quiet until')}<input type="time" aria-label={t('Quiet until')} value={end} disabled={!quiet.ready||quietBusy===user.uid} onChange={e=>setEnd(e.target.value)}/></label>
    </div>
    {!validSchedule&&<p className="accent-help">{t('Choose different start and end times.')}</p>}
    <div className="quiet-message-actions"><button type="button" className="secondary-button" disabled={!quiet.ready||quietBusy===user.uid||!changed||!validSchedule} onClick={()=>{if(validSchedule)void changeSchedule({start:startMinute,end:endMinute})}}>{t('Save daily quiet hours')}</button>{quiet.schedule&&<button type="button" className="secondary-button" disabled={!quiet.ready||quietBusy===user.uid} onClick={()=>void changeSchedule(null)}>{t('Turn off daily quiet hours')}</button>}</div>
   </div>
   {quietNotice?.uid===user.uid&&<p role="status" className="accent-help">{quietNotice.text==='Could not save the daily quiet hours. Try again.'?t('Could not save the daily quiet hours. Try again.'):quietNotice.text}</p>}
  </div>}
  {notice&&<p role="status" className="accent-help">{notice}</p>}
 </section>
}
