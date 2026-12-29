import {useEffect,useRef,useState} from 'react'
import {collection,deleteDoc,doc,getDocFromServer,onSnapshot,query,serverTimestamp,setDoc,where} from 'firebase/firestore'
import {firestoreDb} from './firebase'
import {timestampToMillis} from './chat'
import {groupReadSummary,type GroupReadSummary} from './groupReadState'

export type GroupSummary=GroupReadSummary&{name:string}
export type GroupAlert=GroupSummary
type Mutes={uid:string;ids:string[];ready:boolean}
const FRESH_MS=30_000
export function newGroupAlertCandidates(previous:Map<string,GroupSummary>|null,current:GroupSummary[],now=Date.now()){
 if(!previous)return []
 return current.filter(g=>{
  const old=previous.get(g.id)
  return !!old&&!!g.messageId&&g.messageId!==old.messageId&&g.stamp>old.stamp&&g.stamp<=now+2000&&now-g.stamp<=FRESH_MS
 }).sort((a,b)=>b.stamp-a.stamp)
}
export function useGroupNotifications(uid:string,activeGroupId:string,quiet=false){
 const db=firestoreDb
 const [membership,setMembership]=useState<{uid:string;groups:GroupSummary[];ready:boolean}>({uid:'',groups:[],ready:false})
 const [prefs,setPrefs]=useState<Mutes>({uid:'',ids:[],ready:false})
 const [pending,setPending]=useState<{uid:string;id:string}|null>(null)
 const [alert,setAlert]=useState<{uid:string;value:GroupAlert}|null>(null)
 const ready=!!uid&&prefs.uid===uid&&prefs.ready
 const mutedIds=prefs.uid===uid?prefs.ids:[]
 const pendingId=pending?.uid===uid?pending.id:''
 const quietRevision=useRef({quiet,revision:0})
 if(quietRevision.current.quiet!==quiet)quietRevision.current={quiet,revision:quietRevision.current.revision+1}
 const current=useRef({uid,activeGroupId,quiet,ready,mutedIds,pendingId})
 current.current={uid,activeGroupId,quiet,ready,mutedIds,pendingId}
 useEffect(()=>{
  setPrefs({uid,ids:[],ready:false});setPending(null);setAlert(null)
  if(!db||!uid)return
  let active=true
  const stop=onSnapshot(collection(db,'users',uid,'groupMutes'),{includeMetadataChanges:true},snap=>{
   if(!active)return
   if(snap.metadata?.fromCache!==false||snap.metadata?.hasPendingWrites){setPrefs(prev=>({uid,ids:prev.uid===uid?prev.ids:[],ready:false}));return}
   setPrefs({uid,ids:snap.docs.filter(d=>typeof d.data==='function'&&d.data()?.groupId===d.id).map(d=>d.id),ready:true})
  },()=>{if(active)setPrefs({uid,ids:[],ready:false})})
  return()=>{active=false;stop()}
 },[db,uid])
 const changeMute=async(id:string,mute:boolean)=>{
  if(!db||!uid||!current.current.ready||current.current.pendingId)throw Error('Wait for your group preferences to sync.')
  setPending({uid,id})
  // Immediately suppress this group while the authorized write is in flight.
  current.current={...current.current,pendingId:id}
  try{
   const ref=doc(db,'users',uid,'groupMutes',id)
   if(mute)await setDoc(ref,{groupId:id,updatedAt:serverTimestamp()})
   else await deleteDoc(ref)
  }finally{if(current.current.uid===uid)setPending(null)}
 }
 useEffect(()=>{
  if(!db||!uid)return
  setMembership({uid,groups:[],ready:false})
  let active=true,previous:Map<string,GroupSummary>|null=null
  const eligible=(id:string)=>{
   const c=current.current
   return active&&c.uid===uid&&!c.quiet&&c.ready&&!c.pendingId&&!c.mutedIds.includes(id)&&c.activeGroupId!==id&&document.visibilityState==='visible'
  }
  const stop=onSnapshot(query(collection(db,'groups'),where('memberIds','array-contains',uid)),{includeMetadataChanges:true},snap=>{
   if(!active)return
   if(snap.metadata?.fromCache!==false||snap.metadata?.hasPendingWrites){previous=null;setAlert(null);setMembership({uid,groups:[],ready:false});return}
   const summaries=snap.docs.flatMap(item=>{
    const d=item.data()
    return d&&Array.isArray(d.memberIds)&&d.memberIds.includes(uid)?[{...groupReadSummary(item.id,d),name:typeof d.name==='string'?d.name:'Group'}]:[]
   })
   setMembership({uid,groups:summaries,ready:true})
   const candidates=newGroupAlertCandidates(previous,summaries);previous=new Map(summaries.map(g=>[g.id,g]))
   setAlert(old=>old?.uid===uid&&!previous?.has(old.value.id)?null:old)
   // At most three candidate reads, most recent first. Coalesced summaries
   // never claim to be one notification for every message.
   const alertRevision=quietRevision.current.revision
   void (async()=>{
    for(const g of candidates.filter(g=>eligible(g.id)).slice(0,3)){
     try{
      const msg=await getDocFromServer(doc(db,'groups',g.id,'messages',g.messageId))
      const data=msg.data()
      if(quietRevision.current.revision!==alertRevision||!eligible(g.id)||previous?.get(g.id)?.messageId!==g.messageId||!msg.exists()||!data||typeof data.senderId!=='string'||data.senderId===uid||data.deletedAt||timestampToMillis(data.createdAt)!==g.stamp||Date.now()-g.stamp>FRESH_MS)continue
      setAlert(old=>old?.uid===uid&&old.value.stamp>g.stamp?old:{uid,value:g});break
     }catch{/* Never create an alert based on unverified or inaccessible content. */}
    }
   })()
  },()=>{if(active){previous=null;setAlert(null);setMembership({uid,groups:[],ready:false})}})
  const visibility=()=>{if(document.visibilityState!=='visible'){previous=null;setAlert(null)}}
  document.addEventListener('visibilitychange',visibility)
  return()=>{active=false;stop();document.removeEventListener('visibilitychange',visibility)}
 },[db,uid])
 const visibleAlert=alert?.uid===uid&&!quiet&&ready&&!pendingId&&alert.value.id!==activeGroupId&&!mutedIds.includes(alert.value.id)?alert.value:null
 useEffect(()=>{if(!alert)return;const timeout=window.setTimeout(()=>setAlert(currentAlert=>currentAlert===alert?null:currentAlert),10000);return()=>clearTimeout(timeout)},[alert])
 useEffect(()=>{if(alert&&!visibleAlert)setAlert(null)},[alert,visibleAlert])
 return {membershipReady:!!uid&&membership.uid===uid&&membership.ready,memberGroups:uid&&membership.uid===uid&&membership.ready?membership.groups:[],ready,mutedIds,pendingId,changeMute,alert:visibleAlert,dismiss:()=>setAlert(null)}
}
