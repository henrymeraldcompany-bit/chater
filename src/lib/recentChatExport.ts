import {requireExportDateBounds,withinExportBounds,exportCursor,requireExportCursor,type ExportCursor,type ExportDateRange} from './exportDateRange'
import {collection,doc,documentId,getDocFromServer,getDocsFromServer,limit,orderBy,query,startAfter,where,type Firestore} from 'firebase/firestore'
import {createConversationId,type ChatMessage} from './chat'
import {clearStamp} from './chatClearState'
import {hiddenMessageIds,hiddenStateKey} from './hiddenMessageSync'

export const RECENT_EXPORT_LIMIT=300
const confirmed=(snapshot:{metadata:{fromCache:boolean;hasPendingWrites:boolean}})=>snapshot.metadata.fromCache===false&&snapshot.metadata.hasPendingWrites===false

/** One explicit, capped server query; never grows the live chat listeners.
 * Read private hide/clear state afterwards to avoid exporting a stale local
 * view. A caller must additionally apply its current device-local floor. */
export async function fetchRecentChatExport(db:Firestore,owner:string,peer:string,active:()=>boolean,range?:ExportDateRange,after?:ExportCursor){
 const id=createConversationId(owner,peer)
 const check=()=>{if(!active())throw Error('Export cancelled.')}
 check()
 const bounds=requireExportDateBounds(range)
 const cursor=requireExportCursor(after,bounds)
 const rows=await getDocsFromServer(query(collection(db,'conversations',id,'messages'),...(bounds?[where('createdAt','>=',bounds.start),where('createdAt','<',bounds.end)]:[]),orderBy('createdAt','desc'),orderBy(documentId(),'desc'),...(cursor?[startAfter(cursor.stamp,cursor.id)]:[]),limit(RECENT_EXPORT_LIMIT+1)))
 check()
 if(!confirmed(rows)||rows.docs.length>RECENT_EXPORT_LIMIT+1||rows.docs.some(row=>!confirmed(row)||!withinExportBounds(row.data().createdAt,bounds)))throw Error('History is not confirmed.')
 const privacy=await fetchChatExportPrivacy(db,owner,peer,active)
 check()
 const messages:ChatMessage[]=[]
 for(const row of rows.docs.slice(0,RECENT_EXPORT_LIMIT).reverse()){
  const d=row.data()
  if(!((d.senderId===owner&&d.recipientId===peer)||(d.senderId===peer&&d.recipientId===owner)))continue
  const attachment=d.attachment&&typeof d.attachment==='object'&&typeof d.attachment.ticketId==='string'?d.attachment:undefined
  if(typeof d.text!=='string'||(!d.text&&!attachment)||d.deletedAt)continue
  messages.push({id:row.id,senderId:d.senderId,recipientId:d.recipientId,text:d.text,createdAt:d.createdAt,attachment})
 }
 return {messages,...privacy,limited:rows.docs.length>RECENT_EXPORT_LIMIT,next:rows.docs.length>RECENT_EXPORT_LIMIT?exportCursor(rows.docs[RECENT_EXPORT_LIMIT-1]):undefined}
}

/** Recheck the exact current pair and the caller’s own hide/clear preferences. */
export async function fetchChatExportPrivacy(db:Firestore,owner:string,peer:string,active:()=>boolean){
 const id=createConversationId(owner,peer)
 const check=()=>{if(!active())throw Error('Export cancelled.')}
 check()
 const [hidden,preferences,parent]=await Promise.all([
  getDocFromServer(doc(db,'users',owner,'hiddenMessageStates',hiddenStateKey('direct',id))),
  getDocFromServer(doc(db,'users',owner,'inboxPreferences',peer)),
  getDocFromServer(doc(db,'conversations',id))
 ])
 check()
 if(![hidden,preferences,parent].every(confirmed))throw Error('Privacy is not confirmed.')
 const participants=parent.data()?.participants
 if(!parent.exists()||!Array.isArray(participants)||participants.length!==2||!participants.includes(owner)||!participants.includes(peer))throw Error('Chat access is not confirmed.')
 const state=hidden.data(),hiddenIds=hiddenMessageIds(state?.ids)
 if(hidden.exists()&&(!Array.isArray(state?.ids)||state.ids.length!==hiddenIds.length||state.scope!=='direct'||state.threadId!==id))throw Error('Hidden messages are not confirmed.')
 const pref=preferences.data(),clearBefore=clearStamp(pref?.clearedThrough)
 if(pref&&'clearedThrough' in pref&&!clearBefore)throw Error('Clear history is not confirmed.')
 return {hiddenIds,clearBefore}
}
