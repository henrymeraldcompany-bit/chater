import {useModalKeyboardFocus} from '../lib/modalKeyboardFocus'
import ChatAttachmentGallery from './ChatAttachmentGallery'
import {galleryItems,type GallerySelection} from '../lib/attachmentGallery'
import {useEffect,useMemo,useRef,useState} from 'react'
import {ArrowUpRight,File,Image,Link2,Music2,Search,X} from 'lucide-react'
import {fileSizeLabel} from '../lib/attachments'
import {chatDayLabel} from '../lib/chat'
import {collectSharedItems,type SharedMediaMessage,type SharedMediaKind} from '../lib/sharedMedia'
const PAGE=24
import PrivateAttachment from './PrivateAttachment'

export default function ChatMediaBrowser({messages,scope,id,memberName,onClose,onJump,historyPartial=false,onLoadOlder,onCancelOlder,loadingOlder=false,canLoadOlder=false}:{messages:SharedMediaMessage[];scope:'direct'|'group';id:string;memberName:(uid:string)=>string;onClose:()=>void;onJump:(id:string)=>void;historyPartial?:boolean;onLoadOlder?:()=>void;onCancelOlder?:()=>void;loadingOlder?:boolean;canLoadOlder?:boolean}){
 const [kind,setKind]=useState<SharedMediaKind>('Media')
 const [search,setSearch]=useState('')
 const [limit,setLimit]=useState(PAGE)
 const [opened,setOpened]=useState<string>('')
 const [gallery,setGallery]=useState<GallerySelection|null>(null)
 const modalRef=useModalKeyboardFocus(true,'[aria-label="Close media browser"]')
 const closeRef=useRef(onClose)
 useEffect(()=>{closeRef.current=onClose},[onClose])
 useEffect(()=>{const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!document.querySelector('.private-media-viewer')){e.preventDefault();closeRef.current()}};window.addEventListener('keydown',escape,true);return()=>window.removeEventListener('keydown',escape,true)},[])
 const entries=useMemo(()=>collectSharedItems(messages),[messages])
 const matching=entries.filter(item=>item.kind===kind&&(item.label+' '+memberName(item.message.senderId)).toLowerCase().includes(search.trim().toLowerCase()))
 const items=matching.slice(0,limit)
 const tabs:SharedMediaKind[]=['Media','Links','Docs','Audio']
 return <div className="chat-action-overlay" onClick={e=>{if(e.target===e.currentTarget)onClose()}}><section ref={modalRef} tabIndex={-1} className="chat-action-sheet media-browser shared-media-browser" role="dialog" aria-modal="true" aria-label="Media, links, and docs">
  <div className="groups-heading"><h3>Media, links, and docs</h3><button type="button" className="icon-button" aria-label="Close media browser" onClick={onClose}><X size={20}/></button></div>
  <div className="shared-media-tabs" role="group" aria-label="Shared item categories">{tabs.map(tab=><button type="button" key={tab} className={'filter-chip'+(kind===tab?' selected':'')} aria-pressed={kind===tab} onClick={()=>{setKind(tab);setLimit(PAGE);setOpened('')}}>{tab} <small>{entries.filter(item=>item.kind===tab).length}</small></button>)}</div>
  <label className="search-box"><Search size={17}/><input aria-label="Search shared items" placeholder="Search name, link or sender" value={search} onChange={e=>{setSearch(e.target.value);setLimit(PAGE);setOpened('')}}/></label>
  {historyPartial&&<div className="history-status"><span>Showing items from loaded messages only.</span>{onLoadOlder&&<button className="secondary-button" type="button" onClick={loadingOlder?onCancelOlder:onLoadOlder} disabled={!canLoadOlder&&!(loadingOlder&&onCancelOlder)} aria-label={loadingOlder?'Cancel loading older messages':undefined}>{loadingOlder?'Loading… tap to cancel':canLoadOlder?'Load older messages':'Connect to load older messages'}</button>}</div>}
  <div className="shared-media-results">
   {!!entries.length&&<p className="shared-media-summary">{entries.filter(e=>e.attachment).length} shared files · {fileSizeLabel(entries.reduce((sum,e)=>sum+(e.attachment?.size||0),0))} combined</p>}
   {!matching.length&&<p className="accent-help">{search.trim()?(historyPartial?'No matching items in loaded messages.':'No matching items.'):(historyPartial?`No shared ${kind.toLowerCase()} in loaded messages.`:`No shared ${kind.toLowerCase()} yet.`)}</p>}
   {items.map((item,index)=>{
    const day=chatDayLabel(item.message.createdAt)
    const Icon=item.kind==='Media'?Image:item.kind==='Audio'?Music2:item.kind==='Docs'?File:Link2
    return <div key={item.key} className="shared-media-item">{day&&(index===0||chatDayLabel(items[index-1].message.createdAt)!==day)&&<span className="shared-media-date">{day}</span>}
     <article className="shared-media-row"><span className="shared-media-icon"><Icon size={21}/></span><div className="shared-media-copy">
      {item.link?<a href={item.link} target="_blank" rel="noopener noreferrer">{item.label}</a>:<button type="button" className="shared-media-file" onClick={()=>setOpened(previous=>previous===item.key?'':item.key)} aria-expanded={opened===item.key}>{item.label}</button>}
      <small>{memberName(item.message.senderId)}{item.attachment?' · '+fileSizeLabel(item.attachment.size):''}</small>
     </div><button type="button" className="icon-button" aria-label={'Go to message: '+item.label} onClick={()=>onJump(item.message.id)}><ArrowUpRight size={19}/></button></article>
     {opened===item.key&&item.attachment&&<PrivateAttachment key={item.key} attachment={item.attachment} scope={scope} id={id} message={item.message.id} onOpenGallery={blob=>setGallery({id:item.message.id,blob})}/>}
    </div>
   })}
   {matching.length>limit&&<button type="button" className="secondary-button" onClick={()=>setLimit(v=>v+PAGE)}>Show more ({matching.length-limit} remaining)</button>}
  </div>
  {gallery&&<ChatAttachmentGallery key={gallery.id} items={galleryItems(messages)} selection={gallery} scope={scope} id={id} onClose={()=>setGallery(null)} hasOlder={historyPartial} onLoadOlder={onLoadOlder} loadingOlder={loadingOlder} canLoadOlder={canLoadOlder}/>}
 </section></div>
}
