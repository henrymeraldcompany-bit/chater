const CLAIM_TTL=5*60_000,CLAIM_CAP=64
type Claim={id:string;at:number}
export function nextMissedCallClaim(value:unknown,id:string,now:number):Claim[]|null{
 if(!/^[A-Za-z0-9_-]{1,160}$/.test(id))return null
 const recent=Array.isArray(value)?value.filter((x):x is Claim=>!!x&&typeof x.id==='string'&&typeof x.at==='number'&&x.at<=now+5000&&now-x.at<CLAIM_TTL):[]
 if(recent.some(x=>x.id===id)||recent.length>=CLAIM_CAP)return null
 return [...recent,{id,at:now}]
}
/** IndexedDB readwrite transactions serialize claims across same-origin tabs.
 * No private message content, contact names or credentials are stored.
 * If storage is unavailable, fail closed instead of risking duplicate alerts. */
export function claimMissedCall(uid:string,id:string):Promise<boolean>{return claimForeground('chater-missed-alerts-v1',uid,id)}
export function claimMomentAlert(uid:string,id:string):Promise<boolean>{return claimForeground('chater-moment-alerts-v1',uid,id)}
function claimForeground(database:string,uid:string,id:string):Promise<boolean>{
 return new Promise(resolve=>{
  if(!uid||typeof indexedDB==='undefined'){resolve(false);return}
  let settled=false,db:IDBDatabase|undefined
  const finish=(ok:boolean)=>{if(settled)return;settled=true;clearTimeout(timer);db?.close();resolve(ok)}
  const timer=setTimeout(()=>finish(false),2500)
  try{
   const open=indexedDB.open(database,1)
   open.onupgradeneeded=()=>{if(!open.result.objectStoreNames.contains('claims'))open.result.createObjectStore('claims')}
   open.onerror=()=>finish(false);open.onblocked=()=>finish(false)
   open.onsuccess=()=>{
    db=open.result
    if(settled){db.close();return}
    try{
     const tx=db.transaction('claims','readwrite'),store=tx.objectStore('claims')
     let granted=false
     tx.oncomplete=()=>finish(granted);tx.onabort=()=>finish(false);tx.onerror=()=>finish(false)
     const request=store.get(uid)
     request.onsuccess=()=>{
      if(settled){tx.abort();return}
      const next=nextMissedCallClaim(request.result,id,Date.now())
      if(next){store.put(next,uid);granted=true}
     }
    }catch{finish(false)}
   }
  }catch{finish(false)}
 })
}
