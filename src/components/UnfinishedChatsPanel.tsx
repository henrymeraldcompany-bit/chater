import {useMemo,useState} from 'react'
import {FileClock,MessageSquareText,NotebookPen,RefreshCw,Users} from 'lucide-react'
import {reviewUnfinishedChats,type DraftTarget,type DraftStatus} from '../lib/unfinishedChats'
import {useInterfaceLanguage} from '../lib/interfaceLanguage'
const statuses:Record<DraftStatus,'Unsent draft'|'Reselect attachment'|'Check interrupted message'|'Check interrupted file'|'Check interrupted save'>={
 draft:'Unsent draft',caption:'Reselect attachment','text-check':'Check interrupted message','file-check':'Check interrupted file','saved-check':'Check interrupted save'
}
export default function UnfinishedChatsPanel({uid,targets,confirmed,search,onOpen}:{uid:string;targets:readonly DraftTarget[];confirmed:boolean;search:string;onOpen:(target:DraftTarget)=>void}){
 const {language,t}=useInterfaceLanguage()
 const [refresh,setRefresh]=useState(0)
 // The panel mounts only after the user selects Drafts. Parent supplies
 // confirmed current rows and remounts it after returning from a chat.
 // eslint-disable-next-line react-hooks/exhaustive-deps -- Refresh explicitly invalidates the local-only snapshot.
 const reviewed=useMemo(()=>reviewUnfinishedChats(uid,targets),[uid,targets,refresh])
 const term=search.trim().replace(/^@/,'').toLocaleLowerCase()
 const entries=reviewed.entries.filter(item=>!term||item.name.toLocaleLowerCase().includes(term))
 const title=t('Drafts and interrupted sends')
 return <section className="unfinished-chats-panel" aria-label={title} lang={language}>
  <div className="accent-settings-heading"><h2>{title}</h2><button type="button" className="icon-button" aria-label={t('Refresh drafts')} onClick={()=>setRefresh(n=>n+1)}><RefreshCw size={18}/></button></div>
  <p className="accent-help">{t('Only local drafts and interrupted sends for confirmed chats appear here. An interrupted send may already have succeeded. Opening a chat does not resend anything.')}</p>
  {!confirmed&&<p role="status" className="accent-help">{t('Some chats are not confirmed yet. Connect to see their drafts.')}</p>}
  {reviewed.unavailable&&<p role="status" className="accent-help">{t('Local drafts could not all be checked on this device.')}</p>}
  {reviewed.limited&&<p className="accent-help">{t('Showing up to 100 drafts. Open older chats individually to check other drafts.')}</p>}
  {entries.length===0&&<p className="accent-help" role="status">{t(term?'No drafts match this search.':'No matching local drafts found.')}</p>}
  <div className="conversation-list">
   {entries.map(item=><button type="button" key={item.scope+':'+item.id} className="conversation-list-item unfinished-chat-row" onClick={()=>{
    // Recheck only this currently permitted target, never replay a send.
    if(reviewUnfinishedChats(uid,[item]).entries.length){onOpen(item)}else setRefresh(n=>n+1)
   }} aria-label={t('Open unfinished chat ')+item.name}>
    <span className="profile-avatar conversation-list-avatar">{item.scope==='saved'?<NotebookPen size={20}/>:item.scope==='group'?<Users size={20}/>:<MessageSquareText size={20}/>}</span>
    <span className="conversation-list-copy"><strong>{item.name}</strong><span className="unfinished-state"><FileClock size={14} aria-hidden="true"/>{t(statuses[item.status])}</span></span>
   </button>)}
  </div>
  <p className="accent-help">{t('Files themselves are not restored. If a draft is missing, reopen its original chat on the tab or device where it was created.')}</p>
 </section>
}
