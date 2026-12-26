import {useState} from 'react'
import {Bell} from 'lucide-react'
import {setMomentAlerts,useMomentAlertPreference} from '../lib/momentNotifications'
export default function MomentNotificationSettings({uid}:{uid:string}){
 const enabled=useMomentAlertPreference(uid),[notice,setNotice]=useState('')
 return <section className="call-notification-settings" aria-label="Moment notifications"><div className="call-notification-heading"><span><Bell size={22}/></span><div><strong>Moment notifications</strong><p>Optional alerts while Chater is open, for new Moments from up to 12 recent chats.</p></div></div>{uid?<label className="group-check"><input type="checkbox" checked={enabled} onChange={e=>setNotice(setMomentAlerts(uid,e.target.checked)?'':'Could not save this device preference.')}/>Show Moment alerts while Chater is open</label>:<p className="accent-help">Sign in to enable Moment alerts.</p>}<p className="accent-help">Muted, blocked, expired and already viewed Moments are skipped. Alerts do not download media or mark a Moment as viewed. Closed-app push is not included.</p>{notice&&<p role="status">{notice}</p>}</section>
}
