import {useInterfaceLanguage} from '../lib/interfaceLanguage'
import {useState,useSyncExternalStore} from 'react'
import {Download,Wifi,WifiOff} from 'lucide-react'
import {ChatArchiveReader} from './ChatArchiveDialogs'
import {MediaArchiveReader} from './MediaArchivePanel'
import ServiceDiagnostics from './ServiceDiagnostics'
import MyReports from './MyReports'
import AccountStorageUsage from './AccountStorageUsage'
import DeviceStorageCheck from './DeviceStorageCheck'
import MediaReferenceAudit from './MediaReferenceAudit'
import type {Firestore} from 'firebase/firestore'
import {useOnlineStatus} from '../lib/networkStatus'
import {getInstallState,installInstructions,requestInstall,subscribeInstallState} from '../lib/pwaInstall'
export function OfflineNotice(){
 const {language,t}=useInterfaceLanguage()
 const online=useOnlineStatus()
 if(online)return null
 return <div className="chater-offline-notice" role="status"><WifiOff size={16} aria-hidden="true"/><span lang={language}>{t("You're offline. New messages and calls need a connection.")}</span></div>
}
export default function ChaterHelp({onNotifications,onBack,db=null,uid=''}:{onNotifications:()=>void;onBack:()=>void;db?:Firestore|null;uid?:string}){
 const install=useSyncExternalStore(subscribeInstallState,getInstallState,getInstallState)
 const online=useOnlineStatus()
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState('')
 const startInstall=async()=>{
  if(busy)return
  setBusy(true);setNotice('')
  const outcome=await requestInstall()
  setNotice(outcome==='accepted'?'Installation requested. Once installed, open Chater from your app list or Home Screen.':outcome==='dismissed'?'You can try again from your browser menu.':'Automatic installation is unavailable in this browser.')
  setBusy(false)
 }
 return <section className="chater-help" aria-label="Chater help">
  <section className="theme-settings" aria-labelledby="chater-help-install">
   <div className="accent-settings-heading"><h3 id="chater-help-install">Install Chater</h3><Download size={18} aria-hidden="true"/></div>
   {install==='installed'?<p className="accent-help" role="status">Chater is installed for this session.</p>:<>
    <p className="accent-help">Use Chater from your Home Screen or app list. Installing does not change your account.</p>
    {install==='available'&&<button type="button" className="primary-button" disabled={busy} onClick={()=>void startInstall()}>{busy?'Opening installer…':'Install app'}</button>}
    {install==='manual'&&<p className="accent-help">{installInstructions()}</p>}
   </>}
   {notice&&<p className="accent-help" role="status">{notice}</p>}
  </section>
  <section className="theme-settings" aria-labelledby="chater-help-connection">
   <div className="accent-settings-heading"><h3 id="chater-help-connection">Connection</h3>{online?<Wifi size={18} aria-hidden="true"/>:<WifiOff size={18} aria-hidden="true"/>}</div>
   <p className="accent-help" role="status">{online?'Your device reports a network connection. This does not guarantee the messaging server is reachable.':'Your device reports that it is offline.'}</p>
   <p className="accent-help">If sending, syncing, or calling stalls, check your connection and try again. The installed app can reopen its cached interface offline; live messages, media and calls still need internet.</p>
   <ServiceDiagnostics key={uid} db={db} uid={uid} online={online}/>
  </section>
  <DeviceStorageCheck key={uid+":device"}/>
  {uid&&<AccountStorageUsage key={uid} uid={uid} online={online}/>}
  {db&&uid&&<MediaReferenceAudit key={uid} db={db} uid={uid} online={online}/>}
  <ChatArchiveReader key={uid}/>
  <MediaArchiveReader key={uid+":media"}/>
  {db&&uid&&<><MyReports db={db} uid={uid}/><MyReports db={db} uid={uid} moments/></>}
  <section className="theme-settings" aria-labelledby="chater-help-alerts">
   <div className="accent-settings-heading"><h3 id="chater-help-alerts">Notifications and calls</h3></div>
   <p className="accent-help">Enable message and call notifications separately on each receiving device. On iPhone, open the installed Home Screen app first. Phone settings and network conditions can affect alerts.</p>
   <button type="button" className="secondary-button" onClick={onNotifications}>Notification settings</button>
  </section>
  <button type="button" className="secondary-button" onClick={onBack}>Back to settings</button>
 </section>
}
