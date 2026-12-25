import {useEffect,useState} from 'react'
import {fetchGroupAvatar,isGroupAvatarKey} from './groupAvatar'
/** Owns a single private, temporary object URL for the mounted view only. */
export function useGroupAvatar(uid:string,groupId:string,avatarKey?:string,enabled=true){
 const identity=uid+':'+groupId+':'+avatarKey
 const [image,setImage]=useState<{identity:string;url:string}|null>(null)
 useEffect(()=>{
  setImage(null)
  if(!enabled||!isGroupAvatarKey(avatarKey))return
  const controller=new AbortController()
  let url=''
  void fetchGroupAvatar(uid,groupId,avatarKey,controller.signal).then(blob=>{
   if(controller.signal.aborted)return
   url=URL.createObjectURL(blob);setImage({identity:uid+':'+groupId+':'+avatarKey,url})
  }).catch(()=>undefined)
  return()=>{controller.abort();if(url)URL.revokeObjectURL(url)}
 },[uid,groupId,avatarKey,enabled])
 return enabled&&image?.identity===identity?image.url:''
}
