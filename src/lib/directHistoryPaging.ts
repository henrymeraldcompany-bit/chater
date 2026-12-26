import {collection,documentId,endAt,limit,orderBy,query,startAfter,Timestamp,type DocumentData,type Firestore,type QueryDocumentSnapshot,type QuerySnapshot} from 'firebase/firestore'

export const DIRECT_HISTORY_PAGE_SIZE=60
export type HistoryCursor={createdAt:Timestamp;id:string}
export type HistoryDocument=QueryDocumentSnapshot<DocumentData>

/** Only a confirmed server snapshot can establish a historical boundary.
 * Never round to milliseconds or use a locally estimated server timestamp. */
export function confirmedHistoryPage(snapshot:Pick<QuerySnapshot<DocumentData>,'docs'|'metadata'>){
 if(snapshot.metadata.fromCache!==false||snapshot.metadata.hasPendingWrites!==false)return null
 const docs=snapshot.docs
 if(docs.length>DIRECT_HISTORY_PAGE_SIZE||docs.some(d=>d.metadata.hasPendingWrites!==false||!(d.data().createdAt instanceof Timestamp)))return null
 const oldest=docs.at(-1)
 const cursor:HistoryCursor|null=oldest?{createdAt:oldest.data().createdAt,id:oldest.id}:null
 return {docs,cursor,mayHaveOlder:docs.length===DIRECT_HISTORY_PAGE_SIZE}
}

export type HistoryScope='conversations'|'groups'
function historyCollection(db:Firestore,conversationId:string,scope:HistoryScope){
 return collection(db,scope,conversationId,'messages')
}

/** Query at most 60 documents, newest first. The cursor is the full server
 * Timestamp and ID, not a rounded display time or a mutable array offset. */
export function discoverDirectHistoryPage(db:Firestore,conversationId:string,after:HistoryCursor|null=null,scope:HistoryScope='conversations'){
 return query(historyCollection(db,conversationId,scope),orderBy('createdAt','desc'),orderBy(documentId(),'desc'),
  ...(after?[startAfter(after.createdAt,after.id)]:[]),limit(DIRECT_HISTORY_PAGE_SIZE))
}

/** Once a page boundary is discovered, subscribe to its FIXED range rather
 * than retaining rows evicted by a rolling limit or guessing deletion.
 * The head is open toward newer messages. Older ranges are disjoint.
 * A range can shrink on physical deletion without moving its boundaries.
 * A short final page can use null through to include the whole older tail.
 */
export function watchDirectHistoryRange(db:Firestore,conversationId:string,after:HistoryCursor|null,through:HistoryCursor|null,scope:HistoryScope='conversations'){
 return query(historyCollection(db,conversationId,scope),orderBy('createdAt','desc'),orderBy(documentId(),'desc'),
  ...(after?[startAfter(after.createdAt,after.id)]:[]),
  ...(through?[endAt(through.createdAt,through.id)]:[]))
}

/** Each entry is the *replacement* snapshot of one fixed range, in newest
 * first range order. Do not append old snapshots: that would resurrect
 * retracted, deleted or newly inaccessible messages. Return chronological
 * display order; Firebase already establishes the exact within-range order. */
export function mergeDirectHistoryRanges<T extends {id:string}>(ranges:readonly (readonly T[])[]):T[]{
 const seen=new Set<string>()
 const ordered:T[]=[]
 for(const range of ranges)for(const item of range){
  if(seen.has(item.id))continue
  seen.add(item.id);ordered.push(item)
 }
 return ordered.reverse()
}
