import {useEffect,useRef,useState} from 'react'
import {ListPlus,Pencil,Trash2,X} from 'lucide-react'
import type {Firestore} from 'firebase/firestore'
import {CHAT_LIST_LIMIT,CHAT_LIST_NAME_LIMIT,CHAT_LIST_PEER_LIMIT,CHAT_LIST_SLOTS,removeChatList,saveChatList,validChatListDraft,type ChatList} from '../lib/chatLists'

export type ListGroup={id:string;name:string}
export type ListPeer={uid:string;name:string;username:string;archived:boolean}
type Props={db:Firestore;uid:string;lists:ChatList[];ready:boolean;notice:string;selected:string|null;onSelect:(id:string|null)=>void;peers:ListPeer[];groups?:ListGroup[];groupsReady?:boolean;onRetry:()=>void;managerOpen?:boolean;onManagerOpenChange?:(open:boolean)=>void;hideStrip?:boolean}
export default function ChatListsPanel({db,uid,lists,ready,notice,selected,onSelect,peers,groups=[],groupsReady=false,onRetry,managerOpen,onManagerOpenChange,hideStrip=false}:Props){
 const [localManaging,setLocalManaging]=useState(false)
 const managing=managerOpen??localManaging
 const setManaging=onManagerOpenChange??setLocalManaging
 const managingRef=useRef(managing);managingRef.current=managing
 const [editing,setEditing]=useState<ChatList|null|undefined>(undefined)
 const [name,setName]=useState('')
 const [members,setMembers]=useState<string[]>([])
 const [groupIds,setGroupIds]=useState<string[]>([])
 const [search,setSearch]=useState('')
 const [confirmDelete,setConfirmDelete]=useState<string|null>(null)
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState('')
 const generation=useRef(0)
 const mounted=useRef(false)
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;generation.current++}},[uid])
 useEffect(()=>{if(!managing){generation.current++;setEditing(undefined);setConfirmDelete(null);setError('');setBusy(false)}},[managing])
 const active=(stamp:number)=>mounted.current&&managingRef.current&&generation.current===stamp
 const begin=(list:ChatList|null)=>{setEditing(list);setName(list?.name??'');setMembers(list?.peerUids??[]);setGroupIds(list?.groupIds??[]);setSearch('');setError('');setConfirmDelete(null)}
 const close=()=>{generation.current++;setEditing(undefined);setManaging(false);setConfirmDelete(null);setError('');setBusy(false)}
 const filtered=peers.filter(p=>(p.name+' '+p.username).toLowerCase().includes(search.trim().toLowerCase()))
 const available=new Set(peers.map(p=>p.uid))
 const availableGroups=new Set(groupsReady?groups.map(g=>g.id):[])
 const unavailableGroups=groupsReady?groupIds.filter(id=>!availableGroups.has(id)).length:0
 const filteredGroups=groupsReady?groups.filter(g=>g.name.toLowerCase().includes(search.trim().toLowerCase())):[]
 const unavailable=members.filter(id=>!available.has(id)).length
 const selectedCount=members.length+groupIds.length
 const toggleGroup=(id:string)=>{if(groupsReady&&availableGroups.has(id))setGroupIds(current=>current.includes(id)?current.filter(x=>x!==id):members.length+current.length<CHAT_LIST_PEER_LIMIT?[...current,id]:current)}
 const toggle=(id:string)=>setMembers(current=>current.includes(id)?current.filter(x=>x!==id):current.length+groupIds.length<CHAT_LIST_PEER_LIMIT?[...current,id]:current)
 const save=async()=>{
  if(!ready||busy||editing===undefined||!validChatListDraft({name,peerUids:members,groupIds},uid))return
  const slot=editing?.id??CHAT_LIST_SLOTS.find(id=>!lists.some(list=>list.id===id))
  if(slot===undefined)return
  if(lists.some(list=>list.id!==editing?.id&&list.name.toLocaleLowerCase()===name.trim().toLocaleLowerCase())){setError('Choose a different list name.');return}
  const stamp=++generation.current
  setBusy(true);setError('')
  try{
   await saveChatList(db,uid,slot,editing,{name,peerUids:members,groupIds},()=>active(stamp))
   if(active(stamp)){setEditing(undefined);setSearch('')}
  }catch(e){if(active(stamp))setError(e instanceof Error&&e.message.startsWith('List changed')?e.message:'List not saved. Check your connection and try again.')}
  finally{if(active(stamp))setBusy(false)}
 }
 const remove=async(list:ChatList)=>{
  if(!ready||busy)return
  const stamp=++generation.current
  setBusy(true);setError('')
  try{await removeChatList(db,uid,list,()=>active(stamp));if(active(stamp)){if(selected===list.key)onSelect(null);setConfirmDelete(null)}}
  catch(e){if(active(stamp))setError(e instanceof Error&&e.message.startsWith('List changed')?e.message:'List not deleted. Try again.')}
  finally{if(active(stamp))setBusy(false)}
 }
 return <div className="chat-lists">
  {!hideStrip&&<div className="chat-list-strip" role="group" aria-label="My chat lists">
   {ready&&lists.map(list=><button type="button" key={list.key} className={selected===list.key?'filter-chip selected':'filter-chip'} aria-pressed={selected===list.key} onClick={()=>onSelect(selected===list.key?null:list.key)}>{list.name}</button>)}
   <button type="button" className="filter-chip chat-list-manage" aria-expanded={managing} disabled={busy} onClick={()=>managing?close():setManaging(true)}><ListPlus size={16}/> My lists</button>
  </div>}
  {selected&&!ready&&<p role="status" className="conversation-list-notice">{notice||'Syncing this list…'}</p>}
  {managing&&<section className="chat-list-manager" aria-label="Manage chat lists">
   <header><h2>My private lists</h2><button type="button" className="icon-button" aria-label="Close chat list manager" disabled={busy} onClick={close}><X size={19}/></button></header>
   <p>Organize up to {CHAT_LIST_LIMIT} lists of personal chats, saved contacts, and groups. Lists sync across your devices. Archived chats stay in Archived; no one else sees your lists.</p>
   {!ready&&<p role="status">{notice||'Syncing your lists…'} <button type="button" className="text-button" disabled={busy} onClick={onRetry}>Retry</button></p>}
   {error&&<p role="alert">{error}</p>}
   {ready&&editing===undefined&&<>
    {lists.map(list=><div className="chat-list-entry" key={list.key}><strong>{list.name}</strong><small>{list.peerUids.length+(list.groupIds?.length??0)} selected</small><button type="button" className="icon-button" aria-label={'Edit '+list.name} disabled={busy} onClick={()=>begin(list)}><Pencil size={17}/></button><button type="button" className="icon-button" aria-label={'Delete '+list.name} disabled={busy} onClick={()=>setConfirmDelete(list.id)}><Trash2 size={17}/></button>
     {confirmDelete===list.id&&<div className="chat-list-confirm">Delete this list? Chats and messages stay unchanged. <button type="button" className="secondary-button" disabled={busy} onClick={()=>setConfirmDelete(null)}>Cancel</button><button type="button" className="secondary-button" disabled={busy} onClick={()=>void remove(list)}>Delete list</button></div>}</div>)}
    <button type="button" className="secondary-button" disabled={busy||lists.length>=CHAT_LIST_LIMIT} onClick={()=>begin(null)}><ListPlus size={17}/> New list</button>
    {lists.length>=CHAT_LIST_LIMIT&&<small>List limit reached.</small>}
   </>}
   {ready&&editing!==undefined&&<form onSubmit={e=>{e.preventDefault();void save()}}>
    <label className="chat-list-field">List name<input value={name} maxLength={CHAT_LIST_NAME_LIMIT} onChange={e=>setName(e.target.value)} disabled={busy} required/></label>
    <label className="chat-list-field">Find chats, contacts or groups<input type="search" value={search} onChange={e=>setSearch(e.target.value)} disabled={busy}/></label>
    <small>{selectedCount} of {CHAT_LIST_PEER_LIMIT} selected</small>
    {unavailable>0&&<p>{unavailable} unavailable selections retained. <button type="button" className="text-button" disabled={busy} onClick={()=>setMembers(current=>current.filter(id=>available.has(id)))}>Remove unavailable</button></p>}
    <div className="chat-list-picker">{filtered.length?filtered.map(peer=><label key={peer.uid}><input type="checkbox" checked={members.includes(peer.uid)} disabled={busy||!members.includes(peer.uid)&&selectedCount>=CHAT_LIST_PEER_LIMIT} onChange={()=>toggle(peer.uid)}/><span>{peer.name}{peer.username&&<small>@{peer.username}</small>}{peer.archived&&<small>Archived</small>}</span></label>):<p>No matching chats or contacts.</p>}</div>
    <p><strong>Groups</strong></p>
    {!groupsReady?<p role="status">Connect to verify your groups. Existing group selections are retained.</p>:<>
    {unavailableGroups>0&&<p>{unavailableGroups} unavailable group selections retained. <button type="button" className="text-button" disabled={busy} onClick={()=>setGroupIds(current=>current.filter(id=>availableGroups.has(id)))}>Remove unavailable groups</button></p>}
    <div className="chat-list-picker">{filteredGroups.length?filteredGroups.map(group=><label key={group.id}><input type="checkbox" checked={groupIds.includes(group.id)} disabled={busy||!groupIds.includes(group.id)&&selectedCount>=CHAT_LIST_PEER_LIMIT} onChange={()=>toggleGroup(group.id)}/><span>{group.name}<small>Group</small></span></label>):<p>No matching groups.</p>}</div></>}
    <div className="chat-list-form-actions"><button type="button" className="secondary-button" disabled={busy} onClick={()=>{setEditing(undefined);setError('')}}>Cancel</button><button type="submit" className="primary-button" disabled={busy||!validChatListDraft({name,peerUids:members,groupIds},uid)}>{busy?'Saving…':'Save list'}</button></div>
   </form>}
  </section>}
 </div>
}
