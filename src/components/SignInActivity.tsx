import {useInterfaceLanguage} from '../lib/interfaceLanguage'
import {ShieldCheck,X} from 'lucide-react'
import type {SignInActivityView} from '../lib/signInActivity'
const localTime=(seconds:number,language:string)=>new Date(seconds*1000).toLocaleString(language==='fr'?'fr':undefined,{dateStyle:'medium',timeStyle:'short'})
export function SignInAlert({activity,onReview}:{activity:SignInActivityView;onReview:()=>void}){
 const {language,t}=useInterfaceLanguage()
 if(!activity.alert)return null
 return <aside className="signin-security-alert" lang={language} role="status">
  <ShieldCheck size={21}/><div><strong>{t("Newer sign-in recorded")}</strong><small>{t("Another authentication occurred after this session.")}</small></div>
  <button className="secondary-button" type="button" onClick={onReview}>{t("Review")}</button>
  <button className="icon-button" type="button" aria-label={t("Dismiss sign-in alert")} onClick={activity.dismiss}><X size={18}/></button>
 </aside>
}
export default function SignInActivity({activity}:{activity:SignInActivityView}){
 const {language,t}=useInterfaceLanguage()
 return <section className="signin-activity" lang={language} aria-label={t("Sign-in activity")}>
  <h4>{t("Sign-in activity")}</h4>
  <p className="accent-help">{t("Review the two latest authentication times recorded by Chater. Refreshing a token is not a new sign-in.")}</p>
  {activity.status==='checking'?<p role="status" className="accent-help">{t("Checking verified sign-in activity…")}</p>:activity.status==='unavailable'?<div><p role="status" className="accent-help">{t("Sign-in activity could not be confirmed.")}</p><button type="button" className="secondary-button" onClick={activity.retry}>{t("Check again")}</button></div>:activity.record&&<>
   <div className="security-status-card"><div><strong>{t("Most recent recorded sign-in")}</strong><span>{localTime(activity.record.latestAuthTime,language)}</span></div></div>
   {activity.record.previousAuthTime>0&&<div className="security-status-card"><div><strong>{t("Previous recorded sign-in")}</strong><span>{localTime(activity.record.previousAuthTime,language)}</span></div></div>}
   <div className="security-status-card"><div><strong>{t("This session's authentication")}</strong><span>{localTime(activity.sessionTime,language)}</span></div></div>
   {activity.newer&&<p className="signin-review-note" role="status">{t("A newer sign-in was recorded. If you do not recognize it, change your password below and review your email account.")}</p>}
  </>}
  <p className="accent-help">{t("Only sign-ins observed by a compatible Chater session are recorded; sign-ins within the same second cannot be distinguished. This is not a complete device list or failed-login history. Your own sign-in or reauthentication can trigger the notice. Chater does not collect IP addresses or device fingerprints for this feature.")}</p>
 </section>
}
