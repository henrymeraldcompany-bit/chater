import {useInterfaceLanguage} from '../lib/interfaceLanguage'
import {resolveChaterMedia} from '../lib/media'
import {useEffect,useRef,useState,type FormEvent} from 'react'
import {Check,ChevronRight,Plus,UserRound,LogOut,X} from 'lucide-react'
import type {AccountSlotStore,SavedAccount} from '../lib/accountSlots'
import {MAX_CHATER_ACCOUNTS} from '../lib/accountSlots'
import type {User} from 'firebase/auth'

export default function AccountSwitcher({user,store,onChange}:{user:User|null;store:AccountSlotStore|null;onChange:(operation:()=>Promise<void>)=>Promise<void>}){
 const {language,t,systemNotice}=useInterfaceLanguage()
 const [accounts,setAccounts]=useState<SavedAccount[]>([])
 const [loaded,setLoaded]=useState(false)
 const [adding,setAdding]=useState(false)
 const [email,setEmail]=useState('')
 const [password,setPassword]=useState('')
 const [busy,setBusy]=useState(false)
 const [notice,setNotice]=useState('')
 const [remove,setRemove]=useState<SavedAccount|null>(null)
 const lock=useRef(false)
 const refresh=async()=>{if(store)setAccounts(await store.list())}
 useEffect(()=>{let active=true;if(!store){setLoaded(true);return}void store.list().then(value=>{if(active)setAccounts(value)}).catch(()=>{if(active)setNotice('Saved accounts could not be loaded.')}).finally(()=>{if(active)setLoaded(true)});return()=>{active=false}},[store])
 const describe=(error:unknown)=>{const code=(error as {code?:string})?.code;return code==='auth/invalid-credential'||code==='auth/wrong-password'||code==='auth/user-not-found'?'Email or password is incorrect.':code==='auth/network-request-failed'?'Check your internet connection and try again.':code==='auth/user-token-expired'||code==='auth/user-disabled'?'This saved session is no longer valid. Remove it and sign in again if available.':error instanceof Error?error.message:'Could not switch accounts.'}
 const execute=async(fn:()=>Promise<void>,switching:boolean)=>{
   if(!store||lock.current)return
   lock.current=true;setBusy(true);setNotice('')
   try{if(switching)await onChange(fn);else{await fn();setRemove(null);await refresh();setNotice('Account removed from this device.')}}
   catch(error){setNotice(describe(error));await refresh().catch(()=>undefined)}
   finally{lock.current=false;setBusy(false);setPassword('')}
 }
 const count=accounts.length+(user?1:0)
 const submit=(event:FormEvent)=>{event.preventDefault();if(!store||!email.trim()||!password||count>=MAX_CHATER_ACCOUNTS)return;void execute(()=>store.add(email,password),true)}
 return <section className="account-switcher" lang={language} aria-label={t("Switch accounts")}>
  <div className="accent-settings-heading"><h3>{t("Switch account")}</h3><span>{count} {language==='fr'?'sur':'of'} {MAX_CHATER_ACCOUNTS}</span></div>
  <p className="accent-help">{t("Keep up to four verified Chater accounts on this device. Each account keeps its own chats and settings.")}</p>
  {user&&<div className="account-switch-row active-account"><span className="profile-avatar">{user.photoURL?<img src={resolveChaterMedia(user.photoURL)} alt=""/>:<UserRound size={20}/>}</span><span className="account-switch-copy"><strong>{user.displayName||t('Current account')}</strong><small>{user.email}</small></span><span className="active-account-tag"><Check size={15}/>{t("Active")}</span></div>}
  {!loaded?<p role="status">{t("Loading saved accounts…")}</p>:accounts.map(account=><div className="account-switch-row" key={account.uid}><button type="button" className="account-switch-select" disabled={busy} aria-label={t('Switch to ')+(account.name||account.email)} onClick={()=>void execute(()=>store!.switch(account.slot),true)}><span className="profile-avatar">{account.photo?<img src={resolveChaterMedia(account.photo)} alt=""/>:<UserRound size={20}/>}</span><span className="account-switch-copy"><strong>{account.name}</strong><small>{account.email}</small></span><ChevronRight size={18}/></button><button type="button" className="icon-button" aria-label={t('Remove ')+account.name+t(' from this device')} disabled={busy} onClick={()=>setRemove(account)}><LogOut size={18}/></button></div>)}
  {loaded&&user&&store&&count<MAX_CHATER_ACCOUNTS&&!adding&&<button className="secondary-button account-add" type="button" disabled={busy} onClick={()=>{setAdding(true);setNotice('')}}><Plus size={18}/>{t("Add account")}</button>}
  {count>=MAX_CHATER_ACCOUNTS&&<p className="accent-help">{t("Account limit reached. Remove an account to add another.")}</p>}
  {adding&&<form className="registration-form account-add-form" onSubmit={submit}><div className="accent-settings-heading"><h3>{t("Sign in to another account")}</h3><button type="button" className="icon-button" disabled={busy} aria-label={t("Cancel add account")} onClick={()=>{setAdding(false);setPassword('');setEmail('')}}><X size={18}/></button></div><label>{t("Email address")}<input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} disabled={busy}/></label><label>{t("Password")}<input type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)} disabled={busy}/></label><button className="primary-button" type="submit" disabled={busy||!email.trim()||!password}>{t(busy?'Signing in…':'Add and switch')}</button></form>}
  {remove&&<div className="group-editor" role="group" aria-label={t("Confirm remove saved account")}><strong>{t('Remove ')}{remove.name}{t(' from this device?')}</strong><p>{t("This signs out the saved session only. The account and messages will not be deleted.")}</p><div className="dialog-actions"><button className="secondary-button" type="button" disabled={busy} onClick={()=>setRemove(null)}>{t("Cancel")}</button><button className="primary-button" type="button" disabled={busy} onClick={()=>void execute(()=>store!.remove(remove.slot),false)}>{t("Remove account")}</button></div></div>}
  {notice&&<p role="status" className="dialog-notice">{systemNotice(notice)}</p>}
 </section>
}
