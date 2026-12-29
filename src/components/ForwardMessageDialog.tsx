import {createAttachmentForwardBatch,MAX_FORWARD_FILES,sameFileForwardRow,type FileForwardSelection} from '../lib/attachmentForwardBatch'
import {useModalKeyboardFocus} from '../lib/modalKeyboardFocus'
import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Check, MessageCircle, Users, X } from 'lucide-react'
import { createAttachmentForward, type AttachmentForwardSource } from '../lib/attachmentForward'
import { createTextForwardBatch, MAX_FORWARD_TEXTS, sameTextForwardRow, type TextForwardRow, type TextForwardSelection } from '../lib/textForwardBatch'
import { fileSizeLabel } from '../lib/attachments'
import { firestoreDb } from '../lib/firebase'
import { forwardText, listForwardDestinations, type ForwardDestination } from '../lib/forwarding'

export default function ForwardMessageDialog({uid,text,attachmentSource,attachmentSelection,textSelection,onClose,onSent,returnFocus}:{uid:string;text:string;attachmentSource?:AttachmentForwardSource;attachmentSelection?:FileForwardSelection;textSelection?:TextForwardSelection;onClose:()=>void;onSent:(name:string)=>void;returnFocus?:HTMLElement|null}) {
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
  const [selectedFiles,setSelectedFiles]=useState<AttachmentForwardSource[]>(()=>attachmentSelection?.choices.filter(row=>row.messageId===attachmentSelection.initialId)||[])
  const [filePickerOpen,setFilePickerOpen]=useState(false)
  const [fileLocked,setFileLocked]=useState(false)
  const fileSession=useRef<ReturnType<typeof createAttachmentForwardBatch>|null>(null)
  const filesRef=useRef(attachmentSelection)
  filesRef.current=attachmentSelection
  const fileAvailable=(row:AttachmentForwardSource)=>!!filesRef.current?.choices.some(candidate=>sameFileForwardRow(candidate,row))
  const filesValid=selectedFiles.length>0&&selectedFiles.every(fileAvailable)
  const selectedFileBytes=selectedFiles.reduce((sum,row)=>sum+row.attachment.size,0)
  const selectFile=(row:AttachmentForwardSource)=>{
    if(lock.current||fileLocked)return
    setSelectedFiles(previous=>previous.some(value=>value.messageId===row.messageId)?previous.filter(value=>value.messageId!==row.messageId):previous.length<MAX_FORWARD_FILES?[...previous,row]:previous)
  }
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
    if(!chosen||!firestoreDb||lock.current||textSelection&&!textSession.current&&!selectedValid||attachmentSelection&&!fileSession.current&&!filesValid)return
    lock.current=true;setSending(true);setError('')
    const controller=new AbortController();operation.current=controller
    try{
      if(attachmentSelection){
        if(!fileSession.current){
          const ordered=attachmentSelection.choices.filter(row=>selectedFiles.some(value=>sameFileForwardRow(value,row)))
          fileSession.current=createAttachmentForwardBatch(firestoreDb,uid,attachmentSelection,ordered,chosen)
          setFileLocked(true)
        }
        await fileSession.current.send(controller.signal,fileAvailable,(done,total,status,stoppable)=>{
          if(operation.current===controller&&!controller.signal.aborted){
            setProgress(done+' of '+total+' confirmed · '+status)
            setCanStop(stoppable)
          }
        })
      }else if(attachmentSource){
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
        setError(fileSession.current?fileSession.current.confirmedCount()+' of '+fileSession.current.total+' confirmed. '+(error instanceof Error?error.message:'Delivery could not be confirmed.')+' Retry here to check remaining files without repeating confirmed sends.':attachmentSource?(error instanceof Error?error.message:'Unable to forward this file.')+(uploaded?' Retry the same destination to avoid a duplicate.':' Try again.'):textSession.current?textSession.current.confirmedCount()+' of '+textSession.current.total+' confirmed. '+(error instanceof Error&&/^(A selected message|Group membership changed|Previous delivery|You cannot post|The destination|The source chat)/.test(error.message)?error.message:'Delivery could not be confirmed.')+' Retry here to check the remaining messages without duplicating confirmed sends.':'Not forwarded. The chat may be blocked or unavailable. Try again.')
      }
    }finally{
      if(operation.current===controller){
        if(fileSession.current){
          setPrepared(fileSession.current.hasPrepared())
          if(controller.signal.aborted)setError(fileSession.current.confirmedCount()+' of '+fileSession.current.total+' confirmed. Stopped before the next send. Retry here to continue remaining files.')
        }else if(attachmentSource){
          const uploaded=!!session.current?.transfer.hasPrepared()
          setPrepared(uploaded)
          if(controller.signal.aborted&&!session.current?.commitStarted)setError(uploaded?'Stopped before sending. Retry the same destination to use the uploaded copy.':'Stopped before sending. You can try again.')
        }
        operation.current=null;lock.current=false;setSending(false);setCanStop(false);setProgress('')
      }
    }
  }
  const stop=()=>{
    if((!attachmentSource&&!attachmentSelection)||!operation.current||operation.current.signal.aborted||(fileSession.current?!fileSession.current.canStop():session.current?.commitStarted))return
    operation.current.abort();setCanStop(false);setProgress('Stopping…')
  }
  return <div className="chat-action-overlay" onClick={e=>{if(e.target===e.currentTarget&&!lock.current)onClose()}}>
    <section ref={modalRef} tabIndex={-1} className="chat-action-sheet forward-message-sheet" role="dialog" aria-modal="true" aria-label="Forward message">
      <div className="groups-heading"><h3>Forward to</h3><button type="button" className="icon-button" disabled={sending} aria-label="Close forwarding" onClick={onClose}><X size={20}/></button></div>
      <blockquote className="forward-preview">{attachmentSelection?attachmentSelection.choices.filter(row=>selectedFiles.some(value=>sameFileForwardRow(value,row))).map(row=><div key={row.messageId}><strong>{row.attachment.name}</strong> · {fileSizeLabel(row.attachment.size)}{row.text&&<p>{row.text}</p>}</div>):<>{attachmentSource&&<><strong>{attachmentSource.attachment.name}</strong><br/><small>{fileSizeLabel(attachmentSource.attachment.size)} · Private copy</small>{text&&<br/>}</>}{textSelection?textSelection.choices.filter(row=>selectedTexts.some(value=>sameTextForwardRow(value,row))).map(row=>row.text).join("\n\n"):text}</>}</blockquote>{attachmentSelection?<p className="accent-help">{prepared?"The next private copy is already uploaded; retry checks its delivery first.":<>Separate private copies · About {fileSizeLabel(selectedFileBytes*2)} of data for download and upload, before overhead or retries.</>}</p>:attachmentSource&&<p className="accent-help">{prepared?'The private copy is already uploaded. Retry checks delivery without transferring the file again.':<>A new private copy will be sent to the selected chat. About {fileSizeLabel(attachmentSource.attachment.size*2)} of data for download and upload, before overhead or retries.</>}</p>}
      {attachmentSelection&&<div className="forward-text-selection"><button type="button" className="secondary-button" aria-expanded={filePickerOpen} disabled={sending||fileLocked} onClick={()=>setFilePickerOpen(value=>!value)}>{selectedFiles.length} selected · {filePickerOpen?'Hide files':'Select files'}</button>{filePickerOpen&&<div className="forward-text-choices" role="group" aria-label="Select files to forward">{attachmentSelection.choices.map(row=><label key={row.messageId}><input type="checkbox" checked={selectedFiles.some(value=>value.messageId===row.messageId)} disabled={sending||fileLocked||(selectedFiles.length>=MAX_FORWARD_FILES&&!selectedFiles.some(value=>value.messageId===row.messageId))} onChange={()=>selectFile(row)}/><span>{row.attachment.name} · {fileSizeLabel(row.attachment.size)}{row.text?' · '+row.text:''}</span></label>)}<small>Choose up to five loaded files. Each file is shared separately.</small></div>}{!filesValid&&!fileLocked&&<small role="status">Select available files before forwarding.</small>}</div>}
      {textSelection&&<div className="forward-text-selection"><button type="button" className="secondary-button" aria-expanded={textPickerOpen} disabled={sending||textLocked} onClick={()=>setTextPickerOpen(value=>!value)}>{selectedTexts.length} selected · {textPickerOpen?'Hide messages':'Select messages'}</button>{textPickerOpen&&<div className="forward-text-choices" role="group" aria-label="Select text messages to forward">{textSelection.choices.map(row=><label key={row.id}><input type="checkbox" checked={selectedTexts.some(value=>value.id===row.id)} disabled={sending||textLocked||(selectedTexts.length>=MAX_FORWARD_TEXTS&&!selectedTexts.some(value=>value.id===row.id))} onChange={()=>selectText(row)}/><span>{row.text}</span></label>)}<small>Choose up to five loaded text messages. To select files, open Forward from an attachment.</small></div>}{!selectedValid&&!textLocked&&<small role="status">Select available messages before forwarding.</small>}</div>}
      <label className="search-box group-search"><input aria-label="Search chats to forward to" placeholder="Search chats" value={search} onChange={e=>setSearch(e.target.value)}/></label>
      {error&&<p className="conversation-list-notice" role="alert">{error}</p>}
      <div className="forward-destination-list">
        {loading?<p role="status">Loading chats…</p>:results.length===0?<p>{destinations.length?'No matching chats.':'No available chats. Start a conversation or join a group first.'}</p>:results.map(item=><button type="button" key={key(item)} className="conversation-list-item" aria-pressed={selected===key(item)} disabled={sending||((prepared||textLocked||fileLocked)&&selected!==key(item))} onClick={()=>setSelected(key(item))}><span className="profile-avatar">{item.kind==='group'?<Users size={20}/>:<MessageCircle size={20}/>}</span><span className="conversation-list-copy"><strong>{item.name}</strong><span>{item.detail}</span></span>{selected===key(item)&&<Check size={20} className="forward-selected"/>}</button>)}
      </div>
      {(attachmentSource||attachmentSelection)&&sending&&canStop&&<button type="button" className="forward-stop" onClick={stop}>Stop transfer</button>}
      {sending&&<span className="forward-progress" role="status">{progress||'Forwarding…'}</span>}
      <button type="button" className="primary-button forward-send" disabled={!chosen||sending||!!textSelection&&!textSession.current&&!selectedValid||!!attachmentSelection&&!fileSession.current&&!filesValid} onClick={()=>void send()}>{sending?'Forwarding…':chosen?(attachmentSelection&&selectedFiles.length>1?'Forward '+selectedFiles.length+' files to '+chosen.name:textSelection&&selectedTexts.length>1?'Forward '+selectedTexts.length+' to '+chosen.name:'Forward to '+chosen.name):'Choose a chat'}<ArrowRight size={18}/></button>
    </section>
  </div>
}
