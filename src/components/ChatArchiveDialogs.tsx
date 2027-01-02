import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react'
import {LockKeyhole,X} from 'lucide-react'
import {archiveCryptoAvailable,archivePassphraseValid,decryptChatArchive,encryptChatArchive,downloadEncryptedChatArchive,MAX_ARCHIVE_BYTES} from '../lib/chatArchive'
import {useModalKeyboardFocus} from '../lib/modalKeyboardFocus'
import {exportDateBounds,type ExportDateRange} from '../lib/exportDateRange'
import {localDateInput} from '../lib/dateHistory'
import {searchArchiveText,MAX_ARCHIVE_SEARCH_QUERY,type ArchiveTextSearchResult} from '../lib/archiveTextSearch'
import {useInterfaceLanguage} from '../lib/interfaceLanguage'

export type ArchiveRequest={secret:string;signal:AbortSignal;range?:ExportDateRange}
export function EncryptedArchiveDialog({onClose,onExport,notes=false}:{onClose:()=>void;onExport:(request:ArchiveRequest)=>Promise<boolean>;notes?:boolean}){
 const [secret,setSecret]=useState(''),[confirm,setConfirm]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
 const [scope,setScope]=useState<'recent'|'dates'>('recent')
 const [from,setFrom]=useState(localDateInput()),[through,setThrough]=useState(localDateInput())
 const active=useRef<AbortController|null>(null)
 useLayoutEffect(()=>()=>{active.current?.abort();active.current=null},[])
 const close=()=>{active.current?.abort();active.current=null;onClose()}
 const modal=useModalKeyboardFocus(true,'[aria-label="Close encrypted archive"]',close)
 const available=archiveCryptoAvailable(),range=scope==='dates'?{from,through}:undefined
 const datesValid=!range||!!exportDateBounds(range),valid=archivePassphraseValid(secret)&&secret===confirm&&datesValid
 const submit=async()=>{
  if(active.current||!available||!valid)return
  const operation=new AbortController();active.current=operation;setBusy(true);setNotice('')
  const password=secret;setSecret('');setConfirm('')
  try{const ok=await onExport({secret:password,signal:operation.signal,...(range?{range}:{})});if(active.current===operation&&!operation.signal.aborted){if(ok)onClose();else setNotice('Could not prepare the archive. Verify your connection and access, then retry.')}}
  catch{if(active.current===operation&&!operation.signal.aborted)setNotice(notes?'No archive was downloaded. Check your selected dates, connection or changes to saved notes, then try again.':'Could not encrypt this archive. No plaintext file was downloaded.')}
  finally{if(active.current===operation){active.current=null;setBusy(false)}}
 }
 return <div className="chat-action-overlay" onClick={e=>{if(e.target===e.currentTarget)close()}}><section ref={modal} tabIndex={-1} className="chat-action-sheet archive-sheet" role="dialog" aria-modal="true" aria-label={notes?"Encrypted saved text archive":"Encrypted chat archive"}>
  <div className="groups-heading"><h3><LockKeyhole size={18}/> {notes?"Encrypted saved text archive":"Encrypted chat archive"}</h3><button type="button" className="icon-button" aria-label="Close encrypted archive" onClick={close}><X size={18}/></button></div>
  <p className="accent-help">{notes?'Save text notes and file captions from up to 300 confirmed Saved Messages records. File bytes, filenames, blank file entries and unsent drafts are excluded.':'Save up to 300 confirmed text rows using a separate passphrase. Media is not included.'} The file is encrypted on your device, never uploaded, and can be opened in Help. It cannot restore messages into a live chat.</p>
  <p className="accent-help">Use a unique, long passphrase (at least 16 characters). Do not use your Chater password. If you lose it, Chater cannot recover the file.</p>
  {!available?<p role="status">Secure local encryption is unavailable in this browser.</p>:<>
   <label>Archive scope<select value={scope} disabled={busy} onChange={e=>setScope(e.target.value==='dates'?'dates':'recent')}><option value="recent">Recent history</option><option value="dates">Choose dates</option></select></label>
   {scope==='dates'&&<>
    <p className="accent-help">Choose up to 31 days in your device’s time zone. Only the newest 300 confirmed records in the selected dates are considered; longer results are marked partial.</p>
    <label>From date<input type="date" min="1970-01-01" max="2100-12-31" value={from} disabled={busy} onChange={e=>setFrom(e.target.value)}/></label>
    <label>Through date<input type="date" min="1970-01-01" max="2100-12-31" value={through} disabled={busy} onChange={e=>setThrough(e.target.value)}/></label>
    {!datesValid&&<small>Choose valid dates in order, at most 31 days inclusive.</small>}
   </>}
   <label>Archive passphrase<input type="password" autoComplete="off" maxLength={256} disabled={busy} value={secret} onChange={e=>setSecret(e.target.value)}/></label>
   <label>Confirm archive passphrase<input type="password" autoComplete="off" maxLength={256} disabled={busy} value={confirm} onChange={e=>setConfirm(e.target.value)}/></label>
   {confirm&&secret!==confirm&&<small>Passphrases do not match.</small>}
   <button type="button" className="primary-button" disabled={busy||!valid} onClick={()=>void submit()}>{busy?'Preparing encrypted archive…':'Encrypt and download'}</button>
  </>}
  <button className="secondary-button" type="button" onClick={close}>{busy?'Cancel':'Close'}</button>
  {notice&&<p role="status">{notice}</p>}
 </section></div>
}
const archivePageVisible=()=>document.visibilityState!=='hidden'
export function ChatArchiveReader(){
 const {t}=useInterfaceLanguage()
 const [open,setOpen]=useState(false),[file,setFile]=useState<File|null>(null),[secret,setSecret]=useState(''),[text,setText]=useState(''),[busy,setBusy]=useState<'unlock'|'renew'|null>(null),[notice,setNotice]=useState('')
 const [query,setQuery]=useState(''),[result,setResult]=useState<ArchiveTextSearchResult|null>(null)
 const [renew,setRenew]=useState(false),[fresh,setFresh]=useState(''),[confirm,setConfirm]=useState('')
 const active=useRef<AbortController|null>(null)
 const clearPlain=useCallback(()=>{setText('');setQuery('');setResult(null);setRenew(false);setFresh('');setConfirm('')},[])
 const lock=useCallback(()=>{active.current?.abort();active.current=null;setBusy(null);setSecret('');clearPlain();setNotice('')},[clearPlain])
 const reset=()=>{lock();setFile(null)}
 useLayoutEffect(()=>()=>{active.current?.abort();active.current=null},[])
 useEffect(()=>{
  // Do not leave readable history, search results or a new passphrase on
  // screen after backgrounding. Retain only the selected encrypted file.
  const hidden=()=>{if(document.visibilityState==='hidden')lock()}
  document.addEventListener('visibilitychange',hidden)
  return ()=>document.removeEventListener('visibilitychange',hidden)
 },[lock])
 const unlock=async()=>{
  if(active.current||!file||!archivePassphraseValid(secret)||!archiveCryptoAvailable())return
  const operation=new AbortController();active.current=operation;setBusy('unlock');setNotice('');clearPlain()
  const password=secret;setSecret('')
  try{
   const bytes=new Uint8Array(await file.arrayBuffer())
   operation.signal.throwIfAborted()
   const result=await decryptChatArchive(bytes,password,operation.signal)
   if(active.current===operation&&!operation.signal.aborted&&archivePageVisible())setText(result)
  }catch{if(active.current===operation&&!operation.signal.aborted)setNotice(t('Could not open the archive. Check your passphrase and file.'))}
  finally{if(active.current===operation){active.current=null;setBusy(null)}}
 }
 const renewCopy=async()=>{
  if(active.current||!text||!renew||!archivePassphraseValid(fresh)||fresh!==confirm||!archivePageVisible())return
  const operation=new AbortController(),password=fresh,plain=text
  active.current=operation;setBusy('renew');setFresh('');setConfirm('');setNotice('')
  try{
   const bytes=await encryptChatArchive(plain,password,operation.signal)
   if(active.current===operation&&!operation.signal.aborted&&archivePageVisible()){
    downloadEncryptedChatArchive(bytes,'chater-renewed-history.chaterbackup')
    setRenew(false);setNotice(t('New encrypted copy prepared. The original archive and its old passphrase are unchanged.'))
   }
  }catch{if(active.current===operation&&!operation.signal.aborted)setNotice(t('Could not prepare a new encrypted copy. No plaintext file was downloaded.'))}
  finally{if(active.current===operation){active.current=null;setBusy(null)}}
 }
 return <section className="theme-settings archive-reader" aria-labelledby="chater-archive-reader">
  <div className="accent-settings-heading"><h3 id="chater-archive-reader">{t('Encrypted chat archives')}</h3><LockKeyhole size={18}/></div>
  <p className="accent-help">{t('Open a downloaded .chaterbackup file privately on this device. It is a read-only text copy of chats or Saved Messages, not an import into your chats.')}</p>
  {!open?<button type="button" className="secondary-button" onClick={()=>setOpen(true)}>{t('Open encrypted archive')}</button>:<>
   {!archiveCryptoAvailable()?<p role="status">{t('Secure local decryption is unavailable in this browser.')}</p>:<>
    <label>{t('Choose encrypted archive')}<input type="file" accept=".chaterbackup,application/octet-stream" disabled={!!busy} onChange={e=>{const selected=e.target.files?.[0];e.target.value='';lock();if(!selected)return;if(selected.size<=52||selected.size>MAX_ARCHIVE_BYTES){setFile(null);setNotice(t('Choose a valid Chater archive up to 5 MB.'));return}setFile(selected)}}/></label>
    {file&&<p className="accent-help">{t('Archive selected')} ({Math.ceil(file.size/1024)} KB).</p>}
    <label>{t('Archive passphrase')}<input type="password" autoComplete="off" maxLength={256} disabled={!!busy} value={secret} onChange={e=>setSecret(e.target.value)}/></label>
    <button type="button" className="primary-button" disabled={!!busy||!file||!archivePassphraseValid(secret)} onClick={()=>void unlock()}>{t(busy==='unlock'?'Unlocking…':'Unlock archive')}</button>
    {text&&<div className="archive-content"><strong>{t('Decrypted text (read only)')}</strong><pre tabIndex={0} aria-label={t('Archived messages')}>{text}</pre>
     <p className="accent-help">{t('Keep this screen private. Lock the archive when finished. It locks when this page is hidden.')}</p>
     <form className="archive-search" onSubmit={e=>{e.preventDefault();if(query.trim())setResult(searchArchiveText(text,query))}}>
      <label>{t('Search within archive')}<input type="search" value={query} maxLength={MAX_ARCHIVE_SEARCH_QUERY} autoComplete="off" onChange={e=>{setQuery(e.target.value);setResult(null)}}/></label>
      <button type="submit" className="secondary-button" disabled={!query.trim()}>{t('Find in archive')}</button>
      {result&&<div aria-live="polite"><p>{result.rows.length?result.rows.length+(result.more?'+':'')+' '+t(result.rows.length===1&&!result.more?'matching line':'matching lines'):t('No matching lines in this archive.')}</p>
       <ol className="archive-search-results">{result.rows.map(row=><li key={row.line}><small>{t('Line')} {row.line}</small><div>{row.excerpt}</div></li>)}</ol>
       {result.more&&<p className="accent-help">{t('Only the first 80 matching lines are shown. Narrow your search for more precise results.')}</p>}
      </div>}
     </form>
     {!renew?<button type="button" className="secondary-button" disabled={!!busy} onClick={()=>{setRenew(true);setNotice('')}}>{t('Make a new encrypted copy')}</button>:<div className="shared-storage-review" role="group" aria-label={t('Re-encrypt archive')}>
      <p className="accent-help">{t('Create a new encrypted file with a passphrase you choose. This does not change or protect the original archive. Keep or securely remove old copies yourself.')}</p>
      <label>{t('New archive passphrase')}<input type="password" autoComplete="off" maxLength={256} disabled={!!busy} value={fresh} onChange={e=>setFresh(e.target.value)}/></label>
      <label>{t('Confirm new archive passphrase')}<input type="password" autoComplete="off" maxLength={256} disabled={!!busy} value={confirm} onChange={e=>setConfirm(e.target.value)}/></label>
      <p className="accent-help">{t('Use a separate passphrase of at least 16 characters. Chater cannot recover it.')}</p>
      <div className="group-row-actions"><button type="button" className="secondary-button" disabled={!!busy} onClick={()=>{setRenew(false);setFresh('');setConfirm('')}}>{t('Cancel')}</button><button type="button" className="primary-button" disabled={!!busy||!archivePassphraseValid(fresh)||fresh!==confirm} onClick={()=>void renewCopy()}>{t(busy==='renew'?'Preparing encrypted archive…':'Encrypt new copy')}</button></div>
     </div>}
     <button type="button" className="secondary-button" onClick={lock}>{t('Lock archive')}</button>
    </div>}
    {notice&&<p role="status">{notice}</p>}
   </>}
   <button type="button" className="secondary-button" onClick={()=>{reset();setOpen(false)}}>{t(busy?'Cancel and close':'Close archive')}</button>
  </>}
 </section>
}
