import {useInterfaceLanguage,type InterfaceLabel} from '../lib/interfaceLanguage'
import {useLayoutEffect,useRef,useState} from 'react'
import {Download,X} from 'lucide-react'
import {localDateInput} from '../lib/dateHistory'
import {exportDateBounds,type DateExportRequest} from '../lib/exportDateRange'
import {useModalKeyboardFocus} from '../lib/modalKeyboardFocus'

export default function DateExportDialog({onClose,onExport}:{onClose:()=>void;onExport:(request:DateExportRequest)=>Promise<boolean>}){
 const {language,t}=useInterfaceLanguage()
 const [from,setFrom]=useState(localDateInput()),[through,setThrough]=useState(localDateInput())
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState<InterfaceLabel|''>('')
 const active=useRef<AbortController|null>(null)
 useLayoutEffect(()=>()=>{active.current?.abort();active.current=null},[])
 const close=()=>{active.current?.abort();active.current=null;onClose()}
 const modal=useModalKeyboardFocus(true,'[data-date-export-close]',close)
 const valid=!!exportDateBounds({from,through})
 const submit=async()=>{
  if(active.current||!valid)return
  const operation=new AbortController();active.current=operation;setBusy(true);setNotice('')
  try{
   const ok=await onExport({range:{from,through},signal:operation.signal})
   if(active.current===operation&&!operation.signal.aborted){if(ok)onClose();else setNotice('No export was prepared. Check the dates, connection and chat access, then retry.')}
  }catch{if(active.current===operation&&!operation.signal.aborted)setNotice('Could not prepare the date export.')}
  finally{if(active.current===operation){active.current=null;setBusy(false)}}
 }
 return <div className="chat-action-overlay" onClick={e=>{if(e.target===e.currentTarget)close()}}><section ref={modal} tabIndex={-1} className="chat-action-sheet archive-sheet" role="dialog" aria-modal="true" lang={language} aria-label={t("Export chat by date")}>
  <div className="groups-heading"><h3><Download size={18}/> {t("Export by date")}</h3><button type="button" className="icon-button" data-date-export-close aria-label={t("Close date export")} onClick={close}><X size={18}/></button></div>
  <p className="accent-help">{t("Choose up to 31 days in your device’s time zone. Exports up to the newest 300 confirmed message rows within that period as a private local text file, not media. Longer results are marked partial. Keep the unencrypted file private.")}</p>
  <label>{t("From date")}<input type="date" min="1970-01-01" max="2100-12-31" value={from} disabled={busy} onChange={e=>setFrom(e.target.value)}/></label>
  <label>{t("Through date")}<input type="date" min="1970-01-01" max="2100-12-31" value={through} disabled={busy} onChange={e=>setThrough(e.target.value)}/></label>
  {!valid&&<small>{t("Choose valid dates in order, at most 31 days inclusive.")}</small>}
  <button type="button" className="primary-button" disabled={busy||!valid} onClick={()=>void submit()}>{t(busy?'Preparing text…':'Download text')}</button>
  <button type="button" className="secondary-button" onClick={close}>{t(busy?'Cancel':'Close')}</button>
  {notice&&<p role="status">{t(notice)}</p>}
 </section></div>
}
