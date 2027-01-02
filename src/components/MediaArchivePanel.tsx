import {useEffect,useLayoutEffect,useRef,useState} from 'react'
import {LockKeyhole} from 'lucide-react'
import {archiveCryptoAvailable,archivePassphraseValid} from '../lib/chatArchive'
import {downloadArchivedFile,downloadMediaArchive,decryptMediaArchive,MAX_MEDIA_ARCHIVE_BYTES,MAX_MEDIA_ARCHIVE_FILES,MAX_MEDIA_ARCHIVE_PAYLOAD,validMediaArchiveMeta,wipeArchivedFiles,type ArchivedFile} from '../lib/mediaArchive'
import {prepareMediaArchive,sameArchiveTarget,type MediaArchiveContext,type MediaArchiveTarget} from '../lib/mediaArchiveExport'
import {fileSizeLabel} from '../lib/attachments'
import {downloadMediaRecoveryZip,recoveryZipName} from '../lib/mediaRecoveryZip'
import {useInterfaceLanguage} from '../lib/interfaceLanguage'

export function MediaArchivePanel({context,allowed,targets}:{context:MediaArchiveContext;allowed:boolean;targets:MediaArchiveTarget[]}){
 const [open,setOpen]=useState(false),[selected,setSelected]=useState<MediaArchiveTarget[]>([]),[secret,setSecret]=useState(''),[confirm,setConfirm]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
 const [progress,setProgress]=useState(0)
 const [search,setSearch]=useState('')
 const current=useRef({allowed,targets,context});current.current={allowed,targets,context}
 const op=useRef<AbortController|null>(null)
 const available=archiveCryptoAvailable()
 const visible=(list:MediaArchiveTarget[])=>list.every(a=>current.current.targets.some(b=>sameArchiveTarget(a,b)))
 const valid=selected.length>0&&visible(selected)&&archivePassphraseValid(secret)&&secret===confirm
 const total=selected.reduce((n,t)=>n+t.attachment.size,0)
 const stop=()=>{op.current?.abort();op.current=null;setBusy(false);setProgress(0);setSelected([]);setSecret('');setConfirm('');setSearch('');setOpen(false)}
 useLayoutEffect(()=>()=>{op.current?.abort();op.current=null},[])
 useEffect(()=>{if(!allowed){if(open||selected.length||op.current){stop();setNotice('')}}else if(!visible(selected)){stop();setNotice('Selection changed. Choose current visible files again.')}},[allowed,targets,selected,open])
 const toggle=(target:MediaArchiveTarget)=>{
  if(busy||!allowed)return
  setNotice('')
  if(selected.some(x=>sameArchiveTarget(x,target))){setSelected(old=>old.filter(x=>!sameArchiveTarget(x,target)));return}
  if(selected.length>=MAX_MEDIA_ARCHIVE_FILES||total+target.attachment.size>MAX_MEDIA_ARCHIVE_PAYLOAD){setNotice('Choose up to five files, 20 MB total.');return}
  setSelected(old=>[...old,target])
 }
 const submit=async()=>{
  if(!allowed||busy||op.current||!valid||!available)return
  const job=new AbortController(),password=secret,list=selected.slice(),identity=context
  op.current=job;setBusy(true);setProgress(0);setNotice('');setSecret('');setConfirm('')
  const active=()=>op.current===job&&!job.signal.aborted&&current.current.allowed&&current.current.context.uid===identity.uid&&current.current.context.id===identity.id&&current.current.context.scope===identity.scope&&current.current.context.peer===identity.peer&&visible(list)
  try{
   const sealed=await prepareMediaArchive(identity,list,password,job.signal,active,(done)=>{if(active())setProgress(done)})
   if(active()){downloadMediaArchive(sealed);setSelected([]);setSearch('');setOpen(false);setNotice('Encrypted media archive prepared. Open it in Help with your passphrase.')}
  }catch{if(active())setNotice('Could not verify, download or encrypt every selected file. No archive was downloaded.')}
  finally{if(op.current===job){op.current=null;setBusy(false)}}
 }
 const eligible=targets.filter(t=>validMediaArchiveMeta(t.attachment))
 const matching=context.scope==='notes'?eligible.filter(t=>t.attachment.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())):eligible
 return <section className="shared-storage-review media-archive-panel" aria-label="Encrypted media backup">
  {!open?<button type="button" className="secondary-button" disabled={!allowed||!available||!eligible.length} onClick={()=>{setOpen(true);setNotice('')}}><LockKeyhole size={16}/> {context.scope==='notes'?'Back up saved files':'Back up selected files'}</button>:<>
   <p className="accent-help">Select up to five loaded files, 20 MB total. Chater downloads only your selections after checking your access, then encrypts them on this device. No automatic upload or live-chat restore.</p>
   <div className="group-row-actions"><small>{selected.length} selected · {fileSizeLabel(total)}</small><button type="button" className="text-button" onClick={stop}>{busy?'Cancel backup':'Close backup'}</button></div>
   {context.scope==='notes'&&<label>Find saved files<input type="search" value={search} maxLength={160} disabled={busy} onChange={e=>setSearch(e.target.value)} placeholder="Search filenames"/></label>}
   <div className="media-archive-files" role="group" aria-label="Files to back up">{matching.slice(0,100).map(t=><label key={t.id} className="media-archive-option"><input type="checkbox" checked={selected.some(x=>sameArchiveTarget(x,t))} disabled={busy} onChange={()=>toggle(t)}/><span>{t.attachment.name} · {fileSizeLabel(t.attachment.size)}</span></label>)}</div>
   {matching.length>100&&<p className="accent-help">{context.scope==='notes'?'Only the first 100 matching saved files are offered here; search filenames to narrow the list.':'Only the first 100 loaded files are offered here; use search or the file-type filter to narrow the list.'}</p>}{context.scope==='notes'&&!matching.length&&<p className="accent-help">No saved files match this search.</p>}
   <label>Media archive passphrase<input type="password" autoComplete="off" maxLength={256} disabled={busy} value={secret} onChange={e=>setSecret(e.target.value)}/></label>
   <label>Confirm media archive passphrase<input type="password" autoComplete="off" maxLength={256} disabled={busy} value={confirm} onChange={e=>setConfirm(e.target.value)}/></label>
   <p className="accent-help">Use a separate passphrase of at least 16 characters. Chater cannot recover it.</p>
   <button type="button" className="primary-button" disabled={!valid||busy} onClick={()=>void submit()}>{busy?'Preparing files '+progress+'/'+selected.length+'…':'Encrypt selected files'}</button>
  </>}
  {notice&&<p role="status" className="accent-help">{notice}</p>}
 </section>
}
export function MediaArchiveReader(){
 const {t}=useInterfaceLanguage()
 const [confirmZip,setConfirmZip]=useState(false)
 const [open,setOpen]=useState(false),[file,setFile]=useState<File|null>(null),[secret,setSecret]=useState(''),[files,setFiles]=useState<ArchivedFile[]>([]),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
 const op=useRef<AbortController|null>(null),decoded=useRef<ArchivedFile[]>([])
 useLayoutEffect(()=>()=>{op.current?.abort();op.current=null;wipeArchivedFiles(decoded.current);decoded.current=[]},[])
 const clear=()=>{wipeArchivedFiles(decoded.current);decoded.current=[];setFiles([]);setConfirmZip(false)}
 const close=()=>{op.current?.abort();op.current=null;clear();setFile(null);setSecret('');setBusy(false);setNotice('');setOpen(false)}
 const unlock=async()=>{
  if(!file||op.current||!archivePassphraseValid(secret))return
  const job=new AbortController(),selected=file,password=secret
  op.current=job;clear();setBusy(true);setSecret('');setNotice('')
  try{
   const result=await decryptMediaArchive(new Uint8Array(await selected.arrayBuffer()),password,job.signal)
   if(op.current===job&&!job.signal.aborted){decoded.current=result;setFiles(result)}else wipeArchivedFiles(result)
  }catch{if(op.current===job&&!job.signal.aborted)setNotice('Could not open the media archive. Check the file and passphrase.')}
  finally{if(op.current===job){op.current=null;setBusy(false)}}
 }
 const recoverAll=()=>{
  if(!confirmZip||busy||!files.length||decoded.current!==files)return
  setConfirmZip(false);setNotice('')
  try{downloadMediaRecoveryZip(decoded.current);setNotice(t('ZIP download requested. Keep the recovered files private.'))}
  catch{setNotice(t('Could not prepare the ZIP. You can still download individual files.'))}
 }
 return <section className="theme-settings archive-reader" aria-label="Encrypted media archives"><div className="accent-settings-heading"><h3>Encrypted media archives</h3><LockKeyhole size={18}/></div>
  <p className="accent-help">Recover files from a .chatermedia archive locally. Nothing is uploaded or restored into a chat.</p>
  {!open?<button type="button" className="secondary-button" disabled={!archiveCryptoAvailable()} onClick={()=>setOpen(true)}>Open encrypted media archive</button>:<>
   <label>Choose encrypted media archive<input type="file" accept=".chatermedia,application/octet-stream" disabled={busy} onChange={e=>{const f=e.target.files?.[0];e.target.value='';clear();setSecret('');setNotice('');if(!f)return;if(f.size<=56||f.size>MAX_MEDIA_ARCHIVE_BYTES){setFile(null);setNotice('Choose a valid bounded Chater media archive.')}else setFile(f)}}/></label>
   {file&&<p className="accent-help">Archive selected · {fileSizeLabel(file.size)}</p>}
   <label>Media archive passphrase<input type="password" autoComplete="off" maxLength={256} disabled={busy} value={secret} onChange={e=>setSecret(e.target.value)}/></label>
   <button type="button" className="primary-button" disabled={busy||!file||!archivePassphraseValid(secret)} onClick={()=>void unlock()}>{busy?'Unlocking…':'Unlock media archive'}</button>
   {files.length>0&&<div><p className="accent-help">Decrypted files are private until you download them. Downloads are unencrypted. Only open files you trust.</p>{files.map((f,i)=><div key={i} className="group-row-actions"><span>{f.name} · {fileSizeLabel(f.bytes.length)}</span><button type="button" className="secondary-button" onClick={()=>downloadArchivedFile(f)}>Download file {i+1}</button></div>)}
    {files.length>1&&(!confirmZip?<button type="button" className="secondary-button" onClick={()=>{setConfirmZip(true);setNotice('')}}>{t('Recover all files as ZIP')}</button>:<div className="shared-storage-review" role="group" aria-label={t('Confirm ZIP recovery')}>
     <p className="accent-help">{t('The ZIP is not encrypted. It contains the original file bytes and numbered filenames. Keep it private and only open files you trust.')}</p>
     <ul className="accent-help">{files.map((f,i)=><li key={i}>{recoveryZipName(f.name,i)}</li>)}</ul>
     <div className="group-row-actions"><button type="button" className="secondary-button" onClick={()=>setConfirmZip(false)}>{t('Cancel')}</button><button type="button" className="primary-button" onClick={recoverAll}>{t('Download unencrypted ZIP')}</button></div>
    </div>)}
   </div>}
   {notice&&<p role="status">{notice}</p>}
   <button type="button" className="secondary-button" onClick={close}>{busy?'Cancel and close':'Close media archive'}</button>
  </>}
 </section>
}
