import {useEffect,useRef,useState,type Ref} from 'react'
import {Users} from 'lucide-react'
import {isGroupAvatarKey} from '../lib/groupAvatar'
import {useGroupAvatar} from '../lib/useGroupAvatar'

export function GroupAvatarDisplay({url,size=22,elementRef}:{url?:string;size?:number;elementRef?:Ref<HTMLSpanElement>}){
 return <span ref={elementRef} className="profile-avatar group-avatar" aria-label="Group profile picture">{url?<img src={url} alt=""/>:<Users size={size}/>}</span>
}
/** Rows do not request private R2 media until near the viewport. A mounted
 * row retains its temporary URL; replacement/account switch requires a new
 * current membership check, and unmount aborts and releases the old URL. */
export default function GroupAvatar({uid,groupId,avatarKey,size=22}:{uid:string;groupId:string;avatarKey?:string;size?:number}){
 const node=useRef<HTMLSpanElement|null>(null)
 const identity=uid+':'+groupId+':'+avatarKey
 const [seen,setSeen]=useState('')
 useEffect(()=>{
  if(!isGroupAvatarKey(avatarKey)||!node.current)return
  if(typeof IntersectionObserver==='undefined'){setSeen(identity);return}
  let active=true
  const observer=new IntersectionObserver(entries=>{
   if(active&&entries.some(entry=>entry.isIntersecting)){
    setSeen(identity);observer.disconnect()
   }
  },{rootMargin:'160px 0px',threshold:0})
  observer.observe(node.current)
  return()=>{active=false;observer.disconnect()}
 },[identity,avatarKey])
 const url=useGroupAvatar(uid,groupId,avatarKey,seen===identity)
 return <GroupAvatarDisplay url={url} size={size} elementRef={node}/>
}
