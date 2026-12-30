import {collection,doc,documentId,getDocFromServer,getDocsFromServer,limit,orderBy,query,startAfter,Timestamp,where,type Firestore} from 'firebase/firestore'

const PAGE_SIZE=20
const directReasons:Record<string,string>={spam:'Spam or scam',harassment:'Harassment',impersonation:'Impersonation',inappropriate:'Inappropriate content',other:'Other'}
const momentReasons:Record<string,string>={spam:'Spam or scam',harassment:'Harassment or bullying',hateful:'Hateful or abusive content',inappropriate:'Inappropriate content',other:'Other'}
const groupReasons=new Set(['Harassment or bullying','Spam or scam','Hateful or abusive content','Inappropriate content','Other'])
export type ReportReceipt={id:string;reason:string;at:number;status:'submitted'|'pending'|'reviewed'|'dismissed';reviewedAt?:number}
export type MyReportPage={rows:ReportReceipt[];next:string|null}
const confirmed=(s:{metadata:{fromCache:boolean;hasPendingWrites:boolean}})=>s.metadata.fromCache===false&&s.metadata.hasPendingWrites===false
const validId=(s:unknown):s is string=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,260}$/.test(s)
const stamp=(s:unknown)=>s instanceof Timestamp?s.toMillis():0

// Only explicitly requested pages, using the reporter equality index and
// document ID cursor (not chronological across pages). No user or message
// lookups. Never interpret a legacy direct receipt as a review decision.
export async function fetchMyReports(db:Firestore,uid:string,groupId:string|undefined,cursor:string|null,active:()=>boolean,moments=false):Promise<MyReportPage>{
 if(moments&&groupId!==undefined)throw Error('Invalid report scope.')
 if(!validId(uid)||(groupId!==undefined&&!validId(groupId))||(cursor!==null&&!validId(cursor)))throw Error('Invalid report scope.')
 const check=()=>{if(!active())throw Error('Report check cancelled.')}
 async function verify(){
  check()
  if(!groupId)return
  const s=await getDocFromServer(doc(db,'groups',groupId))
  check()
  const members=s.data()?.memberIds
  if(!confirmed(s)||!s.exists()||!Array.isArray(members)||!members.includes(uid))throw Error('Group membership is not confirmed.')
 }
 await verify()
 const base=moments?collection(db,'users',uid,'momentReportReceipts'):groupId?collection(db,'groups',groupId,'reports'):collection(db,'reports')
 const page=await getDocsFromServer(query(base,...(moments?[]:[where('reporterUid','==',uid)]),orderBy(documentId()),...(cursor?[startAfter(cursor)]:[]),limit(PAGE_SIZE)))
 check()
 if(!confirmed(page)||page.docs.length>PAGE_SIZE||page.docs.some(s=>!confirmed(s)))throw Error('Reports are not confirmed.')
 const rows:ReportReceipt[]=[]
 for(const s of page.docs){
  const d=s.data(),at=stamp(d.createdAt)
  if(moments){
   if(!validId(s.id)||!at||Object.keys(d).length!==2||typeof d.reason!=='string'||!Object.hasOwn(momentReasons,d.reason))throw Error('Moment receipt is invalid.')
   rows.push({id:s.id,reason:momentReasons[d.reason],at,status:'submitted'})
   continue
  }
  if(!validId(s.id)||d.reporterUid!==uid||!validId(d.reportedUid)||d.reportedUid===uid||!at)throw Error('Report receipt is invalid.')
  if(groupId){
   if(!validId(d.messageId)||s.id!==d.messageId+'__'+uid||!groupReasons.has(d.reason)||!['pending','reviewed','dismissed'].includes(d.status))throw Error('Report receipt is invalid.')
   const reviewedAt=stamp(d.reviewedAt)
   if(d.status!=='pending'&&(!reviewedAt||!validId(d.reviewedBy)))throw Error('Report decision is invalid.')
   rows.push({id:s.id,reason:d.reason,at,status:d.status,...(d.status!=='pending'?{reviewedAt}:{})})
  }else{
   if(typeof d.reason!=='string'||!Object.hasOwn(directReasons,d.reason))throw Error('Report receipt is invalid.')
   rows.push({id:s.id,reason:directReasons[d.reason],at,status:'submitted'})
  }
 }
 await verify()
 check()
 return {rows:rows.sort((a,b)=>b.at-a.at||a.id.localeCompare(b.id)),next:page.docs.length===PAGE_SIZE?page.docs.at(-1)!.id:null}
}
