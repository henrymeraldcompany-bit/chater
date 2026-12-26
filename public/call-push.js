/* Imported by Chater's production Workbox service worker. No credentials
 * or account data are fetched by the worker. Only the active device's
 * explicitly enabled account may receive the generic incoming call alert. */
const CHATER_CALL_CACHE='chater-call-push-state-v1';
const CHATER_CALL_SCOPE=self.registration.scope;
const CHATER_CALL_STATE=new URL('__call_push_state__',CHATER_CALL_SCOPE).href;
self.addEventListener('push',event=>{
 event.waitUntil((async()=>{
  let payload;try{payload=event.data?.json()}catch{return}
  if(payload?.type!=='incoming-call'||typeof payload.recipient!=='string'||typeof payload.callId!=='string'||!/^[A-Za-z0-9_-]{1,160}$/.test(payload.callId)||!['voice','video'].includes(payload.kind)||!Number.isFinite(payload.expiresAt)||payload.expiresAt<=Date.now())return;
  const cache=await caches.open(CHATER_CALL_CACHE);
  const response=await cache.match(CHATER_CALL_STATE);
  const state=response?await response.json().catch(()=>null):null;
  if(state?.enabled!==true||state.uid!==payload.recipient)return;
  await self.registration.showNotification('Incoming Chater '+payload.kind+' call',{
   body:'Someone is calling you. Tap to open Chater and answer.',
   icon:new URL('icons/chater.svg',CHATER_CALL_SCOPE).href,
   tag:'chater-call-'+payload.callId,
   data:{callId:payload.callId,expiresAt:payload.expiresAt},
   timestamp:Date.now(),
   vibrate:[200,80,200,80,200],
  });
 })());
});
self.addEventListener('notificationclick',event=>{
 if(!event.notification.tag?.startsWith('chater-call-'))return;
 event.notification.close();
 event.waitUntil((async()=>{
  const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  const existing=clients.find(client=>client.url.startsWith(CHATER_CALL_SCOPE));
  if(existing){await existing.focus();return}
  const target=new URL(CHATER_CALL_SCOPE);target.searchParams.set('incoming','1');
  await self.clients.openWindow(target.href)
 })());
});
