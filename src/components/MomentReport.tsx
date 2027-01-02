import {useEffect,useRef,useState,type FormEvent} from 'react'
import {useInterfaceLanguage} from '../lib/interfaceLanguage'
import {Flag} from 'lucide-react'
import {doc,runTransaction,serverTimestamp} from 'firebase/firestore'
import {firestoreDb} from '../lib/firebase'

const reasons=[
 ['spam','Spam or scam'],['harassment','Harassment or bullying'],['hateful','Hateful or abusive content'],
 ['inappropriate','Inappropriate content'],['other','Other']
] as const
type Reason=typeof reasons[number][0]
type Props={momentId:string;ownerUid:string;viewerUid:string;onClose:()=>void;onReported:(message:string)=>void}
export default function MomentReport({momentId,ownerUid,viewerUid,onClose,onReported}:Props){
 const {t,systemNotice}=useInterfaceLanguage()
 const [reason,setReason]=useState<Reason|''>('')
 const [busy,setBusy]=useState(false)
 const [notice,setNotice]=useState('')
 const active=useRef(false),pending=useRef(false)
 useEffect(()=>{active.current=true;return()=>{active.current=false}},[])
 const save=async(e:FormEvent)=>{
  e.preventDefault()
  if(!firestoreDb||!active.current||pending.current||!reason||!viewerUid||viewerUid===ownerUid)return
  pending.current=true;setBusy(true);setNotice('')
  try{
   const result=await runTransaction(firestoreDb,async tx=>{
    const ref=doc(firestoreDb!,'moments',momentId,'reports',viewerUid)
    const receipt=doc(firestoreDb!,'users',viewerUid,'momentReportReceipts',momentId)
    const existing=await tx.get(ref)
    if(!active.current)throw Error('Moment changed')
    const previousReceipt=await tx.get(receipt)
    if(!active.current)throw Error('Moment changed')
    if(existing.exists()){
     // Older reports have no index entry. Recover the original receipt,
     // never replace its reason or time with the new selection.
     const report=previousReceipt.exists()?null:existing.data()
     if(!previousReceipt.exists()&&report&&report.reporterUid===viewerUid&&report.momentId===momentId&&reasons.some(([id])=>id===report.reason)&&report.createdAt){
      tx.set(receipt,{reason:report.reason,createdAt:report.createdAt})
     }
     return 'duplicate'
    }
    if(previousReceipt.exists())throw Error('Receipt already exists')
    const createdAt=serverTimestamp()
    tx.set(ref,{momentId,reporterUid:viewerUid,reportedUid:ownerUid,reason,createdAt,status:'pending'})
    tx.set(receipt,{reason,createdAt})
    tx.set(doc(firestoreDb!,'users',viewerUid,'settings','momentReportRate'),{momentId,lastAt:createdAt})
    return 'created'
   })
   if(active.current)onReported(result==='duplicate'?'You have already reported this Moment.':'Report submitted privately.')
  }catch{if(active.current)setNotice('Could not confirm the report. This Moment may have expired or access may have changed. Wait 30 seconds after a new report, then check or retry. Your selected reason is kept.')}
  finally{pending.current=false;if(active.current)setBusy(false)}
 }
 return <section className="moment-viewer-sheet moment-report-sheet" role="group" aria-label={t("Report Moment")}>
  <form onSubmit={save}>
   <h3><Flag size={17}/> {t("Report Moment")}</h3>
   <p>{t("Your report is private. The person who posted this Moment is not notified. Only the reason and report identifiers are stored, not a copy of the photo, video, audio or caption. Reporting does not remove the Moment. New reports are limited to one every 30 seconds. You can find its receipt in Settings → Help.")}</p>
   <label>{t("Reason")}<select autoFocus aria-label={t("Moment report reason")} value={reason} onChange={e=>setReason(reasons.some(([id])=>id===e.target.value)?e.target.value as Reason:'')} required disabled={busy}><option value="">{t("Choose a reason")}</option>{reasons.map(([id,label])=><option key={id} value={id}>{t(label)}</option>)}</select></label>
   {notice&&<p role="alert">{systemNotice(notice)}</p>}
   <div className="moment-action-row"><button type="button" onClick={onClose}>{t("Cancel")}</button><button type="submit" disabled={!reason||busy}>{t(busy?'Submitting…':'Submit report')}</button></div>
  </form>
 </section>
}
