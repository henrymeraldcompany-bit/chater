import {useEffect,useRef,type RefObject} from 'react'
import {doc,runTransaction,type Firestore} from 'firebase/firestore'
import {timestampToMillis} from './chat'

// These surfaces are owned by the app or portalled media, not necessarily
// descendants of the thread. Do not mistake background rows for presentation.
const COVERING_SURFACES='.chater-call-overlay,.private-media-viewer,.conversation-contact-profile,.account-switching-overlay,.moment-story-overlay,.moment-create-overlay,.chater-qr-overlay'

export function isMessagePresented(thread:HTMLElement,row:HTMLElement):boolean{
 if(document.visibilityState!=='visible'||!thread.isConnected||!row.isConnected||!thread.contains(row)||typeof document.elementFromPoint!=='function')return false
 if(thread.closest('[aria-hidden="true"],[inert],[hidden]'))return false
 for(const surface of document.querySelectorAll<HTMLElement>(COVERING_SURFACES)){
  const bounds=surface.getBoundingClientRect(),style=window.getComputedStyle(surface)
  if(bounds.width>0&&bounds.height>0&&style.display!=='none'&&style.visibility!=='hidden')return false
 }
 const a=thread.getBoundingClientRect(),b=row.getBoundingClientRect(),viewport=window.visualViewport
 const vl=viewport?.offsetLeft??0,vt=viewport?.offsetTop??0
 const vr=vl+(viewport?.width??window.innerWidth),vb=vt+(viewport?.height??window.innerHeight)
 const left=Math.max(a.left,b.left,vl),right=Math.min(a.right,b.right,vr)
 const top=Math.max(a.top,b.top,vt),bottom=Math.min(a.bottom,b.bottom,vb)
 const width=right-left,height=bottom-top
 // At least half a normal short bubble, or 48 CSS pixels for a tall row,
 // in the visible scroll and visual viewport. A sliver is not a read.
 if(b.width<=0||b.height<=0||width<Math.min(b.width/2,48)||height<Math.min(b.height/2,48))return false
 const x=(left+right)/2
 // Hit-testing detects sticky controls or other actual overlays, rather
 // than trusting document-level visibility / near-bottom scroll alone.
 return [top+height*.25,top+height*.5,top+height*.75].every(y=>{
  const hit=document.elementFromPoint(x,y)
  return !!hit&&row.contains(hit)
 })
}

type PresentationOptions={
 thread:RefObject<HTMLDivElement|null>;scopeKey:string;messageId:string;enabled:boolean;
 onPresented:()=>Promise<boolean>
}

/** Watch only the newest eligible row; coalesce layout changes into a frame.
 * Stop watching after acknowledgement. Failed writes retry on a later real
 * visibility/layout interaction, not an unconditional polling loop. */
export function useReadPresentation(options:PresentationOptions){
 const current=useRef(options);current.current=options
 const {thread,scopeKey,messageId,enabled}=options
 useEffect(()=>{
  if(!enabled||!messageId||!thread.current)return
  const root=thread.current
  let disposed=false,finished=false,inFlight=false,frame:number|null=null
  let row:HTMLElement|undefined
  let intersection:IntersectionObserver|undefined
  let resize:ResizeObserver|undefined
  let mutation:MutationObserver|undefined
  const same=()=>!disposed&&!finished&&current.current.enabled&&current.current.scopeKey===scopeKey&&current.current.messageId===messageId
  const teardown=()=>{
   if(frame!==null){window.cancelAnimationFrame(frame);frame=null}
   intersection?.disconnect();resize?.disconnect();mutation?.disconnect()
   window.removeEventListener('scroll',schedule,true);window.removeEventListener('resize',schedule);window.removeEventListener('online',schedule)
   window.visualViewport?.removeEventListener('resize',schedule)
   window.visualViewport?.removeEventListener('scroll',schedule)
   document.removeEventListener('visibilitychange',schedule)
  }
  const check=()=>{
   frame=null
   if(!same()||inFlight)return
   if(!row?.isConnected||!root.contains(row)){
    const next=Array.from(root.querySelectorAll<HTMLElement>('[data-message-id]')).find(el=>el.dataset.messageId===messageId)
    if(row){intersection?.unobserve(row);resize?.unobserve(row)}
    row=next
    if(row){intersection?.observe(row);resize?.observe(row)}
   }
   if(!row||!isMessagePresented(root,row))return
   inFlight=true
   void current.current.onPresented().then(ok=>{
    inFlight=false
    if(ok){finished=true;teardown()}
   }).catch(()=>{inFlight=false})
  }
  function schedule(){if(same()&&!inFlight&&frame===null)frame=window.requestAnimationFrame(check)}
  if(typeof IntersectionObserver!=='undefined')intersection=new IntersectionObserver(schedule,{root,threshold:[0,.25,.5,1]})
  if(typeof ResizeObserver!=='undefined'){resize=new ResizeObserver(schedule);resize.observe(root)}
  // Parent call/profile/media overlays can open or close without changing
  // this component's React state. Observe only while a candidate is pending.
  if(typeof MutationObserver!=='undefined'){mutation=new MutationObserver(schedule);mutation.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class','style','hidden','aria-hidden','inert']})}
  window.addEventListener('scroll',schedule,true);window.addEventListener('resize',schedule);window.addEventListener('online',schedule)
  window.visualViewport?.addEventListener('resize',schedule);window.visualViewport?.addEventListener('scroll',schedule)
  document.addEventListener('visibilitychange',schedule)
  schedule()
  return()=>{disposed=true;teardown()}
 },[thread,scopeKey,messageId,enabled])
}

/** Compare the actual own receipt on the server before advancing, preserving
 * delivery/typing and preventing older devices from writing backwards. */
export async function commitReadReceipt(db:Firestore,scope:'conversations'|'groups',threadId:string,uid:string,message:{id:string;createdAt:unknown}){
 const ref=doc(db,scope,threadId,'presence',uid),stamp=timestampToMillis(message.createdAt)
 await runTransaction(db,async tx=>{
  const prior=await tx.get(ref)
  if(timestampToMillis(prior.data()?.readAt)>=stamp)return
  tx.set(ref,{readAt:message.createdAt,readMessageId:message.id},{merge:true})
 })
}
