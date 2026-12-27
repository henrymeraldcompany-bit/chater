// This browser only. No group names, event titles, media or credentials.
export const REMINDER_LIMIT=20
export type GroupReminder={groupId:string;eventId:string;startAt:number;remindAt:number}
const DB='chater-group-reminders-v1',STORE='reminders',CHANGE='chater:group-reminders-change'
const validId=(s:unknown):s is string=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(s)
const leads=[15,5,1] as const
export function prepareReminder(groupId:string,eventId:string,startAt:number,now=Date.now()):GroupReminder|null{
 if(!validId(groupId)||!validId(eventId)||!Number.isSafeInteger(startAt)||startAt>now+366*86400000)return null
 const lead=leads.find(m=>startAt-m*60000>now)
 return lead?{groupId,eventId,startAt,remindAt:startAt-lead*60000}:null
}
export function reminderKey(r:Pick<GroupReminder,'groupId'|'eventId'>){return r.groupId+'/'+r.eventId}
export function normalizeReminders(value:unknown,now=Date.now()):GroupReminder[]{
 if(!Array.isArray(value))return []
 const result:GroupReminder[]=[],seen=new Set<string>()
 for(const r of value.slice(0,REMINDER_LIMIT)){
  if(!r||!validId(r.groupId)||!validId(r.eventId)||!Number.isSafeInteger(r.startAt)||!Number.isSafeInteger(r.remindAt)||r.startAt<=now||r.startAt>now+366*86400000||!leads.some(m=>r.startAt-r.remindAt===m*60000))continue
  const key=reminderKey(r)
  if(seen.has(key))continue
  seen.add(key);result.push({groupId:r.groupId,eventId:r.eventId,startAt:r.startAt,remindAt:r.remindAt})
 }
 return result.sort((a,b)=>a.remindAt-b.remindAt||reminderKey(a).localeCompare(reminderKey(b)))
}
export const isReminderDue=(r:GroupReminder,now=Date.now())=>r.remindAt<=now&&now<r.startAt
export const sameReminder=(a:GroupReminder,b:GroupReminder)=>reminderKey(a)===reminderKey(b)&&a.startAt===b.startAt&&a.remindAt===b.remindAt
export function notifyReminderChange(){
 window.dispatchEvent(new Event(CHANGE))
 // A content-free pulse signals other same-origin tabs; no reminder IDs.
 try{localStorage.setItem(CHANGE,Date.now()+':'+Math.random())}catch{/* focus refresh remains available */}
}
export function subscribeReminderChanges(refresh:()=>void){
 const storage=(e:StorageEvent)=>{if(e.key===CHANGE)refresh()}
 window.addEventListener(CHANGE,refresh);window.addEventListener('storage',storage);window.addEventListener('focus',refresh)
 return()=>{window.removeEventListener(CHANGE,refresh);window.removeEventListener('storage',storage);window.removeEventListener('focus',refresh)}
}
async function transact<T>(uid:string,fn:(rows:GroupReminder[],now:number)=>{rows:GroupReminder[];value:T}):Promise<T>{
 return new Promise((resolve,reject)=>{
  if(!validId(uid)||typeof indexedDB==='undefined'){reject(Error('Reminder storage unavailable.'));return}
  let db:IDBDatabase|undefined,tx:IDBTransaction|undefined,settled=false,changed=false
  let value:T
  const finish=(ok:boolean,error?:unknown)=>{
   if(settled)return;settled=true;clearTimeout(timer);db?.close()
   if(ok){if(changed)notifyReminderChange();resolve(value!)}else reject(error??Error('Reminder storage unavailable.'))
  }
  const timer=setTimeout(()=>{try{tx?.abort()}catch{/* transaction may be closed */}finish(false)},4000)
  try{
   const open=indexedDB.open(DB,1)
   open.onupgradeneeded=()=>{if(!open.result.objectStoreNames.contains(STORE))open.result.createObjectStore(STORE)}
   open.onerror=()=>finish(false);open.onblocked=()=>finish(false)
   open.onsuccess=()=>{
    db=open.result;if(settled){db.close();return}
    try{
     tx=db.transaction(STORE,'readwrite');const store=tx.objectStore(STORE),request=store.get(uid)
     tx.oncomplete=()=>finish(true);tx.onabort=()=>finish(false);tx.onerror=()=>finish(false)
     request.onsuccess=()=>{
      if(settled)return
      try{
       const now=Date.now(),raw=request.result,rows=normalizeReminders(raw,now),result=fn(rows,now)
       value=result.value
       const next=normalizeReminders(result.rows,now)
       changed=JSON.stringify(raw??[])!==JSON.stringify(next)
       if(changed){if(next.length)store.put(next,uid);else store.delete(uid)}
      }catch(error){try{tx?.abort()}catch{/* already closed */}finish(false,error)}
     }
    }catch(error){finish(false,error)}
   }
  }catch(error){finish(false,error)}
 })
}
export const readReminders=(uid:string)=>transact(uid,rows=>({rows,value:rows}))
export const addReminder=(uid:string,row:GroupReminder,allowed:()=>boolean)=>transact(uid,(rows,now)=>{
 if(!allowed()||!prepareReminder(row.groupId,row.eventId,row.startAt,now)||row.remindAt<=now||!normalizeReminders([row],now).length)throw Error('This reminder is no longer available.')
 const prior=rows.find(r=>reminderKey(r)===reminderKey(row))
 if(prior)return {rows,value:false}
 if(rows.length>=REMINDER_LIMIT)throw Error('You can save up to 20 reminders on this device. Remove one first.')
 return {rows:[...rows,row],value:true}
})
export const removeReminder=(uid:string,row:GroupReminder)=>transact(uid,rows=>({rows:rows.filter(r=>!sameReminder(r,row)),value:undefined}))
export const clearGroupReminders=(uid:string)=>transact(uid,()=>({rows:[],value:undefined}))
// Compare-and-remove in one IndexedDB transaction: two tabs cannot both
// claim the same event. Adding is forbidden when its reminder time passed.
export const claimReminder=(uid:string,row:GroupReminder,allowed:()=>boolean)=>transact(uid,(rows,now)=>{
 const found=allowed()&&isReminderDue(row,now)&&rows.some(r=>sameReminder(r,row))
 return {rows:found?rows.filter(r=>!sameReminder(r,row)):rows,value:found}
})
