import {Bell,X} from 'lucide-react'
export default function MomentAlertToast({onDismiss,onOpen}:{onDismiss:()=>void;onOpen?:()=>void}){
 return <aside className="group-alert-toast" role="status" aria-live="polite"><Bell size={21}/><div><strong>New Chater Moment</strong><small>Open Moments to see new posts.</small></div>{onOpen&&<button type="button" className="secondary-button" onClick={onOpen}>Open Moments</button>}<button type="button" className="icon-button" aria-label="Dismiss Moment alert" onClick={onDismiss}><X size={18}/></button></aside>
}
