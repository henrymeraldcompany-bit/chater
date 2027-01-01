import {type InterfaceLanguage,useInterfaceLanguage,normalizeInterfaceLanguage} from '../lib/interfaceLanguage'
export default function InterfaceLanguageSettings({onChange,saveFailed}:{onChange:(value:InterfaceLanguage)=>void;saveFailed:boolean}){
 const {language,t}=useInterfaceLanguage()
 return <section className="theme-settings" aria-labelledby="interface-language-title">
  <div className="accent-settings-heading"><h3 id="interface-language-title" lang={language}>{t('Interface language')}</h3></div>
  <select aria-labelledby="interface-language-title" id="interface-language" className="theme-select" value={language} onChange={e=>onChange(normalizeInterfaceLanguage(e.target.value))}>
   <option value="en" lang="en">English</option><option value="fr" lang="fr">Français</option>
  </select>
  <p className="accent-help" lang={language}>{t('This device only. French covers navigation, inbox, core private and group chats, main settings, core calling and Moments controls, account and security controls. Some advanced panels and notices remain English. Message content is unchanged.')}</p>
  {saveFailed&&<p role="status" className="accent-help" lang={language}>{t('Could not save the language preference on this device.')}</p>}
 </section>
}
