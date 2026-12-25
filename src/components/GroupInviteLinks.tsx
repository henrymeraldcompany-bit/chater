import {useEffect,useState} from 'react'
import {Copy,Link2,RefreshCw,X} from 'lucide-react'
import {collection,doc,getDoc,limit,onSnapshot,query,where} from 'firebase/firestore'
import {firestoreDb} from '../lib/firebase'
import {invitationUrl,isInviteCode,setGroupInviteLink,resolveGroupJoin,loadGroupLink,requestGroupJoin,withdrawGroupJoin,type GroupLink} from '../lib/groupInviteLinks'
type Pending={uid:string;name:string;code:string}
export function GroupInviteLinks({groupId,uid,name,adminIds}:{groupId:string;uid:string;name:string;adminIds:string[]}){
 const [setting,setSetting]=useState({code:'',expiresAt:0,createdBy:''})
 const [now,setNow]=useState(Date.now())
 useEffect(()=>{const timer=window.setInterval(()=>setNow(Date.now()),30000);return()=>clearInterval(timer)},[])
 const [ready,setReady]=useState(false),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
 const [requests,setRequests]=useState<Pending[]>([])
 useEffect(()=>{
  if(!firestoreDb)return
  const db=firestoreDb;let active=true,revision=0
  const stop=onSnapshot(doc(db,'groups',groupId,'inviteSettings','current'),{includeMetadataChanges:true},snap=>{
   if(!active||snap.metadata?.fromCache||snap.metadata?.hasPendingWrites){setReady(false);return}
   const d=snap.data();setSetting({code:isInviteCode(d?.code)?d.code:'',expiresAt:Number(d?.expiresAt)||0,createdBy:String(d?.createdBy||'')});setReady(true)
  },()=>{if(active){setReady(false);setNotice('Could not load invite link settings.')}})
  const stopRequests=onSnapshot(query(collection(db,'groups',groupId,'joinRequests'),where('status','==','pending'),limit(20)),{includeMetadataChanges:true},snap=>{
   if(!active||snap.metadata?.fromCache||snap.metadata?.hasPendingWrites)return
   const epoch=++revision,rows=snap.docs.map(item=>({uid:item.id,code:String(item.data().code||''),name:'Chater member'}))
   setRequests(rows)
   for(const row of rows)void getDoc(doc(db,'users',row.uid)).then(profile=>{if(active&&epoch===revision){const d=profile.data();setRequests(current=>current.map(item=>item.uid===row.uid?{...item,name:String(d?.displayName||d?.username||'Chater member')}:item))}}).catch(()=>undefined)
  },()=>{if(active){setRequests([]);setNotice('Could not load join requests.')}})
  return()=>{active=false;stop();stopRequests()}
 },[groupId])
 const run=async(fn:()=>Promise<unknown>,success:string)=>{
  if(!ready||busy)return;setBusy(true);setNotice('')
  try{await fn();setNotice(success)}catch(error){setNotice(error instanceof Error?error.message:'Could not save. Try again.')}finally{setBusy(false)}
 }
 const live=!!setting.code&&setting.expiresAt>now&&adminIds.includes(setting.createdBy)
 return <section className="group-editor group-link-panel" aria-label="Group invitation link"><h3><Link2 size={19}/>Invite link</h3><p className="group-poll-help">Anyone with the active link can request to join. A group admin must approve each request. Links expire after 7 days.</p>
 {live&&<><input aria-label="Group invite link" readOnly value={invitationUrl(setting.code)}/><small>Expires {new Date(setting.expiresAt).toLocaleString()}</small><div className="group-row-actions"><button type="button" className="secondary-button" disabled={!ready||busy} onClick={()=>void run(()=>navigator.clipboard.writeText(invitationUrl(setting.code)),'Link copied.')}><Copy size={16}/>Copy link</button><button type="button" className="secondary-button" disabled={!ready||busy} onClick={()=>void run(()=>setGroupInviteLink(groupId,uid,name,setting.code,false),'Link revoked.')}><X size={16}/>Revoke link</button></div></>}
 <button type="button" className="secondary-button" disabled={!ready||busy} onClick={()=>void run(()=>setGroupInviteLink(groupId,uid,name,setting.code,true),live?'New link created. Previous link revoked.':'Invite link created.')}><RefreshCw size={16}/>{live?'Replace link':'Create invite link'}</button>
 <h3>Join requests</h3>{requests.length===0?<small>No pending requests</small>:requests.map(request=><article className="group-invite" key={request.uid}><strong>{request.name}</strong>{request.code!==setting.code||!live?<small>This link is no longer active.</small>:null}<div className="group-row-actions"><button type="button" className="secondary-button" disabled={!ready||busy} onClick={()=>void run(()=>resolveGroupJoin(uid,groupId,request.uid,false),'Request declined.')}>Decline</button><button type="button" className="primary-button" disabled={!ready||busy||!live||request.code!==setting.code} onClick={()=>void run(()=>resolveGroupJoin(uid,groupId,request.uid,true),'New member admitted.')}>Approve</button></div></article>)}
 {notice&&<p role="status">{notice}</p>}</section>
}
export function GroupJoinLink({code,uid,onClose,onSignIn,onOpen}:{code:string;uid:string|null;onClose:()=>void;onSignIn:()=>void;onOpen:()=>void}){
 const [link,setLink]=useState<GroupLink|null>(null),[status,setStatus]=useState(''),[requestReady,setRequestReady]=useState(false),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
 useEffect(()=>{
  let active=true;setLink(null);setStatus('');setRequestReady(false);setNotice('')
  if(uid)void loadGroupLink(code).then(value=>{if(active)setLink(value)}).catch(()=>{if(active)setNotice('This invite link is invalid, expired or revoked.')})
  return()=>{active=false}
 },[code,uid])
 useEffect(()=>{
  if(!link||!uid||!firestoreDb)return
  return onSnapshot(doc(firestoreDb,'groups',link.groupId,'joinRequests',uid),{includeMetadataChanges:true},snap=>{
   if(!snap.metadata?.fromCache&&!snap.metadata?.hasPendingWrites){setStatus(String(snap.data()?.status||''));setRequestReady(true)}else setRequestReady(false)
  },()=>{setRequestReady(false);setNotice('Could not check your request. Reopen the invitation to retry.')})
 },[link,uid])
 const action=async(withdraw=false)=>{
  if(!link||!uid||busy||!requestReady)return;setBusy(true);setNotice('')
  try{if(withdraw)await withdrawGroupJoin(uid,link.groupId);else await requestGroupJoin(uid,link,code);setNotice(withdraw?'Request withdrawn.':'Request sent. An admin will need to approve it.')}
  catch{setNotice('Could not save your request. The link may be expired, revoked or you may already be a member.')}
  finally{setBusy(false)}
 }
 return <div className="dialog-backdrop"><section className="dialog-card" role="dialog" aria-modal="true" aria-label="Group invitation"><div className="dialog-head"><h2>Group invitation</h2><button type="button" className="icon-button" aria-label="Close group invitation" onClick={onClose}><X size={20}/></button></div>
 {!uid?<><p>Sign in to review this invitation.</p><button className="primary-button" type="button" onClick={onSignIn}>Sign in to Chater</button></>:link?<><h3>{link.groupName}</h3><p>Request to join this group. If an admin approves you, you can see group chat history.</p>{status==='pending'?<button type="button" className="secondary-button" disabled={busy||!requestReady} onClick={()=>void action(true)}>Withdraw request</button>:status==='approved'?<button type="button" className="primary-button" onClick={onOpen}>Open Groups</button>:status==='declined'?<p>Your request was declined.</p>:<button type="button" className="primary-button" disabled={busy||!requestReady} onClick={()=>void action()}>Request to join</button>}</>:!notice?<p>Checking invitation…</p>:null}
 {notice&&<p role="status">{notice}</p>}</section></div>
}
