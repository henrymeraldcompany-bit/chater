import {useEffect,useState} from 'react'

// Separate from device registration so renewal, sign-out or another saved
// account cannot accidentally copy or erase this account's quiet period.
const CACHE='chater-call-push-state-v1'
const EVENT='chater:message-quiet-changed'
const SIGNAL='chater:message-quiet-signal'
const HOUR=60*60*1000
const validUid=(uid:string)=>/^[A-Za-z0-9_-]{1,160}$/.test(uid)
function quietURL(uid:string){
 const url=new URL(import.meta.env.BASE_URL+'__message_quiet__',window.location.origin)
 url.searchParams.set('account',uid)
 return url.href
}
export function canUseMessageQuiet(){return typeof window!=='undefined'&&'caches'in window}
export function activeMessageQuiet(value:unknown,uid:string,now=Date.now()){
 if(!validUid(uid)||!value||typeof value!=='object')return 0
 const record=value as {uid?:unknown;until?:unknown}
 return record.uid===uid&&typeof record.until==='number'&&Number.isSafeInteger(record.until)&&record.until>now&&record.until<=now+8*HOUR?record.until:0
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
 try{localStorage.setItem(SIGNAL,JSON.stringify([uid,Date.now(),Math.random()]))}catch{/* focus refresh also works */}
 window.dispatchEvent(new Event(EVENT))
 return until
}
export function useMessageQuiet(uid:string){
 const [value,setValue]=useState<{uid:string;until:number;ready:boolean;failed:boolean}>({uid:'',until:0,ready:false,failed:false})
 useEffect(()=>{
  let alive=true,revision=0,timer:ReturnType<typeof setTimeout>|undefined
  const refresh=()=>{
   const v=++revision;clearTimeout(timer)
   if(!uid||!canUseMessageQuiet()){setValue({uid,until:0,ready:false,failed:true});return}
   void readMessageQuiet(uid).then(until=>{
    if(!alive||v!==revision)return
    setValue({uid,until,ready:true,failed:false})
    if(until>Date.now())timer=setTimeout(refresh,until-Date.now()+10)
   }).catch(()=>{if(alive&&v===revision)setValue({uid,until:0,ready:false,failed:true})})
  }
  const storage=(event:StorageEvent)=>{if(event.key===SIGNAL||event.key===null)refresh()}
  const visible=()=>{if(document.visibilityState==='visible')refresh()}
  refresh();window.addEventListener(EVENT,refresh);window.addEventListener('focus',refresh);window.addEventListener('storage',storage);document.addEventListener('visibilitychange',visible)
  return()=>{alive=false;revision++;clearTimeout(timer);window.removeEventListener(EVENT,refresh);window.removeEventListener('focus',refresh);window.removeEventListener('storage',storage);document.removeEventListener('visibilitychange',visible)}
 },[uid])
 const current=value.uid===uid?value:{uid,until:0,ready:false,failed:false}
 return {...current,quiet:current.until>Date.now()}
}
