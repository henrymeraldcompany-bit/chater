import {useInterfaceLanguage} from '../lib/interfaceLanguage'
import {useEffect,useRef,useState} from 'react'
import type {Firestore} from 'firebase/firestore'
import {checkAccountClosureReadiness,CLOSURE_CHECK_WINDOW_MS} from '../lib/accountClosureReadiness'

type Result=Awaited<ReturnType<typeof checkAccountClosureReadiness>>
export default function AccountClosureReadiness({db,uid,online,disabled,isCurrent}:{db:Firestore;uid:string;online:boolean;disabled:boolean;isCurrent:()=>boolean}){
 const {language,t,systemNotice}=useInterfaceLanguage()
 const [result,setResult]=useState<Result|null>(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
 const operation=useRef<object|null>(null),current=useRef(isCurrent),identity=useRef(uid)
 current.current=isCurrent;identity.current=uid
 useEffect(()=>{
  setResult(null);setNotice('');setBusy(false)
  const invalidate=()=>{operation.current=null;setResult(null);setBusy(false);setNotice('')}
  const hidden=()=>{if(document.visibilityState==='hidden')invalidate()}
  document.addEventListener('visibilitychange',hidden)
  window.addEventListener('blur',invalidate)
  return()=>{operation.current=null;document.removeEventListener('visibilitychange',hidden);window.removeEventListener('blur',invalidate)}
 },[db,uid,online,disabled])
 useEffect(()=>{
  if(!result)return
  const timer=window.setTimeout(()=>{setResult(null);setNotice('Check expired. Check again for a fresh result.')},Math.max(0,result.startedAt+CLOSURE_CHECK_WINDOW_MS-Date.now()))
  return()=>clearTimeout(timer)
 },[result])
 const run=async()=>{
  if(!online||disabled||!current.current()||operation.current)return
  const token={};operation.current=token;setBusy(true);setNotice('');setResult(null)
  const active=()=>operation.current===token&&identity.current===uid&&current.current()
  try{
   const checked=await checkAccountClosureReadiness(db,uid,active)
   if(active()){
    if(Date.now()-checked.startedAt>=CLOSURE_CHECK_WINDOW_MS)setNotice('Check expired. Check again for a fresh result.')
    else setResult(checked)
   }
  }catch{if(active())setNotice('Could not confirm account readiness. Reconnect and check again.')}
  finally{if(operation.current===token){operation.current=null;setBusy(false)}}
 }
 const cancel=()=>{operation.current=null;setBusy(false);setResult(null);setNotice('')}
 const data=online&&!disabled&&current.current()?result:null
 return <section className="theme-settings" lang={language} aria-label={t("Account deletion readiness")}>
  <h3>{t("Check before deleting")}</h3>
  <p className="accent-help">{t("Check whether any groups need your attention before closing your account. This check does not delete or change anything.")}</p>
  <button type="button" className="secondary-button" disabled={!online||disabled||busy} onClick={()=>void run()}>{t(busy?'Checking account…':data?'Check again':'Check account readiness')}</button>
  {busy&&<button type="button" className="text-button" onClick={cancel}>{t("Cancel check")}</button>}
  {notice&&<p role="status" className="accent-help">{systemNotice(notice)}</p>}
  {data&&<div role="status" aria-label={t("Account readiness results")}>
   {data.closing?<p>{t("Profile removal is already recorded. Only sign-in deletion remains; confirm your password to finish.")}</p>:<>
    <p className="accent-help">{data.checked} {t('groups checked')}{data.partial?' · '+t('More groups exist; this is an incomplete check.'):''}</p>
    <ul className="service-diagnostics-list"><li><span>{t("Transfer ownership first")}</span><strong>{data.transferCount}{data.partial?'+':''}</strong></li><li><span>{t("Groups with only you")}</span><strong>{data.soleOwnerCount}{data.partial?'+':''}</strong></li><li><span>{t("Groups you would leave")}</span><strong>{data.memberCount}{data.partial?'+':''}</strong></li></ul>
    {data.transferCount>0&&<><p>{t("Transfer ownership of these groups before deleting your account:")}</p><ul>{data.transferNames.map((name,i)=><li key={i}>{name}</li>)}</ul><p className="accent-help">{t("Cancel deletion, open the intended group, then Group settings → Members → Transfer ownership beside the intended member. If names match, check the member list first. You remain an admin until demoted or you leave. Then run this check again.")}</p>{data.transferCount>data.transferNames.length&&<p className="accent-help">{t("More groups require transfer.")}</p>}</>}
    {!data.transferCount&&!data.partial&&<p>{t("No group ownership transfers were found in this check.")}</p>}
    <p className="accent-help">{t("Membership can change. Chater checks again before deletion. This is not a storage or cleanup guarantee.")}</p>
   </>}
  </div>}
 </section>
}
