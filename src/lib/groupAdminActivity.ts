import {isMemberPermissionField,type MemberPermissionField} from './groupPermissionHistory'
import {collection,doc,getDocFromServer,getDocsFromServer,limit,orderBy,query,Timestamp,type Firestore} from 'firebase/firestore'

const CAP=20
type ActivityKind='joinApproved'|'joinDeclined'|'reportReviewed'|'reportDismissed'|'announcementPublished'|'announcementArchived'|'adminPromoted'|'adminDemoted'|'ownershipTransferred'|'permissionChanged'|'postingChanged'|'memberLeft'|'memberRemoved'|'infoChanged'|'avatarAdded'|'avatarReplaced'|'avatarRemoved'
export type AdminActivity={key:string;kind:ActivityKind;actorId:string;subjectId?:string;permissionChange?:{field:MemberPermissionField;before:boolean;after:boolean};postingChange?:{before:boolean;after:boolean};departureWasAdmin?:boolean;infoChange?:{nameChanged:boolean;descriptionChanged:boolean};at:number}
export type AdminActivityResult={rows:AdminActivity[];possiblyMore:boolean}
type Source='joinRequests'|'reports'|'announcements'|'roleHistory'|'permissionHistory'|'postingHistory'|'departureHistory'|'infoHistory'|'avatarHistory'
type Spec={source:Source;stamp:'respondedAt'|'reviewedAt'|'createdAt'|'archivedAt';actor:'respondedBy'|'reviewedBy'|'createdBy'|'archivedBy'|'actorId'}
const specs:Spec[]=[
 {source:'joinRequests',stamp:'respondedAt',actor:'respondedBy'},
 {source:'reports',stamp:'reviewedAt',actor:'reviewedBy'},
 {source:'announcements',stamp:'createdAt',actor:'createdBy'},
 {source:'announcements',stamp:'archivedAt',actor:'archivedBy'},
 {source:'roleHistory',stamp:'createdAt',actor:'actorId'},
 {source:'permissionHistory',stamp:'createdAt',actor:'actorId'},
 {source:'postingHistory',stamp:'createdAt',actor:'actorId'},
 {source:'departureHistory',stamp:'createdAt',actor:'actorId'},
 {source:'infoHistory',stamp:'createdAt',actor:'actorId'},
 {source:'avatarHistory',stamp:'createdAt',actor:'actorId'}
]
const confirmed=(snapshot:{metadata:{fromCache:boolean;hasPendingWrites:boolean}})=>snapshot.metadata.fromCache===false&&snapshot.metadata.hasPendingWrites===false
const validId=(value:unknown):value is string=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(value)
function kindFor(spec:Spec,data:Record<string,unknown>):ActivityKind|undefined{
 if(spec.source==='permissionHistory')return 'permissionChanged'
 if(spec.source==='postingHistory')return 'postingChanged'
 if(spec.source==='infoHistory')return 'infoChanged'
 if(spec.source==='avatarHistory'){if(data.kind==='avatarAdded'||data.kind==='avatarReplaced'||data.kind==='avatarRemoved')return data.kind;throw Error('Photo activity is invalid.')}
 if(spec.source==='departureHistory'){if(data.kind==='memberLeft'||data.kind==='memberRemoved')return data.kind;throw Error('Departure activity is invalid.')}
 if(spec.source==='roleHistory')return dRoleKind(data.kind)
 if(spec.source==='joinRequests')return data.status==='approved'?'joinApproved':data.status==='declined'?'joinDeclined':undefined
 if(spec.source==='reports')return data.status==='reviewed'?'reportReviewed':data.status==='dismissed'?'reportDismissed':undefined
 return spec.stamp==='createdAt'?'announcementPublished':data.archived===true?'announcementArchived':undefined
}

const dRoleKind=(kind:unknown):ActivityKind=>{if(kind==='adminPromoted'||kind==='adminDemoted'||kind==='ownershipTransferred')return kind;throw Error('Role activity is invalid.')}

/** Existing rule-validated decisions plus append-only explicit role events.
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
   if(spec.source==='roleHistory'&&(!/^[a-f0-9-]{36}$/.test(row.id)||!validId(d.subjectId)||d.subjectId===actor))throw Error('Role activity is invalid.')
   let permissionChange:AdminActivity['permissionChange']
   if(spec.source==='permissionHistory'){
    if(!/^[a-f0-9-]{36}$/.test(row.id)||!isMemberPermissionField(d.permission)||typeof d.before!=='boolean'||typeof d.after!=='boolean'||d.before===d.after)throw Error('Permission activity is invalid.')
    permissionChange={field:d.permission,before:d.before,after:d.after}
   }
   let postingChange:AdminActivity['postingChange']
   if(spec.source==='postingHistory'){
    if(!/^[a-f0-9-]{36}$/.test(row.id)||typeof d.before!=='boolean'||typeof d.after!=='boolean'||d.before===d.after)throw Error('Posting activity is invalid.')
    postingChange={before:d.before,after:d.after}
   }
   let departureWasAdmin:boolean|undefined
   if(spec.source==='departureHistory'){
    if(!/^[a-f0-9-]{36}$/.test(row.id)||!validId(d.subjectId)||typeof d.wasAdmin!=='boolean'||(kind==='memberLeft')!==(actor===d.subjectId))throw Error('Departure activity is invalid.')
    departureWasAdmin=d.wasAdmin
   }
   if(spec.source==='avatarHistory'&&!/^[a-f0-9-]{36}$/.test(row.id))throw Error('Photo activity is invalid.')
   let infoChange:AdminActivity['infoChange']
   if(spec.source==='infoHistory'){
    if(!/^[a-f0-9-]{36}$/.test(row.id)||typeof d.nameChanged!=='boolean'||typeof d.descriptionChanged!=='boolean'||(!d.nameChanged&&!d.descriptionChanged))throw Error('Group information activity is invalid.')
    infoChange={nameChanged:d.nameChanged,descriptionChanged:d.descriptionChanged}
   }
   const subject=spec.source==='joinRequests'?d.requesterId:spec.source==='roleHistory'||spec.source==='departureHistory'?d.subjectId:undefined
   const subjectId=typeof subject==='string'&&current.has(subject)?subject:undefined
   rows.push({key:spec.stamp+':'+rows.length,kind,actorId:current.has(actor)?actor:'',...(subjectId?{subjectId}:{}),...(permissionChange?{permissionChange}:{}),...(postingChange?{postingChange}:{}),...(departureWasAdmin!==undefined?{departureWasAdmin}:{}),...(infoChange?{infoChange}:{}),at:stamp.toMillis()})
  }
 }
 rows.sort((a,b)=>b.at-a.at||a.key.localeCompare(b.key))
 return {rows,possiblyMore:results.some(result=>result.docs.length===CAP)}
}
