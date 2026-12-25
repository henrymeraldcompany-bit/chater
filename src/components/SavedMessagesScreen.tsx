import { useEffect, useState, type FormEvent } from 'react'
import { ArrowLeft, Paperclip, ArrowUpRight, Trash2, X } from 'lucide-react'
import { collection, doc, deleteDoc, onSnapshot, orderBy, query, serverTimestamp, setDoc } from 'firebase/firestore'
import { firestoreDb } from '../lib/firebase'
import { normalizeChatMessage, type ChatAttachment } from '../lib/chat'
import { ATTACHMENT_LIMIT, ATTACHMENT_EXTENSIONS, supportedAttachmentName, deletePrivateNoteAttachment, fileSizeLabel, uploadPrivateAttachment } from '../lib/attachments'
import PrivateAttachment from './PrivateAttachment'
type Note={id:string;text:string;attachment?:ChatAttachment}
export default function SavedMessagesScreen({uid,onClose}:{uid:string;onClose:()=>void}){
 const [notes,setNotes]=useState<Note[]>([])
 const [text,setText]=useState('')
 const [file,setFile]=useState<File|null>(null)
 const [ready,setReady]=useState<ChatAttachment|null>(null)
 const [progress,setProgress]=useState<number|null>(null)
 const [notice,setNotice]=useState('')
 const [busy,setBusy]=useState(false)
 const [confirm,setConfirm]=useState<Note|null>(null)
 const [controller,setController]=useState<AbortController|null>(null)
 useEffect(()=>{
  if(!firestoreDb)return
  return onSnapshot(query(collection(firestoreDb,'users',uid,'notes'),orderBy('createdAt','asc')),snapshot=>setNotes(snapshot.docs.map(item=>({id:item.id,...item.data()} as Note))),()=>setNotice('Could not load saved messages.'))
 },[uid])
 useEffect(()=>()=>controller?.abort(),[controller])
 useEffect(()=>{const back=(event:Event)=>{event.preventDefault();onClose()};window.addEventListener('chater:android-back',back);return()=>window.removeEventListener('chater:android-back',back)},[onClose])
 const submit=async(event:FormEvent)=>{
  event.preventDefault();if(!firestoreDb||busy||(!text.trim()&&!file&&!ready))return
  const db=firestoreDb;setBusy(true);setNotice('')
  try{
   let attachment=ready
   if(file&&!attachment){const abort=new AbortController();setController(abort);setProgress(0)
    try{attachment=await uploadPrivateAttachment(file,uid,'notes',uid,'',abort.signal,setProgress);setReady(attachment)}
    finally{setController(null);setProgress(null)}
   }
   const ref=attachment?doc(db,'users',uid,'notes',attachment.ticketId):doc(collection(db,'users',uid,'notes'))
   await setDoc(ref,{text:normalizeChatMessage(text),createdAt:serverTimestamp(),...(attachment?{attachment}:{})})
   setText('');setFile(null);setReady(null)
  }catch(error){setNotice(error instanceof Error?error.message:'Could not save this note.')}
  finally{setBusy(false)}
 }
 const remove=async()=>{
  if(!firestoreDb||!confirm||busy)return
  setBusy(true);setNotice('')
  try{
   if(confirm.attachment)await deletePrivateNoteAttachment(confirm.id)
   await deleteDoc(doc(firestoreDb,'users',uid,'notes',confirm.id));setConfirm(null)
  }catch(error){setNotice(error instanceof Error?error.message:'Could not remove this note.')}
  finally{setBusy(false)}
 }
 return <section className="public-profile-screen conversation-entry-screen live-conversation-screen" role="dialog" aria-modal="true" aria-label="Saved messages">
  <header className="conversation-entry-toolbar public-profile-toolbar"><button className="icon-button" type="button" aria-label="Back to chats" onClick={onClose}><ArrowLeft size={20}/></button><div><strong>Saved messages</strong><span>Only you can see these notes and files</span></div></header>
  <div className="conversation-thread" role="log" aria-label="Saved notes">{!notes.length&&<div className="conversation-start-note"><strong>Your private space</strong><p>Save notes, links and files here for yourself.</p></div>}{notes.map(note=><article key={note.id} className="chat-message chat-message-sent">{note.attachment&&<PrivateAttachment attachment={note.attachment} scope="notes" id={note.id}/>}<p>{note.text}</p><button type="button" className="text-button" onClick={()=>setConfirm(note)} aria-label="Delete saved message"><Trash2 size={16}/></button></article>)}</div>
  {notice&&<p role="status" className="conversation-message-notice">{notice}</p>}
  {confirm&&<div className="conversation-block-confirm" role="group" aria-label="Confirm saved message deletion"><strong>Delete this saved message?</strong><div className="conversation-block-actions"><button className="secondary-button" onClick={()=>setConfirm(null)}>Cancel</button><button className="primary-button" disabled={busy} onClick={()=>void remove()}>Delete</button></div></div>}
  {(file||ready)&&<div className="chat-composer-context"><span>{ready?.name||file?.name}<small>{progress!==null?'Uploading '+progress+'%':fileSizeLabel(ready?.size||file?.size||0)}</small></span><button type="button" aria-label={progress!==null?'Cancel upload':'Remove attachment'} onClick={()=>{if(controller)controller.abort();else{setFile(null);setReady(null)}}}><X size={18}/></button></div>}
  <form className="conversation-entry-composer live-conversation-composer" onSubmit={submit}><label className="chat-attach-button" aria-label="Attach file to saved messages"><Paperclip size={21}/><input type="file" accept={ATTACHMENT_EXTENSIONS.map(ext=>"."+ext).join(",")} aria-label="Choose saved attachment" hidden disabled={busy} onChange={e=>{const selected=e.target.files?.[0];e.target.value='';if(!selected)return;if(!supportedAttachmentName(selected.name)){setNotice('This file format is not supported.');return}if(selected.size===0||selected.size>ATTACHMENT_LIMIT){setNotice('Choose a file up to 10 MB.');return}setFile(selected);setReady(null);setNotice('')}}/></label><textarea aria-label="Saved message" rows={1} maxLength={4000} value={text} onChange={e=>setText(e.target.value)} placeholder="Write a note…"/><button type="submit" disabled={busy||(!text.trim()&&!file&&!ready)} aria-label="Save message"><ArrowUpRight size={20}/></button></form>
 </section>
}
