import {useEffect,useRef,useState} from 'react'
import {checkAttachmentStorage,type AttachmentStorageStatus} from '../lib/attachmentStorageCheck'
import {useInterfaceLanguage} from '../lib/interfaceLanguage'
export default function AttachmentStorageCheck({uid,scope,id,message,ticket,allowed}:{uid:string;scope:'direct'|'group'|'notes';id:string;message?:string;ticket:string;allowed:boolean}){
 const {t,language}=useInterfaceLanguage()
 const [result,setResult]=useState<{status:AttachmentStorageStatus;checkedAt:number}|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(false)
 const current=useRef<AbortController|null>(null)
 const context=JSON.stringify([uid,scope,id,message,ticket,allowed])
 const latest=useRef(context);latest.current=context
 useEffect(()=>{setBusy(false);setResult(null);setError(false);return()=>{current.current?.abort();current.current=null}},[context])
 const cancel=()=>{current.current?.abort();current.current=null;setBusy(false)}
 const check=async()=>{
  if(!allowed||current.current)return
  const op=new AbortController();current.current=op;setBusy(true);setError(false);setResult(null)
  const active=()=>current.current===op&&!op.signal.aborted&&latest.current===context
  // A deliberately bounded read; no retry or automatic polling.
  const timer=setTimeout(()=>{if(active()){op.abort();current.current=null;setBusy(false);setError(true)}},15000)
  try{const value=await checkAttachmentStorage({uid,scope,id,message,ticket},op.signal);if(active())setResult({status:value,checkedAt:Date.now()})}
  catch{if(active())setError(true)}
  finally{clearTimeout(timer);if(current.current===op){current.current=null;setBusy(false)}}
 }
 if(!allowed)return null
 return <div className="attachment-storage-check" lang={language}>
  <button type="button" className="secondary-button" disabled={busy} onClick={()=>void check()}>{busy?t('Checking stored file…'):result?t('Check stored file again'):t('Check stored file')}</button>
  {busy&&<button type="button" className="text-button" onClick={cancel}>{t('Cancel check')}</button>}
  {result&&<p role="status" className="accent-help">{t(result.status==='matching'?'Stored file found; size matches.':result.status==='missing'?'Stored file not found.':'Stored file size differs from the message.')} {t('Metadata only; the file was not downloaded or tested for playback.')} {t('Checked at')} {new Date(result.checkedAt).toLocaleTimeString(language==='fr'?'fr':undefined)}.</p>}
  {error&&<p role="alert" className="accent-help">{t('Could not confirm stored file. Try again.')}</p>}
 </div>
}
