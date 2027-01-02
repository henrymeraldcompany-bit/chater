import {useModalKeyboardFocus} from '../lib/modalKeyboardFocus'
import AttachmentStorageCheck from './AttachmentStorageCheck'
import ChatAttachmentGallery from './ChatAttachmentGallery'
import {galleryItems,type GallerySelection} from '../lib/attachmentGallery'
import {useMemo,useState} from 'react'
import {ArrowUpRight,File,Image,Link2,Music2,Search,X} from 'lucide-react'
import {fileSizeLabel} from '../lib/attachments'
import {chatDayLabel} from '../lib/chat'
import {collectSharedItems,knownSharedFileSize,largestSharedFiles,summarizeSharedFiles,sharedFileCategory,type SharedMediaMessage,type SharedMediaKind,type SharedFileCategory} from '../lib/sharedMedia'
const PAGE=24
import PrivateAttachment from './PrivateAttachment'
import {MediaArchivePanel} from './MediaArchivePanel'
import type {MediaArchiveContext} from '../lib/mediaArchiveExport'

export default function ChatMediaBrowser({messages,scope,id,memberName,onClose,onJump,historyPartial=false,onLoadOlder,onCancelOlder,loadingOlder=false,canLoadOlder=false,archive,archiveAllowed=false}:{messages:SharedMediaMessage[];scope:'direct'|'group';id:string;memberName:(uid:string)=>string;onClose:()=>void;onJump:(id:string)=>void;historyPartial?:boolean;onLoadOlder?:()=>void;onCancelOlder?:()=>void;loadingOlder?:boolean;canLoadOlder?:boolean;archive?:MediaArchiveContext;archiveAllowed?:boolean}){
 const [kind,setKind]=useState<SharedMediaKind|'Storage'>('Media')
 const [storageCategory,setStorageCategory]=useState<SharedFileCategory|'All'>('All')
 const [search,setSearch]=useState('')
 const [limit,setLimit]=useState(PAGE)
 const [opened,setOpened]=useState<string>('')
 const [gallery,setGallery]=useState<GallerySelection|null>(null)
 const modalRef=useModalKeyboardFocus(true,'[aria-label="Close media browser"]',onClose)
 const entries=useMemo(()=>collectSharedItems(messages),[messages])
 const usage=useMemo(()=>summarizeSharedFiles(entries),[entries])
 const largest=useMemo(()=>largestSharedFiles(entries),[entries])
 const storageReview=kind==='Storage'
 const matching=(storageReview?largest:entries).filter(item=>(storageReview?!!item.attachment&&(storageCategory==='All'||sharedFileCategory(item.attachment)===storageCategory):item.kind===kind)&&(item.label+' '+memberName(item.message.senderId)).toLowerCase().includes(search.trim().toLowerCase()))
 const items=matching.slice(0,limit)
 const tabs:(SharedMediaKind|'Storage')[]=['Media','Links','Docs','Audio','Storage']
 return <div className="chat-action-overlay" onClick={e=>{if(e.target===e.currentTarget)onClose()}}><section ref={modalRef} tabIndex={-1} className="chat-action-sheet media-browser shared-media-browser" role="dialog" aria-modal="true" aria-label="Media, links, and docs">
  <div className="groups-heading"><h3>Media, links, and docs</h3><button type="button" className="icon-button" aria-label="Close media browser" onClick={onClose}><X size={20}/></button></div>
  <div className="shared-media-tabs" role="group" aria-label="Shared item categories">{tabs.map(tab=><button type="button" key={tab} className={'filter-chip'+(kind===tab?' selected':'')} aria-pressed={kind===tab} onClick={()=>{setKind(tab);setLimit(PAGE);setOpened('');setStorageCategory('All')}}>{tab} <small>{tab==='Storage'?usage.total.count:entries.filter(item=>item.kind===tab).length}</small></button>)}</div>
  <label className="search-box"><Search size={17}/><input aria-label="Search shared items" placeholder="Search name, link or sender" value={search} onChange={e=>{setSearch(e.target.value);setLimit(PAGE);setOpened('')}}/></label>
  <div className="shared-media-results">
  {storageReview&&archive&&<MediaArchivePanel key={archive.uid+':'+id} context={archive} allowed={archiveAllowed} targets={matching.flatMap(entry=>entry.attachment?[{id:entry.message.id,senderId:entry.message.senderId,attachment:entry.attachment}]:[])}/>}
  {historyPartial&&<div className="history-status"><span>Showing items from loaded messages only.</span>{onLoadOlder&&<button className="secondary-button" type="button" onClick={loadingOlder?onCancelOlder:onLoadOlder} disabled={!canLoadOlder&&!(loadingOlder&&onCancelOlder)} aria-label={loadingOlder?'Cancel loading older messages':undefined}>{loadingOlder?'Loading… tap to cancel':canLoadOlder?'Load older messages':'Connect to load older messages'}</button>}</div>}
   {storageReview?<section className="shared-storage-review" aria-label="Chat attachment storage review">
    <div className="shared-storage-total"><div><small>Known size of visible loaded files</small><strong>{usage.total.count>0&&usage.total.knownBytes===0&&usage.total.unknownCount>0?'Unknown':fileSizeLabel(usage.total.knownBytes)}</strong></div><span>{usage.total.count} {usage.total.count===1?'file':'files'}</span></div>
    {usage.total.unknownCount>0&&<p className="shared-media-summary">{usage.total.unknownCount} {usage.total.unknownCount===1?'file has':'files have'} an unknown size.</p>}
    <p className="shared-media-summary">Message attachment sizes only. Not your account's storage quota or reclaimable space. No files are downloaded for this review.</p>
    <div className="shared-storage-categories" role="group" aria-label="Filter storage review by file type">
     <button type="button" className={'shared-storage-category'+(storageCategory==='All'?' selected':'')} aria-pressed={storageCategory==='All'} onClick={()=>{setStorageCategory('All');setLimit(PAGE);setOpened('')}}><span>All files</span><small>{usage.total.count} files</small></button>
     {(Object.entries(usage.categories) as [SharedFileCategory,typeof usage.total][]).map(([category,stats])=><button type="button" key={category} className={'shared-storage-category'+(storageCategory===category?' selected':'')} aria-pressed={storageCategory===category} onClick={()=>{setStorageCategory(category);setLimit(PAGE);setOpened('')}}><span>{category}</span><small>{stats.count} · {stats.knownBytes===0&&stats.unknownCount>0?'Unknown':fileSizeLabel(stats.knownBytes)}{stats.knownBytes>0&&stats.unknownCount>0?' + unknown':''}</small></button>)}
    </div>
    <p className="shared-media-summary">Largest files first. Open the original message to manage it.</p>
   </section>:usage.total.count>0&&<p className="shared-media-summary">{usage.total.count} shared files · {usage.total.knownBytes===0&&usage.total.unknownCount>0?'size unknown':fileSizeLabel(usage.total.knownBytes)+' known size'}{usage.total.unknownCount>0?' · '+usage.total.unknownCount+' unknown':''}</p>}
   {!matching.length&&<p className="accent-help">{search.trim()?(historyPartial?'No matching items in loaded messages.':'No matching items.'):(historyPartial?`No shared ${storageReview?'files':kind.toLowerCase()} in loaded messages.`:`No shared ${storageReview?'files':kind.toLowerCase()} yet.`)}</p>}
   {items.map((item,index)=>{
    const day=chatDayLabel(item.message.createdAt)
    const size=knownSharedFileSize(item.attachment)
    const Icon=item.kind==='Media'?Image:item.kind==='Audio'?Music2:item.kind==='Docs'?File:Link2
    return <div key={item.key} className="shared-media-item">{!storageReview&&day&&(index===0||chatDayLabel(items[index-1].message.createdAt)!==day)&&<span className="shared-media-date">{day}</span>}
     <article className="shared-media-row"><span className="shared-media-icon"><Icon size={21}/></span><div className="shared-media-copy">
      {item.link?<a href={item.link} target="_blank" rel="noopener noreferrer">{item.label}</a>:<button type="button" className="shared-media-file" onClick={()=>setOpened(previous=>previous===item.key?'':item.key)} aria-expanded={opened===item.key}>{item.label}</button>}
      <small>{memberName(item.message.senderId)}{item.attachment?' · '+(size===null?'Size unknown':fileSizeLabel(size)):''}{storageReview&&day?' · '+day:''}</small>
     </div><button type="button" className="icon-button" aria-label={'Go to message: '+item.label} onClick={()=>onJump(item.message.id)}><ArrowUpRight size={19}/></button></article>
     {storageReview&&archive&&archiveAllowed&&item.attachment&&<AttachmentStorageCheck key={archive.uid+':'+id+':'+item.message.id+':'+item.attachment.ticketId} uid={archive.uid} scope={scope} id={id} message={item.message.id} ticket={item.attachment.ticketId} allowed={archiveAllowed&&!loadingOlder}/>}
     {opened===item.key&&item.attachment&&<PrivateAttachment key={item.key} attachment={item.attachment} scope={scope} id={id} message={item.message.id} onOpenGallery={blob=>setGallery({id:item.message.id,blob})}/>}
    </div>
   })}
   {matching.length>limit&&<button type="button" className="secondary-button" onClick={()=>setLimit(v=>v+PAGE)}>Show more ({matching.length-limit} remaining)</button>}
  </div>
  {gallery&&<ChatAttachmentGallery key={gallery.id} items={galleryItems(messages)} selection={gallery} scope={scope} id={id} onClose={()=>setGallery(null)} hasOlder={historyPartial} onLoadOlder={onLoadOlder} loadingOlder={loadingOlder} canLoadOlder={canLoadOlder}/>}
 </section></div>
}
