import {collection,doc,getDocFromServer,getDocsFromServer,limit,orderBy,query,where,Timestamp,type Firestore} from 'firebase/firestore'
import {createConversationId,timestampToMillis} from './chat'
import {clearStamp,readChatClearBefore} from './chatClearState'
import {hiddenMessageIds,hiddenStateKey,locallyHiddenMessage,type HiddenScope} from './hiddenMessageSync'
import {inboxReadState,loadInbox} from './inboxPreferences'

export const UNREAD_SCAN_LIMIT=100
export type UnreadCountTarget={scope:HiddenScope;id:string;name:string}
export type UnreadCount={count:number;limited:boolean;manualUnread:boolean}
const confirmed=(snapshot:{metadata:{fromCache:boolean;hasPendingWrites:boolean}})=>snapshot.metadata.fromCache===false&&snapshot.metadata.hasPendingWrites===false
const validId=(id:string)=>/^[A-Za-z0-9_-]{1,128}$/.test(id)

/** A bounded, explicitly requested snapshot of messages newer than the private
 * read watermark. Never change that watermark or transmit read receipts. */
export async function checkUnreadCount(db:Firestore,uid:string,target:UnreadCountTarget,active:()=>boolean):Promise<UnreadCount>{
 if(!validId(uid)||!validId(target.id)||target.scope==='direct'&&uid===target.id)throw Error('Chat unavailable.')
 const direct=target.scope==='direct',id=direct?createConversationId(uid,target.id):target.id
 const path=direct?'conversations':'groups'
 const check=()=>{if(!active())throw Error('Check cancelled.')}
 const readState=async()=>{
  check()
  const [parent,pref,hide]=await Promise.all([
   getDocFromServer(doc(db,path,id)),
   getDocFromServer(doc(db,'users',uid,direct?'inboxPreferences':'groupReadStates',target.id)),
   getDocFromServer(doc(db,'users',uid,'hiddenMessageStates',hiddenStateKey(target.scope,id)))
  ])
  check()
  if(![parent,pref,hide].every(confirmed)||!parent.exists())throw Error('Chat state is not confirmed.')
  const data=parent.data(),members=direct?data?.participants:data?.memberIds
  if(!Array.isArray(members)||!members.includes(uid)||direct&&(members.length!==2||!members.includes(target.id)))throw Error('Chat access is not confirmed.')
  const p=pref.data(),read=inboxReadState(p)
  if(p&&('readAt' in p||'forceUnread' in p)&&!read)throw Error('Read position is not confirmed.')
  const remoteClear=direct?clearStamp(p?.clearedThrough):0
  if(direct&&p&&'clearedThrough' in p&&!remoteClear)throw Error('Clear history is not confirmed.')
  const h=hide.data(),hidden=hiddenMessageIds(h?.ids)
  if(hide.exists()&&(!Array.isArray(h?.ids)||h.ids.length!==hidden.length||h.scope!==target.scope||h.threadId!==id))throw Error('Hidden history is not confirmed.')
  const local=direct?loadInbox(uid)[target.id]:undefined
  const localRead=typeof local?.readAt==='number'&&Number.isFinite(local.readAt)?Math.max(0,local.readAt):0
  const readAt=Math.max(read?.readAt??0,localRead)
  const manualUnread=localRead>(read?.readAt??0)?local?.forceUnread===true:read?.forceUnread===true
  const floor=Math.max(readAt,remoteClear,direct?readChatClearBefore(uid,id):0,local?.clearedThrough??0)
  const revision=JSON.stringify([readAt,manualUnread,floor,typeof data?.lastMessageId==='string'?data.lastMessageId:'',timestampToMillis(data?.lastMessageAt),members,[...hidden].sort()])
  return {floor,manualUnread,hidden,revision}
 }
 const before=await readState()
 const rows=await getDocsFromServer(query(collection(db,path,id,'messages'),
  where('createdAt','>',Timestamp.fromMillis(Math.floor(before.floor))),
  orderBy('createdAt','desc'),limit(UNREAD_SCAN_LIMIT+1)))
 check()
 if(!confirmed(rows)||rows.docs.length>UNREAD_SCAN_LIMIT+1||rows.docs.some(row=>!confirmed(row)||!(row.data().createdAt instanceof Timestamp)))throw Error('Messages are not confirmed.')
 const after=await readState()
 check()
 if(before.revision!==after.revision)throw Error('Chat changed while checking.')
 const hidden=new Set([...before.hidden,...after.hidden])
 let count=0,unknownRecipients=false
 for(const row of rows.docs.slice(0,UNREAD_SCAN_LIMIT)){
  const d=row.data()
  if(timestampToMillis(d.createdAt)<=after.floor||d.deletedAt||hidden.has(row.id)||locallyHiddenMessage(uid,target.scope,id,row.id))continue
  if(typeof d.senderId!=='string'||!d.senderId||d.senderId===uid||direct&&(d.senderId!==target.id||d.recipientId!==uid))continue
  if(!direct){
   if(!Array.isArray(d.recipientIds)||d.recipientIds.some((recipient:unknown)=>typeof recipient!=='string'||!recipient)){unknownRecipients=true;continue}
   if(!d.recipientIds.includes(uid))continue
  }
  if(typeof d.text!=='string'||(!d.text&&!(d.attachment&&typeof d.attachment==='object'&&typeof d.attachment.ticketId==='string')))continue
  count++
 }
 return {count,limited:rows.docs.length>UNREAD_SCAN_LIMIT||unknownRecipients,manualUnread:after.manualUnread}
}
