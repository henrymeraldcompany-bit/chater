import {useEffect,useState} from 'react'
import {Bell,BellOff} from 'lucide-react'
import type {User} from 'firebase/auth'
import {useMissedCallPreference,setMissedCallAlerts} from '../lib/missedCallAlerts'
import {callPushSupported,disableCallPush,enableCallPush,getCallPushStatus,getMissedCallPushStatus,enableMissedCallPush,disableMissedCallPush,type CallPushStatus} from '../lib/callPush'
export default function CallNotificationSettings({user,compact=false}:{user:User|null;compact?:boolean}){
 const missed=useMissedCallPreference(user?.uid||'')
 const [readiness,setReadiness]=useState<{uid:string;status:CallPushStatus;missedStatus:CallPushStatus}|null>(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
 const supported=callPushSupported(),status=readiness?.uid===user?.uid?readiness?.status:undefined
 const enabled=status==='on',repair=status==='repair',backgroundMissed=readiness?.uid===user?.uid?readiness?.missedStatus:undefined
 useEffect(()=>{
  let active=true,revision=0
  const refresh=()=>{
   const version=++revision
   if(!user){setReadiness(null);return}
   void Promise.all([getCallPushStatus(user.uid),getMissedCallPushStatus(user.uid)]).then(([status,missedStatus])=>{if(active&&version===revision)setReadiness({uid:user.uid,status,missedStatus})})
  }
  const visible=()=>{if(document.visibilityState==='visible')refresh()}
  refresh();window.addEventListener('chater:call-push-changed',refresh);window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',visible)
  return()=>{active=false;window.removeEventListener('chater:call-push-changed',refresh);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',visible)}
 },[user?.uid,user])
 const toggle=async(turnOff:boolean)=>{
  if(!user||busy)return
  setBusy(true);setNotice('')
  try{
   if(turnOff){await disableCallPush(user);setNotice('Incoming-call notifications are off for this device.')}
   else{await enableCallPush(user);setNotice('Incoming-call notification registration updated.')}
  }
  catch(error){setNotice(error instanceof Error?error.message:'Could not update call notifications.')}
  finally{const [status,missedStatus]=await Promise.all([getCallPushStatus(user.uid),getMissedCallPushStatus(user.uid)]);setReadiness({uid:user.uid,status,missedStatus});setBusy(false)}
 }
 const toggleMissed=async(turnOff:boolean)=>{
  if(!user||busy||!enabled&&!turnOff)return
  setBusy(true);setNotice('')
  try{if(turnOff){await disableMissedCallPush(user);setNotice('Background missed-call alerts are off.')}else{await enableMissedCallPush(user);setNotice('Background missed-call registration updated.')}}
  catch(error){setNotice(error instanceof Error?error.message:'Could not update missed-call notifications.')}
  finally{const [status,missedStatus]=await Promise.all([getCallPushStatus(user.uid),getMissedCallPushStatus(user.uid)]);setReadiness({uid:user.uid,status,missedStatus});setBusy(false)}
 }
 return <section className={'call-notification-settings'+(compact?' compact':'')} aria-label="Incoming call notifications">
  <div className="call-notification-heading"><span>{enabled?<Bell size={22}/>:<BellOff size={22}/>}</span><div><strong>{enabled?'Call notifications on':repair?'Call notifications need attention':'Incoming call notifications'}</strong><p>{enabled?'Receive call alerts when Chater is closed.':repair?'Your saved notification preference is on, but this device is not ready to receive alerts.':'Receive an alert even when Chater is not open.'}</p></div></div>
  {user&&supported?<><button type="button" className="secondary-button" disabled={busy||!status} onClick={()=>void toggle(enabled)}>{busy?'Updating…':!status?'Checking notifications…':enabled?'Turn off notifications':repair?'Repair call notifications':'Enable call notifications'}</button>{repair&&<button type="button" className="text-button" disabled={busy} onClick={()=>void toggle(true)}>Turn off notifications</button>}</>:<p className="accent-help">{user?'On iPhone, add Chater to your Home Screen, then open it from the app icon to enable notifications. On Android use a supported browser.':'Sign in to enable call notifications.'}</p>}
  {user&&<div className="call-missed-setting"><label className="group-check"><input type="checkbox" checked={missed} onChange={e=>{if(!setMissedCallAlerts(user.uid,e.target.checked))setNotice('Could not save the missed-call alert preference on this device.')}}/>Show missed-call alerts while Chater is open</label><p className="accent-help">Only confirmed unanswered timeouts, not declined or answered calls. This setting is for this account on this device, not background push.</p></div>}
  {user&&supported&&<div className="call-missed-setting"><strong>Missed calls when Chater is closed</strong><p className="accent-help">Separate device opt-in. Requires incoming-call notifications. Alerts are sent for a recent, confirmed unanswered call when the caller's app remains connected. Phone notification support and network conditions apply.</p><button type="button" className="secondary-button" disabled={busy||!status||!backgroundMissed||!enabled} onClick={()=>void toggleMissed(backgroundMissed==='on')}>{backgroundMissed==='on'?'Turn off background missed alerts':backgroundMissed==='repair'?'Repair background missed alerts':'Enable background missed alerts'}</button>{backgroundMissed==='repair'&&<button type="button" className="text-button" disabled={busy} onClick={()=>void toggleMissed(true)}>Turn off background missed alerts</button>}</div>}
  {!compact&&<p className="accent-help">Your phone must allow notifications and be connected to the internet. Alerts are for the active account on this device. Tap an incoming alert to open Chater and answer while the call is ringing.</p>}
  {notice&&<p role="status" className="accent-help">{notice}</p>}
 </section>
}
