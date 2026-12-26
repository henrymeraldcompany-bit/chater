import {doc,onSnapshot,type DocumentData,type Firestore,type Query,type QuerySnapshot} from 'firebase/firestore'
import {confirmedHistoryPage,DIRECT_HISTORY_PAGE_SIZE,discoverDirectHistoryPage,mergeDirectHistoryRanges,watchDirectHistoryRange,type HistoryCursor,type HistoryDocument} from './directHistoryPaging.ts'
import type {ChatAttachment,ChatMessage} from './chat'

export type DirectHistoryState={
 messages:ChatMessage[];confirmed:boolean;busy:boolean;mayHaveOlder:boolean;canLoadOlder:boolean;loadingOlder:boolean;error:string;fatal:boolean;knownEmpty:boolean;missingIds:ReadonlySet<string>
}
export const emptyDirectHistory:DirectHistoryState={messages:[],confirmed:false,busy:true,mayHaveOlder:false,canLoadOlder:false,loadingOlder:false,error:'',fatal:false,knownEmpty:false,missingIds:new Set()}
type Range={docs:HistoryDocument[];confirmed:boolean;confirmedIds:Set<string>}
function readMessage(item:HistoryDocument,owner:string,peer:string):ChatMessage|null{
 const data=item.data()
 if(!((data.senderId===owner&&data.recipientId===peer)||(data.senderId===peer&&data.recipientId===owner)))return null
 const message:ChatMessage={
  id:item.id,senderId:data.senderId,recipientId:data.recipientId,text:typeof data.text==='string'?data.text:'',createdAt:data.createdAt,
  pending:item.metadata?.hasPendingWrites===true,forwarded:data.forwarded===true,
  replyToId:typeof data.replyToId==='string'?data.replyToId:undefined,momentReplyId:typeof data.momentReplyId==='string'?data.momentReplyId:undefined,
  attachment:data.attachment&&typeof data.attachment==='object'&&'ticketId' in data.attachment?data.attachment as ChatAttachment:undefined,
  editedAt:data.editedAt,deletedAt:data.deletedAt,reactions:data.reactions&&typeof data.reactions==='object'?data.reactions as Record<string,string>:{}
 }
 return message.text||message.attachment||message.deletedAt?message:null
}
const server=(snapshot:QuerySnapshot<DocumentData>)=>snapshot.metadata?.fromCache===false
const denied=(error:unknown)=>!!error&&typeof error==='object'&&'code' in error&&['permission-denied','unauthenticated'].includes(String(error.code))

/** One explicit owner/conversation lifetime. Discovery never loads beyond 60;
 * once a full page is confirmed, immutable ranges remain live. The head
 * grows only with newly arriving messages. All callbacks are scoped and
 * invalidated on teardown, including callbacks from replaced listeners. */
export function createDirectHistorySession(db:Firestore,conversationId:string,owner:string,peer:string,update:(state:DirectHistoryState,prepend?:boolean)=>void){
 let disposed=false,failed=false,loadingOlder=false,headAnchored=false,headStarting=false,retriedInitial=false,established=false
 let busy=true,error='',knownEmpty=false,mayHaveOlder=false,cursor:HistoryCursor|null=null
 const ranges:Range[]=[]
 const missingIds=new Set<string>()
 let pendingOlder:{active:boolean;stops:Set<()=>void>}|null=null
 const replaceRange=(index:number,snapshot:QuerySnapshot<DocumentData>,stable:boolean)=>{
  const confirmed=server(snapshot),previous=ranges[index]?.confirmedIds??new Set<string>()
  const ids=confirmed?new Set(snapshot.docs.map(d=>d.id)):previous
  if(confirmed){
   if(stable)for(const id of previous)if(!ids.has(id))missingIds.add(id)
   for(const id of ids)missingIds.delete(id)
  }
  ranges[index]={docs:snapshot.docs,confirmed,confirmedIds:ids}
 }
 const stops=new Set<()=>void>()
 const closeAll=()=>{if(pendingOlder){pendingOlder.active=false;pendingOlder=null}for(const stop of [...stops])stop()}
 const dispose=()=>{disposed=true;closeAll()}
 const allConfirmed=()=>ranges.length>0&&ranges.every(r=>r.confirmed)&&!headStarting
 const publish=(prepend=false)=>{
  if(disposed)return
  const confirmed=!failed&&allConfirmed()
  const messages=failed?[]:mergeDirectHistoryRanges(ranges.map(r=>r.docs)).map(d=>readMessage(d,owner,peer)).filter((m):m is ChatMessage=>!!m)
  update({messages,confirmed,busy,mayHaveOlder,canLoadOlder:!failed&&confirmed&&headAnchored&&mayHaveOlder&&!!cursor&&!loadingOlder,loadingOlder,error,fatal:failed,knownEmpty,missingIds:new Set(missingIds)},prepend)
 }
 const fatal=(message='This conversation could not be loaded. Check your connection and permissions.')=>{
  if(disposed||failed)return
  failed=true;busy=false;loadingOlder=false;headStarting=false;error=message;ranges.length=0;missingIds.clear();cursor=null;mayHaveOlder=false;closeAll();publish()
 }
 // A subscription may invoke a synchronous test callback before returning
 // its unsubscribe. Record close first and honor it after registration.
 function listen<Q>(subscribe:(next:(snapshot:Q)=>void,fail:(error:unknown)=>void)=>()=>void,next:(snapshot:Q,stop:()=>void)=>void,fail:(error:unknown,stop:()=>void)=>void){
  let active=true,unsubscribe:(()=>void)|undefined
  const stop=()=>{if(!active)return;active=false;stops.delete(stop);unsubscribe?.()}
  stops.add(stop)
  try{unsubscribe=subscribe(s=>{if(active&&!disposed&&!failed)next(s,stop)},e=>{if(active&&!disposed&&!failed)fail(e,stop)})}
  catch(e){if(active&&!disposed&&!failed)fail(e,stop)}
  if(!active)unsubscribe?.()
  return stop
 }
 const listenQuery=(q:Query<DocumentData>,next:(s:QuerySnapshot<DocumentData>,stop:()=>void)=>void,fail:(e:unknown,stop:()=>void)=>void)=>
  listen<QuerySnapshot<DocumentData>>((n,e)=>onSnapshot(q,{includeMetadataChanges:true},n,e),next,fail)
 const rangeError=(e:unknown)=>fatal(denied(e)?'This conversation could not be loaded. Check your connection and permissions.':'Chat history stopped syncing. Retry to reload the conversation.')
 function subscribeInitial(){
  listenQuery(discoverDirectHistoryPage(db,conversationId),(snapshot,stopDiscovery)=>{
   if(headStarting||headAnchored)return
   const confirmed=server(snapshot)
   if(confirmed)established=true
   busy=false;knownEmpty=confirmed&&snapshot.docs.length===0
   replaceRange(0,snapshot,snapshot.docs.length<DIRECT_HISTORY_PAGE_SIZE)
   mayHaveOlder=snapshot.docs.length>=DIRECT_HISTORY_PAGE_SIZE||!confirmed
   if(confirmed&&snapshot.docs.length>=DIRECT_HISTORY_PAGE_SIZE){
    const page=confirmedHistoryPage(snapshot)
    if(page?.cursor){
     // Freeze the discovery result until the anchored listener has its first
     // server snapshot; never drop an evicted oldest row during handoff.
     cursor=page.cursor;headStarting=true;error='';publish()
     listenQuery(watchDirectHistoryRange(db,conversationId,null,cursor),(fixed)=>{
      if(!headAnchored){
       if(!server(fixed))return
       headStarting=false;headAnchored=true;stopDiscovery()
      }
      replaceRange(0,fixed,true);publish()
     },(e)=>rangeError(e))
     return
    }
    if(snapshot.metadata?.hasPendingWrites===false)error='Older history is waiting for a valid server timestamp. Retry or reopen this chat.'
   }else error=''
   publish()
  },(_e,stopDiscovery)=>{
   stopDiscovery()
   // A thread's messages are unreadable before the first send creates the
   // parent. Watch its permitted document once; a second failure is terminal.
   if(established||headStarting||retriedInitial){fatal();return}
   retriedInitial=true;busy=false;knownEmpty=false;ranges.length=0;mayHaveOlder=false;publish()
   listen<import('firebase/firestore').DocumentSnapshot<DocumentData>>((n,e)=>onSnapshot(doc(db,'conversations',conversationId),n,e),(thread,stopThread)=>{
    if(typeof thread.exists!=='function'||thread.metadata?.fromCache===true)return
    if(!thread.exists()){knownEmpty=true;publish();return}
    knownEmpty=false;established=true;stopThread();subscribeInitial()
   },()=>fatal())
  })
 }
 function cancelOlder(){
  const operation=pendingOlder
  if(!operation?.active)return false
  operation.active=false;pendingOlder=null
  for(const stop of operation.stops)stop()
  loadingOlder=false;error='';publish();return true
 }
 function loadOlder(){
  if(disposed||failed||loadingOlder||!headAnchored||!allConfirmed()||!cursor||!mayHaveOlder)return false
  const after=cursor,operation={active:true,stops:new Set<()=>void>()}
  pendingOlder=operation
  loadingOlder=true;error='';publish()
  const track=(stop:()=>void)=>{if(operation.active)operation.stops.add(stop)}
  const finish=()=>{operation.active=false;if(pendingOlder===operation)pendingOlder=null;loadingOlder=false;operation.stops.clear()}
  const olderError=(e:unknown,stop:()=>void)=>{
   stop()
   if(!operation.active)return
   if(denied(e)){fatal();return}
   finish();error='Could not load older messages. Try again.';publish()
  }
  const stopPage=listenQuery(discoverDirectHistoryPage(db,conversationId,after),(snapshot,stopDiscovery)=>{
   if(!operation.active||!server(snapshot)||snapshot.metadata?.hasPendingWrites===true)return
   const page=confirmedHistoryPage(snapshot)
   if(!page){olderError(Error('Invalid page'),stopDiscovery);return}
   stopDiscovery();operation.stops.delete(stopDiscovery)
   if(!page.docs.length){mayHaveOlder=false;finish();publish();return}
   const through=page.mayHaveOlder?page.cursor:null
   const index=ranges.length
   let activated=false
   const stopRange=listenQuery(watchDirectHistoryRange(db,conversationId,after,through),(fixed,stopFixed)=>{
    if(!activated){
     if(!operation.active||!server(fixed))return
     // The currently loaded head and earlier pages must still be confirmed
     // at activation. Cache cannot move the boundary.
     if(!allConfirmed()){olderError(Error('History not confirmed'),stopFixed);return}
     activated=true;cursor=page.cursor;mayHaveOlder=page.mayHaveOlder;finish()
     replaceRange(index,fixed,true);publish(true);return
    }
    replaceRange(index,fixed,true);publish()
   },(e,stopFixed)=>activated?rangeError(e):olderError(e,stopFixed))
   if(!activated)track(stopRange)
  },olderError)
  track(stopPage)
  return true
 }
 subscribeInitial()
 return {loadOlder,cancelOlder,dispose}
}
