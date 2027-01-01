import {useEffect,useRef,useState} from 'react'

// Separate from device registration so renewal, sign-out or another saved
// account cannot accidentally copy or erase this account's quiet period.
const CACHE='chater-call-push-state-v1'
const EVENT='chater:message-quiet-changed'
const SIGNAL='chater:message-quiet-signal'
const HOUR=60*60*1000
const validUid=(uid:string)=>/^[A-Za-z0-9_-]{1,160}$/.test(uid)
function quietURL(uid:string,schedule=false){
 const url=new URL(import.meta.env.BASE_URL+(schedule?'__message_quiet_schedule__':'__message_quiet__'),window.location.origin)
 url.searchParams.set('account',uid)
 return url.href
}
export function canUseMessageQuiet(){return typeof window!=='undefined'&&'caches'in window}
export function activeMessageQuiet(value:unknown,uid:string,now=Date.now()){
 if(!validUid(uid)||!value||typeof value!=='object')return 0
 const record=value as {uid?:unknown;until?:unknown}
 return record.uid===uid&&typeof record.until==='number'&&Number.isSafeInteger(record.until)&&record.until>now&&record.until<=now+8*HOUR?record.until:0
}
export type MessageQuietSchedule={start:number;end:number}
const validMinute=(value:unknown):value is number=>typeof value==='number'&&Number.isInteger(value)&&value>=0&&value<1440
export function parseQuietTime(value:string){
 if(!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value))return null
 return Number(value.slice(0,2))*60+Number(value.slice(3))
}
export function formatQuietTime(minute:number){
 return String(Math.floor(minute/60)).padStart(2,'0')+':'+String(minute%60).padStart(2,'0')
}
export function validMessageQuietSchedule(value:unknown,uid:string):MessageQuietSchedule|null{
 if(!validUid(uid)||!value||typeof value!=='object')return null
 const record=value as {uid?:unknown;start?:unknown;end?:unknown}
 if(record.uid!==uid||!validMinute(record.start)||!validMinute(record.end)||record.start===record.end)return null
 return {start:record.start,end:record.end}
}
// A local wall-clock window, start inclusive/end exclusive. Across midnight,
// the selected times repeat on the device's local clock (including DST/travel).
export function inDailyMessageQuiet(schedule:MessageQuietSchedule|null,at=new Date()){
 if(!schedule||!validMinute(schedule.start)||!validMinute(schedule.end)||schedule.start===schedule.end)return false
 const minute=at.getHours()*60+at.getMinutes()
 return schedule.start<schedule.end?minute>=schedule.start&&minute<schedule.end:minute>=schedule.start||minute<schedule.end
}
export async function readMessageQuietSchedule(uid:string){
 if(!validUid(uid)||!canUseMessageQuiet())return null
 const cache=await caches.open(CACHE),response=await cache.match(quietURL(uid,true))
 return response?validMessageQuietSchedule(await response.json().catch(()=>null),uid):null
}
function signalQuietChange(uid:string){
 try{localStorage.setItem(SIGNAL,JSON.stringify([uid,Date.now(),Math.random()]))}catch{/* focus refresh also works */}
 window.dispatchEvent(new Event(EVENT))
}
export async function setMessageQuietSchedule(uid:string,schedule:MessageQuietSchedule|null){
 if(!validUid(uid)||!canUseMessageQuiet()||(schedule!==null&&!validMessageQuietSchedule({...schedule,uid},uid)))throw Error('Quiet schedule is unavailable or invalid.')
 const cache=await caches.open(CACHE)
 // Independent record: saving a schedule must never extend/end a temporary
 // quiet period; an old app tab can still write the legacy temporary key.
 await cache.put(quietURL(uid,true),new Response(JSON.stringify(schedule===null?{uid}:{uid,start:schedule.start,end:schedule.end}),{headers:{'content-type':'application/json'}}))
 signalQuietChange(uid)
}
export async function readMessageQuiet(uid:string){
 if(!validUid(uid)||!canUseMessageQuiet())return 0
 const cache=await caches.open(CACHE)
 const response=await cache.match(quietURL(uid))
 if(!response)return 0
 return activeMessageQuiet(await response.json().catch(()=>null),uid)
}
export async function setMessageQuiet(uid:string,hours:0|1|8){
 if(!validUid(uid)||!canUseMessageQuiet()||![0,1,8].includes(hours))throw Error('Quiet message settings are unavailable on this device.')
 const until=hours===0?0:Date.now()+hours*HOUR
 const cache=await caches.open(CACHE)
 await cache.put(quietURL(uid),new Response(JSON.stringify({uid,until}),{headers:{'content-type':'application/json'}}))
 // CacheStorage is authoritative; a storage event is just a best-effort
 // invalidation signal for other same-origin tabs. No preference is sent.
 signalQuietChange(uid)
 return until
}
export function useMessageQuiet(uid:string){
 const [value,setValue]=useState<{uid:string;until:number;schedule:MessageQuietSchedule|null;ready:boolean;failed:boolean}>({uid:'',until:0,schedule:null,ready:false,failed:false})
 const [,setClock]=useState(0)
 const confirmed=useRef<{uid:string;until:number;schedule:MessageQuietSchedule|null}|null>(null)
 useEffect(()=>{
  let alive=true,revision=0,timer:ReturnType<typeof setTimeout>|undefined
  const scheduleTick=(until:number,schedule:MessageQuietSchedule|null)=>{
   clearTimeout(timer)
   if(!alive)return
   const now=Date.now(),delays=[...(until>now?[until-now+10]:[]),...(schedule?[60000-now%60000+10]:[])]
   if(delays.length)timer=setTimeout(()=>{if(!alive)return;setClock(old=>old+1);scheduleTick(until,schedule)},Math.min(...delays))
  }
  const refresh=()=>{
   const v=++revision;clearTimeout(timer)
   if(!uid||!canUseMessageQuiet()){setValue({uid,until:0,schedule:null,ready:false,failed:true});return}
   void Promise.allSettled([readMessageQuiet(uid),readMessageQuietSchedule(uid)]).then(([temp,daily])=>{
    if(!alive||v!==revision)return
    const previous=confirmed.current?.uid===uid?confirmed.current:null
    // An unreadable schedule must not cancel a confirmed temporary period,
    // or vice versa. Keep last-known values, but do not claim a successful read.
    const until=temp.status==='fulfilled'?temp.value:previous?.until??0
    const schedule=daily.status==='fulfilled'?daily.value:previous?.schedule??null
    const ready=temp.status==='fulfilled'&&daily.status==='fulfilled'
    confirmed.current={uid,until,schedule}
    setValue({uid,until,schedule,ready,failed:!ready})
    scheduleTick(until,schedule)
   })
  }
  const storage=(event:StorageEvent)=>{if(event.key===SIGNAL||event.key===null)refresh()}
  const visible=()=>{if(document.visibilityState==='visible')refresh()}
  refresh();window.addEventListener(EVENT,refresh);window.addEventListener('focus',refresh);window.addEventListener('storage',storage);document.addEventListener('visibilitychange',visible)
  return()=>{alive=false;revision++;clearTimeout(timer);window.removeEventListener(EVENT,refresh);window.removeEventListener('focus',refresh);window.removeEventListener('storage',storage);document.removeEventListener('visibilitychange',visible)}
 },[uid])
 const current=value.uid===uid?value:{uid,until:0,schedule:null,ready:false,failed:false}
 const temporaryQuiet=current.until>Date.now(),scheduledQuiet=inDailyMessageQuiet(current.schedule)
 return {...current,temporaryQuiet,scheduledQuiet,quiet:temporaryQuiet||scheduledQuiet}
}
