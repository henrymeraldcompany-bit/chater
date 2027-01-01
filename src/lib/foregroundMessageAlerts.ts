import {useCallback,useSyncExternalStore} from 'react'

// Foreground-only, account-and-browser-specific. The OS push registration,
// service worker and quiet-hours record never read this preference.
export type ForegroundMessageMode='named'|'private'|'off'
export type ForegroundMessagePreference=ForegroundMessageMode|'unavailable'
const PREFIX='chater:foreground-message-alerts-v1:'
const EVENT='chater:foreground-message-alerts-changed'
const validUid=(uid:string)=>/^[A-Za-z0-9_-]{1,160}$/.test(uid)
export function isForegroundMessageMode(value:unknown):value is ForegroundMessageMode{return value==='named'||value==='private'||value==='off'}
export function readForegroundMessageMode(uid:string):ForegroundMessagePreference{
 if(!validUid(uid))return 'unavailable'
 try{
  const stored=localStorage.getItem(PREFIX+uid)
  // Existing users keep named banners. Corrupt/unreadable storage must not
  // accidentally disclose a name after an earlier private preference.
  return stored===null?'named':isForegroundMessageMode(stored)?stored:'unavailable'
 }catch{return 'unavailable'}
}
function notify(uid:string){window.dispatchEvent(new CustomEvent(EVENT,{detail:uid}))}
export function setForegroundMessageMode(uid:string,mode:ForegroundMessageMode){
 if(!validUid(uid)||!isForegroundMessageMode(mode))return false
 let saved=false
 try{localStorage.setItem(PREFIX+uid,mode);saved=readForegroundMessageMode(uid)===mode}catch{/* no false save */}
 notify(uid)
 return saved
}
export function clearForegroundMessageMode(uid:string){
 if(!validUid(uid))return
 try{localStorage.removeItem(PREFIX+uid)}catch{/* account closure remains complete */}
 notify(uid)
}
export function useForegroundMessageMode(uid:string){
 const snapshot=useCallback(()=>readForegroundMessageMode(uid),[uid])
 const subscribe=useCallback((changed:()=>void)=>{
  const local=(event:Event)=>{if((event as CustomEvent).detail===uid)changed()}
  const other=(event:StorageEvent)=>{if(event.key===null||event.key===PREFIX+uid)changed()}
  const visible=()=>{if(document.visibilityState==='visible')changed()}
  window.addEventListener(EVENT,local);window.addEventListener('storage',other);window.addEventListener('focus',changed);document.addEventListener('visibilitychange',visible)
  return()=>{window.removeEventListener(EVENT,local);window.removeEventListener('storage',other);window.removeEventListener('focus',changed);document.removeEventListener('visibilitychange',visible)}
 },[uid])
 return useSyncExternalStore(subscribe,snapshot,()=> 'unavailable' as const)
}
