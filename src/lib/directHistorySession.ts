import {doc,onSnapshot,type DocumentData,type Firestore,type Query,type QuerySnapshot} from 'firebase/firestore'
import {confirmedHistoryPage,DIRECT_HISTORY_PAGE_SIZE,discoverDirectHistoryPage,mergeDirectHistoryRanges,watchDirectHistoryRange,type HistoryCursor,type HistoryDocument,type HistoryScope} from './directHistoryPaging.ts'
import type {ChatAttachment,ChatMessage} from './chat'
import {readMentionBindings,type MentionBinding} from './groupMentions'

export type HistoryState<T>={
 messages:T[];headMessages?:T[];membershipIds?:readonly string[];confirmed:boolean;busy:boolean;mayHaveOlder:boolean;canLoadOlder:boolean;loadingOlder:boolean;error:string;fatal:boolean;knownEmpty:boolean;missingIds:ReadonlySet<string>
}
export type DirectHistoryState=HistoryState<ChatMessage>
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
 return createHistorySession(db,conversationId,'conversations',owner,item=>readMessage(item,owner,peer),update)
}
export type GroupHistoryMessage={mentionBindings?:MentionBinding[];id:string;senderId:string;text:string;createdAt:unknown;pending?:boolean;recipientIds?:string[];attachment?:ChatAttachment;editedAt?:unknown;deletedAt?:unknown;deletedBy?:string;forwarded?:boolean;replyToId?:string;reactions?:Record<string,string>}
export const emptyGroupHistory:HistoryState<GroupHistoryMessage>={...emptyDirectHistory,messages:[]}
export function createGroupHistorySession(db:Firestore,groupId:string,owner:string,update:(state:HistoryState<GroupHistoryMessage>,prepend?:boolean)=>void){
 return createHistorySession(db,groupId,'groups',owner,item=>{
  const data=item.data()
  if(typeof data.senderId!=='string'||!data.senderId)return null
  return {id:item.id,senderId:data.senderId,text:typeof data.text==='string'?data.text:'',createdAt:data.createdAt,
   pending:item.metadata?.hasPendingWrites===true,recipientIds:Array.isArray(data.recipientIds)?data.recipientIds.filter((id:unknown):id is string=>typeof id==='string'):undefined,
   attachment:data.attachment&&typeof data.attachment==='object'&&'ticketId' in data.attachment?data.attachment as ChatAttachment:undefined,
   editedAt:data.editedAt,deletedAt:data.deletedAt,deletedBy:typeof data.deletedBy==='string'?data.deletedBy:undefined,
   replyToId:typeof data.replyToId==='string'?data.replyToId:undefined,forwarded:data.forwarded===true,
   mentionBindings:!data.editedAt&&!data.deletedAt&&data.forwarded!==true?readMentionBindings(data.mentionBindings):[],
   reactions:data.reactions&&typeof data.reactions==='object'?data.reactions as Record<string,string>:{}}
 },update)
}
function createHistorySession<T>(db:Firestore,conversationId:string,scope:HistoryScope,owner:string,read:(item:HistoryDocument)=>T|null,update:(state:HistoryState<T>,prepend?:boolean)=>void){
 let disposed=false,failed=false,loadingOlder=false,headAnchored=false,headStarting=false,retriedInitial=false,established=false
 let busy=true,error='',knownEmpty=false,mayHaveOlder=false,cursor:HistoryCursor|null=null
 let membershipIds:readonly string[]|undefined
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
  const messages=failed?[]:mergeDirectHistoryRanges(ranges.map(r=>r.docs)).map(read).filter((m):m is T=>m!==null)
  const headMessages=scope==='groups'&&!failed?mergeDirectHistoryRanges([ranges[0]?.docs??[]]).map(read).filter((m):m is T=>m!==null):undefined
  update({messages,headMessages,membershipIds:failed?undefined:membershipIds,confirmed,busy,mayHaveOlder,canLoadOlder:!failed&&confirmed&&headAnchored&&mayHaveOlder&&!!cursor&&!loadingOlder,loadingOlder,error,fatal:failed,knownEmpty,missingIds:new Set(missingIds)},prepend)
 }
 const fatal=(message=scope==='groups'?'This group could not be loaded. Check your connection and membership.':'This conversation could not be loaded. Check your connection and permissions.')=>{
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
 const rangeError=(e:unknown)=>fatal(denied(e)?undefined:scope==='groups'?'Group history stopped syncing. Reopen the group to retry.':'Chat history stopped syncing. Retry to reload the conversation.')
 function subscribeInitial(){
  listenQuery(discoverDirectHistoryPage(db,conversationId,null,scope),(snapshot,stopDiscovery)=>{
   if(headStarting||headAnchored)return
   const confirmed=server(snapshot)
   if(scope==='groups'&&!confirmed&&!established)return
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
     listenQuery(watchDirectHistoryRange(db,conversationId,null,cursor,scope),(fixed)=>{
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
   if(scope==='groups'||established||headStarting||retriedInitial){fatal();return}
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
  const stopPage=listenQuery(discoverDirectHistoryPage(db,conversationId,after,scope),(snapshot,stopDiscovery)=>{
   if(!operation.active||!server(snapshot)||snapshot.metadata?.hasPendingWrites===true)return
   const page=confirmedHistoryPage(snapshot)
   if(!page){olderError(Error('Invalid page'),stopDiscovery);return}
   stopDiscovery();operation.stops.delete(stopDiscovery)
   if(!page.docs.length){mayHaveOlder=false;finish();publish();return}
   const through=page.mayHaveOlder?page.cursor:null
   const index=ranges.length
   let activated=false
   const stopRange=listenQuery(watchDirectHistoryRange(db,conversationId,after,through,scope),(fixed,stopFixed)=>{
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
 if(scope==='groups'){
  let membershipConfirmed=false
  listen<import('firebase/firestore').DocumentSnapshot<DocumentData>>((n,e)=>onSnapshot(doc(db,'groups',conversationId),{includeMetadataChanges:true},n,e),(group)=>{
   if(group.metadata?.fromCache!==false||group.metadata?.hasPendingWrites===true)return
   if(!group.exists()||!Array.isArray(group.data()?.memberIds)||!group.data()?.memberIds.includes(owner)){
    fatal('You no longer have access to this group.');return
   }
   const ids=(group.data()!.memberIds as unknown[]).filter((id):id is string=>typeof id==='string')
   const changed=!membershipIds||membershipIds.length!==ids.length||ids.some((id,index)=>membershipIds?.[index]!==id)
   membershipIds=ids
   if(!membershipConfirmed){membershipConfirmed=true;publish();subscribeInitial()}
   else if(changed)publish()
  },()=>fatal('Could not verify your group membership.'))
 }else subscribeInitial()
 return {loadOlder,cancelOlder,dispose}
}
