import {useEffect,useState,type FormEvent} from 'react'
import {Megaphone,Plus,X} from 'lucide-react'
import {addDoc,collection,doc,limit,onSnapshot,orderBy,query,serverTimestamp,startAfter,updateDoc,type DocumentData,type QueryDocumentSnapshot} from 'firebase/firestore'
import {firestoreDb} from '../lib/firebase'
import {timestampToMillis} from '../lib/chat'

const PAGE_SIZE=20
type Announcement={id:string;title:string;body:string;createdBy:string;createdAt:number;archived:boolean;archivedBy?:string}
type Cursor=QueryDocumentSnapshot<DocumentData>
type Props={groupId:string;uid:string;memberIds:string[];adminIds:string[];memberName:(id:string)=>string;onClose:()=>void}

export default function GroupAnnouncements({groupId,uid,memberIds,adminIds,memberName,onClose}:Props){
 const db=firestoreDb
 const member=memberIds.includes(uid),admin=member&&adminIds.includes(uid)
 const [rows,setRows]=useState<Announcement[]>([])
 const [cursors,setCursors]=useState<Cursor[]>([])
 const [last,setLast]=useState<Cursor|null>(null)
 const [ready,setReady]=useState(false)
 const [loading,setLoading]=useState(true)
 const [notice,setNotice]=useState('')
 const [creating,setCreating]=useState(false)
 const [title,setTitle]=useState('')
 const [body,setBody]=useState('')
 const [busy,setBusy]=useState(false)
 const [confirm,setConfirm]=useState('')
 const cursor=cursors.at(-1)
 useEffect(()=>{
  let active=true
  setRows([]);setLast(null);setLoading(true);setReady(false);setConfirm('')
  if(!db||!member){setLoading(false);return}
  const base=collection(db,'groups',groupId,'announcements')
  const page=query(base,orderBy('createdAt','desc'),...(cursor?[startAfter(cursor)]:[]),limit(PAGE_SIZE))
  const unsubscribe=onSnapshot(page,{includeMetadataChanges:true},snapshot=>{
   if(!active)return
   setLoading(false)
   if(snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites){setReady(false);return}
   setRows(snapshot.docs.flatMap(item=>{
    const d=item.data(),createdAt=timestampToMillis(d.createdAt)
    return typeof d.title==='string'&&typeof d.body==='string'&&typeof d.createdBy==='string'&&createdAt>0&&typeof d.archived==='boolean'?[{id:item.id,title:d.title,body:d.body,createdBy:d.createdBy,createdAt,archived:d.archived,archivedBy:typeof d.archivedBy==='string'?d.archivedBy:undefined}]:[]
   }))
   setLast(snapshot.docs.length===PAGE_SIZE?snapshot.docs.at(-1)||null:null);setReady(true)
  },()=>{if(active){setRows([]);setReady(false);setLoading(false);setNotice('Could not load announcements. Check your connection or membership.')}})
  return()=>{active=false;unsubscribe()}
 },[db,groupId,uid,member,cursor])
 const save=async(event:FormEvent)=>{
  event.preventDefault();if(!db||!admin||!ready||busy||!title.trim()||!body.trim())return
  setBusy(true);setNotice('')
  try{
   await addDoc(collection(db,'groups',groupId,'announcements'),{title:title.trim(),body:body.trim(),createdBy:uid,createdAt:serverTimestamp(),archived:false})
   setTitle('');setBody('');setCreating(false);setCursors([]);setNotice('Announcement published.')
  }catch{setNotice('Could not publish. Check your connection and administrator permissions.')}
  finally{setBusy(false)}
 }
 const archive=async(row:Announcement)=>{
  if(!db||!admin||!ready||busy||row.archived)return
  setBusy(true);setNotice('')
  try{await updateDoc(doc(db,'groups',groupId,'announcements',row.id),{archived:true,archivedAt:serverTimestamp(),archivedBy:uid});setConfirm('');setNotice('Announcement archived. Members can still read it in the history.')}
  catch{setNotice('Could not archive. Check your connection and administrator permissions.')}
  finally{setBusy(false)}
 }
 return <section className="group-polls group-announcements" aria-label="Group announcements">
  <div className="groups-heading"><div><p className="eyebrow">IMPORTANT UPDATES</p><h2><Megaphone size={22}/>Group announcements</h2></div><button type="button" className="icon-button" aria-label="Close announcements" onClick={onClose}><X size={22}/></button></div>
  <p className="group-poll-help">Administrators publish important notices; only current group members can read them. Archived notices remain in the history.</p>
  {notice&&<p role="status" className="conversation-list-notice">{notice}</p>}
  {loading?<p>Loading announcements…</p>:!ready&&<p role="status">Waiting for a confirmed connection. Changes are disabled.</p>}
  {admin&&!creating&&<button type="button" className="primary-button" disabled={!ready||busy} onClick={()=>setCreating(true)}><Plus size={18}/>New announcement</button>}
  {admin&&creating&&<form className="group-editor" onSubmit={save}>
   <h3>New announcement</h3><label>Title<input aria-label="Announcement title" maxLength={100} required value={title} onChange={e=>setTitle(e.target.value)}/></label>
   <label>Message<textarea aria-label="Announcement message" maxLength={2000} required rows={5} value={body} onChange={e=>setBody(e.target.value)}/></label>
   <div className="group-row-actions"><button type="button" className="secondary-button" disabled={busy} onClick={()=>setCreating(false)}>Cancel</button><button type="submit" className="primary-button" disabled={!ready||busy||!title.trim()||!body.trim()}>Publish announcement</button></div>
  </form>}
  {ready&&rows.length===0&&!creating&&<div className="empty-state"><Megaphone size={36}/><h3>No announcements on this page</h3><p>Important updates will appear here.</p></div>}
  <div className="group-poll-list">{member&&rows.map(row=><article key={row.id} className="group-poll-card group-announcement-card"><div className="group-poll-title"><h3>{row.title}</h3><span>{row.archived?'Archived':'Announcement'}</span></div><small>By {memberName(row.createdBy)} · {new Date(row.createdAt).toLocaleString()}</small><p>{row.body}</p>{row.archived&&row.archivedBy&&<small>Archived by {memberName(row.archivedBy)}</small>}{admin&&!row.archived&&<button type="button" className="text-button" disabled={!ready||busy} onClick={()=>setConfirm(row.id)}>Archive announcement</button>}
  {admin&&!row.archived&&confirm===row.id&&<div className="group-editor"><strong>Archive this announcement? It stays readable in history.</strong><div className="group-row-actions"><button type="button" className="secondary-button" onClick={()=>setConfirm('')}>Cancel</button><button type="button" className="primary-button" disabled={!ready||busy} onClick={()=>void archive(row)}>Confirm archive</button></div></div>}</article>)}</div>
  <div className="group-row-actions">{cursors.length>0&&<button type="button" className="secondary-button" disabled={loading||busy} onClick={()=>setCursors(c=>c.slice(0,-1))}>Newer announcements</button>}{last&&<button type="button" className="secondary-button" disabled={!ready||busy} onClick={()=>setCursors(c=>[...c,last])}>Older announcements</button>}</div>
 </section>
}
