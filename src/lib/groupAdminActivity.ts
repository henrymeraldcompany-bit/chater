import {collection,doc,getDocFromServer,getDocsFromServer,limit,orderBy,query,Timestamp,type Firestore} from 'firebase/firestore'

const CAP=20
type ActivityKind='joinApproved'|'joinDeclined'|'reportReviewed'|'reportDismissed'|'announcementPublished'|'announcementArchived'
export type AdminActivity={key:string;kind:ActivityKind;actorId:string;subjectId?:string;at:number}
export type AdminActivityResult={rows:AdminActivity[];possiblyMore:boolean}
type Source='joinRequests'|'reports'|'announcements'
type Spec={source:Source;stamp:'respondedAt'|'reviewedAt'|'createdAt'|'archivedAt';actor:'respondedBy'|'reviewedBy'|'createdBy'|'archivedBy'}
const specs:Spec[]=[
 {source:'joinRequests',stamp:'respondedAt',actor:'respondedBy'},
 {source:'reports',stamp:'reviewedAt',actor:'reviewedBy'},
 {source:'announcements',stamp:'createdAt',actor:'createdBy'},
 {source:'announcements',stamp:'archivedAt',actor:'archivedBy'}
]
const confirmed=(snapshot:{metadata:{fromCache:boolean;hasPendingWrites:boolean}})=>snapshot.metadata.fromCache===false&&snapshot.metadata.hasPendingWrites===false
const validId=(value:unknown):value is string=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(value)
function kindFor(spec:Spec,data:Record<string,unknown>):ActivityKind|undefined{
 if(spec.source==='joinRequests')return data.status==='approved'?'joinApproved':data.status==='declined'?'joinDeclined':undefined
 if(spec.source==='reports')return data.status==='reviewed'?'reportReviewed':data.status==='dismissed'?'reportDismissed':undefined
 return spec.stamp==='createdAt'?'announcementPublished':data.archived===true?'announcementArchived':undefined
}

/** Existing rule-validated records only; not a new immutable audit ledger.
 * Current administrators are checked before and after the explicit bounded
 * queries. No message, report reason, invitation code or announcement body
 * is returned or retained by the activity view. */
export async function fetchGroupAdminActivity(db:Firestore,uid:string,groupId:string,active:()=>boolean):Promise<AdminActivityResult>{
 if(!validId(uid)||!validId(groupId))throw Error('Invalid group.')
 const check=()=>{if(!active())throw Error('Activity check cancelled.')}
 const verify=async()=>{
  check()
  const parent=await getDocFromServer(doc(db,'groups',groupId))
  check()
  const d=parent.data(),members=d?.memberIds,admins=d?.adminIds
  if(!confirmed(parent)||!parent.exists()||!Array.isArray(members)||!members.every(validId)||!members.includes(uid)||!Array.isArray(admins)||!admins.every(validId)||!admins.includes(uid))throw Error('Administrator access is not confirmed.')
  return new Set<string>(members)
 }
 await verify()
 const results=await Promise.all(specs.map(spec=>getDocsFromServer(query(collection(db,'groups',groupId,spec.source),orderBy(spec.stamp,'desc'),limit(CAP)))))
 check()
 if(results.some(s=>!confirmed(s)||s.docs.length>CAP||s.docs.some(row=>!confirmed(row))))throw Error('Activity is not confirmed.')
 const current=await verify()
 check()
 const rows:AdminActivity[]=[]
 for(const [i,spec] of specs.entries()){
  for(const row of results[i].docs){
   const d=row.data(),kind=kindFor(spec,d)
   if(!kind)continue // pending, withdrawn or no longer a decision
   const stamp=d[spec.stamp],actor=d[spec.actor]
   if(!(stamp instanceof Timestamp)||stamp.toMillis()<=0||!validId(actor))throw Error('Activity record is invalid.')
   if(spec.source==='joinRequests'&&(!validId(d.requesterId)||d.requesterId!==row.id))throw Error('Join activity record is invalid.')
   // Existing current member profile cache supplies display names. Former
   // members/applicants are anonymized instead of fetching extra profiles.
   const subjectId=spec.source==='joinRequests'&&current.has(d.requesterId)?d.requesterId:undefined
   rows.push({key:spec.stamp+':'+rows.length,kind,actorId:current.has(actor)?actor:'',...(subjectId?{subjectId}:{}),at:stamp.toMillis()})
  }
 }
 rows.sort((a,b)=>b.at-a.at||a.key.localeCompare(b.key))
 return {rows,possiblyMore:results.some(result=>result.docs.length===CAP)}
}
