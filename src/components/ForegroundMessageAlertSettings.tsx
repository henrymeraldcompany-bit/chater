import {useState} from 'react'
import {useInterfaceLanguage,type InterfaceLabel} from '../lib/interfaceLanguage'
import {setForegroundMessageMode,useForegroundMessageMode,type ForegroundMessageMode} from '../lib/foregroundMessageAlerts'

const choices:readonly [ForegroundMessageMode,InterfaceLabel][]=[
 ['named','Show sender and group names'],['private','Hide sender and group names'],['off','Hide in-app message banners']
]
export default function ForegroundMessageAlertSettings({uid}:{uid:string}){
 const {language,t}=useInterfaceLanguage(),mode=useForegroundMessageMode(uid)
 const [failure,setFailure]=useState<{uid:string;attempt:ForegroundMessageMode}|null>(null)
 const change=(value:ForegroundMessageMode)=>{
  setFailure(setForegroundMessageMode(uid,value)?null:{uid,attempt:value})
 }
 return <section className="call-missed-setting" lang={language} aria-labelledby="foreground-alert-heading">
  <strong id="foreground-alert-heading">{t('In-app message alerts')}</strong>
  <p className="accent-help">{t('Choose what message banners show while using Chater. This applies only to this account on this browser or device. Message text is never in the banner.')}</p>
  <div role="group" aria-label={t('In-app message alert style')} className="foreground-alert-options">
   {choices.map(([value,label])=><button key={value} type="button" className="secondary-button" aria-pressed={mode===value} onClick={()=>change(value)}>{t(label)}</button>)}
  </div>
  {mode==='unavailable'?<p className="accent-help" role="status">{t('The saved alert preference could not be read. Names are hidden until a choice is confirmed.')}</p>:<div className="foreground-alert-preview" aria-label={t('Example message banner')}>
   {mode==='off'?<span>{t('No in-app message banner')}</span>:<><strong>{t('New message')}</strong><small>{mode==='named'?t('Example contact'):t('Open Chater to read your message.')}</small></>}
  </div>}
  <p className="accent-help">{t('Background message notifications, quiet hours, calls, Moments, unread counts and chat contents are unchanged. Existing mute and block settings still apply.')}</p>
  {failure?.uid===uid&&mode!==failure.attempt&&<p role="status" className="accent-help">{t('Could not save this alert style. Your confirmed choice is shown above.')}</p>}
 </section>
}
