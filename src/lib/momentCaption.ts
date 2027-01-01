import {doc,runTransaction,type Firestore} from 'firebase/firestore'
import {resolveChaterMedia} from './media'

export const MOMENT_CAPTION_EDIT_MS=15*60*1000
export const MOMENT_CAPTION_LIMIT=180
type MomentCaptionIdentity={id:string;uid:string;createdAt:number;expiresAt:number;mediaUrl:string;mediaType:string;caption:string}
export function momentCaptionDeadline(moment:MomentCaptionIdentity){
  return Math.min(moment.createdAt+MOMENT_CAPTION_EDIT_MS,moment.expiresAt)
}
export function canEditMomentCaption(moment:MomentCaptionIdentity,uid:string,now=Date.now()){
  return !!uid&&moment.uid===uid&&Number.isSafeInteger(moment.createdAt)&&moment.createdAt>0&&moment.createdAt<=now&&Number.isSafeInteger(moment.expiresAt)&&now<momentCaptionDeadline(moment)
}
export async function editMomentCaption(db:Firestore,uid:string,original:MomentCaptionIdentity,caption:string,isCurrent:()=>boolean){
  if(!canEditMomentCaption(original,uid)||!isCurrent()||caption.length>MOMENT_CAPTION_LIMIT||caption===original.caption)throw Error('caption-not-editable')
  return runTransaction(db,async tx=>{
    const ref=doc(db,'moments',original.id)
    const snapshot=await tx.get(ref)
    const data=snapshot.data()
    const createdAt=data?.createdAt
    if(!snapshot.exists()||!data||!isCurrent()||data.uid!==uid||typeof createdAt?.toMillis!=='function'||createdAt.toMillis()!==original.createdAt||data.expiresAt!==original.expiresAt||data.mediaType!==original.mediaType||resolveChaterMedia(data.mediaUrl)!==original.mediaUrl||data.caption!==original.caption||!canEditMomentCaption(original,uid))throw Error('caption-changed-or-expired')
    tx.update(ref,{caption})
  })
}
