import {useEffect,useLayoutEffect,useRef,useState} from 'react'
import {X} from 'lucide-react'
import type {Firestore} from 'firebase/firestore'
import {type UnreadCount} from '../lib/unreadCount'
import {checkUnreadReviewPage,orderedUnreadReviewTargets,UNREAD_REVIEW_PAGE_SIZE,unreadReviewKey,type UnreadReviewTarget} from '../lib/unreadReview'
import {useInterfaceLanguage} from '../lib/interfaceLanguage'

export default function UnreadReviewPanel({db,uid,targets,onClose,onOpen,onShowCounts}:{db:Firestore;uid:string;targets:UnreadReviewTarget[];onClose:()=>void;onOpen:(target:UnreadReviewTarget)=>void;onShowCounts?:(results:Record<string,UnreadCount|null>,checkedAt:number)=>boolean}){
 const {language,t}=useInterfaceLanguage()
 const [page,setPage]=useState(0),[results,setResults]=useState<Record<string,UnreadCount|null>>({})
 const [checkedAt,setCheckedAt]=useState(0),[expired,setExpired]=useState(false)
 const [busy,setBusy]=useState(false),[cancelled,setCancelled]=useState(false)
 const active=useRef(false),operation=useRef<{cancelled:boolean}|null>(null),panel=useRef<HTMLElement>(null)
 const ordered=orderedUnreadReviewTargets(targets)
 const visible=ordered.slice(page*UNREAD_REVIEW_PAGE_SIZE,(page+1)*UNREAD_REVIEW_PAGE_SIZE)
 const pages=Math.ceil(ordered.length/UNREAD_REVIEW_PAGE_SIZE)
 useLayoutEffect(()=>{active.current=true;panel.current?.focus();return()=>{active.current=false;if(operation.current)operation.current.cancelled=true}},[])
 useEffect(()=>{
  const back=(event:Event)=>{if(!event.defaultPrevented){event.preventDefault();onClose()}}
  window.addEventListener('chater:android-back',back);return()=>window.removeEventListener('chater:android-back',back)
 },[onClose])
 const run=async()=>{
  if(!active.current||operation.current||!visible.length)return
  const started=Date.now(),token={cancelled:false};operation.current=token;setBusy(true);setCancelled(false);setResults({});setCheckedAt(started);setExpired(false)
  const current=()=>active.current&&operation.current===token&&!token.cancelled
  try{await checkUnreadReviewPage(db,uid,visible,current,({target,result})=>{if(current())setResults(old=>({...old,[unreadReviewKey(target)]:result}))})}
  finally{if(operation.current===token){operation.current=null;if(active.current){setBusy(false);if(!token.cancelled&&(Date.now()-started>=60000||Date.now()<started))setExpired(true)}}}
 }
 const stop=()=>{if(operation.current){operation.current.cancelled=true;setCancelled(true);setResults({})}}
 const navigate=(next:number)=>{if(busy||next<0||next>=pages)return;setPage(next);setResults({});setCancelled(false);setExpired(false)}
 const completed=visible.filter(target=>Object.prototype.hasOwnProperty.call(results,unreadReviewKey(target))).length
 const hasResult=completed>0
 // The badge deadline starts before any reads, not when the results arrive.
 // A single local timer removes the action even if nobody taps it.
 useEffect(()=>{
  if(busy||cancelled||expired||!hasResult||!onShowCounts)return
  const elapsed=Date.now()-checkedAt
  if(elapsed<0||elapsed>=60000){setExpired(true);return}
  const expire=()=>setExpired(true)
  const timer=window.setTimeout(expire,60000-elapsed)
  const refreshTime=()=>{if(Date.now()-checkedAt>=60000||Date.now()<checkedAt)expire()}
  window.addEventListener('focus',refreshTime);document.addEventListener('visibilitychange',refreshTime)
  return()=>{window.clearTimeout(timer);window.removeEventListener('focus',refreshTime);document.removeEventListener('visibilitychange',refreshTime)}
 },[busy,cancelled,expired,hasResult,checkedAt,onShowCounts])
 const hasUnread=visible.some(target=>{const result=results[unreadReviewKey(target)];return !!result&&(result.count>0||result.manualUnread)})
 return <section ref={panel} tabIndex={-1} className="group-editor unread-review" aria-label={t('Unread review')} lang={language}>
  <div className="groups-heading"><div><p className="eyebrow">{t('UNREAD MESSAGES')}</p><h2>{t('Review unread counts')}</h2></div><button type="button" className="icon-button" aria-label={t('Close unread review')} onClick={onClose}><X size={18}/></button></div>
  <p className="accent-help">{t('Check non-archived chats and groups, including chats whose latest message is yours. Nothing is marked as read.')}</p>
  <small className="accent-help">{t('Each check reads up to four chats and 100 recent records per chat. Counts are snapshots, not live totals.')}</small>
  <small className="accent-help">{t('Changes in confirmed chat state reset this review.')}</small>
  {!ordered.length?<p role="status">{t('No confirmed chats to check.')}</p>:<>
   <div className="unread-review-page"><span>{t('Page')} {page+1} / {pages}</span><span>{ordered.length} {t('chats to review')}</span></div>
   <ul className="unread-review-rows" aria-label={t('Chat counts')}>
    {visible.map(target=>{
     const key=unreadReviewKey(target),checked=Object.prototype.hasOwnProperty.call(results,key),result=results[key]
     return <li key={key}><div><strong>{target.name}</strong><small>{target.scope==='group'?t('Group chat'):t('Private chat')}</small></div><div className="unread-review-result">
      {!checked?<span>{t('Not checked')}</span>:!result?<span>{t('Could not confirm')}</span>:<>
       <span className={result.count>0?'unread-review-count':''}>{result.limited?(result.count>0?t('At least')+' '+result.count:t('Incomplete check')):result.count+' '+(result.count===1?t('unread message'):t('unread messages'))}</span>
       {result.manualUnread&&<small>{t('Marked unread')}</small>}
       {result.limited&&result.count>0&&<small>{t('Incomplete check')}</small>}
      </>}
      {checked&&result&&(result.count>0||result.manualUnread)&&<button type="button" className="text-button" disabled={busy} aria-label={t('Open reviewed chat ')+target.name} onClick={()=>onOpen(target)}>{t('Open chat')}</button>}
     </div></li>
    })}
   </ul>
   <div role="status" aria-live="polite">{expired?t('Check expired. Refresh this page.'):cancelled?t('Check cancelled. No counts retained.'):busy?completed+' / '+visible.length+' '+t('checked'):hasResult?t('Results at the time of this check. Refresh to check again.'):' '}</div>
   {busy?<button type="button" className="secondary-button" disabled={cancelled} onClick={stop}>{t('Cancel check')}</button>:<button type="button" className="primary-button" onClick={()=>void run()}>{hasResult?t('Refresh this page'):t('Check this page')}</button>}
   {onShowCounts&&!busy&&!cancelled&&!expired&&completed===visible.length&&hasUnread&&<button type="button" className="secondary-button" onClick={()=>{if(!onShowCounts(results,checkedAt))setExpired(true)}}>{t('Show checked counts in inbox')}</button>}
   {pages>1&&<div className="moment-photo-toolbar"><button type="button" disabled={busy||page===0} onClick={()=>navigate(page-1)}>{t('Previous page')}</button><button type="button" disabled={busy||page+1>=pages} onClick={()=>navigate(page+1)}>{t('Next page')}</button></div>}
  </>}
 </section>
}
