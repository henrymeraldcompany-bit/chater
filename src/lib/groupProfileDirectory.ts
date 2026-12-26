export type GroupMemberProfile={id:string;name:string;username:string;photo?:string}
export type GroupDirectoryState={profiles:GroupMemberProfile[];resolved:number;failed:number;handleFailed:number;loading:boolean}
export const emptyGroupDirectory:GroupDirectoryState={profiles:[],resolved:0,failed:0,handleFailed:0,loading:false}
export const GROUP_PROFILE_CONCURRENCY=6
const GROUP_LIMIT=4, MEMBER_LIMIT=256, HANDLE_LIMIT=64, TTL=120_000
const validHandle=(handle:string)=>/^[a-z0-9_]{3,20}$/.test(handle)
const fallback=(id:string):GroupMemberProfile=>({id,name:'Chater member',username:''})
type Entry<T>={value:T;at:number}
type GroupRecord={
 id:string;members:Set<string>;profiles:Map<string,Entry<GroupMemberProfile>>;handles:Map<string,Entry<string|null>>;
 pending:Map<string,object>;errors:Set<string>;priority:string[];wantedHandles:string[];full:boolean;notify:((state:GroupDirectoryState)=>void)|null
}
const normalize=(id:string,data:Record<string,unknown>|null):GroupMemberProfile=>{
 if(!data)return fallback(id)
 const username=typeof data.username==='string'&&validHandle(data.username)?data.username:''
 return {id,name:(typeof data.displayName==='string'?data.displayName.trim().slice(0,60):'')||username||'Chater member',username,
  photo:typeof data.photoURL==='string'&&/^https:\/\//i.test(data.photoURL)?data.photoURL.slice(0,2048):''}
}
/** A memory-only cache owned by one mounted Groups screen. Only an explicit
 * confirmed membership can open a group. At most six actual SDK reads are
 * in flight across all records; closing cancels queued work. A result from
 * an invalidated group/member never becomes visible or enters the cache. */
export function createGroupProfileDirectory(owner:string,readProfile:(id:string)=>Promise<Record<string,unknown>|null>,readHandle:(handle:string)=>Promise<string|null>,now=()=>Date.now()){
 const records=new Map<string,GroupRecord>()
 let inFlight=0
 const fresh=<T>(entry:Entry<T>|undefined)=>!!entry&&entry.at<=now()&&now()-entry.at<TTL
 const current=(r:GroupRecord)=>records.get(r.id)===r
 const valid=(r:GroupRecord,id:string)=>current(r)&&r.members.has(id)
 const state=(r:GroupRecord):GroupDirectoryState=>{
  const profiles=[...r.members].flatMap(id=>{const e=r.profiles.get(id);return e?[e.value]:[]})
  const resolved=profiles.length
  return {profiles,resolved,failed:[...r.errors].filter(key=>key.startsWith('p:')&&r.members.has(key.slice(2))).length,
   handleFailed:r.wantedHandles.filter(handle=>r.errors.has('h:'+handle)).length,loading:!!r.notify&&(nextKeys(r).some(key=>!r.errors.has(key))||r.pending.size>0)}
 }
 function notify(r:GroupRecord){if(current(r))r.notify?.(state(r))}
 function removeMember(r:GroupRecord,id:string){
  r.members.delete(id);r.profiles.delete(id);r.errors.delete('p:'+id);r.pending.delete('p:'+id)
  for(const [handle,entry] of r.handles)if(entry.value===id)r.handles.delete(handle)
 }
 function reconcile(r:GroupRecord,ids:readonly string[]){
  const next=new Set(ids.slice(0,MEMBER_LIMIT))
  // Negative username results must not survive a membership change, since
  // a previously nonmember may now be eligible.
  const changed=next.size!==r.members.size||[...next].some(id=>!r.members.has(id))
  if(changed){
   r.handles.clear()
   for(const key of [...r.pending.keys()])if(key.startsWith('h:'))r.pending.delete(key)
   for(const key of [...r.errors])if(key.startsWith('h:'))r.errors.delete(key)
  }
  for(const id of r.members)if(!next.has(id))removeMember(r,id)
  r.members=next
 }
 const activeHandles=(r:GroupRecord)=>{
  if(r.profiles.size===r.members.size)return []
  const known=new Set([...r.profiles.values()].map(e=>e.value.username))
  return r.wantedHandles.filter(handle=>!known.has(handle))
 }
 function nextKeys(r:GroupRecord){
  if(!r.notify||!r.members.has(owner))return []
  const h=activeHandles(r)
  const claimed=h.flatMap(handle=>{const entry=r.handles.get(handle);return entry?.value&&r.members.has(entry.value)?[entry.value]:[]})
  const profiles=[...new Set([...r.priority,...claimed,...(r.full?[...r.members]:[])])].filter(id=>r.members.has(id)&&!r.profiles.has(id)).map(id=>'p:'+id)
  const handles=r.full?[]:h.filter(handle=>!r.handles.has(handle)).map(handle=>'h:'+handle)
  // Loaded authors and named participants first, then exact mention
  // handles, then directory-only members.
  if(r.full){
   const important=new Set([...r.priority,...claimed].map(id=>'p:'+id))
   return [...profiles.filter(key=>important.has(key)),...profiles.filter(key=>!important.has(key))]
  }
  return [...profiles,...handles]
 }
 function pump(){
  while(inFlight<GROUP_PROFILE_CONCURRENCY){
   let picked:{r:GroupRecord;key:string}|undefined
   for(const r of [...records.values()].reverse()){
    const key=nextKeys(r).find(key=>!r.pending.has(key)&&!r.errors.has(key))
    if(key){picked={r,key};break}
   }
   if(!picked)return
   const {r,key}=picked
   const token={};r.pending.set(key,token);inFlight++
   const id=key.slice(2),isProfile=key.startsWith('p:')
   // Do not send any identifier before the current membership filter.
   const request=Promise.resolve().then(async ():Promise<Record<string,unknown>|string|null|undefined>=>{
    if(!current(r)||!r.notify||r.pending.get(key)!==token||isProfile&&!r.members.has(id))return undefined
    return isProfile?readProfile(id):readHandle(id)
   })
   void request.then(value=>{
    if(!current(r)||r.pending.get(key)!==token||!r.notify||value===undefined)return
    if(isProfile&&valid(r,id)){
     r.profiles.set(id,{value:normalize(id,value as Record<string,unknown>|null),at:now()})
    }else if(!isProfile){
     const memberId=typeof value==='string'&&r.members.has(value)?value:null
     // Never retain an outsider identifier. The public claim only permits
     // a profile lookup after it matches current authorized membership.
     r.handles.delete(id);r.handles.set(id,{value:memberId,at:now()})
     while(r.handles.size>HANDLE_LIMIT)r.handles.delete(r.handles.keys().next().value!)
    }
   }).catch(()=>{
    if(current(r)&&r.notify&&r.pending.get(key)===token){
     r.errors.add(key)
     // Do not keep an expired profile's identity on a failed refresh.
     if(isProfile)r.profiles.delete(id)
    }
   }).finally(()=>{
    inFlight--
    if(current(r)&&r.pending.get(key)===token){r.pending.delete(key);notify(r)}
    pump()
   })
  }
 }
 function drop(id:string){const r=records.get(id);if(!r)return;r.notify=null;r.pending.clear();records.delete(id)}
 function clear(){for(const id of [...records.keys()])drop(id)}
 function retain(groups:ReadonlyMap<string,readonly string[]>){
  for(const [id,r] of records){
   const ids=groups.get(id)
   if(!ids?.includes(owner)){drop(id);continue}
   // A list snapshot is sufficient to remove identities, never to add
   // authorization. The active group document will confirm newly added IDs.
   const removed=[...r.members].filter(member=>!ids.includes(member))
   if(removed.length){for(const member of removed)removeMember(r,member);r.handles.clear();for(const key of [...r.pending.keys()])if(key.startsWith('h:'))r.pending.delete(key);notify(r)}
  }
 }
 function open(id:string,ids:readonly string[],update:(state:GroupDirectoryState)=>void){
  if(!ids.includes(owner)){drop(id);update(emptyGroupDirectory);return null}
  let r=records.get(id)
  if(!r){r={id,members:new Set(),profiles:new Map(),handles:new Map(),pending:new Map(),errors:new Set(),priority:[],wantedHandles:[],full:false,notify:null};records.set(id,r)}
  records.delete(id);records.set(id,r)
  while(records.size>GROUP_LIMIT)drop(records.keys().next().value!)
  // Expired entries cannot be displayed on a reopened group.
  for(const [member,entry] of r.profiles)if(!fresh(entry))r.profiles.delete(member)
  for(const [handle,entry] of r.handles)if(!fresh(entry))r.handles.delete(handle)
  r.errors.clear();r.priority=[];r.wantedHandles=[];r.full=false;r.notify=update;reconcile(r,ids)
  notify(r)
  const record=r
  const isActive=()=>current(record)&&record.notify===update
  return {
   request:(members:readonly string[],priority:readonly string[],handles:readonly string[],full:boolean)=>{
    if(!isActive())return
    if(!members.includes(owner)){drop(id);update(emptyGroupDirectory);return}
    reconcile(record,members)
    record.priority=[...new Set(priority)].filter(member=>record.members.has(member))
    record.wantedHandles=[...new Set(handles.filter(validHandle))].slice(0,HANDLE_LIMIT)
    // On deliberate entry into a full selector refresh expired labels,
    // but don't restart an in-flight directory just because a clock ticks
    // or a new message arrives during a slow network transfer.
    if(full&&!record.full){
     for(const [member,entry] of record.profiles)if(!fresh(entry))record.profiles.delete(member)
     for(const [handle,entry] of record.handles)if(!fresh(entry))record.handles.delete(handle)
    }
    record.full=full
    notify(record);pump();notify(record)
   },
   retry:()=>{if(isActive()){record.errors.clear();pump();notify(record)}},
   close:()=>{if(isActive()){record.notify=null;record.priority=[];record.wantedHandles=[];record.full=false}}
  }
 }
 return {open,drop,clear,retain}
}
export type GroupProfileDirectory=ReturnType<typeof createGroupProfileDirectory>
