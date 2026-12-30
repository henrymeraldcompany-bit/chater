import type {Firestore} from 'firebase/firestore'
import {checkUnreadCount,type UnreadCount,type UnreadCountTarget} from './unreadCount'

export const UNREAD_REVIEW_PAGE_SIZE=4
export type UnreadReviewTarget=UnreadCountTarget&{stamp:number}
export type UnreadReviewResult={target:UnreadReviewTarget;result:UnreadCount|null}
export const unreadReviewKey=(target:UnreadCountTarget)=>target.scope+':'+target.id

export function orderedUnreadReviewTargets(targets:UnreadReviewTarget[]){
 const unique=new Map<string,UnreadReviewTarget>()
 for(const target of targets)if(!unique.has(unreadReviewKey(target)))unique.set(unreadReviewKey(target),target)
 return [...unique.values()].sort((a,b)=>b.stamp-a.stamp||unreadReviewKey(a).localeCompare(unreadReviewKey(b)))
}

/** Explicit, small read-only batches. Never silently read another page,
 * fabricate a count on error, or open/mark any chat as read. */
export async function checkUnreadReviewPage(db:Firestore,uid:string,page:UnreadReviewTarget[],active:()=>boolean,onResult:(row:UnreadReviewResult)=>void){
 if(page.length>UNREAD_REVIEW_PAGE_SIZE||new Set(page.map(unreadReviewKey)).size!==page.length)throw Error('Invalid unread review page.')
 for(const target of page){
  if(!active())return
  let result:UnreadCount|null=null
  try{result=await checkUnreadCount(db,uid,target,active)}catch{/* No count is better than an unverified zero. */}
  if(!active())return
  onResult({target,result})
 }
}
