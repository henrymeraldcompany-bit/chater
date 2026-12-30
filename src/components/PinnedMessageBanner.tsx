import {useInterfaceLanguage} from '../lib/interfaceLanguage'
import {Pin,X} from 'lucide-react'
import type {ChatAttachment} from '../lib/chat'
export default function PinnedMessageBanner({text,attachment,by,onJump,onUnpin,busy=false}:{text:string;attachment?:ChatAttachment;by:string;onJump:()=>void;onUnpin?:()=>void;busy?:boolean}){
 const {language,t}=useInterfaceLanguage()
 return <section className="shared-pin-banner" aria-label={t("Pinned message")}>
  <button type="button" className="shared-pin-jump" onClick={onJump} aria-label={t("Go to pinned message")}><Pin size={19}/><span><strong><span lang={language}>{t("Pinned by ")}</span>{by}</strong><small>{text||attachment?.name||t('Attachment')}</small></span></button>
  {onUnpin&&<button type="button" className="icon-button" lang={language} aria-label={t("Unpin shared message")} title={t("Unpin shared message")} disabled={busy} onClick={onUnpin}><X size={18}/></button>}
 </section>
}
