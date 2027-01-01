import {useEffect,useRef,useState} from 'react'
import type {Firestore} from 'firebase/firestore'
import {ShieldCheck} from 'lucide-react'
import {checkMediaReferences,MEDIA_REFERENCE_KINDS,type MediaReferenceAudit as Audit,type MomentAuditScope} from '../lib/mediaReferenceAudit'
import {useInterfaceLanguage} from '../lib/interfaceLanguage'

const rows=['profile','wallpaper','chats','moments'] as const
const rowLabels={profile:'Profile photo',wallpaper:'General wallpaper',chats:'Chat wallpapers',moments:'Your Moment records'} as const
const kindLabels={current:'Current R2 reference',mapped:'Historical reference mapped to R2',publicMoment:'Public historical Moment reference',review:'Needs review'} as const

export default function MediaReferenceAudit({db,uid,online}:{db:Firestore;uid:string;online:boolean}){
 const {language,t}=useInterfaceLanguage()
 const [momentScope,setMomentScope]=useState<MomentAuditScope>('active')
 const [result,setResult]=useState<{uid:string;data:Audit}|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(false)
 const operation=useRef<{cancelled:boolean}|null>(null),owner=useRef(uid);owner.current=uid
 useEffect(()=>{setResult(null);setBusy(false);setError(false);return()=>{if(operation.current)operation.current.cancelled=true;operation.current=null}},[uid,db,online])
 const cancel=()=>{if(operation.current)operation.current.cancelled=true;operation.current=null;setBusy(false);setResult(null)}
 const run=async()=>{
  if(!online||!uid||operation.current)return
  const token={cancelled:false};operation.current=token;setResult(null);setBusy(true);setError(false)
  const active=()=>operation.current===token&&!token.cancelled&&owner.current===uid
  try{const data=await checkMediaReferences(db,uid,active,momentScope);if(active())setResult({uid,data})}
  catch{if(active())setError(true)}
  finally{if(operation.current===token){operation.current=null;setBusy(false)}}
 }
 const data=online&&result?.uid===uid?result.data:null
 return <section className="theme-settings" aria-label={t('Media reference check')} lang={language}>
  <div className="accent-settings-heading"><h3>{t('Media reference check')}</h3><ShieldCheck size={18} aria-hidden="true"/></div>
  <p className="accent-help">{t('Check your saved photo, wallpaper and Moment references for old or unexpected storage paths. No files are opened, transferred or changed.')}</p>
  <label className="theme-select-label"><span>{t('Moment records to check')}</span><select className="theme-select" value={momentScope} disabled={busy} onChange={e=>{setResult(null);setError(false);setMomentScope(e.target.value==='historical'?'historical':'active')}}><option value="active">{t('Active Moments only')}</option><option value="historical">{t('Historical sample (includes expired)')}</option></select></label>
  <button type="button" className="secondary-button" disabled={busy||!uid||!online} onClick={()=>void run()}>{busy?t('Checking media references…'):data?t('Check references again'):t('Check media references')}</button>
  {busy&&<button type="button" className="text-button" onClick={cancel}>{t('Cancel check')}</button>}
  {error&&<p role="alert" className="accent-help">{t('Could not confirm media references. Try again.')}</p>}
  {data&&<section role="status" aria-label={t('Media reference results')}>
   {rows.map(key=><div key={key}><strong>{t(key==='moments'?(data.momentScope==='active'?'Active Moments at check start':'Historical Moment sample'):rowLabels[key])}</strong><p className="accent-help">{data[key].scanned} {t('records checked')}{data[key].partial?' · '+t('More records exist'):''}</p><ul className="service-diagnostics-list">{MEDIA_REFERENCE_KINDS.map(kind=><li key={kind}><span>{t(kindLabels[kind])}</span><strong>{data[key].counts[kind]}</strong></li>)}</ul></div>)}
   <p className="accent-help">{t('A mapped reference is not proof the file still exists. Public historical Moments are not private. Results cover one saved profile, general wallpaper, up to 50 chat wallpapers and 50 of your Moments. Chat attachments, other members, local-only settings and actual stored bytes are not checked.')}</p>
   {data.momentScope==='active'&&data.momentCutoff!==null&&<p className="accent-help">{t('Active as of')} {new Date(data.momentCutoff).toLocaleString(language==='fr'?'fr':undefined)}</p>}
   {data.momentScope==='historical'&&<p className="accent-help">{t('Historical sample includes expired records in document ID order. It is not a complete history or a count of active Moments.')}</p>}
   <small>{t('Checked at')} {new Date(data.checkedAt).toLocaleString(language==='fr'?'fr':undefined)}</small>
  </section>}
 </section>
}
