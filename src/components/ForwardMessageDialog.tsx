import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Check, MessageCircle, Users, X } from 'lucide-react'
import { firestoreDb } from '../lib/firebase'
import { forwardText, listForwardDestinations, type ForwardDestination } from '../lib/forwarding'

export default function ForwardMessageDialog({uid,text,onClose,onSent}:{uid:string;text:string;onClose:()=>void;onSent:(name:string)=>void}) {
  const [destinations,setDestinations]=useState<ForwardDestination[]>([])
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState('')
  const [search,setSearch]=useState('')
  const [selected,setSelected]=useState('')
  const [sending,setSending]=useState(false)
  const lock=useRef(false)
  const closeRef=useRef(onClose)
  closeRef.current=onClose
  useEffect(()=>{
    let active=true
    if(!firestoreDb){setLoading(false);setError('Messaging is unavailable.');return}
    void listForwardDestinations(firestoreDb,uid).then(items=>{if(active)setDestinations(items)}).catch(()=>{if(active)setError('Could not load chats. Check your connection.')}).finally(()=>{if(active)setLoading(false)})
    return()=>{active=false}
  },[uid])
  useEffect(()=>{
    const close=(event:KeyboardEvent)=>{if(event.key==='Escape'&&!lock.current){event.preventDefault();event.stopPropagation();closeRef.current()}}
    const back=(event:Event)=>{if(!event.defaultPrevented){event.preventDefault();if(!lock.current)closeRef.current()}}
    window.addEventListener('keydown',close,true);window.addEventListener('chater:android-back',back,true)
    return()=>{window.removeEventListener('keydown',close,true);window.removeEventListener('chater:android-back',back,true)}
  },[])
  const key=(d:ForwardDestination)=>d.kind+':'+d.id
  const chosen=destinations.find(item=>key(item)===selected)
  const results=destinations.filter(item=>(item.name+' '+item.detail).toLowerCase().includes(search.trim().toLowerCase()))
  const send=async()=>{
    if(!chosen||!firestoreDb||lock.current)return
    lock.current=true;setSending(true);setError('')
    try{await forwardText(firestoreDb,uid,chosen,text);onSent(chosen.name)}
    catch{setError('Not forwarded. The chat may be blocked or unavailable. Try again.')}
    finally{lock.current=false;setSending(false)}
  }
  return <div className="chat-action-overlay" onClick={e=>{if(e.target===e.currentTarget&&!lock.current)onClose()}}>
    <section className="chat-action-sheet forward-message-sheet" role="dialog" aria-modal="true" aria-label="Forward message">
      <div className="groups-heading"><h3>Forward to</h3><button type="button" className="icon-button" disabled={sending} aria-label="Close forwarding" onClick={onClose}><X size={20}/></button></div>
      <blockquote className="forward-preview">{text}</blockquote>
      <label className="search-box group-search"><input autoFocus aria-label="Search chats to forward to" placeholder="Search chats" value={search} onChange={e=>setSearch(e.target.value)}/></label>
      {error&&<p className="conversation-list-notice" role="alert">{error}</p>}
      <div className="forward-destination-list">
        {loading?<p role="status">Loading chats…</p>:results.length===0?<p>{destinations.length?'No matching chats.':'No available chats. Start a conversation or join a group first.'}</p>:results.map(item=><button type="button" key={key(item)} className="conversation-list-item" aria-pressed={selected===key(item)} disabled={sending} onClick={()=>setSelected(key(item))}><span className="profile-avatar">{item.kind==='group'?<Users size={20}/>:<MessageCircle size={20}/>}</span><span className="conversation-list-copy"><strong>{item.name}</strong><span>{item.detail}</span></span>{selected===key(item)&&<Check size={20} className="forward-selected"/>}</button>)}
      </div>
      <button type="button" className="primary-button forward-send" disabled={!chosen||sending} onClick={()=>void send()}>{sending?'Forwarding…':chosen?'Forward to '+chosen.name:'Choose a chat'}<ArrowRight size={18}/></button>
    </section>
  </div>
}
