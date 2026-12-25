import {Pin,X} from 'lucide-react'
import type {ChatAttachment} from '../lib/chat'
export default function PinnedMessageBanner({text,attachment,by,onJump,onUnpin,busy=false}:{text:string;attachment?:ChatAttachment;by:string;onJump:()=>void;onUnpin?:()=>void;busy?:boolean}){
 return <section className="shared-pin-banner" aria-label="Pinned message">
  <button type="button" className="shared-pin-jump" onClick={onJump} aria-label="Go to pinned message"><Pin size={19}/><span><strong>Pinned by {by}</strong><small>{text||attachment?.name||'Attachment'}</small></span></button>
  {onUnpin&&<button type="button" className="icon-button" aria-label="Unpin shared message" title="Unpin shared message" disabled={busy} onClick={onUnpin}><X size={18}/></button>}
 </section>
}
