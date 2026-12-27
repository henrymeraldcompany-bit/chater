import {timestampToMillis} from './chat'
const NEAR_LATEST_PX=100
export function isThreadNearLatest(thread:HTMLElement){
 return thread.scrollHeight-thread.scrollTop-thread.clientHeight<NEAR_LATEST_PX
}
/** Scroll only the message log; never the page or composer. */
export function scrollThreadToLatest(thread:HTMLElement|null){
 if(!thread)return false
 thread.scrollTop=Math.max(0,thread.scrollHeight-thread.clientHeight)
 return isThreadNearLatest(thread)
}

type Message={id:string;senderId:string;createdAt:unknown;pending?:boolean;deletedAt?:unknown}
type Position={seconds:number;nanoseconds:number;id:string}
function position(m:Message):Position|null{
 const ms=timestampToMillis(m.createdAt)
 if(ms<=0||m.pending)return null
 const stamp=m.createdAt as {seconds?:number;nanoseconds?:number}|null
 const seconds=typeof stamp?.seconds==='number'?stamp.seconds:Math.floor(ms/1000)
 const nanoseconds=typeof stamp?.nanoseconds==='number'?stamp.nanoseconds:Math.round((ms-seconds*1000)*1e6)
 return {seconds,nanoseconds,id:m.id}
}
function compare(a:Position,b:Position){
 return a.seconds-b.seconds||a.nanoseconds-b.nanoseconds||(a.id<b.id?-1:a.id>b.id?1:0)
}
/** Count only new, confirmed incoming messages beyond the newest confirmed
 * cursor observed in this chat. Older-history prepends, duplicate snapshots,
 * outgoing/pending rows and invisible/retracted messages never inflate it. */
export class NewBelowTracker{
 private latest:Position|null=null
 private initialized=false
 private outstanding=new Set<string>()
 clear(){this.outstanding.clear();return 0}
 reset(){this.latest=null;this.initialized=false;return this.clear()}
 update(messages:readonly Message[],confirmed:boolean,away:boolean,selfUid:string,hidden:readonly string[],clearBefore=0){
  if(!away)this.clear()
  if(!confirmed)return this.outstanding.size
  const invisible=new Set(hidden)
  const visible=(m:Message)=>!m.deletedAt&&!m.pending&&!invisible.has(m.id)&&(!clearBefore||timestampToMillis(m.createdAt)>clearBefore)
  const currentVisible=new Set(messages.filter(visible).map(m=>m.id))
  for(const id of this.outstanding)if(!currentVisible.has(id))this.outstanding.delete(id)
  let next=this.latest
  for(const m of messages){
   const p=position(m)
   if(!p)continue
   if(!next||compare(p,next)>0)next=p
   if(this.initialized&&away&&m.senderId!==selfUid&&visible(m)&&(!this.latest||compare(p,this.latest)>0))this.outstanding.add(m.id)
  }
  this.latest=next
  this.initialized=true
  return this.outstanding.size
 }
}
