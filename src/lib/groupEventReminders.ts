import {useCallback,useEffect,useRef,useState} from 'react'
import {doc,getDocFromServer} from 'firebase/firestore'
import {getAuth} from 'firebase/auth'
import {firebaseApp,firestoreDb} from './firebase'
import {addReminder,claimReminder,isReminderDue,prepareReminder,readReminders,reminderKey,removeReminder,sameReminder,subscribeReminderChanges,type GroupReminder} from './groupReminderStore'

export type ReminderController={rows:GroupReminder[];ready:boolean;add:(groupId:string,eventId:string,startAt:number)=>Promise<void>;remove:(row:GroupReminder)=>Promise<void>}
const visible=()=>document.visibilityState==='visible'
const confirmed=(s:{metadata?:{fromCache:boolean;hasPendingWrites:boolean}})=>s.metadata?.fromCache===false&&!s.metadata.hasPendingWrites
const activeAuth=(uid:string)=>{try{const u=firebaseApp&&getAuth(firebaseApp).currentUser;return !!u&&u.uid===uid&&u.emailVerified}catch{return false}}
export async function verifyReminder(uid:string,row:GroupReminder):Promise<'valid'|'invalid'|'uncertain'>{
 const db=firestoreDb
 if(!db||!activeAuth(uid))return 'uncertain'
 try{
  const [group,event]=await Promise.all([getDocFromServer(doc(db,'groups',row.groupId)),getDocFromServer(doc(db,'groups',row.groupId,'events',row.eventId))])
  if(!activeAuth(uid)||!confirmed(group)||!confirmed(event))return 'uncertain'
  const g=group.data(),e=event.data()
  return group.exists()&&Array.isArray(g?.memberIds)&&g.memberIds.includes(uid)&&event.exists()&&e?.cancelled===false&&e.startAt===row.startAt&&row.startAt>Date.now()?'valid':'invalid'
 }catch{return 'uncertain'}
}
export function useGroupEventReminders(uid:string,canAlert:boolean){
 const [state,setState]=useState<{uid:string;ready:boolean;rows:GroupReminder[]}>({uid:'',ready:false,rows:[]})
 const [alert,setAlert]=useState<{uid:string;row:GroupReminder}|null>(null)
 const latest=useRef({uid,canAlert});latest.current={uid,canAlert}
 const alertRef=useRef(alert);alertRef.current=alert
 const seq=useRef(0)
 const refresh=useCallback(async()=>{
  const n=++seq.current
  if(!uid)return
  try{const rows=await readReminders(uid);if(latest.current.uid===uid&&n===seq.current)setState({uid,ready:true,rows})}
  catch{if(latest.current.uid===uid&&n===seq.current)setState({uid,ready:false,rows:[]})}
 },[uid])
 useEffect(()=>{
  setAlert(null);setState({uid,ready:false,rows:[]})
  if(!uid)return
  void refresh()
  const stop=subscribeReminderChanges(()=>void refresh())
  return()=>{seq.current++;stop()}
 },[uid,refresh])
 const add=useCallback(async(groupId:string,eventId:string,startAt:number)=>{
  const row=prepareReminder(groupId,eventId,startAt)
  const current=()=>latest.current.uid===uid&&activeAuth(uid)
  if(!uid||!row||!current()||await verifyReminder(uid,row)!=='valid'||!current())throw Error('Could not confirm this event. Check your connection and membership.')
  await addReminder(uid,row,current);await refresh()
 },[uid,refresh])
 const remove=useCallback(async(row:GroupReminder)=>{
  if(!uid||latest.current.uid!==uid||!activeAuth(uid))throw Error('Account changed.')
  await removeReminder(uid,row);await refresh()
 },[uid,refresh])
 const rows=state.uid===uid&&state.ready?state.rows:[]
 const rowsKey=JSON.stringify(rows)
 const rowsRef=useRef(rows);rowsRef.current=rows
 const verifying=useRef(false)
 const lastAttempt=useRef(new Map<string,number>())
 useEffect(()=>{lastAttempt.current.clear()},[uid])
 useEffect(()=>{const keys=new Set(rowsRef.current.map(reminderKey));for(const key of lastAttempt.current.keys())if(!keys.has(key))lastAttempt.current.delete(key)},[rowsKey])
 // A foreground reminder is best effort; no API polling when no reminder is
 // due or the page is hidden. At most one verification per 30-second tick.
 useEffect(()=>{
  if(!uid||!canAlert||!rowsKey||rowsKey==='[]')return
  let alive=true
  const eligible=()=>latest.current.uid===uid&&latest.current.canAlert&&visible()&&activeAuth(uid)&&!document.querySelector('.chater-call-overlay')
  const current=()=>alive&&eligible()
  const tick=async()=>{
   if(!current()||verifying.current||(alertRef.current?.uid===uid&&isReminderDue(alertRef.current.row)))return
   const now=Date.now(),snapshot=rowsRef.current
   if(snapshot.some(r=>r.startAt<=now))void refresh()
   const row=snapshot.find(r=>isReminderDue(r,now)&&now-(lastAttempt.current.get(reminderKey(r))??0)>=60000)
   if(!row)return
   verifying.current=true;lastAttempt.current.set(reminderKey(row),now)
   const still=()=>current()&&rowsRef.current.some(r=>sameReminder(r,row))&&isReminderDue(row)
   try{
    const result=await verifyReminder(uid,row)
    if(!still())return
    if(result==='invalid'){await removeReminder(uid,row);return}
    if(result!=='valid')return
    // Revalidate the local pending reminder atomically after the exact server
    // reads. A concurrent remove or another tab's claim wins safely.
    if(await claimReminder(uid,row,still)&&eligible()&&isReminderDue(row)){const value={uid,row};alertRef.current=value;setAlert(value)}
   }catch{/* storage unavailable, membership lost or offline: no alert */}
   finally{verifying.current=false}
  }
  const wake=()=>{if(!visible())setAlert(null);else void tick()}
  const interval=window.setInterval(()=>void tick(),30000)
  document.addEventListener('visibilitychange',wake);void tick()
  return()=>{alive=false;clearInterval(interval);document.removeEventListener('visibilitychange',wake)}
 },[uid,canAlert,rowsKey,refresh])
 useEffect(()=>{const hide=()=>{if(!visible())setAlert(null)};document.addEventListener('visibilitychange',hide);return()=>document.removeEventListener('visibilitychange',hide)},[])
 useEffect(()=>{
  if(!alert)return
  const timer=setTimeout(()=>setAlert(old=>old===alert?null:old),Math.min(20000,Math.max(0,alert.row.startAt-Date.now())))
  return()=>clearTimeout(timer)
 },[alert])
 return {rows,ready:state.uid===uid&&state.ready,add,remove,alert:alert?.uid===uid&&canAlert&&visible()&&isReminderDue(alert.row)?alert.row:null,dismiss:()=>setAlert(null)}
}
