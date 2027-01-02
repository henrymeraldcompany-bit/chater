import {useEffect,useMemo,useRef,useState} from 'react'
import {FileClock,MessageSquareText,NotebookPen,RefreshCw,Trash2,Users} from 'lucide-react'
import {reviewUnfinishedChats,prepareDraftDiscard,type DraftTarget,type DraftStatus,type DraftDiscard,type DraftEntry} from '../lib/unfinishedChats'
import {useInterfaceLanguage} from '../lib/interfaceLanguage'
const statuses:Record<DraftStatus,'Unsent draft'|'Reselect attachment'|'Check interrupted message'|'Check interrupted file'|'Check interrupted save'>={
 draft:'Unsent draft',caption:'Reselect attachment','text-check':'Check interrupted message','file-check':'Check interrupted file','saved-check':'Check interrupted save'
}
export default function UnfinishedChatsPanel({uid,targets,confirmed,search,onOpen}:{uid:string;targets:readonly DraftTarget[];confirmed:boolean;search:string;onOpen:(target:DraftTarget)=>void}){
 const {language,t}=useInterfaceLanguage()
 const [refresh,setRefresh]=useState(0)
 const [confirmation,setConfirmation]=useState<{uid:string;entry:DraftEntry;plan:DraftDiscard}|null>(null)
 const [notice,setNotice]=useState('')
 const cancelRef=useRef<HTMLButtonElement>(null)
 const opener=useRef<HTMLButtonElement|null>(null)
 const refreshRef=useRef<HTMLButtonElement>(null)
 // The panel mounts only after the user selects Drafts. Parent supplies
 // confirmed current rows and remounts it after returning from a chat.
 // eslint-disable-next-line react-hooks/exhaustive-deps -- Refresh explicitly invalidates the local-only snapshot.
 const reviewed=useMemo(()=>reviewUnfinishedChats(uid,targets),[uid,targets,refresh])
 const term=search.trim().replace(/^@/,'').toLocaleLowerCase()
 const entries=reviewed.entries.filter(item=>!term||item.name.toLocaleLowerCase().includes(term))
 const title=t('Drafts and interrupted sends')
 const current=confirmation?.uid===uid&&!reviewed.unavailable&&entries.some(item=>item.scope===confirmation.entry.scope&&item.id===confirmation.entry.id&&item.status===confirmation.entry.status)?confirmation:null
 useEffect(()=>{if(current)cancelRef.current?.focus()},[current])
 // Leave the confirmation on hidden/changed context; the guarded plan is
 // never reusable. No draft content is included in component-visible state.
 useEffect(()=>{
  const reset=()=>{setConfirmation(null);setNotice('')}
  const hide=()=>{if(document.hidden)reset()}
  const changed=(event:StorageEvent)=>{if(event.key===null||event.key.startsWith('chater:draft:'+uid+':')){reset();setRefresh(n=>n+1)}}
  window.addEventListener('storage',changed);document.addEventListener('visibilitychange',hide)
  return()=>{window.removeEventListener('storage',changed);document.removeEventListener('visibilitychange',hide)}
 },[uid])
 useEffect(()=>{setConfirmation(null);setNotice('')},[uid,search])
 useEffect(()=>{if(confirmation&&!current)setConfirmation(null)},[confirmation,current])
 const cancel=()=>{setConfirmation(null);opener.current?.focus()}
 const refreshDrafts=()=>{setConfirmation(null);setNotice('');setRefresh(n=>n+1)}
 const beginDiscard=(item:DraftEntry,button:HTMLButtonElement)=>{
  setNotice('')
  if(!targets.some(row=>row.scope===item.scope&&row.id===item.id))return
  const plan=prepareDraftDiscard(uid,item,item.status)
  if(!plan){setConfirmation(null);setNotice(t('This draft could not be safely selected. Reopen its chat to review it.'));setRefresh(n=>n+1);return}
  opener.current=button;setConfirmation({uid,entry:item,plan})
 }
 const discard=()=>{
  if(!current||!targets.some(row=>row.scope===current.entry.scope&&row.id===current.entry.id))return
  const result=current.plan.confirm()
  setConfirmation(null);setRefresh(n=>n+1)
  setNotice(t(result==='discarded'?'Local draft discarded.':result==='changed'?'Draft changed. Review it before discarding.':'Could not confirm removal. Review the draft again.'))
  refreshRef.current?.focus()
 }
 return <section className="unfinished-chats-panel" aria-label={title} lang={language}>
  <div className="accent-settings-heading"><h2>{title}</h2><button type="button" className="icon-button" ref={refreshRef} aria-label={t('Refresh drafts')} onClick={refreshDrafts}><RefreshCw size={18}/></button></div>
  <p className="accent-help">{t('Only local drafts and interrupted sends for confirmed chats appear here. An interrupted send may already have succeeded. Opening a chat does not resend anything.')}</p>
  {!confirmed&&<p role="status" className="accent-help">{t('Some chats are not confirmed yet. Connect to see their drafts.')}</p>}
  {reviewed.unavailable&&<p role="status" className="accent-help">{t('Local drafts could not all be checked on this device.')}</p>}
  {reviewed.limited&&<p className="accent-help">{t('Showing up to 100 drafts. Open older chats individually to check other drafts.')}</p>}
  {notice&&<p role="status" className="accent-help">{notice}</p>}
  {entries.length===0&&<p className="accent-help" role="status">{t(term?'No drafts match this search.':'No matching local drafts found.')}</p>}
  <div className="conversation-list">
   {entries.map(item=><div key={item.scope+':'+item.id} className="unfinished-chat-entry"><div className="inbox-row"><button type="button" className="conversation-list-item unfinished-chat-row" onClick={()=>{
    // Recheck only this currently permitted target, never replay a send.
    setConfirmation(null);setNotice('');if(reviewUnfinishedChats(uid,[item]).entries.length){onOpen(item)}else setRefresh(n=>n+1)
   }} aria-label={t('Open unfinished chat ')+item.name}>
    <span className="profile-avatar conversation-list-avatar">{item.scope==='saved'?<NotebookPen size={20}/>:item.scope==='group'?<Users size={20}/>:<MessageSquareText size={20}/>}</span>
    <span className="conversation-list-copy"><strong>{item.name}</strong><span className="unfinished-state"><FileClock size={14} aria-hidden="true"/>{t(statuses[item.status])}</span></span>
   </button>
   {!reviewed.unavailable&&(item.status==='draft'||item.status==='caption')&&<button type="button" className="inbox-action-button unfinished-discard" aria-label={t('Discard local draft for ')+item.name} onClick={event=>beginDiscard(item,event.currentTarget)}><Trash2 size={18}/></button>}
   </div>
   {current?.entry.scope===item.scope&&current.entry.id===item.id&&<div className="unfinished-discard-confirm" role="group" aria-label={t('Confirm draft discard')} onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();cancel()}}}>
    <strong>{t('Discard local draft?')}</strong>
    <p>{t('Only this unsent draft is removed from this browser. Other tabs may keep their own copies. Sent messages and interrupted sends are not deleted.')}</p>
    <div><button ref={cancelRef} type="button" className="secondary-button" onClick={cancel}>{t('Cancel')}</button><button type="button" className="primary-button" onClick={discard}>{t('Discard draft')}</button></div>
   </div>}
   </div>)}
  </div>
  <p className="accent-help">{t('Files themselves are not restored. If a draft is missing, reopen its original chat on the tab or device where it was created.')}</p>
 </section>
}
