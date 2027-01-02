import {permissionLabels} from '../lib/groupPermissionHistory'
import {useInterfaceLanguage} from '../lib/interfaceLanguage'
import {useLayoutEffect,useRef,useState} from 'react'
import {History} from 'lucide-react'
import type {Firestore} from 'firebase/firestore'
import {fetchGroupAdminActivity,type AdminActivity,type AdminActivityResult} from '../lib/groupAdminActivity'
const titles={
 joinApproved:'Join request approved',joinDeclined:'Join request declined',
 reportReviewed:'Message report reviewed',reportDismissed:'Message report dismissed',
 announcementPublished:'Announcement published',announcementArchived:'Announcement archived',
 adminPromoted:'Admin promoted',adminDemoted:'Admin demoted',ownershipTransferred:'Ownership transferred',permissionChanged:'Member permission changed',postingChanged:'Posting permission changed',memberLeft:'Member left the group',memberRemoved:'Member removed from group',infoChanged:'Group information changed',avatarAdded:'Group photo added',avatarReplaced:'Group photo replaced',avatarRemoved:'Group photo removed'
} as const satisfies Record<AdminActivity['kind'],string>
export default function GroupAdminActivity({db,uid,groupId,memberName}:{db:Firestore;uid:string;groupId:string;memberName:(id:string)=>string}){
 const {language,t}=useInterfaceLanguage()
 const [result,setResult]=useState<AdminActivityResult|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(false),[count,setCount]=useState(20)
 const session=useRef<object|null>(null)
 useLayoutEffect(()=>()=>{session.current=null},[])
 const load=async()=>{
  if(session.current)return
  const current={};session.current=current;setBusy(true);setResult(null);setError(false);setCount(20)
  try{const next=await fetchGroupAdminActivity(db,uid,groupId,()=>session.current===current);if(session.current===current)setResult(next)}
  catch{if(session.current===current)setError(true)}
  finally{if(session.current===current){session.current=null;setBusy(false)}}
 }
 const hide=()=>{session.current=null;setBusy(false);setResult(null);setError(false)}
 return <section className="group-editor" aria-label="Group administration activity">
  <h3><History size={18}/>Admin activity</h3>
  <p className="accent-help">Recent join decisions, report reviews, announcements, role changes, member permissions, posting changes, departures, name/description edits and private photo changes. Recorded histories each start with their first event. Earlier changes and group closure are not included.</p>
  <div className="group-row-actions"><button type="button" className="secondary-button" disabled={busy} onClick={()=>void load()}>{busy?'Loading activity…':result||error?'Refresh activity':'Load recent activity'}</button>{(busy||result||error)&&<button type="button" className="text-button" onClick={hide}>{busy?'Cancel':'Hide activity'}</button>}</div>
  {error&&<p role="alert" className="accent-help">Could not confirm administrator activity. Check access and connection, then retry.</p>}
  {result&&<div role="status" aria-label="Recent admin activity">
   {!result.rows.length&&<p>No recorded activity in these recent results.</p>}
   {result.rows.slice(0,count).map(row=><article className="group-member" key={row.key}><div><strong lang={language}>{t(titles[row.kind])}</strong><small>{t('By')} {row.actorId?memberName(row.actorId):t('Former or unavailable member')} · {new Date(row.at).toLocaleString()}</small>{row.subjectId?<small>Member: {memberName(row.subjectId)}</small>:['adminPromoted','adminDemoted','ownershipTransferred','memberLeft','memberRemoved'].includes(row.kind)?<small>Member: Former or unavailable member</small>:null}{row.permissionChange&&<small lang={language}>{t(permissionLabels[row.permissionChange.field])}: {t(row.permissionChange.before?'All members':'Admins only')} → {t(row.permissionChange.after?'All members':'Admins only')}</small>}{row.postingChange&&<small lang={language}>{t('Send messages')}: {t(row.postingChange.before?'Admins only':'All members')} → {t(row.postingChange.after?'Admins only':'All members')}</small>}{row.infoChange&&<small lang={language}>{t(row.infoChange.nameChanged&&row.infoChange.descriptionChanged?'Name and description changed':row.infoChange.nameChanged?'Name changed':'Description changed')}</small>}{row.departureWasAdmin!==undefined&&<small lang={language}>{t(row.departureWasAdmin?'Was an admin':'Was a member')}</small>}</div></article>)}
   {result.rows.length>count&&<button type="button" className="secondary-button" onClick={()=>setCount(n=>n+20)}>Show more ({result.rows.length-count})</button>}
   {result.possiblyMore&&<p className="accent-help">Showing up to 20 records per source; older or replaced records may not be included.</p>}
   <p className="accent-help">Activity at the time of this check. Admin-only posting may override activity creation settings. Report details, old group names/descriptions, photo keys and invitation codes are not shown here.</p>
  </div>}
 </section>
}
