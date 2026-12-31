import {useInterfaceLanguage} from '../lib/interfaceLanguage'
import {useEffect,useRef,useState} from 'react'
import {Heart,Phone,Video,UserRound} from 'lucide-react'
import {collection,doc,documentId,getDocFromServer,limit,onSnapshot,orderBy,query,runTransaction,serverTimestamp,startAfter,where} from 'firebase/firestore'
import {firestoreDb} from '../lib/firebase'
import {createConversationId,type ChatUser} from '../lib/chat'
import type {CallKind} from '../lib/calls'
import {resolveChaterMedia} from '../lib/media'

const PAGE=20
type FavoritePage={ids:string[];cursor:string;hasMore:boolean;confirmed:boolean}
type Props={uid:string;blocked:string[];blocksReady:boolean;onCall:(user:ChatUser,kind:CallKind)=>void;onManage:()=>void}

export default function CallFavorites(props:Props){
 return <FavoriteList key={props.uid} {...props}/>
}
function FavoriteList({uid,blocked,blocksReady,onCall,onManage}:Props){
 const {language,t,systemNotice}=useInterfaceLanguage()
 const db=firestoreDb
 const [cursors,setCursors]=useState<string[]>([''])
 const cursor=cursors.at(-1)||''
 const [page,setPage]=useState<FavoritePage|null>(null)
 const [profiles,setProfiles]=useState<ChatUser[]|null>(null)
 const [notice,setNotice]=useState('')
 const [waiting,setWaiting]=useState(false)
 const [writeNotice,setWriteNotice]=useState('')
 const [retry,setRetry]=useState(0)
 const [busy,setBusy]=useState('')
 const pending=useRef(false)
 const owner=useRef(uid)
 owner.current=uid
 const blockKey=JSON.stringify([...new Set(blocked)].sort())
 const blockedSet=useRef(new Set(blocked))
 blockedSet.current=new Set(blocked)
 const eligible=useRef({blocksReady,page})
 eligible.current={blocksReady,page}
 useEffect(()=>{
  setPage(null);setProfiles(null);setNotice('');setWaiting(false)
  if(!db||!uid){setNotice('Sign in to see your favorites.');return}
  let active=true
  const stop=onSnapshot(query(collection(db,'users',uid,'inboxPreferences'),where('favorite','==',true),orderBy(documentId()),...(cursor?[startAfter(cursor)]:[]),limit(PAGE+1)),{includeMetadataChanges:true},snap=>{
   if(!active)return
   if(snap.metadata?.fromCache!==false||snap.metadata?.hasPendingWrites){
    eligible.current.page=null;setWaiting(true);setPage(old=>old?{...old,confirmed:false}:null);setProfiles(null);return
   }
   const ids=snap.docs.slice(0,PAGE).map(item=>item.id)
   const next={ids,cursor:ids.at(-1)||'',hasMore:snap.docs.length>PAGE,confirmed:true}
   eligible.current.page=next
   setNotice('');setWaiting(false)
   // Preserve an already loaded identical page rather than refetch every profile
   // for metadata changes to unrelated organization settings.
   setPage(old=>old?.confirmed&&old.hasMore===next.hasMore&&old.ids.join('|')===ids.join('|')?old:next)
  },()=>{if(active){eligible.current.page=null;setPage(null);setProfiles(null);setNotice('Could not load your favorites.')}})
  return()=>{active=false;stop()}
 },[db,uid,cursor,retry])
 useEffect(()=>{
  setProfiles(null)
  if(!db||!page?.confirmed||!blocksReady)return
  let active=true
  const ids=page.ids.filter(id=>id!==uid&&!blockedSet.current.has(id))
  if(!ids.length){setProfiles([]);return}
  void Promise.all(ids.map(async id=>{
   try{
    const thread=await getDocFromServer(doc(db,'conversations',createConversationId(uid,id)))
    const members=thread.data()?.participants
    if(!thread.exists()||!Array.isArray(members)||members.length!==2||!members.includes(uid)||!members.includes(id))return {profile:null,failed:false}
    if(!active||blockedSet.current.has(id))return {profile:null,failed:false}
    const result=await getDocFromServer(doc(db,'users',id))
    if(!result.exists())return {profile:null,failed:false}
    const p=result.data()||{}
    const username=typeof p.username==='string'?p.username.slice(0,20):''
    const user:ChatUser={uid:id,username,displayName:(typeof p.displayName==='string'?p.displayName.trim().slice(0,60):'')||username||'Chater member',photoURL:typeof p.photoURL==='string'&&/^https:\/\//i.test(p.photoURL)?p.photoURL.slice(0,2048):''}
    return {profile:user,failed:false}
   }catch{return {profile:null,failed:true}}
  })).then(results=>{
   if(!active)return
   setProfiles(results.flatMap(r=>r.profile?[r.profile]:[]))
   if(results.some(r=>r.failed))setNotice('Some favorites could not be verified. Retry to load them.')
  })
  return()=>{active=false}
 },[db,uid,page,blocksReady,blockKey])
 const usable=!!page?.confirmed&&blocksReady&&profiles!==null
 const rows=usable?profiles.filter(p=>page.ids.includes(p.uid)&&!blockedSet.current.has(p.uid)):[]
 const jump=(next:string[])=>{eligible.current.page=null;setProfiles(null);setPage(null);setCursors(next)}
 const canAct=(id:string)=>eligible.current.blocksReady&&eligible.current.page?.confirmed&&eligible.current.page.ids.includes(id)&&!blockedSet.current.has(id)&&!!uid
 async function remove(id:string){
  if(!db||!canAct(id)||pending.current)return
  pending.current=true;setBusy(id);setWriteNotice('')
  try{
   const ref=doc(db,'users',uid,'inboxPreferences',id)
   await runTransaction(db,async tx=>{
    const snap=await tx.get(ref)
    if(snap.exists()&&snap.data().favorite===true)tx.set(ref,{favorite:false,updatedAt:serverTimestamp()},{merge:true})
   })
   if(owner.current===uid)setWriteNotice('Removed from favorites.')
  }catch{if(owner.current===uid)setWriteNotice('Could not remove this favorite. Check your connection.')}
  finally{pending.current=false;if(owner.current===uid)setBusy('')}
 }
 return <section className="call-favorites" lang={language} aria-label={t("Favorite call contacts")}>
  <p className="accent-help">{t("Favorites are shared with your Chats list and synced to your Chater account.")}</p>
  <button type="button" className="secondary-button" onClick={onManage}><Heart size={17}/>{t("Choose favorites in Chats")}</button>
  {notice&&<div className="call-favorites-notice"><p role="status">{systemNotice(notice)}</p><button type="button" className="text-button" onClick={()=>{jump(['']);setRetry(n=>n+1)}}>{t("Retry")}</button></div>}
  {writeNotice&&<p role="status" className="accent-help">{systemNotice(writeNotice)}</p>}
  {!usable&&!notice&&<p role="status" className="accent-help">{waiting||page&&!page.confirmed||!blocksReady?t("Waiting for server confirmation…"):t("Loading favorites…")}</p>}
  {usable&&rows.length===0&&!notice&&<div className="recent-calls-empty"><div className="recent-calls-icon"><Heart size={26}/></div><strong>{cursors.length===1&&!page.ids.length?t("No favorite contacts yet"):t("No available favorite contacts on this page")}</strong><p>{t("In Chats, open a chat's options and select Add to favorites.")}</p></div>}
  {rows.map(p=><div key={p.uid} className="chater-call-picker-row">
   <span className="profile-avatar">{p.photoURL?<img src={resolveChaterMedia(p.photoURL)} alt=""/>:<UserRound size={18}/>}</span>
   <span className="account-switch-copy"><strong>{p.displayName}</strong><small>@{p.username}</small></span>
   <button className="icon-button" type="button" disabled={!!busy} aria-label={t('Voice call ')+p.displayName} onClick={()=>{if(canAct(p.uid))onCall(p,'voice')}}><Phone size={19}/></button>
   <button className="icon-button" type="button" disabled={!!busy} aria-label={t('Video call ')+p.displayName} onClick={()=>{if(canAct(p.uid))onCall(p,'video')}}><Video size={19}/></button>
   <button className="icon-button favorite-remove" type="button" disabled={!!busy} aria-label={t('Remove ')+p.displayName+t(' from favorites')} onClick={()=>void remove(p.uid)}><Heart size={19} fill="currentColor"/></button>
  </div>)}
  <nav className="call-history-filters" aria-label={t("Favorite contact pages")}>
   {cursors.length>1&&<button type="button" disabled={!!busy} onClick={()=>jump(cursors.slice(0,-1))}>{t("Previous favorites")}</button>}
   {page?.hasMore&&<button type="button" disabled={!usable||!!busy} onClick={()=>{if(page.confirmed&&page.cursor)jump([...cursors,page.cursor])}}>{t("More favorites")}</button>}
  </nav>
 </section>
}
