/* Imported by Chater's Workbox service worker. Only the active, explicitly
 * subscribed account can receive generic authenticated call/message alerts. */
const CHATER_CALL_CACHE='chater-call-push-state-v1';
const CHATER_CALL_SCOPE=self.registration.scope;
const CHATER_CALL_STATE=new URL('__call_push_state__',CHATER_CALL_SCOPE).href;
const safePushId=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(value);
self.addEventListener('push',event=>{
 event.waitUntil((async()=>{
  let payload;try{payload=event.data?.json()}catch{return}
  if(!payload||!safePushId(payload.recipient)||!Number.isFinite(payload.expiresAt)||payload.expiresAt<=Date.now())return;
  const cache=await caches.open(CHATER_CALL_CACHE);
  const response=await cache.match(CHATER_CALL_STATE);
  const state=response?await response.json().catch(()=>null):null;
  if(state?.uid!==payload.recipient)return;
  if(payload.type==='incoming-call'){
   if(state.enabled!==true||!safePushId(payload.callId)||!['voice','video'].includes(payload.kind))return;
   await self.registration.showNotification('Incoming Chater '+payload.kind+' call',{
    body:'Someone is calling you. Tap to open Chater and answer.',
    icon:new URL('icons/chater.svg',CHATER_CALL_SCOPE).href,
    tag:'chater-call-'+payload.callId,
    data:{callId:payload.callId,recipient:payload.recipient,expiresAt:payload.expiresAt},
    timestamp:Date.now(),requireInteraction:true,silent:false,
    vibrate:[300,100,300,100,300,100,300],
   });
   return
  }
  if(payload.type==='missed-call'){
   if(state.enabled!==true||state.missedEnabled!==true||!safePushId(payload.callId)||!safePushId(payload.sender)||payload.sender===state.uid||!['voice','video'].includes(payload.kind)||state.messagePrefs?.blocked?.includes(payload.sender))return;
   const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
   if(clients.some(client=>client.url.startsWith(CHATER_CALL_SCOPE)&&client.visibilityState==='visible'))return;
   const latestResponse=await cache.match(CHATER_CALL_STATE),latest=latestResponse?await latestResponse.json().catch(()=>null):null;
   if(payload.expiresAt<=Date.now()||latest?.uid!==payload.recipient||latest.enabled!==true||latest.missedEnabled!==true||latest.messagePrefs?.blocked?.includes(payload.sender))return;
   try{const ringing=await self.registration.getNotifications?.({tag:'chater-call-'+payload.callId});ringing?.forEach(note=>note.close())}catch{/* best-effort stale card cleanup */}
   const currentResponse=await cache.match(CHATER_CALL_STATE),current=currentResponse?await currentResponse.json().catch(()=>null):null;
   if(payload.expiresAt<=Date.now()||current?.uid!==payload.recipient||current.enabled!==true||current.missedEnabled!==true||current.messagePrefs?.blocked?.includes(payload.sender))return;
   await self.registration.showNotification('Missed Chater '+payload.kind+' call',{
    body:'Open Chater to review your call history.',
    icon:new URL('icons/chater.svg',CHATER_CALL_SCOPE).href,
    tag:'chater-missed-'+payload.callId,data:{recipient:payload.recipient,expiresAt:payload.expiresAt},timestamp:Date.now(),silent:false,vibrate:[150,70,150]
   });return
  }
  if(payload.type!=='incoming-message'||state.messageEnabled!==true||state.messageReady!==true||!safePushId(payload.id)||!safePushId(payload.sender)||payload.sender===state.uid||!['direct','group'].includes(payload.scope)||typeof payload.messageKey!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(payload.messageKey))return;
  const prefs=state.messagePrefs;
  if(!Array.isArray(prefs?.mutedDirect)||!Array.isArray(prefs?.mutedGroups)||!Array.isArray(prefs?.blocked)||prefs.blocked.includes(payload.sender)||(payload.scope==='direct'?prefs.mutedDirect.includes(payload.sender):prefs.mutedGroups.includes(payload.id)))return;
  const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  if(clients.some(client=>client.url.startsWith(CHATER_CALL_SCOPE)&&client.visibilityState==='visible'))return;
  // Quiet periods affect only authenticated message alerts. A separate
  // account-keyed cache record survives registration refresh and expires
  // automatically. Keep the notification visible; omit vibration when silent.
  let quiet=false,quietEntry=null,quietSchedule=null,quietReadFailed=false;
  try{
   const url=new URL('__message_quiet__',CHATER_CALL_SCOPE);
   url.searchParams.set('account',state.uid);
   const scheduled=new URL('__message_quiet_schedule__',CHATER_CALL_SCOPE);
   scheduled.searchParams.set('account',state.uid);
   const [saved,schedule]=await Promise.all([cache.match(url.href),cache.match(scheduled.href)]);
   quietEntry=saved?await saved.json().catch(()=>null):null;
   quietSchedule=schedule?await schedule.json().catch(()=>null):null;
  }catch{/* If the quiet record cannot be read, avoid an unwanted sound. */quietReadFailed=true}
  // Device/account-only style. No user names or message bodies are present
  // in the authenticated payload. On malformed/unreadable style, request
  // silence and omit mention classification rather than disclose it.
  let mentionDetail=true,alwaysSilent=false;
  try{
   const url=new URL('__message_background_style__',CHATER_CALL_SCOPE);
   url.searchParams.set('account',state.uid);
   const response=await cache.match(url.href);
   if(response){
    const style=await response.json();
    if(style?.uid!==state.uid||typeof style.mentionDetail!=='boolean'||typeof style.silent!=='boolean')throw Error('Invalid style');
    mentionDetail=style.mentionDetail;alwaysSilent=style.silent;
   }
  }catch{mentionDetail=false;alwaysSilent=true}
  // Re-check owner and preferences after the asynchronous local lookup.
  const latestResponse=await cache.match(CHATER_CALL_STATE),latest=latestResponse?await latestResponse.json().catch(()=>null):null;
  const latestPrefs=latest?.messagePrefs;
  if(payload.expiresAt<=Date.now()||latest?.uid!==payload.recipient||latest.messageEnabled!==true||latest.messageReady!==true||!Array.isArray(latestPrefs?.mutedDirect)||!Array.isArray(latestPrefs?.mutedGroups)||!Array.isArray(latestPrefs?.blocked)||latestPrefs.blocked.includes(payload.sender)||(payload.scope==='direct'?latestPrefs.mutedDirect.includes(payload.sender):latestPrefs.mutedGroups.includes(payload.id)))return;
  const now=Date.now(),clock=new Date(now),minute=clock.getHours()*60+clock.getMinutes();
  const validMinute=value=>Number.isInteger(value)&&value>=0&&value<1440;
  const start=quietSchedule?.start,end=quietSchedule?.end;
  const scheduledQuiet=quietSchedule?.uid===latest.uid&&validMinute(start)&&validMinute(end)&&start!==end&&(start<end?minute>=start&&minute<end:minute>=start||minute<end);
  quiet=alwaysSilent||quietReadFailed||scheduledQuiet||(quietEntry?.uid===latest.uid&&Number.isSafeInteger(quietEntry.until)&&quietEntry.until>now&&quietEntry.until<=now+8*60*60*1000);
  const mentioned=mentionDetail&&payload.scope==='group'&&payload.mentioned===true;
  await self.registration.showNotification(mentioned?'Chater group mention':'New Chater message',{
   body:mentioned?'You were mentioned in a group. Open Chater to read your message.':'Open Chater to read your message.',
   icon:new URL('icons/chater.svg',CHATER_CALL_SCOPE).href,
   tag:'chater-message-'+payload.messageKey,
   data:{recipient:payload.recipient,expiresAt:payload.expiresAt},
   timestamp:Date.now(),silent:quiet,...(quiet?{}:{vibrate:[150,70,150]}),
  });
 })());
});
self.addEventListener('notificationclick',event=>{
 const call=event.notification.tag?.startsWith('chater-call-'),message=event.notification.tag?.startsWith('chater-message-'),missed=event.notification.tag?.startsWith('chater-missed-');
 if(!call&&!message&&!missed)return;
 event.notification.close();
 event.waitUntil((async()=>{
  const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  const existing=clients.find(client=>client.url.startsWith(CHATER_CALL_SCOPE));
  if(existing){await existing.focus();return}
  let current=null;try{const cache=await caches.open(CHATER_CALL_CACHE),saved=await cache.match(CHATER_CALL_STATE);current=saved?await saved.json().catch(()=>null):null}catch{/* Neutral launch */}
  const data=event.notification.data;const freshCall=call&&current?.enabled===true&&data?.recipient===current.uid&&Number.isFinite(data?.expiresAt)&&data.expiresAt>Date.now();
  const target=new URL(CHATER_CALL_SCOPE);if(freshCall)target.searchParams.set('incoming','1');
  await self.clients.openWindow(target.href)
 })());
});
