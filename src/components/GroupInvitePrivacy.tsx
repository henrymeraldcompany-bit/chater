import {useEffect,useRef,useState} from 'react'
import type {Firestore} from 'firebase/firestore'
import {GROUP_INVITE_MODES,readGroupInvitePrivacy,saveGroupInvitePrivacy,type GroupInviteMode,type GroupInvitePrivacyState} from '../lib/groupInvitePrivacy'
import {useInterfaceLanguage} from '../lib/interfaceLanguage'
const labels={everyone:'Everyone',contacts:'People with an established chat',nobody:'Nobody'} as const
export default function GroupInvitePrivacy({db,uid,online}:{db:Firestore;uid:string;online:boolean}){
 const {language,t}=useInterfaceLanguage()
 const [confirmed,setConfirmed]=useState<{uid:string;record:GroupInvitePrivacyState}|null>(null)
 const [draft,setDraft]=useState<GroupInviteMode>('everyone')
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState<''|'Invitation privacy saved.'|'Invitation privacy could not be confirmed. Check again.'|'Invitation privacy could not be confirmed. Check again before saving.'>(''),[failed,setFailed]=useState(false)
 const current=useRef({uid,online});current.current={uid,online}
 const generation=useRef(0),working=useRef(false)
 const load=async()=>{
  if(working.current||!current.current.online)return
  const n=++generation.current;working.current=true;setBusy(true);setConfirmed(null);setNotice('');setFailed(false)
  try{
   const record=await readGroupInvitePrivacy(db,uid)
   if(n!==generation.current||current.current.uid!==uid||!current.current.online)return
   setConfirmed({uid,record});setDraft(record.mode)
  }catch{if(n===generation.current){setNotice('Invitation privacy could not be confirmed. Check again.');setFailed(true)}}
  finally{if(n===generation.current){working.current=false;setBusy(false)}}
 }
 useEffect(()=>{
  generation.current++;working.current=false;setBusy(false);setConfirmed(null);setNotice('');setFailed(false)
  if(online)void load()
  // Intentionally invalidate the latest operation, not the initial epoch.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return()=>{generation.current++;working.current=false}
 // Loading is tied to account and connection, not local draft changes.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[db,uid,online])
 const ready=confirmed?.uid===uid&&online&&!busy
 const save=async()=>{
  if(!ready||!confirmed||draft===confirmed.record.mode||working.current)return
  const n=++generation.current;working.current=true;setBusy(true);setNotice('');setFailed(false)
  const active=()=>n===generation.current&&current.current.uid===uid&&current.current.online
  try{
   const record=await saveGroupInvitePrivacy(db,uid,confirmed.record,draft,active)
   if(active()){setConfirmed({uid,record});setDraft(record.mode);setNotice('Invitation privacy saved.')}
  }catch{if(active()){setConfirmed(null);setNotice('Invitation privacy could not be confirmed. Check again before saving.');setFailed(true)}}
  finally{if(n===generation.current){working.current=false;setBusy(false)}}
 }
 return <section className="signin-activity" lang={language} aria-label={t('Group invitation privacy')}>
  <h4>{t('Group invitation privacy')}</h4>
  <p className="accent-help">{t('Choose who can send you new direct group invitations. Joining through a link or responding to an existing invitation is unchanged.')}</p>
  {!online?<p role="status" className="accent-help">{t('Reconnect to check invitation privacy.')}</p>:null}
  {confirmed?.uid===uid&&online?<div className="registration-form">
   <label htmlFor="group-invite-privacy-mode">{t('Who can invite me to groups?')}
    <select id="group-invite-privacy-mode" disabled={!ready} value={draft} onChange={e=>setDraft(e.target.value as GroupInviteMode)}>
     {GROUP_INVITE_MODES.map(mode=><option key={mode} value={mode}>{t(labels[mode])}</option>)}
    </select>
   </label>
   <p className="accent-help">{t('Current setting')}: {t(labels[confirmed.record.mode])}</p>
   <button type="button" className="secondary-button" disabled={!ready||draft===confirmed.record.mode} onClick={()=>void save()}>{t('Save invitation privacy')}</button>
  </div>:online&&busy?<p role="status" className="accent-help">{t('Checking invitation privacy…')}</p>:null}
  {notice&&<p role={failed?'alert':'status'} className="accent-help">{t(notice)}</p>}
  {online&&!busy&&<button type="button" className="text-button" onClick={()=>void load()}>{t('Check invitation privacy again')}</button>}
 </section>
}
