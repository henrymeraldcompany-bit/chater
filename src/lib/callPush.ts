import {getAuth} from 'firebase/auth'
import type {User} from 'firebase/auth'
const BASE='https://chater-call-push.henrymeraldcompany.workers.dev'
const CACHE='chater-call-push-state-v1'
const DEVICE='chater:call-push:device'
const REGISTRATION='chater:call-push:registered'
const SEQUENCE='chater:call-push:sequence'
const preference=(uid:string)=>'chater:call-push:enabled:'+uid
const messagePreference=(uid:string)=>'chater:message-push:enabled:'+uid
const missedPreference=(uid:string)=>'chater:missed-push:enabled:'+uid
type Purpose='call'|'message'|'missed'
type Flags={callEnabled:boolean;messageEnabled:boolean;missedEnabled:boolean}
type MessagePrefs={mutedDirect:string[];mutedGroups:string[];blocked:string[]}
const stateURL=()=>new URL(import.meta.env.BASE_URL+'__call_push_state__',window.location.origin).href
type Registration={uid:string;at:number;fingerprint?:string;callEnabled?:boolean;messageEnabled?:boolean;missedEnabled?:boolean}
export type CallPushStatus='off'|'repair'|'on'
const REGISTRATION_MAX_AGE=7*24*60*60*1000
let epoch=0,activeUid:string|null=null
export function callPushSupported(){
 return typeof window!=='undefined'&&window.isSecureContext&&'Notification'in window&&'serviceWorker'in navigator&&'PushManager'in window&&'caches'in window
}
const localGet=(key:string)=>{try{return localStorage.getItem(key)}catch{return null}}
const localSet=(key:string,value:string)=>{localStorage.setItem(key,value)}
const localRemove=(key:string)=>{try{localStorage.removeItem(key)}catch{/* optional marker */}}
const registration=():Registration|null=>{try{return JSON.parse(localGet(REGISTRATION)||'null')}catch{return null}}
export const wantsCallPush=(uid:string)=>localGet(preference(uid))==='true'
export const wantsMessagePush=(uid:string)=>localGet(messagePreference(uid))==='true'
export const wantsMissedCallPush=(uid:string)=>localGet(missedPreference(uid))==='true'
const desired=(uid:string):Flags=>({callEnabled:wantsCallPush(uid),messageEnabled:wantsMessagePush(uid),missedEnabled:wantsCallPush(uid)&&wantsMissedCallPush(uid)})
const flagsEqual=(prior:Partial<Flags>|null,flags:Flags)=>(prior?.callEnabled!==false)===flags.callEnabled&&(prior?.messageEnabled===true)===flags.messageEnabled&&(prior?.missedEnabled===true)===flags.missedEnabled
const prefKey=(uid:string,purpose:Purpose)=>purpose==='call'?preference(uid):purpose==='message'?messagePreference(uid):missedPreference(uid)
function nextSequence(){
 const random=crypto.getRandomValues(new Uint16Array(1))[0]!%1000
 const seq=Math.max(Number(localGet(SEQUENCE)||0)+1,Date.now()*1000+random)
 try{localSet(SEQUENCE,String(seq))}catch{/* local state may be unavailable */}
 return seq
}
const changed=()=>window.dispatchEvent(new Event('chater:call-push-changed'))
function deviceKey(){
 const existing=localGet(DEVICE);if(existing)return existing
 const key=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/g,'')
 localSet(DEVICE,key);return key
}
function fromBase64Url(value:string){
 const padded=value.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-value.length%4)%4)
 return Uint8Array.from(atob(padded),c=>c.charCodeAt(0))
}
export async function setCallPushWorkerState(uid:string|null,enabled:boolean,sequence=nextSequence(),messageEnabled=false,missedEnabled=false){
 if(!('caches'in window))return false
 const write=async()=>{
  const cache=await caches.open(CACHE)
  const existing=await cache.match(stateURL())
  const prior=existing?await existing.json().catch(()=>null):null
  if(prior?.sequence>sequence)return false
  await cache.put(stateURL(),new Response(JSON.stringify({uid,enabled,sequence,messageEnabled,missedEnabled:enabled&&missedEnabled,...(prior?.uid===uid&&prior.messageReady?{messageReady:true,messagePrefs:prior.messagePrefs}:{})}),{headers:{'content-type':'application/json'}}))
  return true
 }
 if(navigator.locks)return navigator.locks.request('chater-call-push-state',write)
 return write()
}
async function timedFetch(input:string,options:RequestInit={}){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),6000)
 try{return await fetch(input,{...options,signal:controller.signal})}finally{clearTimeout(timer)}
}
async function request(user:User,path:string,data:Record<string,unknown>){
 const token=await user.getIdToken()
 const response=await timedFetch(BASE+path,{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(data)})
 const body=await response.json().catch(()=>({}))
 if(!response.ok||body.ok!==true||body.stale===true)throw Error(typeof body.error==='string'?body.error:'Call notification registration is unavailable.')
 return body
}
async function subscriptionFingerprint(subscription:PushSubscription){
 const json=subscription.toJSON()
 // The local digest binds registration to the endpoint and encryption keys,
 // without storing another copy of the push credential in local storage.
 const value=JSON.stringify([json.endpoint,json.keys?.p256dh,json.keys?.auth])
 if(!json.endpoint||!json.keys?.p256dh||!json.keys?.auth)throw Error('Notification subscription is incomplete.')
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))
 return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('')
}
async function markerIsEnabled(uid:string,flags:Flags){
 if(!await caches.has(CACHE))return false
 const state=await (await caches.open(CACHE)).match(stateURL())
 const marker=state?await state.json().catch(()=>null):null
 return marker?.uid===uid&&(marker.enabled===true)===flags.callEnabled&&(marker.messageEnabled===true)===flags.messageEnabled&&(marker.missedEnabled===true)===flags.missedEnabled&&Number.isSafeInteger(marker.sequence)&&marker.sequence>0
}
function registeredRecently(previous:Registration|null,uid:string,fingerprint:string){
 return previous?.uid===uid&&previous.fingerprint===fingerprint&&Number.isFinite(previous.at)&&previous.at<=Date.now()&&Date.now()-previous.at<=REGISTRATION_MAX_AGE
}
async function register(user:User,subscription:PushSubscription,key:string,sequence:number,flags:Flags){
 await request(user,'/register',{deviceKey:key,sequence,subscription:subscription.toJSON(),...flags})
}
async function readyRegistration(){
 let timer:ReturnType<typeof setTimeout>|undefined
 try{return await Promise.race([navigator.serviceWorker.ready,new Promise<never>((_resolve,reject)=>{timer=setTimeout(()=>reject(Error('Chater is still installing its notification service. Refresh and try again.')),8000)})])}
 finally{if(timer!==undefined)clearTimeout(timer)}
}
async function publicKey(){
 const response=await timedFetch(BASE+'/public-key',{cache:'no-store'})
 const body=await response.json()
 if(!response.ok||typeof body.publicKey!=='string')throw Error('Call notification service is unavailable.')
 return fromBase64Url(body.publicKey)
}
async function getPushStatus(uid:string,purpose:Purpose):Promise<CallPushStatus>{
 if(localGet(prefKey(uid,purpose))!=='true'||purpose==='missed'&&!wantsCallPush(uid))return 'off'
 try{
  if(!callPushSupported()||Notification.permission!=='granted'||!localGet(DEVICE))return 'repair'
  const reg=await navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL)
  const subscription=await reg?.pushManager.getSubscription()
  if(!subscription)return 'repair'
  const fingerprint=await subscriptionFingerprint(subscription),flags=desired(uid)
  if(!registeredRecently(registration(),uid,fingerprint)||!flagsEqual(registration(),flags))return 'repair'
  if(!await markerIsEnabled(uid,flags))return 'repair'
  if(purpose==='message'){const marker=await (await caches.open(CACHE)).match(stateURL());if((await marker?.json().catch(()=>null))?.messageReady!==true)return 'repair'}
  return 'on'
 }catch{return 'repair'}
}
export const getCallPushStatus=(uid:string)=>getPushStatus(uid,'call')
export const getMessagePushStatus=(uid:string)=>getPushStatus(uid,'message')
export const getMissedCallPushStatus=(uid:string)=>getPushStatus(uid,'missed')
export async function getCallPushEnabled(uid:string){return (await getCallPushStatus(uid))==='on'}
async function enablePush(user:User,purpose:Purpose){
 if(!callPushSupported())throw Error('This browser does not support background notifications. On iPhone, open Chater from your Home Screen.')
 if(purpose==='missed'&&!wantsCallPush(user.uid))throw Error('Enable incoming-call notifications first.')
 const attempt=++epoch;activeUid=user.uid
 const key=deviceKey(),sequence=nextSequence(),flags={...desired(user.uid),[purpose==='call'?'callEnabled':purpose==='message'?'messageEnabled':'missedEnabled']:true}
 const permission=Notification.permission==='granted'?'granted':await Notification.requestPermission()
 if(permission!=='granted')throw Error('Notifications are not allowed. Enable them in your browser or phone settings.')
 const [reg,appKey]=await Promise.all([readyRegistration(),publicKey()])
 let subscription=await reg.pushManager.getSubscription()
 if(subscription?.options.applicationServerKey&&new Uint8Array(subscription.options.applicationServerKey).some((v,i)=>v!==appKey[i])){await subscription.unsubscribe();subscription=null}
 if(!subscription)subscription=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:appKey as BufferSource})
 if(attempt!==epoch||activeUid!==user.uid)throw Error('Account changed. Open Notifications for the active account.')
 try{
  const fingerprint=await subscriptionFingerprint(subscription)
  if(attempt!==epoch||activeUid!==user.uid)throw Error('Account changed. Try again.')
  if(!await setCallPushWorkerState(user.uid,false,sequence))throw Error('Notification setup changed. Try again.')
  if(attempt!==epoch||activeUid!==user.uid)throw Error('Account changed. Try again.')
  await register(user,subscription,key,sequence,flags)
  if(attempt!==epoch||activeUid!==user.uid)throw Error('Account changed. Try again.')
  if(!await setCallPushWorkerState(user.uid,flags.callEnabled,sequence,flags.messageEnabled,flags.missedEnabled))throw Error('Notification setup changed. Try again.')
  if(attempt!==epoch||activeUid!==user.uid)throw Error('Account changed. Try again.')
  localSet(REGISTRATION,JSON.stringify({uid:user.uid,at:Date.now(),fingerprint,...flags}))
  localSet(prefKey(user.uid,purpose),'true');changed()
 }catch(error){if(attempt===epoch)await setCallPushWorkerState(user.uid,false,sequence).catch(()=>undefined);throw error}
}
export const enableCallPush=(user:User)=>enablePush(user,'call')
export const enableMessagePush=(user:User)=>enablePush(user,'message')
export const enableMissedCallPush=(user:User)=>enablePush(user,'missed')
async function clearDisplayedPush(purpose?:Purpose){
 try{
  const reg=await navigator.serviceWorker?.getRegistration(import.meta.env.BASE_URL)
  const notes=await reg?.getNotifications?.()
  notes?.forEach(note=>{
   const call=note.tag.startsWith('chater-call-'),message=note.tag.startsWith('chater-message-'),missed=note.tag.startsWith('chater-missed-')
   if((call&&(!purpose||purpose==='call'))||(message&&(!purpose||purpose==='message'))||(missed&&(!purpose||purpose==='call'||purpose==='missed')))note.close()
  })
 }catch{/* Generic stale cards also check current owner and call expiry on tap. */}
}
async function disablePush(user:User,purpose:Purpose){
 epoch++;const sequence=nextSequence();localRemove(prefKey(user.uid,purpose));if(purpose==='call')localRemove(missedPreference(user.uid));localRemove(REGISTRATION)
 await setCallPushWorkerState(user.uid,false,sequence).catch(()=>undefined)
 await clearDisplayedPush(purpose)
 const flags=desired(user.uid),key=localGet(DEVICE)
 if(flags.callEnabled||flags.messageEnabled){await reconcileCallPush(user);return}
 try{if(key)await request(user,'/unregister',{deviceKey:key,sequence})}
 finally{if(callPushSupported()){const reg=await navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL);await (await reg?.pushManager.getSubscription())?.unsubscribe().catch(()=>undefined)}changed()}
}
export const disableCallPush=(user:User)=>disablePush(user,'call')
export const disableMessagePush=(user:User)=>disablePush(user,'message')
export const disableMissedCallPush=(user:User)=>disablePush(user,'missed')
/** Do not keep a previous account's notifications enabled on an account switch
 * or sign-out. The service worker checks this local owner even while closed. */
export async function deactivateCallPush(user?:User|null){
 epoch++;activeUid=null
 const key=localGet(DEVICE),sequence=nextSequence(),previous=registration()
 if(user&&previous?.uid===user.uid)localRemove(REGISTRATION)
 await setCallPushWorkerState(null,false,sequence).catch(()=>undefined)
 await clearDisplayedPush()
 if(user&&key&&previous?.uid===user.uid){
  try{await request(user,'/unregister',{deviceKey:key,sequence})}catch{/* A local owner mismatch still suppresses private call pushes. */}
 }
 changed()
}
export async function reconcileCallPush(user:User){
 const attempt=++epoch;activeUid=user.uid
 const sequence=nextSequence()
 const flags=desired(user.uid),supported=callPushSupported(),allowed=supported&&Notification.permission==='granted'&&(flags.callEnabled||flags.messageEnabled)
 const previous=registration(),key=localGet(DEVICE)
 if(previous&&previous.uid!==user.uid)await clearDisplayedPush()
 // No permission prompts and no network dependency on app startup.
 if(!allowed){
  await setCallPushWorkerState(user.uid,false,sequence).catch(()=>undefined)
  if(attempt===epoch&&key&&previous){localRemove(REGISTRATION);try{await request(user,'/unregister',{deviceKey:key,sequence})}catch{/* local suppression remains */}}
  changed();return
 }
 try{
  const reg=await navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL)
  const sub=await reg?.pushManager.getSubscription()
  if(attempt!==epoch)return
  if(!sub||!key){await setCallPushWorkerState(user.uid,false,sequence);localRemove(REGISTRATION);changed();return}
  const fingerprint=await subscriptionFingerprint(sub)
  const healthy=registeredRecently(previous,user.uid,fingerprint)&&flagsEqual(previous,flags)&&await markerIsEnabled(user.uid,flags)
  if(attempt!==epoch||activeUid!==user.uid||!flagsEqual(flags,desired(user.uid)))return
  if(!healthy){
   // A deleted or invalid owner marker does not mean the browser
   // unsubscribed. Re-register its exact existing subscription, without
   // prompting or creating one, before restoring the fail-closed marker.
   if(!await setCallPushWorkerState(user.uid,false,sequence))return
   if(attempt!==epoch||activeUid!==user.uid)return
   await register(user,sub,key,sequence,flags)
   if(attempt!==epoch||activeUid!==user.uid||!flagsEqual(flags,desired(user.uid)))return
   if(!await setCallPushWorkerState(user.uid,flags.callEnabled,sequence,flags.messageEnabled,flags.missedEnabled))return
   if(attempt!==epoch||activeUid!==user.uid)return
   localSet(REGISTRATION,JSON.stringify({uid:user.uid,at:Date.now(),fingerprint,...flags}))
  }
  changed()
 }catch{if(attempt===epoch){await setCallPushWorkerState(user.uid,false,sequence).catch(()=>undefined);localRemove(REGISTRATION);changed()}}
}
export async function notifyIncomingCall(user:User,callId:string){
 try{await request(user,'/notify',{callId})}catch{/* foreground signaling remains independent */}
}
export async function notifyMissedCall(user:User,callId:string){
 try{await request(user,'/notify-missed',{callId})}catch{/* confirmed Firestore call history remains independent */}
}
export async function dismissCallPush(callId:string){
 if(!callPushSupported())return
 try{const reg=await navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL);const notes=await reg?.getNotifications({tag:'chater-call-'+callId});notes?.forEach(n=>n.close())}catch{/* optional cleanup */}
}

let lastMessagePrefs:{uid:string;value:string;at:number}|null=null
let messagePrefsRevision=0
let syncingMessagePrefs:{uid:string;value:string}|null=null
export async function syncMessagePushPreferences(user:User,prefs:MessagePrefs){
 if(!wantsMessagePush(user.uid)||activeUid!==user.uid||!callPushSupported())return
 const normalize=(ids:string[])=>[...new Set(ids)].sort()
 const next={mutedDirect:normalize(prefs.mutedDirect),mutedGroups:normalize(prefs.mutedGroups),blocked:normalize(prefs.blocked)}
 const value=JSON.stringify(next)
 if(syncingMessagePrefs?.uid===user.uid&&syncingMessagePrefs.value===value)return
 const revision=++messagePrefsRevision,ownerEpoch=epoch
 const marker=await (await caches.open(CACHE)).match(stateURL()).then(r=>r?.json().catch(()=>null)).catch(()=>null)
 if(revision!==messagePrefsRevision||ownerEpoch!==epoch)return
 if(lastMessagePrefs?.uid===user.uid&&lastMessagePrefs.value===value&&Date.now()-lastMessagePrefs.at<=24*60*60*1000&&marker?.uid===user.uid&&marker.messageReady&&JSON.stringify(marker.messagePrefs)===value)return
 syncingMessagePrefs={uid:user.uid,value}
 const write=async(ready:boolean)=>{
  const cache=await caches.open(CACHE),response=await cache.match(stateURL()),marker=response?await response.json().catch(()=>null):null
  if(marker?.uid!==user.uid||!marker.messageEnabled||revision!==messagePrefsRevision||ownerEpoch!==epoch)return
  await cache.put(stateURL(),new Response(JSON.stringify({...marker,messageReady:ready,messagePrefs:next}),{headers:{'content-type':'application/json'}}))
 }
 const update=(ready:boolean)=>navigator.locks?navigator.locks.request('chater-call-push-state',()=>write(ready)):write(ready)
 try{
  // Immediately apply locally while preserving the actual call setting.
  await update(false)
  if(revision!==messagePrefsRevision||ownerEpoch!==epoch)return
  if(lastMessagePrefs?.uid!==user.uid||lastMessagePrefs.value!==value||Date.now()-lastMessagePrefs.at>24*60*60*1000){
   await request(user,'/message-prefs',{...next,version:nextSequence()})
   if(revision!==messagePrefsRevision||ownerEpoch!==epoch)return
   lastMessagePrefs={uid:user.uid,value,at:Date.now()}
  }
  await update(true);changed()
 }catch{/* Fail closed until confirmed mute/block preferences can sync. */}
 finally{if(revision===messagePrefsRevision)syncingMessagePrefs=null}
}
export async function notifyCommittedMessage(user:User,scope:'direct'|'group',id:string,messageId:string,recipientCount=1){
 // Exact committed-message verification, recipient derivation, rate limits
 // and dedupe are server-side. Sending a chat never waits on notifications.
 const batches=scope==='group'?Math.min(64,Math.ceil(recipientCount/4)):1
 let next=0
 const send=async()=>{while(next<batches){const batch=next++;try{await request(user,'/notify-message',{scope,id,messageId,batch})}catch{/* independent best-effort push */}}}
 await Promise.all(Array.from({length:Math.min(3,batches)},send))
}

export function notifyMessageForAccount(uid:string,scope:'direct'|'group',id:string,messageId:string,recipientCount=1){
 try{
  const user=getAuth().currentUser
  if(user?.uid===uid&&user.emailVerified)void notifyCommittedMessage(user,scope,id,messageId,recipientCount)
 }catch{/* The committed message remains valid if push or auth is unavailable. */}
}
