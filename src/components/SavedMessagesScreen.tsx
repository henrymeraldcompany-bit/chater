import ChatAttachmentGallery from './ChatAttachmentGallery'
import {galleryItems,type GallerySelection} from '../lib/attachmentGallery'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowLeft, Paperclip, ArrowUpRight, Trash2 } from 'lucide-react'
import { collection, doc, deleteDoc, onSnapshot, orderBy, query, serverTimestamp, setDoc } from 'firebase/firestore'
import { firestoreDb } from '../lib/firebase'
import { normalizeChatMessage, type ChatAttachment } from '../lib/chat'
import { ATTACHMENT_EXTENSIONS, deletePrivateNoteAttachment, uploadPrivateAttachment } from '../lib/attachments'
import {assertNotCancelled,MAX_QUEUED_ATTACHMENTS,prepareAttachmentSelection,sendAttachmentQueue,UPLOAD_SPACING_MS,waitForUploadSlot,type QueuedAttachment} from '../lib/attachmentQueue'
import {useAttachmentPhotoPreparation} from '../lib/useAttachmentPhotoPreparation'
import {commitSavedAttachment} from '../lib/savedAttachment'
import AttachmentQueuePanel from './AttachmentQueuePanel'
import PrivateAttachment from './PrivateAttachment'
type Note={id:string;text:string;attachment?:ChatAttachment}
export default function SavedMessagesScreen({uid,onClose}:{uid:string;onClose:()=>void}){
 const [notes,setNotes]=useState<Note[]>([])
 const [text,setText]=useState('')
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
 const busy=saving||deleting
 const photo=useAttachmentPhotoPreparation(queue,setQueue,!busy&&!confirm)
 useEffect(()=>{
  if(!firestoreDb)return
  return onSnapshot(query(collection(firestoreDb,'users',uid,'notes'),orderBy('createdAt','asc')),snapshot=>setNotes(snapshot.docs.map(item=>({...item.data(),id:item.id} as Note))),()=>setNotice('Could not load saved messages.'))
 },[uid])
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;controller.current?.abort()}},[])
 useEffect(()=>{
  const back=(event:Event)=>{
   // The active file viewer consumes Back in capture; never also close its parent.
   if(event.defaultPrevented)return
   event.preventDefault()
   if(gallery){setGallery(null);return}
   if(confirm&&!deletingRef.current){setConfirm(null);return}
   onClose()
  }
  window.addEventListener('chater:android-back',back)
  return()=>window.removeEventListener('chater:android-back',back)
 },[onClose,confirm,gallery])
 const submit=async(event:FormEvent)=>{
  event.preventDefault()
  if(!firestoreDb||savingRef.current||deletingRef.current||confirm||photo.isPreparing()||(!text.trim()&&!queue.length))return
  const db=firestoreDb,caption=normalizeChatMessage(text),items=queue
  const abort=new AbortController()
  controller.current=abort;savingRef.current=true;setSaving(true);setNotice('')
  let count=0
  try{
   if(items.length){
    await sendAttachmentQueue(items,abort.signal,{
     upload:async file=>{
      const wait=Math.max(0,nextUploadAt.current-performance.now())
      if(wait>0){if(mounted.current)setStage('Waiting for upload slot…');await waitForUploadSlot(wait,abort.signal)}
      assertNotCancelled(abort.signal)
      if(mounted.current){setStage('Uploading');setProgress(0)}
      try{return await uploadPrivateAttachment(file,uid,'notes',uid,'',abort.signal,value=>{if(mounted.current)setProgress(value)})}
      finally{nextUploadAt.current=performance.now()+UPLOAD_SPACING_MS;if(mounted.current)setProgress(null)}
     },
     ready:(entry,attachment)=>{if(mounted.current)setQueue(old=>old.map(item=>item.id===entry.id?{...item,attachment}:item))},
     commit:async(attachment,first)=>{if(mounted.current)setStage('Confirming saved file…');await commitSavedAttachment(db,uid,attachment,first?caption:'',abort.signal)},
     sent:(entry,first)=>{
      count++
      if(!mounted.current)return
      setQueue(old=>old.filter(item=>item.id!==entry.id))
      if(first)setText('')
     }
    })
   }else{
    assertNotCancelled(abort.signal)
    await setDoc(doc(collection(db,'users',uid,'notes')),{text:caption,createdAt:serverTimestamp()})
    if(mounted.current)setText('')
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
  <header className="conversation-entry-toolbar public-profile-toolbar"><button className="icon-button" type="button" aria-label="Back to chats" onClick={()=>{if(gallery)setGallery(null);else if(confirm&&!deletingRef.current)setConfirm(null);else onClose()}}><ArrowLeft size={20}/></button><div><strong>Saved messages</strong><span>Only you can see these notes and files</span></div></header>
  <div className="conversation-thread" role="log" aria-label="Saved notes">{!notes.length&&<div className="conversation-start-note"><strong>Your private space</strong><p>Save notes, links and files here for yourself.</p></div>}{notes.map(note=><article key={note.id} className="chat-message chat-message-sent">{note.attachment&&<PrivateAttachment attachment={note.attachment} scope="notes" id={note.id} onOpenGallery={blob=>setGallery({id:note.id,blob})}/>}<p>{note.text}</p><button type="button" className="text-button" disabled={busy} onClick={()=>setConfirm(note)} aria-label="Delete saved message"><Trash2 size={16}/></button></article>)}</div>
  {notice&&<p role="status" className="conversation-message-notice">{notice}</p>}
  {confirm&&<div className="conversation-block-confirm" role="group" aria-label="Confirm saved message deletion"><strong>Delete this saved message?</strong><div className="conversation-block-actions"><button className="secondary-button" disabled={deleting} onClick={()=>setConfirm(null)}>Cancel</button><button className="primary-button" disabled={busy} onClick={()=>void remove()}>Delete</button></div></div>}
  {gallery&&<ChatAttachmentGallery key={gallery.id} items={galleryItems(notes)} selection={gallery} scope="notes" id={uid} onClose={()=>setGallery(null)}/>}
  <AttachmentQueuePanel mode="save" photo={photo} items={queue} busy={saving} progress={progress} stage={stage} onStop={()=>controller.current?.abort()} onRemove={(entry,index)=>{
   if(busy||confirm||photo.isPreparing())return
   if(index===0&&entry.attachment){setText('');setNotice('Removed from queue. Any file already saved remains in Saved messages.')}
   setQueue(old=>old.filter(item=>item.id!==entry.id))
  }}/>
  <form className="conversation-entry-composer live-conversation-composer" onSubmit={submit}>
   <input ref={input} type="file" multiple accept={ATTACHMENT_EXTENSIONS.map(ext=>"."+ext).join(",")} aria-label="Choose saved attachment" hidden disabled={busy||!!confirm||!!photo.busyId||queue.length>=MAX_QUEUED_ATTACHMENTS} onChange={e=>{
    const files=Array.from(e.target.files||[]);e.currentTarget.value=''
    if(!files.length||savingRef.current||deletingRef.current||confirm||photo.isPreparing())return
    try{
     const selected=prepareAttachmentSelection(files)
     if(queue.length+selected.length>MAX_QUEUED_ATTACHMENTS)throw Error('Choose up to 5 files at a time. Remove a file first.')
     setQueue(old=>[...old,...selected]);setNotice('')
    }catch(error){setNotice(error instanceof Error?error.message:'Could not select files.')}
   }}/>
   <button type="button" className="chat-attach-button" aria-label="Attach file to saved messages" disabled={busy||!!confirm||!!photo.busyId||queue.length>=MAX_QUEUED_ATTACHMENTS} onClick={()=>input.current?.click()}><Paperclip size={21}/></button>
   <textarea aria-label="Saved message" rows={1} maxLength={4000} value={text} disabled={busy||!!confirm||!!queue[0]?.attachment} onChange={e=>setText(e.target.value)} placeholder="Write a note…"/>
   <button type="submit" disabled={busy||!!confirm||!!photo.busyId||(!text.trim()&&!queue.length)} aria-label="Save message"><ArrowUpRight size={20}/></button>
  </form>
 </section>
}
