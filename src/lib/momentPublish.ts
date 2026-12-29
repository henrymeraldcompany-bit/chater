import {doc,getDocFromServer,serverTimestamp,setDoc,type Firestore} from 'firebase/firestore'
import {uploadChaterMedia,privateMomentParts} from './media'
import {canMakeSmallerPhoto,makeSmallerPhoto,isEditedMomentPhoto} from './photoCompression'
import {assertNotCancelled} from './attachmentQueue'

export const MOMENT_LIMIT=50*1024*1024
const SUPPORTED=new Set(['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','video/quicktime','audio/mpeg','audio/mp4','audio/aac','audio/ogg','audio/wav','audio/webm'])
type MomentUser={uid:string;displayName:string|null;getIdToken:()=>Promise<string>}
export type MomentStage='Optimizing photo…'|'Uploading to storage…'|`Uploading to storage… ${number}%`|'Confirming Moment…'|'Waiting for confirmation…'
export const MOMENT_CONFIRMATION_NOTICE_MS=8000
export function validateMomentFile(file:File){
 if(!SUPPORTED.has(file.type))throw Error('Choose a supported JPG, PNG, WebP, GIF, MP4, WebM, MOV or audio file.')
 if(!file.size||file.size>MOMENT_LIMIT)throw Error('Choose a Moment between 1 byte and 50 MB.')
}
export async function prepareMomentFile(file:File,signal:AbortSignal){
 validateMomentFile(file)
 assertNotCancelled(signal)
 if(isEditedMomentPhoto(file)||!canMakeSmallerPhoto({id:'moment',file}))return file
 try{return await makeSmallerPhoto(file,signal)}catch(error){
  assertNotCancelled(signal)
  // Motion photos, unsupported decoders or no worthwhile saving keep the original.
  if(error instanceof Error&&error.name==='AbortError')throw error
  return file
 }
}

/** One composer session, exact account, source file, caption, and Moment ID.
 * A confirmed R2 upload is not uploaded again after a Firestore failure.
 * Never claim success until the server acknowledges a write or exact row. */
export function createMomentPublish(db:Firestore,user:MomentUser,file:File,caption:string){
 validateMomentFile(file)
 const normalized=caption.trim().slice(0,180)
 const ref=doc(db,'moments',crypto.randomUUID())
 const mediaType=file.type.startsWith('video/')?'video':file.type.startsWith('audio/')?'audio':'image'
 let prepared:File|undefined,mediaUrl='',expiresAt=0,commitAttempted=false,inFlight=false
 const matches=(uid:string,next:File,text:string)=>uid===user.uid&&next===file&&normalized===text.trim().slice(0,180)
 const publish=async(signal:AbortSignal,isCurrent:()=>boolean,onStage:(stage:MomentStage)=>void)=>{
  if(inFlight)throw Error('This Moment is already being shared.')
  const guard=()=>{assertNotCancelled(signal);if(!isCurrent())throw Error('Account changed before the Moment could be shared.')}
  guard();inFlight=true
  try{
   if(!prepared){
    if(!isEditedMomentPhoto(file)&&canMakeSmallerPhoto({id:'moment',file}))onStage('Optimizing photo…')
    prepared=await prepareMomentFile(file,signal);guard()
   }
   if(!mediaUrl){
    expiresAt=Date.now()+86400000
    onStage('Uploading to storage…')
    const url=await uploadChaterMedia(user,prepared,{category:'moment',momentId:ref.id,expiresAt,timeoutMs:600000,signal,onProgress:percent=>{if(!signal.aborted&&isCurrent()&&Number.isFinite(percent)&&percent>=0&&percent<100)onStage(`Uploading to storage… ${Math.floor(percent)}%`)}})
    const parts=privateMomentParts(url)
    if(!parts||parts.owner!==user.uid||parts.id!==ref.id)throw Error('The storage service returned an unexpected Moment link.')
    mediaUrl=url
   }
   guard()
   if(expiresAt<=Date.now())throw Error('This prepared Moment expired. Close the editor and choose the file again.')
   onStage('Confirming Moment…')
   // A pending Firestore write can still commit after reconnecting. A UI
   // timer may describe the wait, but must never race/cancel/retry the write.
   const timer=window.setTimeout(()=>{
    if(!signal.aborted&&isCurrent())onStage('Waiting for confirmation…')
   },MOMENT_CONFIRMATION_NOTICE_MS)
   const clearNotice=()=>window.clearTimeout(timer)
   signal.addEventListener('abort',clearNotice,{once:true})
   try{
    if(commitAttempted){
     // The rules intentionally deny some missing-document reads. An exact
     // same-ID create never overwrites an existing Moment (updates disallowed).
     const row=await getDocFromServer(ref).catch(()=>null);guard()
     if(row?.exists()){
      const observed=row.data()
      if(row.metadata.fromCache||row.metadata.hasPendingWrites||observed.uid!==user.uid||observed.mediaUrl!==mediaUrl||observed.mediaType!==mediaType||observed.caption!==normalized||observed.expiresAt!==expiresAt)throw Error('The existing Moment could not be verified.')
      return
     }
    }
    guard();commitAttempted=true
    await setDoc(ref,{uid:user.uid,displayName:user.displayName||'Chater member',mediaUrl,mediaType,caption:normalized,createdAt:serverTimestamp(),expiresAt})
    guard()
   }finally{
    clearNotice();signal.removeEventListener('abort',clearNotice)
   }
  }finally{inFlight=false}
 }
 return {matches,publish,hasUploaded:()=>!!mediaUrl,hasCommitAttempted:()=>commitAttempted}
}
