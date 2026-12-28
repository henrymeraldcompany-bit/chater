import {useEffect,useRef,useState} from 'react'
import {collection,doc,onSnapshot,runTransaction,serverTimestamp,type Firestore} from 'firebase/firestore'
import {inboxReadState,type InboxReadState} from './inboxPreferences'
import {timestampToMillis} from './chat'
export type GroupReadSummary={id:string;messageId:string;stamp:number;senderId?:string;retracted?:boolean}
export function groupReadSummary(id:string,data:Record<string,unknown>):GroupReadSummary{
 const messageId=typeof data.lastMessageId==='string'?data.lastMessageId:''
 const origin=data.lastMessageOrigin as {id?:unknown;senderId?:unknown}|undefined
 return {id,messageId,stamp:timestampToMillis(data.lastMessageAt),
  senderId:messageId&&origin?.id===messageId&&typeof origin.senderId==='string'&&origin.senderId?origin.senderId:undefined,
  retracted:data.lastMessageText==='Message deleted'}
}
export function groupIsUnread(uid:string,group:GroupReadSummary,state?:InboxReadState){
 return !!state?.forceUnread||!!(group.messageId&&group.senderId&&group.senderId!==uid&&!group.retracted&&group.stamp>(state?.readAt??0))
}
export async function commitGroupReadState(db:Firestore,uid:string,groupId:string,state:InboxReadState){
 const valid=inboxReadState(state)
 if(!valid||!uid||!groupId||groupId.length>128||groupId.includes('/'))throw Error('Invalid group read state.')
 return runTransaction(db,async tx=>{
  const ref=doc(db,'users',uid,'groupReadStates',groupId)
  const snapshot=await tx.get(ref)
  const prior=inboxReadState(snapshot.data())
  if(prior&&(prior.readAt>valid.readAt||prior.readAt===valid.readAt&&prior.forceUnread===valid.forceUnread))return false
  tx.set(ref,{...valid,updatedAt:serverTimestamp()})
  return true
 })
}
export function useGroupReadStates(db:Firestore|null,uid:string){
 const [state,setState]=useState<{uid:string;rows:Record<string,InboxReadState>;ready:boolean}>({uid:'',rows:{},ready:false})
 const [pending,setPending]=useState<{uid:string;ids:string[]}>({uid:'',ids:[]})
 const pendingRef=useRef(new Set<string>())
 const current=useRef(uid);current.current=uid
 useEffect(()=>{
  setState({uid,rows:{},ready:false});pendingRef.current=new Set();setPending({uid,ids:[]})
  if(!db||!uid)return
  let active=true
  const stop=onSnapshot(collection(db,'users',uid,'groupReadStates'),{includeMetadataChanges:true},snap=>{
   if(!active||current.current!==uid)return
   if(snap.metadata?.fromCache!==false||snap.metadata.hasPendingWrites){setState(old=>({...old,ready:false}));return}
   const rows=Object.fromEntries(snap.docs.flatMap(d=>{const value=inboxReadState(d.data());return value?[[d.id,value]]:[]}))
   setState({uid,rows,ready:true})
  },()=>{if(active)setState({uid,rows:{},ready:false})})
  return()=>{active=false;stop()}
 },[db,uid])
 const rows=state.uid===uid?state.rows:{}
 const ready=!!uid&&state.uid===uid&&state.ready
 const change=async(id:string,stamp:number,forceUnread:boolean)=>{
  if(!db||!uid||!ready||pendingRef.current.has(id))return false
  const tracker=pendingRef.current
  tracker.add(id);setPending({uid,ids:[...tracker]})
  try{
   await commitGroupReadState(db,uid,id,{readAt:stamp,forceUnread})
   return true
  }catch{return false}
  finally{tracker.delete(id);if(current.current===uid&&tracker===pendingRef.current)setPending({uid,ids:[...tracker]})}
 }
 return {ready,rows,pendingIds:pending.uid===uid?pending.ids:[],change}
}
export type GroupReadControls=ReturnType<typeof useGroupReadStates>
