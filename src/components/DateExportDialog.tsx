import {useInterfaceLanguage,type InterfaceLabel} from '../lib/interfaceLanguage'
import {useLayoutEffect,useRef,useState} from 'react'
import {Download,X} from 'lucide-react'
import {localDateInput} from '../lib/dateHistory'
import {exportDateBounds,type DateExportRequest,type ExportPage,type ExportPageResult} from '../lib/exportDateRange'
import {useModalKeyboardFocus} from '../lib/modalKeyboardFocus'

export default function DateExportDialog({onClose,onExport}:{onClose:()=>void;onExport:(request:DateExportRequest)=>Promise<boolean>}){
 const {language,t}=useInterfaceLanguage()
 const [from,setFrom]=useState(localDateInput()),[through,setThrough]=useState(localDateInput()),[allDates,setAllDates]=useState(false)
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState<InterfaceLabel|''>('')
 const [page,setPage]=useState<ExportPage>({number:1}),[last,setLast]=useState<ExportPageResult|null>(null)
 const active=useRef<AbortController|null>(null)
 const scope=useRef<string|null>(null)
 useLayoutEffect(()=>()=>{active.current?.abort();active.current=null},[])
 const close=()=>{active.current?.abort();active.current=null;onClose()}
 const modal=useModalKeyboardFocus(true,'[data-date-export-close]',close)
 const bounds=exportDateBounds({from,through})
 const valid=allDates||!!bounds
 const scopeKey=allDates?'all':bounds?bounds.start.seconds+':'+bounds.end.seconds:'invalid'
 const submit=async()=>{
  if(active.current||!valid||last&&!last.next)return
  if(scope.current!==null&&scope.current!==scopeKey){setNotice('The date range changed. Close and start a new export.');return}
  const operation=new AbortController();active.current=operation;setBusy(true);setNotice('')
  let result:ExportPageResult|undefined
  try{
   const ok=await onExport({range:allDates?undefined:{from,through},signal:operation.signal,page,onPage:value=>{if(active.current===operation&&!operation.signal.aborted)result=value}})
   if(active.current===operation&&!operation.signal.aborted){
    if(ok&&result){scope.current=scopeKey;setLast(result);if(result.next)setPage({number:page.number+1,after:result.next})}
    else if(ok)onClose()
    else setNotice('No export was prepared. Check the dates, connection and chat access, then retry.')
   }
  }catch{if(active.current===operation&&!operation.signal.aborted)setNotice('Could not prepare the date export.')}
  finally{if(active.current===operation){active.current=null;setBusy(false)}}
 }
 return <div className="chat-action-overlay" onClick={e=>{if(e.target===e.currentTarget)close()}}><section ref={modal} tabIndex={-1} className="chat-action-sheet archive-sheet" role="dialog" aria-modal="true" lang={language} aria-label={t("Export chat by date")}>
  <div className="groups-heading"><h3><Download size={18}/> {t("Export by date")}</h3><button type="button" className="icon-button" data-date-export-close aria-label={t("Close date export")} onClick={close}><X size={18}/></button></div>
  <p className="accent-help">{t("Export all dates or select up to 31 days. Each text file scans up to 300 confirmed rows, newest parts first. Download earlier parts one at a time. Media is excluded. Keep the unencrypted files private.")}</p>
  <label className="history-all-dates"><input type="checkbox" checked={allDates} disabled={busy||!!last} onChange={e=>setAllDates(e.target.checked)}/> {t("All dates")}</label>
  {!allDates&&<><label>{t("From date")}<input type="date" min="1970-01-01" max="2100-12-31" value={from} disabled={busy||!!last} onChange={e=>setFrom(e.target.value)}/></label>
  <label>{t("Through date")}<input type="date" min="1970-01-01" max="2100-12-31" value={through} disabled={busy||!!last} onChange={e=>setThrough(e.target.value)}/></label></>}
  {!valid&&<small>{t("Choose valid dates in order, at most 31 days inclusive.")}</small>}
  {last&&<p role="status">{last.count? t("Prepared visible messages: ")+last.count:t("No visible messages in this part.")} {t(last.next?"Earlier rows are available.":"No earlier rows returned.")}</p>}
  {(!last||last.next)&&<button type="button" className="primary-button" disabled={busy||!valid} onClick={()=>void submit()}>{t(busy?'Preparing text…':last?'Download earlier part':'Download text')}{last&&!busy?' '+page.number:''}</button>}
  <button type="button" className="secondary-button" onClick={close}>{t(busy?'Cancel':'Close')}</button>
  {notice&&<p role="status">{t(notice)}</p>}
 </section></div>
}
