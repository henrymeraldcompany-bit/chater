import type {ChatUser} from './chat'
const MAX=200
const FRESH_MS=2*60*1000
const MAX_AGE_MS=7*24*60*60*1000
type Entry={profile:ChatUser;at:number}
const normalize=(uid:string,data:Record<string,unknown>):ChatUser=>{
 const username=typeof data.username==='string'?data.username.trim().slice(0,20):''
 return {uid,username,displayName:(typeof data.displayName==='string'?data.displayName.trim().slice(0,60):'')||username||'Chater member',photoURL:typeof data.photoURL==='string'&&/^https:\/\//i.test(data.photoURL)?data.photoURL.slice(0,2048):''}
}
export const emptyInboxProfile=(uid:string):ChatUser=>({uid,username:'',displayName:'Chater member',photoURL:''})
/** Public profile labels only, scoped to the signed-in account. Never persist
 * message text, membership, receipts, credentials or tokens in this cache. */
export function createInboxProfileCache(uid:string,read:(id:string)=>Promise<Record<string,unknown>|null>,now=()=>Date.now()){
 const key='chater:inbox-public-profiles:'+uid
 const entries=new Map<string,Entry>(),pending=new Map<string,Promise<ChatUser|null>>()
 let timer:ReturnType<typeof setTimeout>|null=null,disposed=false
 try{
  const saved:unknown=JSON.parse(localStorage.getItem(key)||'[]')
  if(Array.isArray(saved))for(const row of saved.slice(0,MAX).reverse()){
   if(row&&typeof row.profile?.uid==='string'&&typeof row.at==='number'&&row.at<=now()&&now()-row.at<MAX_AGE_MS){
    entries.set(row.profile.uid,{profile:normalize(row.profile.uid,row.profile),at:row.at})
   }
  }
 }catch{/* optional local cache */}
 const persist=()=>{
  while(entries.size>MAX)entries.delete(entries.keys().next().value!)
  try{localStorage.setItem(key,JSON.stringify([...entries.values()].reverse().slice(0,MAX)))}catch{/* optional local cache */}
 }
 const schedulePersist=()=>{
  if(disposed||timer!==null)return
  timer=setTimeout(()=>{timer=null;if(!disposed)persist()},150)
 }
 const dispose=()=>{disposed=true;if(timer!==null){clearTimeout(timer);timer=null}}
 const peek=(id:string)=>entries.get(id)?.profile??null
 const load=(id:string)=>{
  const cached=entries.get(id)
  if(cached&&now()-cached.at<FRESH_MS)return Promise.resolve(cached.profile)
  const inFlight=pending.get(id);if(inFlight)return inFlight
  const request=read(id).then(data=>{
   entries.delete(id)
   if(!data){schedulePersist();return null}
   const profile=normalize(id,data);entries.set(id,{profile,at:now()});schedulePersist();return profile
  }).catch(()=>cached?.profile??null).finally(()=>pending.delete(id))
  pending.set(id,request);return request
 }
 return {peek,load,dispose,resume:()=>{disposed=false}}
}

export function clearInboxProfileCache(uid:string){try{localStorage.removeItem('chater:inbox-public-profiles:'+uid)}catch{/* optional cache */}}
