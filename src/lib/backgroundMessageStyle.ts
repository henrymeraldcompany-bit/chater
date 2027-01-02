// Account and browser-specific; separate from registration and quiet records.
export type BackgroundMessageStyle={mentionDetail:boolean;silent:boolean}
export const defaultBackgroundStyle:BackgroundMessageStyle={mentionDetail:true,silent:false}
const CACHE='chater-call-push-state-v1'
const SIGNAL='chater:background-message-style-signal'
const EVENT='chater:background-message-style-changed'
const validUid=(uid:string)=>/^[A-Za-z0-9_-]{1,160}$/.test(uid)
export const backgroundStyleSignal=SIGNAL
export const backgroundStyleEvent=EVENT
export function canUseBackgroundStyle(){return typeof window!=='undefined'&&'caches'in window}
function styleUrl(uid:string){
 const url=new URL(import.meta.env.BASE_URL+'__message_background_style__',window.location.origin)
 url.searchParams.set('account',uid)
 return url.href
}
function decode(value:unknown,uid:string):BackgroundMessageStyle{
 if(!value||typeof value!=='object')throw Error('Invalid preference')
 const row=value as {uid?:unknown;mentionDetail?:unknown;silent?:unknown}
 if(row.uid!==uid||typeof row.mentionDetail!=='boolean'||typeof row.silent!=='boolean')throw Error('Invalid preference')
 return {mentionDetail:row.mentionDetail,silent:row.silent}
}
export async function readBackgroundStyle(uid:string):Promise<BackgroundMessageStyle>{
 if(!validUid(uid)||!canUseBackgroundStyle())throw Error('Preference unavailable')
 const cache=await caches.open(CACHE)
 const response=await cache.match(styleUrl(uid))
 return response?decode(await response.json(),uid):{...defaultBackgroundStyle}
}
export async function saveBackgroundStyle(uid:string,style:BackgroundMessageStyle){
 if(!validUid(uid)||!canUseBackgroundStyle()||typeof style.mentionDetail!=='boolean'||typeof style.silent!=='boolean')throw Error('Invalid preference')
 const cache=await caches.open(CACHE),url=styleUrl(uid)
 // Explicit save only, no registration changes or server requests.
 await cache.put(url,new Response(JSON.stringify({uid,mentionDetail:style.mentionDetail,silent:style.silent}),{headers:{'content-type':'application/json'}}))
 const confirmed=await readBackgroundStyle(uid)
 if(confirmed.mentionDetail!==style.mentionDetail||confirmed.silent!==style.silent)throw Error('Preference changed')
 try{localStorage.setItem(SIGNAL,JSON.stringify([uid,Date.now(),Math.random()]))}catch{/* Focus refresh works. */}
 window.dispatchEvent(new Event(EVENT))
 return confirmed
}
export async function clearBackgroundStyle(uid:string){
 if(!validUid(uid)||!canUseBackgroundStyle())return
 const cache=await caches.open(CACHE);await cache.delete(styleUrl(uid))
}
