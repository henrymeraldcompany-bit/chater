import {useEffect,useRef,useState} from 'react'
import {HardDrive} from 'lucide-react'
import {checkDeviceStorage,mayRequestStorageProtection,requestStorageProtection,type DeviceStorageCheck as Result,type ShellStatus,type StorageMode} from '../lib/deviceStorage'
import {storageBytes} from '../lib/accountStorageUsage'
import {useInterfaceLanguage,type InterfaceLabel} from '../lib/interfaceLanguage'
const shellLabels:Record<ShellStatus,InterfaceLabel>={matched:'Current app shell and entry files found in the cache.',missing:'One or more required cached app files could not be found.', 'not-controlled':'This page is not yet controlled by Chater’s offline worker.', 'different-version':'The cached app shell does not match this loaded version.',unavailable:'Offline app files could not be checked in this browser.'}
const modeLabels:Record<StorageMode,InterfaceLabel>={persistent:'Browser storage protection confirmed.', 'best-effort':'Browser may remove stored data when space is needed.',unavailable:'Browser storage protection could not be confirmed.'}
export default function DeviceStorageCheck(){
 const {t,language}=useInterfaceLanguage()
 const [result,setResult]=useState<Result|null>(null),[busy,setBusy]=useState<'check'|'protect'|null>(null),[notice,setNotice]=useState('')
 const job=useRef<object|null>(null)
 useEffect(()=>()=>{job.current=null},[])
 const check=async()=>{
  if(job.current)return
  const operation={};job.current=operation;setBusy('check');setNotice('');setResult(null)
  try{const value=await checkDeviceStorage();if(job.current===operation)setResult(value)}
  catch{if(job.current===operation)setNotice(t('Could not check device storage. Try again.'))}
  finally{if(job.current===operation){job.current=null;setBusy(null)}}
 }
 const protect=async()=>{
  if(job.current||result?.mode!=='best-effort'||!mayRequestStorageProtection())return
  const operation={};job.current=operation;setBusy('protect');setNotice('')
  try{
   const mode=await requestStorageProtection(navigator.storage)
   if(job.current!==operation)return
   setResult(old=>old?{...old,mode}:old)
   setNotice(mode==='persistent'?t('Storage protection is now confirmed by your browser.'):mode==='best-effort'?t('Storage protection was not granted. Nothing was deleted.'):t('Storage protection could not be confirmed. Nothing was deleted.'))
  }finally{if(job.current===operation){job.current=null;setBusy(null)}}
 }
 return <section className="theme-settings" lang={language} aria-label={t('Device storage and offline app')}>
  <div className="accent-settings-heading"><h3>{t('Device storage and offline app')}</h3><HardDrive size={18} aria-hidden="true"/></div>
  <p className="accent-help">{t('Check this browser’s stored app files and approximate storage. Other apps on the same website origin may share this estimate. It is not your phone’s free space or your cloud account storage.')}</p>
  <button type="button" className="secondary-button" disabled={!!busy} onClick={()=>void check()}>{busy==='check'?t('Checking device storage…'):result?t('Check device again'):t('Check device storage')}</button>
  {result&&<section role="status" aria-label={t('Device storage results')}>
   <p><strong>{t('Approximate browser storage')}: </strong>{result.estimate?storageBytes(result.estimate.usage)+' / '+storageBytes(result.estimate.quota):t('Estimate unavailable')}</p>
   <p><strong>{t('Offline app shell')}: </strong>{t(shellLabels[result.shell])}</p>
   <p className="accent-help">{t('This checks only the cached app shell and entry files, not offline login, messages or calls. Live services still need internet. Do not clear website data to fix a cache issue.')}</p>
   <p>{t(modeLabels[result.mode])}</p>
   {result.mode==='best-effort'&&mayRequestStorageProtection()&&<><p className="accent-help">{t('You can ask the browser to protect storage for this entire website origin from automatic eviction. It may affect other apps sharing this origin. This is not a backup and you can still clear website data yourself.')}</p><button type="button" className="secondary-button" disabled={!!busy} onClick={()=>void protect()}>{busy==='protect'?t('Requesting storage protection…'):t('Request storage protection')}</button></>}
   <p className="accent-help">{t('Checked at')} {new Date(result.checkedAt).toLocaleTimeString()}</p>
  </section>}
  {notice&&<p className="accent-help" role="status">{notice}</p>}
 </section>
}
