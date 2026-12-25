import {useEffect,useState} from 'react'
import {Bell,BellOff} from 'lucide-react'
import type {User} from 'firebase/auth'
import {callPushSupported,disableCallPush,enableCallPush,getCallPushEnabled} from '../lib/callPush'
export default function CallNotificationSettings({user,compact=false}:{user:User|null;compact?:boolean}){
 const [enabled,setEnabled]=useState(false),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
 const supported=callPushSupported()
 useEffect(()=>{
  let active=true
  const refresh=()=>{if(!user){setEnabled(false);return}void getCallPushEnabled(user.uid).then(value=>{if(active)setEnabled(value)}).catch(()=>{if(active)setEnabled(false)})}
  refresh();window.addEventListener('chater:call-push-changed',refresh)
  return()=>{active=false;window.removeEventListener('chater:call-push-changed',refresh)}
 },[user?.uid,user])
 const toggle=async()=>{
  if(!user||busy)return
  setBusy(true);setNotice('')
  try{if(enabled){await disableCallPush(user);setEnabled(false);setNotice('Incoming-call notifications are off for this device.')}else{await enableCallPush(user);setEnabled(true);setNotice('Incoming-call notifications are enabled on this device.')}}
  catch(error){setNotice(error instanceof Error?error.message:'Could not update call notifications.');setEnabled(await getCallPushEnabled(user.uid).catch(()=>false))}
  finally{setBusy(false)}
 }
 return <section className={'call-notification-settings'+(compact?' compact':'')} aria-label="Incoming call notifications">
  <div className="call-notification-heading"><span>{enabled?<Bell size={22}/>:<BellOff size={22}/>}</span><div><strong>{enabled?'Call notifications on':'Incoming call notifications'}</strong><p>{enabled?'Receive call alerts when Chater is closed.':'Receive an alert even when Chater is not open.'}</p></div></div>
  {user&&supported?<button type="button" className="secondary-button" disabled={busy} onClick={()=>void toggle()}>{busy?'Updating…':enabled?'Turn off notifications':'Enable call notifications'}</button>:<p className="accent-help">{user?'On iPhone, add Chater to your Home Screen, then open it from the app icon to enable notifications. On Android use a supported browser.':'Sign in to enable call notifications.'}</p>}
  {!compact&&<p className="accent-help">Your phone must allow notifications and be connected to the internet. Alerts are for the active account on this device. Tap an incoming alert to open Chater and answer while the call is ringing.</p>}
  {notice&&<p role="status" className="accent-help">{notice}</p>}
 </section>
}
