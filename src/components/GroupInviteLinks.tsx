import {timestampToMillis} from '../lib/chat'
import {useEffect,useState} from 'react'
import {useModalKeyboardFocus} from '../lib/modalKeyboardFocus'
import {Copy,Link2,QrCode,RefreshCw,X} from 'lucide-react'
import {collection,doc,getDoc,limit,onSnapshot,query,where} from 'firebase/firestore'
import LocalQRCode from './LocalQRCode'
import {firestoreDb} from '../lib/firebase'
import {invitationUrl,isInviteCode,setGroupInviteLink,resolveGroupJoin,loadGroupLink,requestGroupJoin,withdrawGroupJoin,type GroupLink} from '../lib/groupInviteLinks'
type Pending={uid:string;name:string;code:string}
export function GroupInviteLinks({groupId,uid,name,adminIds}:{groupId:string;uid:string;name:string;adminIds:string[]}){
 const [setting,setSetting]=useState({code:'',expiresAt:0,createdBy:''})
 const [now,setNow]=useState(Date.now())
 useEffect(()=>{const timer=window.setInterval(()=>setNow(Date.now()),30000);return()=>clearInterval(timer)},[])
 const [ready,setReady]=useState(false),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
 const [qrCode,setQrCode]=useState('')
 const [requestView,setRequestView]=useState<'current'|'all'>('current')
 useEffect(()=>setRequestView('current'),[setting.code])
 const live=!!setting.code&&setting.expiresAt>now&&adminIds.includes(setting.createdBy)
 const mode=live?requestView:'all'
 const queryKey=groupId+':'+uid+':'+mode+':'+setting.code
 const [queue,setQueue]=useState<{key:string;rows:Pending[];confirmed:boolean;full:boolean}>({key:'',rows:[],confirmed:false,full:false})
 const requests=queue.key===queryKey?queue.rows:[]
 const requestsReady=ready&&queue.key===queryKey&&queue.confirmed
 useEffect(()=>{
  if(!firestoreDb)return
  const db=firestoreDb;let active=true
  setReady(false)
  const stop=onSnapshot(doc(db,'groups',groupId,'inviteSettings','current'),{includeMetadataChanges:true},snap=>{
   if(!active)return
   if(snap.metadata?.fromCache||snap.metadata?.hasPendingWrites){setReady(false);return}
   const d=snap.data();setSetting({code:isInviteCode(d?.code)?d.code:'',expiresAt:Number(d?.expiresAt)||0,createdBy:String(d?.createdBy||'')});setReady(true)
  },()=>{if(active){setReady(false);setNotice('Could not load invite link settings.')}})
  return()=>{active=false;stop()}
 },[groupId,uid])
 // The active queue is filtered on the server *before* its 20-row cap.
 // The separate all-pending view allows admins to decline stale requests.
 useEffect(()=>{
  if(!firestoreDb||!ready)return
  const db=firestoreDb;let active=true,revision=0
  setQueue({key:queryKey,rows:[],confirmed:false,full:false})
  const filters=[where('status','==','pending'),...(mode==='current'?[where('code','==',setting.code)]:[]),limit(20)]
  const profiles=new Map<string,Promise<string>>()
  const stop=onSnapshot(query(collection(db,'groups',groupId,'joinRequests'),...filters),{includeMetadataChanges:true},snap=>{
   if(!active)return
   if(snap.metadata?.fromCache||snap.metadata?.hasPendingWrites){setQueue(current=>current.key===queryKey?{...current,confirmed:false}:current);return}
   const epoch=++revision,rows=snap.docs.map(item=>({uid:item.id,code:String(item.data().code||''),name:'Chater member'}))
   setQueue({key:queryKey,rows,confirmed:true,full:rows.length===20})
   for(const row of rows){
    let pending=profiles.get(row.uid)
    if(!pending){pending=getDoc(doc(db,'users',row.uid)).then(profile=>{const d=profile.data();return String(d?.displayName||d?.username||'Chater member')}).catch(()=> 'Chater member');profiles.set(row.uid,pending)}
    void pending.then(name=>{if(active&&epoch===revision)setQueue(current=>current.key===queryKey?{...current,rows:current.rows.map(item=>item.uid===row.uid?{...item,name}:item)}:current)})
   }
  },()=>{if(active){setQueue({key:queryKey,rows:[],confirmed:false,full:false});setNotice('Could not load join requests.')}})
  return()=>{active=false;stop()}
 },[groupId,ready,mode,setting.code,queryKey])
 const run=async(fn:()=>Promise<unknown>,success:string)=>{
  if(!ready||busy)return;setBusy(true);setNotice('')
  try{await fn();setNotice(success)}catch(error){setNotice(error instanceof Error?error.message:'Could not save. Try again.')}finally{setBusy(false)}
 }
 return <section className="group-editor group-link-panel" aria-label="Group invitation link"><h3><Link2 size={19}/>Invite link</h3><p className="group-poll-help">Anyone with the active link can request to join. A group admin must approve each request. Links expire after 7 days.</p>
 {live&&<><input aria-label="Group invite link" readOnly value={invitationUrl(setting.code)}/><small>Expires {new Date(setting.expiresAt).toLocaleString()}</small><div className="group-row-actions"><button type="button" className="secondary-button" disabled={!ready||busy} onClick={()=>void run(()=>navigator.clipboard.writeText(invitationUrl(setting.code)),'Link copied.')}><Copy size={16}/>Copy link</button><button type="button" className="secondary-button" disabled={!ready||busy} aria-expanded={qrCode===setting.code} onClick={()=>setQrCode(current=>current===setting.code?'':setting.code)}><QrCode size={16}/>{qrCode===setting.code?'Hide QR code':'Show QR code'}</button><button type="button" className="secondary-button" disabled={!ready||busy} onClick={()=>{setQrCode('');void run(()=>setGroupInviteLink(groupId,uid,name,setting.code,false),'Link revoked.')}}><X size={16}/>Revoke link</button></div>{ready&&qrCode===setting.code&&<div className="group-invite-qr" role="region" aria-label="Group invitation QR code"><LocalQRCode value={invitationUrl(setting.code)} alt="Scan this QR code to request to join the group" downloadName="chater-group-invite.gif"/><small>Anyone you share this QR code with can request to join until the link expires or is revoked. Only admins can approve them.</small></div>}</>}
 <button type="button" className="secondary-button" disabled={!ready||busy} onClick={()=>{setQrCode('');void run(()=>setGroupInviteLink(groupId,uid,name,setting.code,true),live?'New link created. Previous link revoked.':'Invite link created.')}}><RefreshCw size={16}/>{live?'Replace link':'Create invite link'}</button>
 <h3>Join requests</h3>{live&&<div className="group-row-actions" aria-label="Join request lists"><button className="secondary-button" type="button" aria-pressed={mode==='current'} onClick={()=>setRequestView('current')}>Current link</button><button className="secondary-button" type="button" aria-pressed={mode==='all'} onClick={()=>setRequestView('all')}>All pending</button></div>}
 {mode==='all'&&<small>Includes old-link requests. These can be declined, but only the active link can be approved.</small>}
 {!requestsReady?<small role="status">Waiting for confirmed requests…</small>:requests.length===0?<small>{mode==='current'?'No requests for the current link':'No pending requests'}</small>:requests.map(request=><article className="group-invite" key={request.uid}><strong>{request.name}</strong>{request.code!==setting.code||!live?<small>This link is no longer active. Ask the applicant to withdraw and use the current link.</small>:null}<div className="group-row-actions"><button type="button" className="secondary-button" disabled={!requestsReady||busy} onClick={()=>void run(()=>resolveGroupJoin(uid,groupId,request.uid,false),'Request declined.')}>Decline</button><button type="button" className="primary-button" disabled={!requestsReady||busy||!live||request.code!==setting.code} onClick={()=>void run(()=>resolveGroupJoin(uid,groupId,request.uid,true),'New member admitted.')}>Approve</button></div></article>)}
 {requestsReady&&queue.full&&<small>Showing up to 20 pending requests. Resolve these to load more.</small>}
 {notice&&<p role="status">{notice}</p>}</section>
}
export function GroupJoinLink({code,uid,onClose,onSignIn,onOpen}:{code:string;uid:string|null;onClose:()=>void;onSignIn:()=>void;onOpen:()=>void}){
 const [link,setLink]=useState<GroupLink|null>(null),[status,setStatus]=useState(''),[requestCode,setRequestCode]=useState(''),[requestReady,setRequestReady]=useState(false),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
 const [respondedAt,setRespondedAt]=useState(0),[now,setNow]=useState(Date.now)
 const waitRequired=(status==='withdrawn'&&requestCode===code)||status==='declined'
 const retryAt=waitRequired?(respondedAt?respondedAt+(status==='withdrawn'?120000:86400000):Infinity):0
 const coolingDown=retryAt>now
 // One local timer for the server-confirmed response time. No reads/polling.
 useEffect(()=>{
  if(!requestReady||!Number.isFinite(retryAt)||retryAt<=now)return
  const timer=window.setTimeout(()=>setNow(Date.now()),Math.max(0,retryAt-Date.now()+50))
  return()=>clearTimeout(timer)
 },[requestReady,retryAt,now])
 useEffect(()=>{
  let active=true;setLink(null);setStatus('');setRequestCode('');setRespondedAt(0);setRequestReady(false);setNotice('')
  if(uid)void loadGroupLink(code).then(value=>{if(active)setLink(value)}).catch(()=>{if(active)setNotice('This invite link is invalid, expired or revoked.')})
  return()=>{active=false}
 },[code,uid])
 useEffect(()=>{
  if(!link||!uid||!firestoreDb)return
  return onSnapshot(doc(firestoreDb,'groups',link.groupId,'joinRequests',uid),{includeMetadataChanges:true},snap=>{
   if(!snap.metadata?.fromCache&&!snap.metadata?.hasPendingWrites){const d=snap.data();setStatus(String(d?.status||''));setRequestCode(String(d?.code||''));setRespondedAt(timestampToMillis(d?.respondedAt));setNow(Date.now());setRequestReady(true)}else setRequestReady(false)
  },()=>{setRequestReady(false);setNotice('Could not check your request. Reopen the invitation to retry.')})
 },[link,uid])
 const action=async(withdraw=false)=>{
  if(!link||!uid||busy||!requestReady||(!withdraw&&coolingDown))return;setBusy(true);setNotice('')
  try{if(withdraw)await withdrawGroupJoin(uid,link.groupId);else await requestGroupJoin(uid,link,code);setNotice(withdraw?(requestCode&&requestCode!==code?'Previous request withdrawn. You can now request with this link.':'Request withdrawn. You can request again after two minutes.'):'Request sent. An admin will need to approve it.')}
  catch{setNotice('Could not save your request. The link may be expired or revoked, you may already be a member, or you may need to wait before requesting again.')}
  finally{setBusy(false)}
 }
 const modalRef=useModalKeyboardFocus(true,'[aria-label="Close group invitation"]',onClose)
 const oldRequest=status==='pending'&&!!requestCode&&requestCode!==code
 return <div className="dialog-backdrop"><section ref={modalRef} tabIndex={-1} className="dialog-card" role="dialog" aria-modal="true" aria-label="Group invitation"><div className="dialog-head"><h2>Group invitation</h2><button type="button" className="icon-button" aria-label="Close group invitation" onClick={onClose}><X size={20}/></button></div>
 {!uid?<><p>Sign in to review this invitation.</p><button className="primary-button" type="button" onClick={onSignIn}>Sign in to Chater</button></>:link?<><h3>{link.groupName}</h3><p>Request to join this group. If an admin approves you, you can see group chat history.</p>{status==='pending'?<><p role="status">{oldRequest?'Your request was made using an older link and cannot be approved. Withdraw it, then separately request to join with this link.':'Your request is waiting for admin approval.'}</p><button type="button" className="secondary-button" disabled={busy||!requestReady} onClick={()=>void action(true)}>{oldRequest?'Withdraw old request':'Withdraw request'}</button></>:status==='approved'?<button type="button" className="primary-button" onClick={onOpen}>Open Groups</button>:<>{status==='declined'&&<p>Your request was declined.</p>}{coolingDown&&<p role="status">{Number.isFinite(retryAt)?'Request again after '+new Date(retryAt).toLocaleString()+'.':'Reopen the invitation to check when you can request again.'}</p>}<button type="button" className="primary-button" disabled={busy||!requestReady||coolingDown} onClick={()=>void action()}>{status==='withdrawn'&&requestCode&&requestCode!==code?'Request with this link':'Request to join'}</button></>}</>:!notice?<p>Checking invitation…</p>:null}
 {notice&&<p role="status">{notice}</p>}</section></div>
}
