import {Bell,X} from 'lucide-react'
import {useInterfaceLanguage} from '../lib/interfaceLanguage'
import type {ForegroundMessagePreference} from '../lib/foregroundMessageAlerts'

export default function MessageAlertToast({scope,name,mode,onOpen,onDismiss}:{scope:'direct'|'group';name:string;mode:ForegroundMessagePreference;onOpen?:()=>void;onDismiss:()=>void}){
 const {language,t}=useInterfaceLanguage()
 if(mode==='off')return null
 const group=scope==='group'
 return <aside className="group-alert-toast" role="status" aria-live="polite" lang={language}>
  <Bell size={21}/><div><strong>{t(group?'New group message':'New message')}</strong><small>{mode==='named'?name:t('Open Chater to read your message.')}</small></div>
  {onOpen&&<button type="button" className="secondary-button" onClick={onOpen}>{t(group?'Open group':'Open chat')}</button>}
  <button type="button" className="icon-button" aria-label={t(group?'Dismiss group alert':'Dismiss message alert')} onClick={onDismiss}><X size={18}/></button>
 </aside>
}
