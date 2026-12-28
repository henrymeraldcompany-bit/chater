import {useModalKeyboardFocus} from '../lib/modalKeyboardFocus'
import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Check, MessageCircle, Users, X } from 'lucide-react'
import { createAttachmentForward, type AttachmentForwardSource } from '../lib/attachmentForward'
import { createTextForwardBatch, MAX_FORWARD_TEXTS, sameTextForwardRow, type TextForwardRow, type TextForwardSelection } from '../lib/textForwardBatch'
import { fileSizeLabel } from '../lib/attachments'
import { firestoreDb } from '../lib/firebase'
import { forwardText, listForwardDestinations, type ForwardDestination } from '../lib/forwarding'

export default function ForwardMessageDialog({uid,text,attachmentSource,textSelection,onClose,onSent,returnFocus}:{uid:string;text:string;attachmentSource?:AttachmentForwardSource;textSelection?:TextForwardSelection;onClose:()=>void;onSent:(name:string)=>void;returnFocus?:HTMLElement|null}) {
  const modalRef=useModalKeyboardFocus(true,'[aria-label="Search chats to forward to"]',undefined,returnFocus)
  const [destinations,setDestinations]=useState<ForwardDestination[]>([])
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState('')
  const [search,setSearch]=useState('')
  const [selected,setSelected]=useState('')
  const [sending,setSending]=useState(false)
  const lock=useRef(false)
  const [progress,setProgress]=useState('')
  const [selectedTexts,setSelectedTexts]=useState<TextForwardRow[]>(()=>textSelection?.choices.filter(row=>row.id===textSelection.initialId)||[])
  const [textPickerOpen,setTextPickerOpen]=useState(false)
  const [textLocked,setTextLocked]=useState(false)
  const textSession=useRef<ReturnType<typeof createTextForwardBatch>|null>(null)
  const sourceRef=useRef(textSelection)
  sourceRef.current=textSelection
  const stillAvailable=(row:TextForwardRow)=>!!sourceRef.current?.choices.some(candidate=>sameTextForwardRow(candidate,row))
  const selectText=(row:TextForwardRow)=>{
    if(lock.current||textLocked)return
    setSelectedTexts(previous=>previous.some(value=>value.id===row.id)?previous.filter(value=>value.id!==row.id):previous.length<MAX_FORWARD_TEXTS?[...previous,row]:previous)
  }
  const selectedValid=selectedTexts.length>0&&selectedTexts.every(stillAvailable)
  const [prepared,setPrepared]=useState(false)
  const [canStop,setCanStop]=useState(false)
  const operation=useRef<AbortController|null>(null)
  const session=useRef<{key:string;transfer:ReturnType<typeof createAttachmentForward>;commitStarted:boolean}|null>(null)
  useEffect(()=>()=>{operation.current?.abort();operation.current=null},[])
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
    if(!chosen||!firestoreDb||lock.current||textSelection&&!textSession.current&&!selectedValid)return
    lock.current=true;setSending(true);setError('')
    const controller=new AbortController();operation.current=controller
    try{
      if(attachmentSource){
        const destinationKey=key(chosen)
        if(!session.current||session.current.key!==destinationKey)session.current={key:destinationKey,transfer:createAttachmentForward(firestoreDb,uid,attachmentSource,chosen),commitStarted:false}
        const current=session.current
        setCanStop(!current.commitStarted)
        setProgress(current.commitStarted?'Checking delivery…':'Checking private file…')
        await current.transfer.send(controller.signal,status=>{
          if(status==='Sending…')current.commitStarted=true
          if(operation.current===controller&&!controller.signal.aborted){
            setProgress(status)
            if(current.commitStarted)setCanStop(false)
          }
        })
      }else if(textSelection){
        if(!textSession.current){
          const ordered=textSelection.choices.filter(row=>selectedTexts.some(value=>sameTextForwardRow(value,row)))
          textSession.current=createTextForwardBatch(firestoreDb,uid,textSelection,ordered,chosen)
          setTextLocked(true)
        }
        await textSession.current.send(controller.signal,stillAvailable,(done,total)=>{
          if(operation.current===controller&&!controller.signal.aborted)setProgress('Forwarded '+done+' of '+total)
        })
      }else await forwardText(firestoreDb,uid,chosen,text)
      if(operation.current===controller&&!controller.signal.aborted)onSent(chosen.name)
    }catch(error){
      if(operation.current===controller&&!controller.signal.aborted){
        const uploaded=!!session.current?.transfer.hasPrepared()
        setPrepared(uploaded)
        setError(attachmentSource?(error instanceof Error?error.message:'Unable to forward this file.')+(uploaded?' Retry the same destination to avoid a duplicate.':' Try again.'):textSession.current?textSession.current.confirmedCount()+' of '+textSession.current.total+' confirmed. '+(error instanceof Error&&/^(A selected message|Group membership changed|Previous delivery|You cannot post|The destination|The source chat)/.test(error.message)?error.message:'Delivery could not be confirmed.')+' Retry here to check the remaining messages without duplicating confirmed sends.':'Not forwarded. The chat may be blocked or unavailable. Try again.')
      }
    }finally{
      if(operation.current===controller){
        if(attachmentSource){
          const uploaded=!!session.current?.transfer.hasPrepared()
          setPrepared(uploaded)
          if(controller.signal.aborted&&!session.current?.commitStarted)setError(uploaded?'Stopped before sending. Retry the same destination to use the uploaded copy.':'Stopped before sending. You can try again.')
        }
        operation.current=null;lock.current=false;setSending(false);setCanStop(false);setProgress('')
      }
    }
  }
  const stop=()=>{
    if(!attachmentSource||!operation.current||session.current?.commitStarted||operation.current.signal.aborted)return
    operation.current.abort();setCanStop(false);setProgress('Stopping…')
  }
  return <div className="chat-action-overlay" onClick={e=>{if(e.target===e.currentTarget&&!lock.current)onClose()}}>
    <section ref={modalRef} tabIndex={-1} className="chat-action-sheet forward-message-sheet" role="dialog" aria-modal="true" aria-label="Forward message">
      <div className="groups-heading"><h3>Forward to</h3><button type="button" className="icon-button" disabled={sending} aria-label="Close forwarding" onClick={onClose}><X size={20}/></button></div>
      <blockquote className="forward-preview">{attachmentSource&&<><strong>{attachmentSource.attachment.name}</strong><br/><small>{fileSizeLabel(attachmentSource.attachment.size)} · Private copy</small>{text&&<br/>}</>}{textSelection?textSelection.choices.filter(row=>selectedTexts.some(value=>sameTextForwardRow(value,row))).map(row=>row.text).join("\n\n"):text}</blockquote>{attachmentSource&&<p className="accent-help">{prepared?'The private copy is already uploaded. Retry checks delivery without transferring the file again.':<>A new private copy will be sent to the selected chat. About {fileSizeLabel(attachmentSource.attachment.size*2)} of data for download and upload, before overhead or retries.</>}</p>}
      {textSelection&&<div className="forward-text-selection"><button type="button" className="secondary-button" aria-expanded={textPickerOpen} disabled={sending||textLocked} onClick={()=>setTextPickerOpen(value=>!value)}>{selectedTexts.length} selected · {textPickerOpen?'Hide messages':'Select messages'}</button>{textPickerOpen&&<div className="forward-text-choices" role="group" aria-label="Select text messages to forward">{textSelection.choices.map(row=><label key={row.id}><input type="checkbox" checked={selectedTexts.some(value=>value.id===row.id)} disabled={sending||textLocked||(selectedTexts.length>=MAX_FORWARD_TEXTS&&!selectedTexts.some(value=>value.id===row.id))} onChange={()=>selectText(row)}/><span>{row.text}</span></label>)}<small>Choose up to five loaded text messages. Files are forwarded individually.</small></div>}{!selectedValid&&!textLocked&&<small role="status">Select available messages before forwarding.</small>}</div>}
      <label className="search-box group-search"><input aria-label="Search chats to forward to" placeholder="Search chats" value={search} onChange={e=>setSearch(e.target.value)}/></label>
      {error&&<p className="conversation-list-notice" role="alert">{error}</p>}
      <div className="forward-destination-list">
        {loading?<p role="status">Loading chats…</p>:results.length===0?<p>{destinations.length?'No matching chats.':'No available chats. Start a conversation or join a group first.'}</p>:results.map(item=><button type="button" key={key(item)} className="conversation-list-item" aria-pressed={selected===key(item)} disabled={sending||((prepared||textLocked)&&selected!==key(item))} onClick={()=>setSelected(key(item))}><span className="profile-avatar">{item.kind==='group'?<Users size={20}/>:<MessageCircle size={20}/>}</span><span className="conversation-list-copy"><strong>{item.name}</strong><span>{item.detail}</span></span>{selected===key(item)&&<Check size={20} className="forward-selected"/>}</button>)}
      </div>
      {attachmentSource&&sending&&canStop&&<button type="button" className="forward-stop" onClick={stop}>Stop transfer</button>}
      {sending&&<span className="forward-progress" role="status">{progress||'Forwarding…'}</span>}
      <button type="button" className="primary-button forward-send" disabled={!chosen||sending||!!textSelection&&!textSession.current&&!selectedValid} onClick={()=>void send()}>{sending?'Forwarding…':chosen?(textSelection&&selectedTexts.length>1?'Forward '+selectedTexts.length+' to '+chosen.name:'Forward to '+chosen.name):'Choose a chat'}<ArrowRight size={18}/></button>
    </section>
  </div>
}
