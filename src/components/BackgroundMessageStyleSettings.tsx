import {useEffect,useRef,useState} from 'react'
import {backgroundStyleEvent,backgroundStyleSignal,readBackgroundStyle,saveBackgroundStyle,type BackgroundMessageStyle} from '../lib/backgroundMessageStyle'
import {useInterfaceLanguage} from '../lib/interfaceLanguage'

export default function BackgroundMessageStyleSettings({uid}:{uid:string}){
 const {language,t}=useInterfaceLanguage()
 const [confirmed,setConfirmed]=useState<BackgroundMessageStyle|null>(null)
 const [draft,setDraft]=useState<BackgroundMessageStyle|null>(null)
 const [failed,setFailed]=useState(false),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
 const [retry,setRetry]=useState(0)
 const sequence=useRef(0),active=useRef(false),saving=useRef(false)
 useEffect(()=>{
  active.current=true
  const refresh=()=>{
   if(saving.current)return
   setNotice('')
   const revision=++sequence.current
   void readBackgroundStyle(uid).then(value=>{
    if(!active.current||revision!==sequence.current)return
    setConfirmed(value);setDraft(value);setFailed(false)
   }).catch(()=>{
    if(!active.current||revision!==sequence.current)return
    setConfirmed(null);setDraft(null);setFailed(true)
   })
  }
  const external=(e:StorageEvent)=>{if(e.key===backgroundStyleSignal||e.key===null)refresh()}
  const visible=()=>{if(document.visibilityState==='visible')refresh()}
  refresh();window.addEventListener(backgroundStyleEvent,refresh);window.addEventListener('storage',external);window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',visible)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- Invalidate the latest asynchronous read, not a DOM ref.
  return()=>{active.current=false;sequence.current++;window.removeEventListener(backgroundStyleEvent,refresh);window.removeEventListener('storage',external);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',visible)}
 },[uid,retry])
 const change=async(value:BackgroundMessageStyle|null=draft)=>{
  if(!value||saving.current)return
  saving.current=true;setBusy(true);setNotice('')
  const revision=++sequence.current
  try{
   const saved=await saveBackgroundStyle(uid,value)
   if(active.current&&revision===sequence.current){setConfirmed(saved);setDraft(saved);setFailed(false);setNotice('Background alert style saved.')}
  }catch{
   if(active.current&&revision===sequence.current){setConfirmed(null);setDraft(null);setFailed(true);setNotice('Could not confirm the saved background alert style.')}
  }finally{saving.current=false;if(active.current&&revision===sequence.current)setBusy(false)}
 }
 const changed=!!draft&&!!confirmed&&(draft.mentionDetail!==confirmed.mentionDetail||draft.silent!==confirmed.silent)
 return <section className="call-missed-setting background-alert-style" lang={language} aria-labelledby="background-alert-style-heading">
  <strong id="background-alert-style-heading">{t('Background alert style')}</strong>
  <p className="accent-help">{t('Choose how message notifications appear when Chater is not open. Names and message text are never included.')}</p>
  {draft?<><label><input type="checkbox" checked={!draft.mentionDetail} disabled={busy} onChange={e=>setDraft({...draft,mentionDetail:!e.target.checked})}/><span>{t('Hide group mention details')}</span></label>
    <label><input type="checkbox" checked={draft.silent} disabled={busy} onChange={e=>setDraft({...draft,silent:e.target.checked})}/><span>{t('Always request silent message notifications')}</span></label>
    <div className="foreground-alert-preview" aria-label={t('Example background mention notification')}><strong lang="en">{draft.mentionDetail?'Chater group mention':'New Chater message'}</strong><small lang="en">{draft.mentionDetail?'You were mentioned in a group. Open Chater to read your message.':'Open Chater to read your message.'}</small></div>
    <button className="secondary-button" type="button" disabled={!changed||busy} onClick={()=>void change()}>{t('Save background alert style')}</button></>:<><p role="status" className="accent-help">{t(failed?'Background alert style could not be confirmed.':'Checking background alert style…')}</p>{failed&&<><button type="button" className="secondary-button" disabled={busy} onClick={()=>{setFailed(false);setNotice('');setRetry(n=>n+1)}}>{t('Retry')}</button><button type="button" className="secondary-button" disabled={busy} onClick={()=>void change({mentionDetail:false,silent:true})}>{t('Save generic, silent alerts')}</button></>}</>}
  <p className="accent-help">{t('Only this account and browser. Calls, in-app banners, mute settings and unread counts are unchanged. Quiet hours can still request silence. Your device controls notification sound; update Chater to apply the latest background behavior.')}</p>
  {notice&&<p role="status" className="accent-help">{t(notice as 'Background alert style saved.'|'Could not confirm the saved background alert style.')}</p>}
 </section>
}
