import {ShieldCheck,X} from 'lucide-react'
import type {SignInActivityView} from '../lib/signInActivity'
const localTime=(seconds:number)=>new Date(seconds*1000).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})
export function SignInAlert({activity,onReview}:{activity:SignInActivityView;onReview:()=>void}){
 if(!activity.alert)return null
 return <aside className="signin-security-alert" role="status">
  <ShieldCheck size={21}/><div><strong>Newer sign-in recorded</strong><small>Another authentication occurred after this session.</small></div>
  <button className="secondary-button" type="button" onClick={onReview}>Review</button>
  <button className="icon-button" type="button" aria-label="Dismiss sign-in alert" onClick={activity.dismiss}><X size={18}/></button>
 </aside>
}
export default function SignInActivity({activity}:{activity:SignInActivityView}){
 return <section className="signin-activity" aria-label="Sign-in activity">
  <h4>Sign-in activity</h4>
  <p className="accent-help">Review the two latest authentication times recorded by Chater. Refreshing a token is not a new sign-in.</p>
  {activity.status==='checking'?<p role="status" className="accent-help">Checking verified sign-in activity…</p>:activity.status==='unavailable'?<div><p role="status" className="accent-help">Sign-in activity could not be confirmed.</p><button type="button" className="secondary-button" onClick={activity.retry}>Check again</button></div>:activity.record&&<>
   <div className="security-status-card"><div><strong>Most recent recorded sign-in</strong><span>{localTime(activity.record.latestAuthTime)}</span></div></div>
   {activity.record.previousAuthTime>0&&<div className="security-status-card"><div><strong>Previous recorded sign-in</strong><span>{localTime(activity.record.previousAuthTime)}</span></div></div>}
   <div className="security-status-card"><div><strong>This session's authentication</strong><span>{localTime(activity.sessionTime)}</span></div></div>
   {activity.newer&&<p className="signin-review-note" role="status">A newer sign-in was recorded. If you do not recognize it, change your password below and review your email account.</p>}
  </>}
  <p className="accent-help">Only sign-ins observed by a compatible Chater session are recorded; sign-ins within the same second cannot be distinguished. This is not a complete device list or failed-login history. Your own sign-in or reauthentication can trigger the notice. Chater does not collect IP addresses or device fingerprints for this feature.</p>
 </section>
}
