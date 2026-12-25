import {useEffect,useState} from 'react'
import {Users} from 'lucide-react'
import {fetchGroupAvatar,isGroupAvatarKey} from '../lib/groupAvatar'
export default function GroupAvatar({uid,groupId,avatarKey,size=22}:{uid:string;groupId:string;avatarKey?:string;size?:number}){
 const [image,setImage]=useState<{key:string;url:string}|null>(null)
 useEffect(()=>{
  if(!isGroupAvatarKey(avatarKey))return
  const controller=new AbortController()
  let url=''
  void fetchGroupAvatar(uid,groupId,avatarKey,controller.signal).then(blob=>{
   if(controller.signal.aborted)return
   url=URL.createObjectURL(blob);setImage({key:uid+':'+groupId+':'+avatarKey,url})
  }).catch(()=>undefined)
  return()=>{controller.abort();if(url)URL.revokeObjectURL(url)}
 },[uid,groupId,avatarKey])
 return <span className="profile-avatar group-avatar" aria-label="Group profile picture">{image?.key===uid+':'+groupId+':'+avatarKey?<img src={image.url} alt=""/>:<Users size={size}/>}</span>
}
