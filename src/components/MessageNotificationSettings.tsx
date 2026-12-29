import {useEffect,useRef,useState} from 'react'
import {Bell,BellOff,Moon} from 'lucide-react'
import type {User} from 'firebase/auth'
import {callPushSupported,enableMessagePush,disableMessagePush,getMessagePushStatus,type CallPushStatus} from '../lib/callPush'
import {canUseMessageQuiet,setMessageQuiet,useMessageQuiet} from '../lib/messageQuiet'
export default function MessageNotificationSettings({user}:{user:User|null}){
 const [readiness,setReadiness]=useState<{uid:string;status:CallPushStatus}|null>(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
 const quiet=useMessageQuiet(user?.uid||''),[quietBusy,setQuietBusy]=useState<string>(''),[quietNotice,setQuietNotice]=useState<{uid:string;text:string}|null>(null)
 const currentUid=useRef(user?.uid);currentUid.current=user?.uid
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
  {user&&canUseMessageQuiet()&&<div className="call-missed-setting" aria-label="Quiet message alerts">
   <div className="call-notification-heading"><span><Moon size={20}/></span><div><strong>Quiet message alerts</strong><p>{quiet.quiet?'Quiet until '+new Date(quiet.until).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})+'.':quiet.failed?'Quiet settings could not be read.':quiet.ready?'Message alerts use normal sound settings.':'Checking quiet settings…'}</p></div></div>
   <p className="accent-help">Temporarily hide in-app message banners and request silent background message alerts. Messages and unread counts still arrive. Incoming calls and other alerts are unchanged. Your device controls notification sound.</p>
   {quiet.quiet?<button type="button" className="secondary-button" disabled={!quiet.ready||quietBusy===user.uid} onClick={()=>void changeQuiet(0)}>Resume normal message alerts</button>:<div className="quiet-message-actions"><button type="button" className="secondary-button" disabled={!quiet.ready||quietBusy===user.uid} onClick={()=>void changeQuiet(1)}>Quiet for 1 hour</button><button type="button" className="secondary-button" disabled={!quiet.ready||quietBusy===user.uid} onClick={()=>void changeQuiet(8)}>Quiet for 8 hours</button></div>}
   {quietNotice?.uid===user.uid&&<p role="status" className="accent-help">{quietNotice.text}</p>}
  </div>}
  {notice&&<p role="status" className="accent-help">{notice}</p>}
 </section>
}
