import {EncryptedArchiveDialog,type ArchiveRequest} from './ChatArchiveDialogs'
import {prepareSavedTextArchive} from '../lib/savedTextArchive'
import {downloadEncryptedChatArchive} from '../lib/chatArchive'
import {MediaArchivePanel} from './MediaArchivePanel'
import {useOnlineStatus} from '../lib/networkStatus'
import type {MediaArchiveTarget} from '../lib/mediaArchiveExport'
import ChatAttachmentGallery from './ChatAttachmentGallery'
import {galleryItems,type GallerySelection} from '../lib/attachmentGallery'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowLeft, Paperclip, ArrowUpRight, Trash2 } from 'lucide-react'
import { collection, doc, deleteDoc, onSnapshot, orderBy, query } from 'firebase/firestore'
import { firestoreDb } from '../lib/firebase'
import { normalizeChatMessage, type ChatAttachment } from '../lib/chat'
import { ATTACHMENT_EXTENSIONS, deletePrivateNoteAttachment, uploadPrivateAttachment } from '../lib/attachments'
import {assertNotCancelled,MAX_QUEUED_ATTACHMENTS,prepareAttachmentSelection,sendAttachmentQueue,UPLOAD_SPACING_MS,waitForUploadSlot,type QueuedAttachment} from '../lib/attachmentQueue'
import {useAttachmentPhotoPreparation} from '../lib/useAttachmentPhotoPreparation'
import {commitSavedAttachment} from '../lib/savedAttachment'
import {readSavedNoteRecovery,storeSavedNoteRecovery,clearSavedNoteRecovery,clearSavedNoteDraft,createSavedTextNote,checkSavedNote,type SavedNoteRecovery} from '../lib/savedNoteRecovery'
import AttachmentQueuePanel from './AttachmentQueuePanel'
import PrivateAttachment from './PrivateAttachment'
type Note={id:string;text:string;attachment?:ChatAttachment}
export default function SavedMessagesScreen(props:{uid:string;onClose:()=>void}){return <SavedNotes key={props.uid} {...props}/>}
function SavedNotes({uid,onClose}:{uid:string;onClose:()=>void}){
 const [notes,setNotes]=useState<Note[]>([])
 const [backupTargets,setBackupTargets]=useState<MediaArchiveTarget[]>([])
 const [notesConfirmed,setNotesConfirmed]=useState(false)
 const [textArchiveOpen,setTextArchiveOpen]=useState(false)
 const online=useOnlineStatus()
 const [initial]=useState(()=>readSavedNoteRecovery(uid))
 const [text,setText]=useState(initial?.text||'')
 const [needsAttachment,setNeedsAttachment]=useState(initial?.kind==='draft'&&initial.attachmentRequired===true)
 const [recovery,setRecovery]=useState<Extract<SavedNoteRecovery,{kind:'pending'}>|null>(initial?.kind==='pending'?initial:null)
 const [recoveryNotice,setRecoveryNotice]=useState('')
 const [recoveryMissing,setRecoveryMissing]=useState(false)
 const attemptedAttachment=useRef<Extract<SavedNoteRecovery,{kind:'pending'}>|null>(null)
 const [checking,setChecking]=useState(false)
 const checkBusy=useRef(false)
 const [storageWarning,setStorageWarning]=useState(false)
 const [gallery,setGallery]=useState<GallerySelection|null>(null)
 const [queue,setQueue]=useState<QueuedAttachment[]>([])
 const [progress,setProgress]=useState<number|null>(null)
 const [stage,setStage]=useState('')
 const [notice,setNotice]=useState('')
 const [saving,setSaving]=useState(false)
 const [deleting,setDeleting]=useState(false)
 const [confirm,setConfirm]=useState<Note|null>(null)
 const controller=useRef<AbortController|null>(null)
 const mounted=useRef(true)
 const savingRef=useRef(false)
 const deletingRef=useRef(false)
 const nextUploadAt=useRef(0)
 const input=useRef<HTMLInputElement|null>(null)
 const busy=saving||deleting||checking
 const textArchiveAllowed=online&&notesConfirmed&&!busy&&!confirm&&!recovery&&!gallery
 const archiveAllowedRef=useRef(textArchiveAllowed);archiveAllowedRef.current=textArchiveAllowed
 useEffect(()=>{if(!textArchiveAllowed)setTextArchiveOpen(false)},[textArchiveAllowed])
 const exportSavedText=async({secret,signal,range}:ArchiveRequest)=>{
  if(!firestoreDb||!archiveAllowedRef.current||!mounted.current)return false
  const active=()=>mounted.current&&archiveAllowedRef.current&&!signal.aborted
  const sealed=await prepareSavedTextArchive(firestoreDb,uid,secret,signal,active,range)
  if(!active())return false
  downloadEncryptedChatArchive(sealed,'chater-saved-text.chaterbackup')
  setNotice('Encrypted saved text archive prepared. Open it in Help with your passphrase.')
  return true
 }
 const photo=useAttachmentPhotoPreparation(queue,setQueue,!busy&&!confirm&&!recovery)
 const persistDraft=(value:string,requiresFile:boolean)=>{
  if(recovery)return
  setStorageWarning(value.trim()?!storeSavedNoteRecovery(uid,{kind:'draft',text:value,at:Date.now(),...(requiresFile?{attachmentRequired:true}:{})}):false)
  if(!value.trim())clearSavedNoteDraft(uid)
 }
 const updateDraft=(value:string)=>{setText(value);persistDraft(value,queue.length>0||needsAttachment);if(!value.trim())setNeedsAttachment(false)}
 const useTextOnly=()=>{setNeedsAttachment(false);persistDraft(text,false);setNotice('Caption is now an unsent text note. Review it before saving.')}
 const verifyRecovery=async()=>{
  if(!firestoreDb||!recovery||checkBusy.current||savingRef.current||deletingRef.current)return
  const pending=recovery
  checkBusy.current=true;setChecking(true);setRecoveryNotice('');setRecoveryMissing(false)
  try{
   const result=await checkSavedNote(firestoreDb,uid,pending)
   if(!mounted.current)return
   if(result==='confirmed'){clearSavedNoteRecovery(uid,pending.id);setRecovery(null);setText('');setStorageWarning(false);setNotice('This saved note is confirmed. Nothing was sent again.')}
   else {setRecoveryMissing(result==='missing');setRecoveryNotice(result==='missing'?'No matching saved note exists on the server now. It may have been removed. Nothing was recreated. Review your notes before starting a new save.':'This note identity does not match the original content. Nothing was changed.')}
  }catch{if(mounted.current)setRecoveryNotice('Could not confirm the saved note. Reconnect and check again. No new note was created.')}
  finally{checkBusy.current=false;if(mounted.current)setChecking(false)}
 }
 const discardRecovery=(restore=false)=>{
  if(!recovery||checkBusy.current)return
  const pending=recovery;clearSavedNoteRecovery(uid,pending.id);setRecovery(null);setRecoveryNotice('');setRecoveryMissing(false);setText(restore?pending.text:'');setNeedsAttachment(restore&&!!pending.attachment&&!!pending.text.trim());if(restore&&pending.text.trim())setStorageWarning(!storeSavedNoteRecovery(uid,{kind:'draft',text:pending.text,at:Date.now(),...(pending.attachment?{attachmentRequired:true}:{})}));setNotice(restore?'Text restored to an unsent draft. Review it before saving a new note.':'Recovery dismissed. Any existing saved note is unchanged.')
 }
 useEffect(()=>{
  if(!firestoreDb)return
  return onSnapshot(query(collection(firestoreDb,'users',uid,'notes'),orderBy('createdAt','asc')),{includeMetadataChanges:true},snapshot=>{
   const rows=snapshot.docs.map(item=>({...item.data(),id:item.id} as Note))
   setNotes(rows)
   const confirmed=snapshot.metadata?.fromCache===false&&snapshot.metadata?.hasPendingWrites===false
   setNotesConfirmed(confirmed)
   setBackupTargets(confirmed?snapshot.docs.slice().reverse().flatMap(item=>{
    const note=item.data(),a=note.attachment as ChatAttachment|undefined
    if(item.metadata?.fromCache!==false||item.metadata?.hasPendingWrites!==false||!a||a.ticketId!==item.id)return []
    return [{id:item.id,senderId:uid,attachment:{ticketId:a.ticketId,name:a.name,mime:a.mime,size:a.size}}]
   }):[])
  },()=>{setNotesConfirmed(false);setBackupTargets([]);setNotice('Could not load saved messages.')})
 },[uid])
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;controller.current?.abort()}},[])
 useEffect(()=>{
  const back=(event:Event)=>{
   // The active file viewer consumes Back in capture; never also close its parent.
   if(event.defaultPrevented)return
   event.preventDefault()
   if(textArchiveOpen){setTextArchiveOpen(false);return}
   if(gallery){setGallery(null);return}
   if(confirm&&!deletingRef.current){setConfirm(null);return}
   onClose()
  }
  window.addEventListener('chater:android-back',back)
  return()=>window.removeEventListener('chater:android-back',back)
 },[onClose,confirm,gallery,textArchiveOpen])
 const submit=async(event:FormEvent)=>{
  event.preventDefault()
  if(!firestoreDb||savingRef.current||deletingRef.current||confirm||recovery||checkBusy.current||photo.isPreparing()||needsAttachment||(!text.trim()&&!queue.length))return
  const db=firestoreDb,caption=normalizeChatMessage(text),items=queue
  const abort=new AbortController()
  controller.current=abort;savingRef.current=true;setSaving(true);setNotice('')
  let count=0
  try{
   if(items.length){
    await sendAttachmentQueue(items,abort.signal,{
     upload:async (file,resumeTicket)=>{
      const wait=Math.max(0,nextUploadAt.current-performance.now())
      if(wait>0){if(mounted.current)setStage('Waiting for upload slot…');await waitForUploadSlot(wait,abort.signal)}
      assertNotCancelled(abort.signal)
      if(mounted.current){setStage('Uploading');setProgress(0)}
      try{return await uploadPrivateAttachment(file,uid,'notes',uid,'',abort.signal,value=>{if(mounted.current)setProgress(value)},{remember:true,resumeTicket})}
      finally{nextUploadAt.current=performance.now()+UPLOAD_SPACING_MS;if(mounted.current)setProgress(null)}
     },
     ready:(entry,attachment)=>{if(mounted.current)setQueue(old=>old.map(item=>item.id===entry.id?{...item,attachment}:item))},
     commit:async(attachment,first)=>{
      const pending={kind:'pending' as const,id:attachment.ticketId,text:first?caption:'',attachment,at:Date.now()}
      if(mounted.current)setStage('Confirming saved file…')
      const prior=attemptedAttachment.current
      if(prior){
       if(prior.id!==pending.id||prior.text!==pending.text)throw Error('The interrupted saved file must be checked or removed first.')
       const result=await checkSavedNote(db,uid,prior)
       if(result!=='confirmed')throw Error(result==='missing'?'The original saved file was not found. It may have been removed. Remove it from the queue and select it again if you want to save a new copy.':'The existing saved file could not be verified.')
      }else{
       if(!storeSavedNoteRecovery(uid,pending)){
        if(mounted.current)setStorageWarning(true)
        throw Error('Could not retain the file recovery record. No note was saved. Retry while this queue is open.')
       }
       attemptedAttachment.current=pending
       await commitSavedAttachment(db,uid,attachment,pending.text,abort.signal)
      }
      clearSavedNoteRecovery(uid,pending.id);attemptedAttachment.current=null;if(mounted.current)setStorageWarning(false)
     },
     sent:(entry,first)=>{
      count++
      if(!mounted.current)return
      setQueue(old=>old.filter(item=>item.id!==entry.id))
      if(first){setText('');setNeedsAttachment(false)}
     }
    })
   }else{
    assertNotCancelled(abort.signal)
    const id=doc(collection(db,'users',uid,'notes')).id
    const pending={kind:'pending' as const,id,text:caption,at:Date.now()}
    if(!storeSavedNoteRecovery(uid,pending)&&mounted.current)setStorageWarning(true)
    try{
     await createSavedTextNote(db,uid,pending,abort.signal)
     clearSavedNoteRecovery(uid,id)
     if(mounted.current){setText('');setStorageWarning(false)}
    }catch(error){
     if(mounted.current){setRecovery(pending);setRecoveryNotice('The save was interrupted. Check the original note before trying again.')}
     throw error
    }
   }
  }catch(error){
   if(!mounted.current)return
   const message=abort.signal.aborted?'Stopped saving. Tap Save to retry remaining files.':error instanceof Error?error.message:'Could not save this note.'
   setNotice((count?count+' file'+(count===1?'':'s')+' saved. ':'')+message)
  }finally{
   if(controller.current===abort)controller.current=null
   savingRef.current=false
   if(mounted.current){setSaving(false);setStage('');setProgress(null)}
  }
 }
 const remove=async()=>{
  if(!firestoreDb||!confirm||savingRef.current||deletingRef.current)return
  deletingRef.current=true;setDeleting(true);setNotice('')
  try{
   if(confirm.attachment)await deletePrivateNoteAttachment(confirm.id)
   await deleteDoc(doc(firestoreDb,'users',uid,'notes',confirm.id))
   if(mounted.current)setConfirm(null)
  }catch(error){if(mounted.current)setNotice(error instanceof Error?error.message:'Could not remove this note.')}
  finally{deletingRef.current=false;if(mounted.current)setDeleting(false)}
 }
 return <section className="public-profile-screen conversation-entry-screen live-conversation-screen" role="dialog" aria-modal="true" aria-label="Saved messages">
  <header className="conversation-entry-toolbar public-profile-toolbar"><button className="icon-button" type="button" aria-label="Back to chats" onClick={()=>{if(textArchiveOpen)setTextArchiveOpen(false);else if(gallery)setGallery(null);else if(confirm&&!deletingRef.current)setConfirm(null);else onClose()}}><ArrowLeft size={20}/></button><div><strong>Saved messages</strong><span>Only you can see these notes and files</span></div></header>
  <div className="conversation-thread" role="log" aria-label="Saved notes">{firestoreDb&&<section className="shared-storage-review"><button type="button" className="secondary-button" disabled={!textArchiveAllowed||!notes.some(note=>typeof note.text==="string"&&note.text.trim())} onClick={()=>setTextArchiveOpen(true)}>Back up saved text</button></section>}{firestoreDb&&<MediaArchivePanel context={{db:firestoreDb,uid,id:uid,scope:'notes'}} allowed={online&&notesConfirmed&&!busy&&!confirm&&!recovery&&!gallery} targets={backupTargets}/>} {!notes.length&&<div className="conversation-start-note"><strong>Your private space</strong><p>Save notes, links and files here for yourself.</p></div>}{notes.map(note=><article key={note.id} className="chat-message chat-message-sent">{note.attachment&&<PrivateAttachment attachment={note.attachment} scope="notes" id={note.id} onOpenGallery={blob=>setGallery({id:note.id,blob})}/>}<p>{note.text}</p><button type="button" className="text-button" disabled={busy||!!recovery} onClick={()=>setConfirm(note)} aria-label="Delete saved message"><Trash2 size={16}/></button></article>)}</div>
  {textArchiveOpen&&textArchiveAllowed&&<EncryptedArchiveDialog notes onClose={()=>setTextArchiveOpen(false)} onExport={exportSavedText}/>}
  {recovery&&<section className="conversation-block-confirm" aria-label="Interrupted saved note">
   <strong>Check an interrupted save</strong>
   <p className="accent-help">{recovery.attachment?'An uploaded file may already have been saved. The original file is not retained after reload.':'Your exact note may already have been saved.'} Check its server record without creating a duplicate or restoring a deleted note.</p>
   {recovery.attachment&&<p>{recovery.attachment.name}</p>}
   {recoveryNotice&&<p role="status">{recoveryNotice}</p>}
   <div className="conversation-block-actions"><button type="button" className="secondary-button" disabled={busy} onClick={()=>discardRecovery()}>Dismiss recovery</button>{recoveryMissing&&recovery.text.trim()&&<button type="button" className="secondary-button" disabled={busy} onClick={()=>discardRecovery(true)}>Restore text as draft</button>}<button type="button" className="primary-button" disabled={busy} onClick={()=>void verifyRecovery()}>{checking?'Checking…':'Check saved note'}</button></div>
  </section>}
  {needsAttachment&&!recovery&&<section className="conversation-block-confirm" aria-label="Recovered attachment caption">
   <strong>Unsent attachment caption</strong><p className="accent-help">The caption was kept, but this tab cannot retain the original file. Choose the file again or explicitly keep the caption as a text note.</p>
   <button type="button" className="secondary-button" disabled={busy} onClick={useTextOnly}>Keep as text note</button>
  </section>}
  {storageWarning&&<p role="status" className="conversation-message-notice">This tab could not retain recovery information. Keep it open until the save is confirmed.</p>}
  {notice&&<p role="status" className="conversation-message-notice">{notice}</p>}
  {confirm&&<div className="conversation-block-confirm" role="group" aria-label="Confirm saved message deletion"><strong>Delete this saved message?</strong><div className="conversation-block-actions"><button className="secondary-button" disabled={deleting} onClick={()=>setConfirm(null)}>Cancel</button><button className="primary-button" disabled={busy} onClick={()=>void remove()}>Delete</button></div></div>}
  {gallery&&<ChatAttachmentGallery key={gallery.id} items={galleryItems(notes)} selection={gallery} scope="notes" id={uid} onClose={()=>setGallery(null)}/>}
  <AttachmentQueuePanel resumeContext={{uid:uid,scope:'notes',targetUid:uid,conversationId:''}} onResumeChoice={(entry,ticket)=>setQueue(old=>old.map(item=>item.id===entry.id?{...item,resumeTicket:ticket}:{...item,resumeTicket:undefined}))} mode="save" photo={photo} items={queue} busy={saving} progress={progress} stage={stage} onStop={()=>controller.current?.abort()} onRemove={(entry,index)=>{
   if(busy||confirm||photo.isPreparing())return
   if(index===0&&entry.attachment){clearSavedNoteRecovery(uid,entry.attachment.ticketId);clearSavedNoteDraft(uid);attemptedAttachment.current=null;setText('');setNeedsAttachment(false);setNotice('Removed from queue. Any file already saved remains in Saved messages.')}
   if(queue.length===1&&!entry.attachment){setNeedsAttachment(!!text.trim());persistDraft(text,true)}
   setQueue(old=>old.filter(item=>item.id!==entry.id))
  }}/>
  <form className="conversation-entry-composer live-conversation-composer" onSubmit={submit}>
   <input ref={input} type="file" multiple accept={ATTACHMENT_EXTENSIONS.map(ext=>"."+ext).join(",")} aria-label="Choose saved attachment" hidden disabled={busy||!!confirm||!!recovery||!!photo.busyId||queue.length>=MAX_QUEUED_ATTACHMENTS} onChange={e=>{
    const files=Array.from(e.target.files||[]);e.currentTarget.value=''
    if(!files.length||savingRef.current||deletingRef.current||confirm||recovery||checkBusy.current||photo.isPreparing())return
    try{
     const selected=prepareAttachmentSelection(files)
     if(queue.length+selected.length>MAX_QUEUED_ATTACHMENTS)throw Error('Choose up to 5 files at a time. Remove a file first.')
     setQueue(old=>[...old,...selected]);setNeedsAttachment(false);persistDraft(text,true);setNotice('')
    }catch(error){setNotice(error instanceof Error?error.message:'Could not select files.')}
   }}/>
   <button type="button" className="chat-attach-button" aria-label="Attach file to saved messages" disabled={busy||!!confirm||!!recovery||!!photo.busyId||queue.length>=MAX_QUEUED_ATTACHMENTS} onClick={()=>input.current?.click()}><Paperclip size={21}/></button>
   <textarea aria-label="Saved message" rows={1} maxLength={4000} value={text} disabled={busy||!!confirm||!!recovery||!!queue[0]?.attachment} onChange={e=>updateDraft(e.target.value)} placeholder="Write a note…"/>
   <button type="submit" disabled={busy||!!confirm||!!recovery||!!photo.busyId||needsAttachment||(!text.trim()&&!queue.length)} aria-label="Save message"><ArrowUpRight size={20}/></button>
  </form>
 </section>
}
