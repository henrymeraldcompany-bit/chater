import {Component,Suspense,type ReactNode} from 'react'
import {ArrowLeft,LoaderCircle} from 'lucide-react'

type Props={label:string;children:ReactNode;onClose?:()=>void}
function SectionState({label,onClose,failed=false}:{label:string;onClose?:()=>void;failed?:boolean}){
 return <section className={onClose?'deferred-section deferred-section-overlay':'deferred-section'}
   role={onClose?'dialog':'region'} aria-modal={onClose?true:undefined} aria-label={failed?label+' unavailable':'Loading '+label}>
  {onClose&&<button type="button" className="icon-button deferred-section-back" aria-label="Back to chats" onClick={onClose}><ArrowLeft size={21}/></button>}
  <div className="deferred-section-status" role="status">
   {!failed&&<LoaderCircle size={24} className="deferred-section-spinner" aria-hidden="true"/>}
   <strong>{failed?label+' could not load':'Loading '+label.toLowerCase()+'…'}</strong>
   {failed&&<><p>Check your connection. You can refresh Chater when you are ready; there is no need to sign out.</p><button type="button" className="secondary-button" onClick={()=>window.location.reload()}>Refresh Chater</button></>}
  </div>
 </section>
}
class SectionBoundary extends Component<Props,{failed:boolean}>{
 state={failed:false}
 static getDerivedStateFromError(){return {failed:true}}
 render(){
  if(this.state.failed)return <SectionState label={this.props.label} onClose={this.props.onClose} failed/>
  return this.props.children
 }
}
export default function DeferredSection({label,onClose,children}:Props){
 // An asynchronous route or failed chunk must not suspend the account shell,
 // inbox, navigation, or the sibling incoming-call listener.
 return <SectionBoundary label={label} onClose={onClose}><Suspense fallback={<SectionState label={label} onClose={onClose}/>}>{children}</Suspense></SectionBoundary>
}
