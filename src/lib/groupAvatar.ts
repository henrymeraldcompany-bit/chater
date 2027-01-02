import {getAuth} from 'firebase/auth'
import {firebaseApp,firestoreDb} from './firebase'
import {commitGroupAvatarReference,isGroupAvatarKey} from './groupAvatarHistory'
export {isGroupAvatarKey} from './groupAvatarHistory'
import {CHATER_MEDIA_BASE_URL} from './media'
import {prepareWallpaper} from './wallpaperUpload'
const safeGroup=/^[A-Za-z0-9_-]{1,128}$/
async function authHeader(uid:string){
 const user=firebaseApp?getAuth(firebaseApp).currentUser:null
 if(!user||user.uid!==uid||!user.emailVerified)throw Error('Sign in to access group photos.')
 return {Authorization:'Bearer '+await user.getIdToken()}
}
function endpoint(groupId:string,key?:string){
 if(!safeGroup.test(groupId)||(key!==undefined&&!isGroupAvatarKey(key)))throw Error('Invalid group photo.')
 return CHATER_MEDIA_BASE_URL+'/group-avatar/'+groupId+(key?'/'+key:'')
}
async function removeUnreferenced(uid:string,groupId:string,key:string){
 if(!isGroupAvatarKey(key))return
 try{await fetch(endpoint(groupId,key),{method:'DELETE',headers:await authHeader(uid),cache:'no-store'})}catch{/* Old photos are inaccessible once the group pointer changes. */}
}
export async function fetchGroupAvatar(uid:string,groupId:string,key:string,signal?:AbortSignal):Promise<Blob>{
 const response=await fetch(endpoint(groupId,key),{headers:await authHeader(uid),cache:'no-store',signal})
 if(!response.ok)throw Error('Group photo unavailable.')
 const blob=await response.blob()
 if(!/^image\/(jpeg|png|webp)$/.test(blob.type)||!blob.size||blob.size>400*1024)throw Error('Invalid group photo.')
 return blob
}
export async function changeGroupAvatar(uid:string,groupId:string,file:File|null,expectedKey:string,signal?:AbortSignal):Promise<void>{
 const db=firestoreDb;if(!db)throw Error('Database unavailable.')
 let uploaded=''
 if(file){
  const prepared=await prepareWallpaper(file)
  if(signal?.aborted)throw new DOMException('Cancelled','AbortError')
  const response=await fetch(endpoint(groupId),{method:'POST',body:prepared.file,headers:{...await authHeader(uid),'Content-Type':prepared.file.type},cache:'no-store',signal})
  const result=await response.json().catch(()=>({}))
  if(!response.ok||!result.success||!isGroupAvatarKey(result.avatarKey))throw Error(result.error||'Group photo upload failed.')
  uploaded=result.avatarKey
 }
 try{
  if(signal?.aborted)throw new DOMException('Cancelled','AbortError')
  await commitGroupAvatarReference(db,uid,groupId,expectedKey,uploaded,signal)
 }catch(error){if(uploaded)await removeUnreferenced(uid,groupId,uploaded);throw error}
 if(expectedKey)await removeUnreferenced(uid,groupId,expectedKey)
}
