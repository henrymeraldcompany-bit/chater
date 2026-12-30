import {useEffect,useState} from 'react'
import type {User} from 'firebase/auth'
import {doc,onSnapshot,runTransaction,serverTimestamp,type Firestore} from 'firebase/firestore'
import {timestampToMillis} from './chat'

export type SignInRecord={latestAuthTime:number;previousAuthTime:number;recordedAt:number}
type Status='checking'|'ready'|'unavailable'
type ActivityState={uid:string;attempt:number;sessionTime:number;record:SignInRecord|null;status:Status}
export function validAuthTime(value:unknown):value is number{
 return typeof value==='number'&&Number.isSafeInteger(value)&&value>0&&value<253402300799
}
export function readSignInRecord(data:Record<string,unknown>):SignInRecord|null{
 const latest=data.latestAuthTime,previous=data.previousAuthTime,recordedAt=timestampToMillis(data.recordedAt)
 if(!validAuthTime(latest)||!(previous===0||validAuthTime(previous))||previous>=latest||recordedAt<=0||latest*1000>recordedAt)return null
 return {latestAuthTime:latest,previousAuthTime:previous,recordedAt}
}
/** At most one fixed owner-private document, using real token auth_time, not
 * a client clock, token issue/refresh time, IP or device fingerprint. */
export async function recordSignIn(db:Firestore,uid:string,authTime:number,current:()=>boolean){
 if(!validAuthTime(authTime)||!current())return
 const ref=doc(db,'users',uid,'settings','signInActivity')
 await runTransaction(db,async tx=>{
  if(!current())return
  const snap=await tx.get(ref)
  if(!current())return
  const previous=snap.exists()?readSignInRecord(snap.data()):null
  if(snap.exists()&&!previous)throw Error('Invalid sign-in activity')
  if(previous&&previous.latestAuthTime>=authTime)return
  tx.set(ref,{latestAuthTime:authTime,previousAuthTime:previous?.latestAuthTime??0,recordedAt:serverTimestamp()})
 })
}
export function useSignInActivity(db:Firestore|null,user:User|null,enabled:boolean){
 const [attempt,setAttempt]=useState(0)
 const [state,setState]=useState<ActivityState|null>(null)
 const [dismissed,setDismissed]=useState<{uid:string;time:number}|null>(null)
 const uid=enabled&&user?.emailVerified?user.uid:''
 useEffect(()=>{
  if(!db||!uid||!user||typeof user.getIdTokenResult!=='function')return
  let active=true,unsubscribe:(()=>void)|undefined,attempted=false,confirmed=false
  const current=()=>active
  const publish=(sessionTime:number,record:SignInRecord|null,status:Status)=>{if(active)setState({uid,attempt,sessionTime,record,status})}
  publish(0,null,'checking')
  void user.getIdTokenResult().then(result=>{
   const authTime=result.claims.auth_time
   if(!current())return
   if(result.claims.sub!==uid||!validAuthTime(authTime)){publish(0,null,'unavailable');return}
   const ref=doc(db,'users',uid,'settings','signInActivity')
   unsubscribe=onSnapshot(ref,{includeMetadataChanges:true},snap=>{
    if(!current())return
    if(snap.metadata?.fromCache!==false||snap.metadata.hasPendingWrites!==false){
     if(confirmed)publish(authTime,null,'checking')
     return
    }
    if(typeof snap.exists!=='function'){publish(authTime,null,'unavailable');return}
    const record=snap.exists()?readSignInRecord(snap.data()):null
    if(snap.exists()&&!record){publish(authTime,null,'unavailable');return}
    if(record&&record.latestAuthTime>=authTime){confirmed=true;publish(authTime,record,'ready');return}
    if(attempted)return
    attempted=true
    publish(authTime,null,'checking')
    void recordSignIn(db,uid,authTime,current).catch(()=>{if(!confirmed)publish(authTime,null,'unavailable')})
   },()=>publish(authTime,null,'unavailable'))
  }).catch(()=>publish(0,null,'unavailable'))
  return()=>{active=false;unsubscribe?.()}
 },[db,uid,user,attempt])
 const view=uid&&state?.uid===uid&&state.attempt===attempt?state:null
 const newer=!!view&&view.status==='ready'&&!!view.record&&view.record.latestAuthTime>view.sessionTime
 const alert=newer&&!(dismissed?.uid===uid&&dismissed.time===view?.record?.latestAuthTime)
 return {
  status:view?.status??(uid?'checking':'unavailable') as Status,
  record:view?.status==='ready'?view.record:null,
  sessionTime:view?.sessionTime??0,newer,alert,
  dismiss:()=>{if(newer&&view?.record)setDismissed({uid,time:view.record.latestAuthTime})},
  retry:()=>setAttempt(v=>v+1)
 }
}
export type SignInActivityView=ReturnType<typeof useSignInActivity>
