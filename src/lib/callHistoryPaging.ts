import {timestampToMillis} from './chat'

export const CALL_HISTORY_PAGE_SIZE=40
type CallRow={id:string;data:()=>Record<string,unknown>}

// Firestore's implicit final order is document ID in the same descending
// direction as createdAt. Preserve Timestamp nanoseconds and ASCII ID order
// so identical-second calls use precisely the same boundary as startAfter.
function parts(value:unknown):[number,number]{
 if(value&&typeof value==='object'&&'seconds' in value&&'nanoseconds' in value){
  const t=value as {seconds:unknown;nanoseconds:unknown}
  if(typeof t.seconds==='number'&&typeof t.nanoseconds==='number')return [t.seconds,t.nanoseconds]
 }
 const millis=timestampToMillis(value)
 const seconds=Math.floor(millis/1000)
 return [seconds,(millis-seconds*1000)*1_000_000]
}
export function mergeCallHistoryPage<T extends CallRow>(streams:readonly (readonly T[])[],pageSize=CALL_HISTORY_PAGE_SIZE){
 const unique=new Map<string,T>()
 for(const stream of streams)for(const row of stream)unique.set(row.id,row)
 const sorted=[...unique.values()].sort((a,b)=>{
  const [as,an]=parts(a.data().createdAt),[bs,bn]=parts(b.data().createdAt)
  return bs-as||bn-an||(a.id===b.id?0:a.id<b.id?1:-1)
 })
 const rows=sorted.slice(0,pageSize)
 return {rows,hasOlder:sorted.length>pageSize,cursor:rows.at(-1)||null}
}
