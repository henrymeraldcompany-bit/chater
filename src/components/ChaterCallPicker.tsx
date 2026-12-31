import {useInterfaceLanguage} from '../lib/interfaceLanguage'
import {resolveChaterMedia} from '../lib/media'
import {useEffect,useState} from 'react'
import {Phone,Video,UserRound} from 'lucide-react'
import {collection,doc,getDoc,getDocs,query,where} from 'firebase/firestore'
import {firestoreDb} from '../lib/firebase'
import type {ChatUser} from '../lib/chat'
import type {CallKind} from '../lib/calls'
export default function ChaterCallPicker({uid,blocked,onCall,mode='call'}:{uid:string;blocked:string[];mode?:'call'|'schedule'|'invite';onCall:(target:ChatUser,kind:CallKind)=>void}){
 const {language,t,systemNotice}=useInterfaceLanguage()
 const [peers,setPeers]=useState<ChatUser[]>([])
 const [search,setSearch]=useState('')
 const [loading,setLoading]=useState(true)
 const [notice,setNotice]=useState('')
 useEffect(()=>{
  if(!firestoreDb){setLoading(false);return}
  const db=firestoreDb
  let active=true
  void getDocs(query(collection(db,'conversations'),where('participants','array-contains',uid))).then(async snapshot=>{
   const ids=[...new Set(snapshot.docs.flatMap(item=>{const p=item.data().participants;return Array.isArray(p)?p.filter(id=>typeof id==='string'&&id!==uid):[]}))] as string[]
   const profiles=await Promise.all(ids.map(async id=>{
     try{const p=await getDoc(doc(db,'users',id));if(!p.exists())return null;const d=p.data();return {uid:id,displayName:String(d.displayName||d.username||'Chater member'),username:String(d.username||''),photoURL:String(d.photoURL||'')}}catch{return null}
   }))
   if(active)setPeers(profiles.filter((item):item is ChatUser=>!!item))
  }).catch(()=>{if(active)setNotice('Your chats could not be loaded.')}).finally(()=>{if(active)setLoading(false)})
  return()=>{active=false}
 },[uid])
 const choices=peers.filter(p=>!blocked.includes(p.uid)&&(p.displayName+' '+p.username).toLowerCase().includes(search.trim().toLowerCase()))
 return <section className="chater-call-picker" lang={language} aria-label={mode==='invite'?t("Choose a contact for call link"):mode==='schedule'?t("Choose a contact to schedule a call"):t("Call a Chater contact")}><h3>{mode==='invite'?t("Create invitation for a contact"):mode==='schedule'?t("Choose a Chater contact"):t("Chater call")}</h3><p className="accent-help">{mode==='invite'?t("Select the contact and call type. No call starts now."):mode==='schedule'?t("Choose voice or video to save the reminder."):t("Choose someone you have already chatted with. They must be online in Chater to answer.")}</p><label className="search-box"><input type="search" aria-label={t("Search call contacts")} placeholder={t("Search chats")} value={search} onChange={e=>setSearch(e.target.value)}/></label>{loading?<p role="status">{t("Loading chats…")}</p>:notice?<p role="status">{systemNotice(notice)}</p>:!choices.length?<p className="accent-help">{t("No available chats. Start a conversation first.")}</p>:choices.map(p=><div className="chater-call-picker-row" key={p.uid}><span className="profile-avatar">{p.photoURL?<img src={resolveChaterMedia(p.photoURL)} alt=""/>:<UserRound size={18}/>}</span><span className="account-switch-copy"><strong>{p.displayName}</strong><small>@{p.username}</small></span><button type="button" className="icon-button" aria-label={(mode==='invite'?t("Create voice link for "):mode==='schedule'?t("Schedule voice call with "):t("Voice call "))+p.displayName} onClick={()=>onCall(p,'voice')}><Phone size={19}/></button><button type="button" className="icon-button" aria-label={(mode==='invite'?t("Create video link for "):mode==='schedule'?t("Schedule video call with "):t("Video call "))+p.displayName} onClick={()=>onCall(p,'video')}><Video size={19}/></button></div>)}</section>
}
