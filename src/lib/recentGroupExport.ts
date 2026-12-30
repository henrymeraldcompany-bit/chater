import {requireExportDateBounds,withinExportBounds,exportCursor,requireExportCursor,type ExportCursor,type ExportDateRange} from './exportDateRange'
import {collection,doc,documentId,getDocFromServer,getDocsFromServer,limit,orderBy,query,startAfter,where,type Firestore} from 'firebase/firestore'
import type {GroupHistoryMessage} from './directHistorySession'
import {hiddenMessageIds,hiddenStateKey} from './hiddenMessageSync'
import {RECENT_EXPORT_LIMIT} from './recentChatExport'

const confirmed=(snapshot:{metadata:{fromCache:boolean;hasPendingWrites:boolean}})=>snapshot.metadata.fromCache===false&&snapshot.metadata.hasPendingWrites===false
const ensureActive=(active:()=>boolean)=>{if(!active())throw Error('Export cancelled.')}

/** Read only the current group and the signed-in member's own hide record.
 * No membership history or profile reads are needed for a text export. */
export async function fetchGroupExportPrivacy(db:Firestore,owner:string,groupId:string,active:()=>boolean){
 ensureActive(active)
 const [hidden,parent]=await Promise.all([
  getDocFromServer(doc(db,'users',owner,'hiddenMessageStates',hiddenStateKey('group',groupId))),
  getDocFromServer(doc(db,'groups',groupId))
 ])
 ensureActive(active)
 if(!confirmed(hidden)||!confirmed(parent))throw Error('Group privacy is not confirmed.')
 const data=parent.data(),memberIds:unknown=data?.memberIds
 if(!parent.exists()||!Array.isArray(memberIds)||memberIds.some(id=>typeof id!=='string'||!id)||!memberIds.includes(owner))throw Error('Group access is not confirmed.')
 const state=hidden.data(),hiddenIds=hiddenMessageIds(state?.ids)
 if(hidden.exists()&&(!Array.isArray(state?.ids)||state.ids.length!==hiddenIds.length||state.scope!=='group'||state.threadId!==groupId))throw Error('Hidden messages are not confirmed.')
 return {memberIds:memberIds as string[],groupName:typeof data?.name==='string'?data.name:'Group',hiddenIds}
}

/** Existing group rules grant current members access to shared history.
 * Explicit bounded read, then recheck membership and private visibility. */
export async function fetchRecentGroupExport(db:Firestore,owner:string,groupId:string,active:()=>boolean,range?:ExportDateRange,after?:ExportCursor){
 ensureActive(active)
 const bounds=requireExportDateBounds(range)
 const cursor=requireExportCursor(after,bounds)
 const rows=await getDocsFromServer(query(collection(db,'groups',groupId,'messages'),...(bounds?[where('createdAt','>=',bounds.start),where('createdAt','<',bounds.end)]:[]),orderBy('createdAt','desc'),orderBy(documentId(),'desc'),...(cursor?[startAfter(cursor.stamp,cursor.id)]:[]),limit(RECENT_EXPORT_LIMIT+1)))
 ensureActive(active)
 if(!confirmed(rows)||rows.docs.length>RECENT_EXPORT_LIMIT+1||rows.docs.some(row=>!confirmed(row)||!withinExportBounds(row.data().createdAt,bounds)))throw Error('Group history is not confirmed.')
 const privacy=await fetchGroupExportPrivacy(db,owner,groupId,active)
 ensureActive(active)
 const messages:GroupHistoryMessage[]=[]
 for(const row of rows.docs.slice(0,RECENT_EXPORT_LIMIT).reverse()){
  const d=row.data()
  // The existing group exporter omits all media names and storage identifiers.
  const attachment=d.attachment&&typeof d.attachment==='object'&&typeof d.attachment.ticketId==='string'?d.attachment:undefined
  if(typeof d.senderId!=='string'||!d.senderId||typeof d.text!=='string'||(!d.text&&!attachment)||d.deletedAt)continue
  messages.push({id:row.id,senderId:d.senderId,text:d.text,createdAt:d.createdAt,attachment})
 }
 return {...privacy,messages,limited:rows.docs.length>RECENT_EXPORT_LIMIT,next:rows.docs.length>RECENT_EXPORT_LIMIT?exportCursor(rows.docs[RECENT_EXPORT_LIMIT-1]):undefined}
}
