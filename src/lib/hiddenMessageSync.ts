import {useEffect,useRef,useState,type Dispatch,type SetStateAction} from 'react'
import {collection,doc,onSnapshot,runTransaction,serverTimestamp,type Firestore} from 'firebase/firestore'
export type HiddenScope='direct'|'group'
export const HIDDEN_MESSAGE_LIMIT=1000
const validId=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(v)
export const hiddenStateKey=(scope:HiddenScope,id:string)=>scope+'_'+id
export function hiddenMessageIds(value:unknown):string[]{
 if(!Array.isArray(value)||value.length>HIDDEN_MESSAGE_LIMIT||!value.every(validId)||new Set(value).size!==value.length)return []
 return value
}
const unique=(ids:string[])=>[...new Set(ids)]
const pendingKey=(uid:string,scope:HiddenScope,id:string)=>'chater:hidden-pending:'+uid+':'+hiddenStateKey(scope,id)
function loadPending(key:string){try{return hiddenMessageIds(JSON.parse(localStorage.getItem(key)||'[]'))}catch{return []}}
function savePending(key:string,ids:string[]){try{localStorage.setItem(key,JSON.stringify(ids));return true}catch{return false}}
export async function syncHiddenMessage(db:Firestore,uid:string,scope:HiddenScope,id:string,messageId:string){
 if(!validId(uid)||!validId(id)||!validId(messageId))throw Error('Invalid message.')
 const ref=doc(db,'users',uid,'hiddenMessageStates',hiddenStateKey(scope,id))
 return runTransaction(db,async tx=>{
  const snap=await tx.get(ref),old=snap.data()
  const ids=hiddenMessageIds(old?.ids)
  if(snap.exists()&&(!Array.isArray(old?.ids)||old.ids.length!==ids.length||old.scope!==scope||old.threadId!==id))throw Error('Hidden history could not be verified.')
  if(ids.includes(messageId))return
  if(ids.length>=HIDDEN_MESSAGE_LIMIT)throw Error('This chat reached its synced hidden-message limit.')
  tx.set(ref,{scope,threadId:id,ids:[...ids,messageId],lastHiddenId:messageId,updatedAt:serverTimestamp()})
 })
}
/** Local hiding is immediate. Only a verified server transaction reports
 * account-wide success; an interrupted action can be retried explicitly. */
export function useHiddenMessageSync(db:Firestore|null,uid:string,scope:HiddenScope,id:string,enabled:boolean,setHidden:Dispatch<SetStateAction<string[]>>){
 const key=pendingKey(uid,scope,id)
 const [pending,setPending]=useState(()=>loadPending(key))
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState('')
 const session=useRef({key,active:false,working:false})
 useEffect(()=>{
  const current={key,active:true,working:false}
  session.current=current;const queue=loadPending(key);setPending(queue);if(queue.length)setHidden(old=>unique([...old,...queue]));setBusy(false);setNotice('')
  return()=>{current.active=false}
 },[key,setHidden])
 useEffect(()=>{
  if(!db||!uid||!enabled)return
  let active=true
  const stop=onSnapshot(doc(db,'users',uid,'hiddenMessageStates',hiddenStateKey(scope,id)),{includeMetadataChanges:true},snap=>{
   if(!active||session.current.key!==key||snap.metadata?.fromCache!==false||snap.metadata.hasPendingWrites||!snap.exists?.())return
   const row=snap.data()
   if(row?.scope!==scope||row.threadId!==id)return
   const ids=hiddenMessageIds(row.ids)
   if(ids.length)setHidden(old=>unique([...old,...ids]))
   const remaining=loadPending(key).filter(item=>!ids.includes(item))
   savePending(key,remaining);setPending(remaining)
  },()=>{/* Keep the existing device-local hide floor. */})
  return()=>{active=false;stop()}
 },[db,uid,scope,id,key,enabled,setHidden])
 const retry=async()=>{
  const current=session.current
  if(!db||!uid||!enabled||current.key!==key||!current.active||current.working)return
  current.working=true;setBusy(true);setNotice('')
  try{
   while(current.active){
    const msg=loadPending(key)[0]
    if(!msg)break
    await syncHiddenMessage(db,uid,scope,id,msg)
    const remaining=loadPending(key).filter(item=>item!==msg)
    if(!savePending(key,remaining))throw Error("Device storage unavailable.")
    if(current.active)setPending(remaining)
   }
   if(current.active)setNotice('Hidden messages synced to your account.')
  }catch(error){if(current.active)setNotice(error instanceof Error&&error.message.includes('limit')?error.message+' Hidden on this device.':'Hidden on this device. Retry to sync to your other devices.')}
  finally{current.working=false;if(current.active)setBusy(false)}
 }
 const hide=(messageId:string,confirmed:boolean)=>{
  setHidden(old=>unique([...old,messageId]))
  if(!confirmed||!enabled||!validId(messageId)){setNotice('Message hidden on this device.');return}
  const queue=unique([...loadPending(key),messageId])
  if(queue.length>HIDDEN_MESSAGE_LIMIT){setNotice('Hidden on this device. Too many pending sync actions.');return}
  if(!savePending(key,queue)){setNotice("Hidden on this device. Could not save the sync request.");return}
  setPending(queue);void retry()
 }
 return {hide,retry,pending,busy,notice}
}

/** Only owner-private state documents, no scans of shared chat history. */
export function useHiddenMessageRows(db:Firestore|null,uid:string){
 const [state,setState]=useState<{uid:string;rows:Record<string,string[]>}>({uid:'',rows:{}})
 useEffect(()=>{
  if(!db||!uid)return
  let active=true
  const stop=onSnapshot(collection(db,'users',uid,'hiddenMessageStates'),{includeMetadataChanges:true},snap=>{
   if(!active||snap.metadata?.fromCache!==false||snap.metadata.hasPendingWrites||!Array.isArray(snap.docs))return
   const rows:Record<string,string[]>={}
   for(const item of snap.docs){
    const value=item.data()
    if((value.scope==='direct'||value.scope==='group')&&validId(value.threadId)&&item.id===hiddenStateKey(value.scope,value.threadId))rows[item.id]=hiddenMessageIds(value.ids)
   }
   setState({uid,rows})
  },()=>{/* Preserve last confirmed same-owner snapshot. */})
  return()=>{active=false;stop()}
 },[db,uid])
 return state.uid===uid?state.rows:{}
}

export function locallyHiddenMessage(uid:string,scope:HiddenScope,id:string,messageId:string){
 if(loadPending(pendingKey(uid,scope,id)).includes(messageId))return true
 try{
  const raw=JSON.parse(localStorage.getItem(scope==='group'?'chater:group-hidden:'+uid+':'+id:'chater:message-actions:'+uid+':'+id)||'null')
  const ids=scope==='group'?raw:raw?.hidden
  return Array.isArray(ids)&&ids.includes(messageId)
 }catch{return false}
}
