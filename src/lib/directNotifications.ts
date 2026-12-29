import {useEffect,useRef,useState} from 'react'
import {collection,doc,getDocFromServer,onSnapshot,query,serverTimestamp,setDoc,where} from 'firebase/firestore'
import {firestoreDb} from './firebase'
import {createConversationId,timestampToMillis,type ChatUser} from './chat'

type Summary={id:string;peer:string;messageId:string;sender:string;stamp:number;created:number}
type Prefs={uid:string;values:Record<string,boolean>;ready:boolean}
type Blocks={uid:string;ids:string[];ready:boolean}
export type DirectAlert=Summary&{user:ChatUser}
const FRESH_MS=30000

// The old setting was shared by the pair on this device. Honor a legacy
// mute conservatively until this account explicitly sets its own choice.
export function legacyDirectMute(uid:string,peer:string){
 try{return localStorage.getItem('chater:chat-muted:'+createConversationId(uid,peer))==='true'}catch{return false}
}
export function directMuted(uid:string,peer:string,values:Record<string,boolean>){
 return Object.hasOwn(values,peer)?values[peer]:legacyDirectMute(uid,peer)
}
export function directCandidates(previous:Map<string,Summary>|null,rows:Summary[],baseline:number,uid:string,now=Date.now()){
 if(!previous)return []
 return rows.filter(row=>{
  const old=previous.get(row.id)
  return !!row.messageId&&row.sender===row.peer&&row.peer!==uid&&row.stamp<=now+2000&&now-row.stamp<=FRESH_MS&&
   (old?row.messageId!==old.messageId&&row.stamp>old.stamp:row.created>=baseline&&row.created<=row.stamp)
 }).sort((a,b)=>b.stamp-a.stamp)
}
export function useDirectNotifications(uid:string,activePeer:string,quiet=false){
 const db=firestoreDb
 const [prefs,setPrefs]=useState<Prefs>({uid:'',values:{},ready:false})
 const [blocks,setBlocks]=useState<Blocks>({uid:'',ids:[],ready:false})
 const [pending,setPending]=useState<{uid:string;peer:string}|null>(null)
 const [peerFeed,setPeerFeed]=useState<{uid:string;ids:string[];ready:boolean}>({uid:'',ids:[],ready:false})
 const [alert,setAlert]=useState<{uid:string;value:DirectAlert}|null>(null)
 const ready=!!uid&&prefs.uid===uid&&prefs.ready
 const values=prefs.uid===uid?prefs.values:{}
 const blockReady=!!uid&&blocks.uid===uid&&blocks.ready
 const blocked=blocks.uid===uid?blocks.ids:[]
 const pendingPeer=pending?.uid===uid?pending.peer:''
 const quietRevision=useRef({quiet,revision:0})
 if(quietRevision.current.quiet!==quiet)quietRevision.current={quiet,revision:quietRevision.current.revision+1}
 const current=useRef({uid,activePeer,quiet,ready,values,blockReady,blocked,pendingPeer})
 current.current={uid,activePeer,quiet,ready,values,blockReady,blocked,pendingPeer}
 useEffect(()=>{
  setPrefs({uid,values:{},ready:false});setBlocks({uid,ids:[],ready:false});setPending(null);setAlert(null)
  if(!db||!uid)return
  let active=true
  const stopPrefs=onSnapshot(collection(db,'users',uid,'directMutes'),{includeMetadataChanges:true},snap=>{
   if(!active)return
   if(snap.metadata?.fromCache!==false||snap.metadata?.hasPendingWrites){current.current.ready=false;setPrefs(old=>({...old,ready:false}));return}
   const values=Object.fromEntries(snap.docs.flatMap(item=>{const d=item.data();return d.peerUid===item.id&&typeof d.muted==='boolean'?[[item.id,d.muted]]:[]}))
   current.current={...current.current,ready:true,values}
   setPrefs({uid,values,ready:true})
  },()=>{if(active){current.current.ready=false;setPrefs(old=>({...old,ready:false}))}})
  const stopBlocks=onSnapshot(collection(db,'users',uid,'blocked'),{includeMetadataChanges:true},snap=>{
   if(!active)return
   if(snap.metadata?.fromCache!==false||snap.metadata?.hasPendingWrites){current.current.blockReady=false;setBlocks(old=>({...old,ready:false}));return}
   const ids=snap.docs.map(item=>item.id)
   current.current={...current.current,blockReady:true,blocked:ids}
   setBlocks({uid,ids,ready:true})
  },()=>{if(active){current.current.blockReady=false;setBlocks(old=>({...old,ready:false}))}})
  return()=>{active=false;stopPrefs();stopBlocks()}
 },[db,uid])
 const changeMute=async(peer:string,mute:boolean)=>{
  if(!db||!uid||!current.current.ready||current.current.pendingPeer)throw Error('Wait for chat preferences to sync.')
  current.current={...current.current,pendingPeer:peer};setPending({uid,peer})
  try{
   await setDoc(doc(db,'users',uid,'directMutes',peer),{peerUid:peer,muted:mute,updatedAt:serverTimestamp()})
  }finally{if(current.current.uid===uid){current.current.pendingPeer='';setPending(null)}}
 }
 useEffect(()=>{
  setPeerFeed({uid,ids:[],ready:false})
  if(!db||!uid)return
  let active=true,previous:Map<string,Summary>|null=null,baseline=0
  const eligible=(peer:string)=>{
   const c=current.current
   return active&&c.uid===uid&&!c.quiet&&c.ready&&c.blockReady&&!c.pendingPeer&&!c.blocked.includes(peer)&&!directMuted(uid,peer,c.values)&&c.activePeer!==peer&&document.visibilityState==='visible'
  }
  const stop=onSnapshot(query(collection(db,'conversations'),where('participants','array-contains',uid)),{includeMetadataChanges:true},snap=>{
   if(!active)return
   if(snap.metadata?.fromCache!==false){previous=null;setAlert(null);setPeerFeed({uid,ids:[],ready:false});return}
   if(snap.metadata.hasPendingWrites){
    // Retain only the last server-confirmed peer set on optimistic inbox
    // writes. Never promote a new pending peer or restart all Moment
    // listeners merely because a confirmed chat sends a message.
    previous=null;setAlert(null);return
   }
   const rows=snap.docs.flatMap(item=>{
    const d=item.data()
    const peer=Array.isArray(d.participants)&&d.participants.length===2&&d.participants.includes(uid)?d.participants.find((x:unknown)=>typeof x==='string'&&x!==uid):''
    return peer&&item.id===createConversationId(uid,peer)?[{id:item.id,peer,messageId:typeof d.lastMessageId==='string'?d.lastMessageId:'',sender:d.lastMessageSenderId,stamp:timestampToMillis(d.lastMessageAt),created:timestampToMillis(d.createdAt)} as Summary]:[]
   })
   const peers=[...new Set(rows.slice().sort((a,b)=>b.stamp-a.stamp||a.peer.localeCompare(b.peer)).map(row=>row.peer))].slice(0,12)
   setPeerFeed(old=>old.uid===uid&&old.ready&&old.ids.join('|')===peers.join('|')?old:{uid,ids:peers,ready:true})
   const hits=directCandidates(previous,rows,baseline,uid)
   if(!previous)baseline=Date.now()
   previous=new Map(rows.map(r=>[r.id,r]))
   setAlert(old=>old?.uid===uid&&!previous?.has(old.value.id)?null:old)
   const alertRevision=quietRevision.current.revision
   void (async()=>{
    for(const row of hits.filter(r=>eligible(r.peer)).slice(0,3)){
     try{
      const message=await getDocFromServer(doc(db,'conversations',row.id,'messages',row.messageId))
      const d=message.data()
      const stillEligible=()=>quietRevision.current.revision===alertRevision&&eligible(row.peer)&&previous?.get(row.id)?.messageId===row.messageId&&Date.now()-row.stamp<=FRESH_MS
      if(!stillEligible()||!message.exists()||!d||d.senderId!==row.peer||d.recipientId!==uid||d.deletedAt||timestampToMillis(d.createdAt)!==row.stamp)continue
      // Only public profile fields, never a message preview in the alert.
      const profile=await getDocFromServer(doc(db,'users',row.peer))
      if(!stillEligible()||!profile.exists())continue
      const info=profile.data()||{}
      const username=typeof info.username==='string'?info.username.slice(0,20):''
      const user:ChatUser={uid:row.peer,username,displayName:(typeof info.displayName==='string'?info.displayName.trim().slice(0,60):'')||username||'Chater member',photoURL:typeof info.photoURL==='string'&&/^https:\/\//i.test(info.photoURL)?info.photoURL.slice(0,2048):''}
      setAlert(old=>old?.uid===uid&&old.value.stamp>row.stamp?old:{uid,value:{...row,user}});break
     }catch{/* A denied, missing or unconfirmed record never raises an alert. */}
    }
   })()
  },()=>{if(active){previous=null;setAlert(null);setPeerFeed({uid,ids:[],ready:false})}})
  const visibility=()=>{if(document.visibilityState!=='visible'){previous=null;setAlert(null)}}
  document.addEventListener('visibilitychange',visibility)
  return()=>{active=false;stop();document.removeEventListener('visibilitychange',visibility)}
 },[db,uid])
 const visibleAlert=alert?.uid===uid&&!quiet&&ready&&blockReady&&!pendingPeer&&alert.value.peer!==activePeer&&!blocked.includes(alert.value.peer)&&!directMuted(uid,alert.value.peer,values)?alert.value:null
 useEffect(()=>{if(!alert)return;const t=window.setTimeout(()=>setAlert(old=>old===alert?null:old),10000);return()=>clearTimeout(t)},[alert])
 useEffect(()=>{if(alert&&!visibleAlert)setAlert(null)},[alert,visibleAlert])
 return {ready,blockReady,blocked,mutedIds:[...new Set([...Object.keys(values),...(peerFeed.uid===uid&&peerFeed.ready?peerFeed.ids:[])])].filter(peer=>directMuted(uid,peer,values)),recentPeers:peerFeed.uid===uid&&peerFeed.ready?peerFeed.ids:[],peerFeedReady:peerFeed.uid===uid&&peerFeed.ready,pendingPeer,isMuted:(peer:string)=>directMuted(uid,peer,values),changeMute,alert:visibleAlert,dismiss:()=>setAlert(null)}
}
export type DirectNotificationControls=Pick<ReturnType<typeof useDirectNotifications>,'ready'|'pendingPeer'|'isMuted'|'changeMute'>
