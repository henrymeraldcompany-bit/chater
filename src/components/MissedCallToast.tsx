import {PhoneOff,X} from 'lucide-react'
import type {MissedCallAlert} from '../lib/missedCallAlerts'
export default function MissedCallToast({alert,onOpen,onDismiss}:{alert:MissedCallAlert;onOpen?:()=>void;onDismiss:()=>void}){
 return <aside className="group-alert-toast" role="status" aria-live="polite"><PhoneOff size={21}/><div><strong>Missed Chater {alert.kind} call</strong><small>See your recent calls.</small></div>{onOpen&&<button type="button" className="secondary-button" onClick={onOpen}>View calls</button>}<button type="button" className="icon-button" aria-label="Dismiss missed-call alert" onClick={onDismiss}><X size={18}/></button></aside>
}
