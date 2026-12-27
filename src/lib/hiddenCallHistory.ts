import {useEffect,useState} from 'react'
import {collection,deleteDoc,doc,documentId,getDocsFromServer,limit,onSnapshot,query,runTransaction,serverTimestamp,where,type Firestore} from 'firebase/firestore'
import {readCall,type CallSignal} from './calls'
export const HIDDEN_CALL_QUERY_SIZE=20
export function removableCall(call:CallSignal,uid:string){
 return (call.callerId===uid||call.calleeId===uid)&&['ended','declined'].includes(call.state)
}
export async function hideCallHistoryEntry(db:Firestore,uid:string,id:string){
 const ref=doc(db,'users',uid,'hiddenCalls',id)
 return runTransaction(db,async tx=>{
  const prior=await tx.get(ref)
  if(prior.exists())return
  const shared=await tx.get(doc(db,'calls',id))
  const call=shared.exists()?readCall(shared.id,shared.data()):null
  if(!call||!removableCall(call,uid))throw Error('Call is still active or unavailable.')
  tx.set(ref,{hiddenAt:serverTimestamp()})
 })
}
/** Account deletion only; never scans the shared call collection. */
export async function deleteHiddenCallPreferences(db:Firestore,uid:string){
 for(;;){
  const page=await getDocsFromServer(query(collection(db,'users',uid,'hiddenCalls'),limit(40)))
  if(!page.docs.length)return
  await Promise.all(page.docs.map(row=>deleteDoc(doc(db,'users',uid,'hiddenCalls',row.id))))
 }
}
type HiddenState={key:string;ids:Set<string>;ready:boolean;error:boolean}
export function useHiddenCallPage(db:Firestore|null,uid:string,ids:readonly string[],reload:number){
 const key=JSON.stringify([uid,[...new Set(ids)].sort(),reload])
 const [state,setState]=useState<HiddenState>({key:'',ids:new Set(),ready:false,error:false})
 useEffect(()=>{
  if(!db||!uid)return
  const [,unique]=JSON.parse(key) as [string,string[],number]
  if(!unique.length){setState({key,ids:new Set(),ready:true,error:false});return}
  let active=true,failed=false
  const groups=Array.from({length:Math.ceil(unique.length/HIDDEN_CALL_QUERY_SIZE)},(_,i)=>unique.slice(i*HIDDEN_CALL_QUERY_SIZE,(i+1)*HIDDEN_CALL_QUERY_SIZE))
  const results=groups.map(()=>({ready:false,hidden:new Set<string>()}))
  const publish=()=>{if(active&&!failed)setState({key,ids:new Set(results.flatMap(r=>[...r.hidden])),ready:results.every(r=>r.ready),error:false})}
  const stops=groups.map((group,i)=>onSnapshot(query(collection(db,'users',uid,'hiddenCalls'),where(documentId(),'in',group),limit(HIDDEN_CALL_QUERY_SIZE)),{includeMetadataChanges:true},snap=>{
   if(!active||failed)return
   if(snap.metadata?.fromCache!==false||snap.metadata.hasPendingWrites===true){results[i].ready=false;publish();return}
   results[i]={ready:true,hidden:new Set(snap.docs.map(row=>row.id).filter(id=>group.includes(id)))}
   publish()
  },()=>{if(active){failed=true;setState({key,ids:new Set(),ready:false,error:true})}}))
  return()=>{active=false;stops.forEach(stop=>stop())}
 },[db,uid,key])
 return state.key===key?state:{key,ids:new Set<string>(),ready:ids.length===0,error:false}
}
