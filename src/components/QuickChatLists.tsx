import {useEffect,useRef,useState} from 'react'
import {X} from 'lucide-react'
import type {Firestore} from 'firebase/firestore'
import {CHAT_LIST_PEER_LIMIT,saveChatList,useChatLists,type ChatList} from '../lib/chatLists'

export type ListTarget={kind:'peer'|'group';id:string;name:string}
type Props={db:Firestore;uid:string;target:ListTarget;available:boolean;lists:ChatList[];ready:boolean;notice:string;onRetry:()=>void;onClose:()=>void}
export function listHasTarget(list:ChatList,target:ListTarget) {
 return (target.kind==='group'?list.groupIds??[]:list.peerUids).includes(target.id)
}
export function listTargetDraft(list:ChatList,target:ListTarget,include:boolean){
 const change=(ids:string[])=>include?Array.from(new Set([...ids,target.id])):ids.filter(id=>id!==target.id)
 return {name:list.name,peerUids:target.kind==='peer'?change(list.peerUids):list.peerUids,groupIds:target.kind==='group'?change(list.groupIds??[]):list.groupIds??[]}
}
export default function QuickChatLists({db,uid,target,available,lists,ready,notice,onRetry,onClose}:Props){
 const [busy,setBusy]=useState(false)
 const [feedback,setFeedback]=useState('')
 const [error,setError]=useState('')
 const [waiting,setWaiting]=useState<{key:string;revision:number}|null>(null)
 const inFlight=useRef(false), mounted=useRef(false)
 const latest=useRef({uid,available,ready,target})
 latest.current={uid,available,ready,target}
 const panel=useRef<HTMLElement>(null),closeButton=useRef<HTMLButtonElement>(null)
 useEffect(()=>{mounted.current=true;panel.current?.scrollIntoView?.({block:'nearest'});closeButton.current?.focus();return()=>{mounted.current=false}},[])
 useEffect(()=>{
  if(!waiting||!ready)return
  const row=lists.find(row=>row.key===waiting.key)
  if(!row||row.revision>=waiting.revision)setWaiting(null)
 },[waiting,ready,lists])
 useEffect(()=>{
  const back=(e:Event)=>{if(!e.defaultPrevented){e.preventDefault();onClose()}}
  window.addEventListener('chater:android-back',back);return()=>window.removeEventListener('chater:android-back',back)
 },[onClose])
 async function change(list:ChatList){
  if(!ready||!available||inFlight.current||waiting)return
  const include=!listHasTarget(list,target)
  if(include&&list.peerUids.length+(list.groupIds?.length??0)>=CHAT_LIST_PEER_LIMIT)return
  inFlight.current=true;setBusy(true);setFeedback('');setError('')
  try{
   await saveChatList(db,uid,list.id,list,listTargetDraft(list,target,include),()=>mounted.current&&latest.current.uid===uid&&latest.current.available&&latest.current.ready&&latest.current.target.id===target.id&&latest.current.target.kind===target.kind)
   if(mounted.current){setWaiting({key:list.key,revision:list.revision+1});setFeedback(include?'Added to '+list.name+'.':'Removed from '+list.name+'.')}
  }catch(e){if(mounted.current)setError(e instanceof Error&&e.message.startsWith('List changed')?'List changed on another device. Review its current selection and try again.':'Could not update this list. Check your connection and try again.')}
  finally{inFlight.current=false;if(mounted.current)setBusy(false)}
 }
 return <section ref={panel} className="chat-list-manager quick-chat-lists" aria-label="Assign chat to lists">
  <header><h2>Lists for {target.name}</h2><button ref={closeButton} type="button" className="icon-button" aria-label="Close list assignment" onClick={onClose}><X size={19}/></button></header>
  <p>Only you see these lists. Changes do not affect chats or group membership.</p>
  {!available?<p role="status">This chat is no longer available.</p>:!ready?<p role="status">{notice||'Syncing your lists…'} <button type="button" className="text-button" disabled={busy} onClick={()=>{setWaiting(null);onRetry()}}>Retry</button></p>:<>
   {lists.length===0?<p>No private lists yet. Create one in Chats → My lists.</p>:lists.map(list=>{
    const included=listHasTarget(list,target),full=list.peerUids.length+(list.groupIds?.length??0)>=CHAT_LIST_PEER_LIMIT
    return <div className="quick-list-row" key={list.key}><span><strong>{list.name}</strong><small>{included?'Included':full?'List is full':'Not included'}</small></span><button type="button" className="secondary-button" aria-label={(included?'Remove from ':'Add to ')+list.name} disabled={busy||!!waiting||!included&&full} onClick={()=>void change(list)}>{included?'Remove':'Add'}</button></div>
   })}
  </>}
  {feedback&&<p role="status">{feedback}</p>}
  {error&&<p role="alert">{error}</p>}
 </section>
}
export function GroupQuickChatLists(props:Omit<Props,'lists'|'ready'|'notice'|'onRetry'>){
 const [retry,setRetry]=useState(0)
 const lists=useChatLists(props.db,props.available?props.uid:'',retry)
 return <QuickChatLists {...props} lists={lists.lists} ready={lists.ready} notice={lists.notice} onRetry={()=>setRetry(i=>i+1)}/>
}
