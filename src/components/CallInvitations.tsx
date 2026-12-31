import {useEffect,useRef,useState} from 'react'
import {firestoreDb} from '../lib/firebase'
import {CALL_LINK_MS,callInvitationUrl,loadOwnCallInvitation,loadReceivedCallInvitation,replaceCallInvitation,type CallInvitation} from '../lib/callInvitations'
import type {ChatUser} from '../lib/chat'
import type {CallKind} from '../lib/calls'
import ChaterCallPicker from './ChaterCallPicker'
import {useModalKeyboardFocus} from '../lib/modalKeyboardFocus'

export function CallInvitations({uid,blocked}:{uid:string;blocked:string[]}){
 const [link,setLink]=useState<CallInvitation|null>(null),[ready,setReady]=useState(false),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
 const active=useRef(true),request=useRef(0),owner=useRef(uid);owner.current=uid
 const current=(n:number)=>active.current&&request.current===n&&owner.current===uid
 useEffect(()=>{active.current=true;return()=>{active.current=false;request.current++}},[])
 const refresh=async()=>{
  if(!firestoreDb||busy)return
  const n=++request.current;setBusy(true);setReady(false);setLink(null);setNotice('')
  try{const value=await loadOwnCallInvitation(firestoreDb,uid);if(current(n)){setLink(value);setReady(true)}}
  catch{if(current(n))setNotice('Could not confirm your call link. Try again.')}
  finally{if(current(n))setBusy(false)}
 }
 const change=async(target:ChatUser|null,kind:CallKind='voice')=>{
  if(!firestoreDb||busy||!ready||target&&blocked.includes(target.uid))return
  const n=++request.current;setBusy(true);setNotice('')
  try{
   await replaceCallInvitation(firestoreDb,uid,link?.code||'',target,kind)
   const next=await loadOwnCallInvitation(firestoreDb,uid)
   if(current(n)){setLink(next);setReady(true);setNotice(target?'Call link created. Any previous link is now revoked.':'Call link revoked.')}
  }catch{if(current(n)){setReady(false);setLink(null);setNotice('Could not confirm the change. Check the current link again before retrying.')}}
  finally{if(current(n))setBusy(false)}
 }
 const copy=async()=>{
  if(!link||!ready||busy)return
  try{await navigator.clipboard.writeText(callInvitationUrl(link.code));setNotice('Link copied. Share it only with the selected contact.')}
  catch{setNotice('Could not copy automatically. Select and copy the link below.')}
 }
 const expired=!!link&&Date.now()-link.createdAt>=CALL_LINK_MS
 return <section className="theme-settings" lang="en" aria-label="Private call invitations">
  <h3>Private call links</h3>
  <p className="accent-help">Choose one existing contact and voice or video. Only that account can use the link for one hour. Creating another or revoking it prevents new calls using the old link, not calls already started.</p>
  <button type="button" className="secondary-button" disabled={busy} onClick={()=>void refresh()}>{busy?'Checking…':ready?'Refresh current link':'Check current link'}</button>
  {ready&&link&&<div className="registration-form"><strong>{link.kind==='voice'?'Voice':'Video'} call for {link.recipientName||'selected contact'} · {expired?'Expired':'Expires '+new Date(link.createdAt+CALL_LINK_MS).toLocaleString()}</strong>
   {!expired&&!blocked.includes(link.recipientUid)&&<><input aria-label="Private call invitation URL" readOnly value={callInvitationUrl(link.code)}/><button type="button" className="primary-button" disabled={busy} onClick={()=>void copy()}>Copy call link</button></>}
   <button type="button" className="secondary-button" disabled={busy} onClick={()=>void change(null)}>Revoke link</button>
  </div>}
  {ready&&!link&&<p className="accent-help">No active call link.</p>}
  {ready&&!busy&&<ChaterCallPicker uid={uid} blocked={blocked} mode="invite" onCall={(target,kind)=>void change(target,kind)}/>}
  {notice&&<p role="status">{notice}</p>}
 </section>
}
export function ReceivedCallInvitation({uid,code,blocked,onClose,onSignIn,onCall}:{uid:string|null;code:string;blocked:string[];onClose:()=>void;onSignIn:()=>void;onCall:(target:ChatUser,kind:CallKind,code:string)=>void}){
 const [candidate,setCandidate]=useState<Awaited<ReturnType<typeof loadReceivedCallInvitation>>|null>(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
 const active=useRef(true)
 const modalRef=useModalKeyboardFocus(true,'[aria-label="Close call invitation"]',onClose)
 useEffect(()=>{active.current=true;return()=>{active.current=false}},[])
 const check=async()=>{
  if(!uid||!firestoreDb||busy)return
  setBusy(true);setCandidate(null);setNotice('')
  try{const next=await loadReceivedCallInvitation(firestoreDb,uid,code);if(active.current){if(blocked.includes(next.target.uid))throw Error('Unavailable');setCandidate(next)}}
  catch{if(active.current)setNotice('This private call link is unavailable, expired, revoked, or intended for another account.')}
  finally{if(active.current)setBusy(false)}
 }
 // The final signaling write independently rechecks the live invitation.
 // Opening a link or checking it never starts a call or opens the microphone.
 return <div className="dialog-backdrop"><section ref={modalRef} tabIndex={-1} className="dialog-card" role="dialog" aria-modal="true" aria-label="Private call invitation">
  <div className="dialog-head"><h2>Private call invitation</h2><button type="button" className="icon-button" aria-label="Close call invitation" onClick={onClose}>×</button></div>
  {!uid?<><p>Sign in with the account this invitation was sent to.</p><button type="button" className="primary-button" onClick={onSignIn}>Sign in</button></>:<>
   {!candidate&&<button type="button" className="secondary-button" disabled={busy} onClick={()=>void check()}>{busy?'Checking…':'Check invitation'}</button>}
   {candidate&&!blocked.includes(candidate.target.uid)&&<><p>Call {candidate.target.displayName} by {candidate.link.kind}. They must answer on Chater.</p><button type="button" className="primary-button" onClick={()=>onCall(candidate.target,candidate.link.kind,code)}>Start {candidate.link.kind} call</button></>}
   {candidate&&blocked.includes(candidate.target.uid)&&<p>Call unavailable.</p>}
  </>}
  {notice&&<p role="alert">{notice}</p>}
 </section></div>
}
