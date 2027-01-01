import {useLayoutEffect,useRef,useState} from 'react'
import {LockKeyhole,X} from 'lucide-react'
import {archiveCryptoAvailable,archivePassphraseValid,decryptChatArchive,MAX_ARCHIVE_BYTES} from '../lib/chatArchive'
import {useModalKeyboardFocus} from '../lib/modalKeyboardFocus'
import {exportDateBounds,type ExportDateRange} from '../lib/exportDateRange'
import {localDateInput} from '../lib/dateHistory'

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
export function ChatArchiveReader(){
 const [open,setOpen]=useState(false),[file,setFile]=useState<File|null>(null),[secret,setSecret]=useState(''),[text,setText]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
 const active=useRef<AbortController|null>(null)
 useLayoutEffect(()=>()=>{active.current?.abort();active.current=null},[])
 const reset=()=>{active.current?.abort();active.current=null;setBusy(false);setFile(null);setSecret('');setText('');setNotice('')}
 const unlock=async()=>{
  if(active.current||!file||!archivePassphraseValid(secret)||!archiveCryptoAvailable())return
  const operation=new AbortController();active.current=operation;setBusy(true);setNotice('');setText('')
  const password=secret;setSecret('')
  try{
   const bytes=new Uint8Array(await file.arrayBuffer())
   operation.signal.throwIfAborted()
   const result=await decryptChatArchive(bytes,password,operation.signal)
   if(active.current===operation&&!operation.signal.aborted)setText(result)
  }catch{if(active.current===operation&&!operation.signal.aborted)setNotice('Could not open the archive. Check your passphrase and file.')}
  finally{if(active.current===operation){active.current=null;setBusy(false)}}
 }
 return <section className="theme-settings archive-reader" aria-labelledby="chater-archive-reader">
  <div className="accent-settings-heading"><h3 id="chater-archive-reader">Encrypted chat archives</h3><LockKeyhole size={18}/></div>
  <p className="accent-help">Open a downloaded .chaterbackup file privately on this device. It is a read-only text copy of chats or Saved Messages, not an import into your chats.</p>
  {!open?<button type="button" className="secondary-button" onClick={()=>setOpen(true)}>Open encrypted archive</button>:<>
   {!archiveCryptoAvailable()?<p role="status">Secure local decryption is unavailable in this browser.</p>:<>
    <label>Choose encrypted archive<input type="file" accept=".chaterbackup,application/octet-stream" disabled={busy} onChange={e=>{const selected=e.target.files?.[0];e.target.value='';setText('');setSecret('');setNotice('');if(!selected)return;if(selected.size<=52||selected.size>MAX_ARCHIVE_BYTES){setFile(null);setNotice('Choose a valid Chater archive up to 5 MB.');return}setFile(selected)}}/></label>
    {file&&<p className="accent-help">Archive selected ({Math.ceil(file.size/1024)} KB).</p>}
    <label>Archive passphrase<input type="password" autoComplete="off" maxLength={256} disabled={busy} value={secret} onChange={e=>setSecret(e.target.value)}/></label>
    <button type="button" className="primary-button" disabled={busy||!file||!archivePassphraseValid(secret)} onClick={()=>void unlock()}>{busy?'Unlocking…':'Unlock archive'}</button>
    {text&&<div className="archive-content"><strong>Decrypted text (read only)</strong><pre tabIndex={0} aria-label="Archived messages">{text}</pre><p className="accent-help">Keep this screen private. Close the archive when finished.</p></div>}
    {notice&&<p role="status">{notice}</p>}
   </>}
   <button type="button" className="secondary-button" onClick={()=>{reset();setOpen(false)}}>{busy?'Cancel and close':'Close archive'}</button>
  </>}
 </section>
}
