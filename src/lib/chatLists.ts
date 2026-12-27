import {useEffect,useState} from 'react'
import {collection,deleteDoc,doc,getDocsFromServer,limit,onSnapshot,query,runTransaction,serverTimestamp,type Firestore} from 'firebase/firestore'

export const CHAT_LIST_LIMIT=10
export const CHAT_LIST_PEER_LIMIT=30
export const CHAT_LIST_NAME_LIMIT=40
export const CHAT_LIST_SLOTS=Array.from({length:CHAT_LIST_LIMIT},(_,i)=>String(i))
export type ChatList={id:string;key:string;revision:number;name:string;peerUids:string[];groupIds?:string[]}
export type ChatListDraft={name:string;peerUids:string[];groupIds?:string[]}
const validPeer=(peer:unknown):peer is string=>typeof peer==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(peer)
export function validChatListDraft(draft:ChatListDraft,uid:string){
 const groups=draft.groupIds??[]
 return Array.isArray(groups)&&new Set(groups).size===groups.length&&groups.every(validPeer)&&draft.name.trim().length>0&&draft.name.trim().length<=CHAT_LIST_NAME_LIMIT&&
  draft.peerUids.length+groups.length<=CHAT_LIST_PEER_LIMIT&&new Set(draft.peerUids).size===draft.peerUids.length&&
  draft.peerUids.every(peer=>validPeer(peer)&&peer!==uid)
}
export function readChatList(id:string,data:unknown,uid:string):ChatList|null{
 if(!CHAT_LIST_SLOTS.includes(id)||!data||typeof data!=='object')return null
 const d=data as Record<string,unknown>
 if(typeof d.key!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(d.key)||typeof d.revision!=='number'||!Number.isSafeInteger(d.revision)||d.revision<1||typeof d.name!=='string'||!Array.isArray(d.peerUids)||('groupIds' in d&&!Array.isArray(d.groupIds))||!validChatListDraft({name:d.name,peerUids:d.peerUids,groupIds:d.groupIds as string[]|undefined},uid))return null
 return {id,key:d.key,revision:d.revision,name:d.name,peerUids:d.peerUids,...(Array.isArray(d.groupIds)?{groupIds:d.groupIds}:{})}
}
export async function saveChatList(db:Firestore,uid:string,id:string,previous:ChatList|null,draft:ChatListDraft,active:()=>boolean){
 if(!CHAT_LIST_SLOTS.includes(id)||!validChatListDraft(draft,uid))throw Error('Invalid list.')
 const ref=doc(db,'users',uid,'chatLists',id)
 const key=previous?.key??crypto.randomUUID()
 await runTransaction(db,async tx=>{
  const snap=await tx.get(ref)
  const current=snap.exists()?readChatList(id,snap.data(),uid):null
  if(!active())throw Error('Account or panel changed.')
  if(previous?(!current||current.key!==previous.key||current.revision!==previous.revision):snap.exists())throw Error('List changed on another device. Reopen it and try again.')
  tx.set(ref,{name:draft.name.trim(),peerUids:draft.peerUids,groupIds:draft.groupIds??[],key,revision:(previous?.revision??0)+1,updatedAt:serverTimestamp()})
 })
}
export async function removeChatList(db:Firestore,uid:string,previous:ChatList,active:()=>boolean){
 const ref=doc(db,'users',uid,'chatLists',previous.id)
 await runTransaction(db,async tx=>{
  const snap=await tx.get(ref),current=snap.exists()?readChatList(previous.id,snap.data(),uid):null
  if(!active())throw Error('Account or panel changed.')
  if(!current||current.key!==previous.key||current.revision!==previous.revision)throw Error('List changed on another device. Reopen it and try again.')
  tx.delete(ref)
 })
}
/** Only ever 10 deterministic per-account slots, never reads shared chats. */
export async function deleteChatLists(db:Firestore,uid:string){
 const rows=await getDocsFromServer(query(collection(db,'users',uid,'chatLists'),limit(CHAT_LIST_LIMIT)))
 await Promise.all(rows.docs.map(row=>deleteDoc(doc(db,'users',uid,'chatLists',row.id))))
}
export type ListState={key:string;lists:ChatList[];ready:boolean;notice:string}
export function useChatLists(db:Firestore|null,uid:string,retry:number){
 const key=JSON.stringify([uid,retry])
 const [state,setState]=useState<ListState>({key:'',lists:[],ready:false,notice:''})
 useEffect(()=>{
  setState({key,lists:[],ready:false,notice:''})
  if(!db||!uid)return
  let active=true
  const stop=onSnapshot(query(collection(db,'users',uid,'chatLists'),limit(CHAT_LIST_LIMIT)),{includeMetadataChanges:true},snap=>{
   if(!active)return
   if(snap.metadata?.fromCache!==false||snap.metadata.hasPendingWrites===true){
    setState({key,lists:[],ready:false,notice:'Connect to sync your private lists.'});return
   }
   const lists=snap.docs.flatMap(row=>{const list=readChatList(row.id,row.data(),uid);return list?[list]:[]})
   if(lists.length!==snap.docs.length){setState({key,lists:[],ready:false,notice:'Chat lists could not be verified. Reopen Chats to retry.'});return}
   setState({key,lists:lists.sort((a,b)=>Number(a.id)-Number(b.id)),ready:true,notice:''})
  },()=>{if(active)setState({key,lists:[],ready:false,notice:'Chat lists could not sync.'})})
  return()=>{active=false;stop()}
 },[db,uid,key])
 return state.key===key?state:{key,lists:[],ready:false,notice:''}
}
