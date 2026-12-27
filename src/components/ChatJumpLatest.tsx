import {ChevronsDown} from 'lucide-react'
export default function ChatJumpLatest({away,newMessageCount,onClick}:{away:boolean;newMessageCount:number;onClick:()=>void}){
 if(!away)return null
 const count=newMessageCount>99?'99+':String(newMessageCount)
 return <div className="chat-jump-anchor"><button className="chat-jump-latest" type="button" aria-label="Scroll to bottom" aria-description={newMessageCount>0?newMessageCount+' new '+(newMessageCount===1?'message':'messages')+' below':undefined} title="Scroll to bottom" onClick={onClick}>
  <ChevronsDown size={24} aria-hidden="true"/>
  {newMessageCount>0&&<span className="chat-jump-count" aria-hidden="true">{count}</span>}
 </button></div>
}
