import {useEffect,useRef,useState,type Dispatch,type SetStateAction} from 'react'
import type {QueuedAttachment} from './attachmentQueue'
import {canMakeSmallerPhoto,makeSmallerPhoto} from './photoCompression'

const pendingPhoto=(entry:QueuedAttachment)=>!entry.photoPreparationDone&&!entry.originalFile&&canMakeSmallerPhoto(entry)

// Process one photo at a time on-device before enabling Send. Preserve the
// selected original when the encoder cannot safely improve it; never retry
// an uploaded ticket or transform documents, GIFs, motion photos or videos.
export function useAttachmentPhotoPreparation(items:QueuedAttachment[],setItems:Dispatch<SetStateAction<QueuedAttachment[]>>,enabled:boolean){
 const controller=useRef<AbortController|null>(null)
 const current=useRef(items);current.current=items
 const allowed=useRef(enabled);allowed.current=enabled
 const [notice,setNotice]=useState('')
 const next=enabled?items.find(pendingPhoto):undefined
 useEffect(()=>{
  if(!next)return
  const job=new AbortController();controller.current=job
  let live=true
  void (async()=>{
   try{
    const smaller=await makeSmallerPhoto(next.file,job.signal)
    if(!live||job.signal.aborted||!allowed.current)return
    setItems(old=>old.map(item=>item===next&&!item.attachment?{...item,originalFile:item.file,file:smaller,photoPreparationDone:true}:item))
   }catch{
    if(!live||job.signal.aborted||!allowed.current)return
    setItems(old=>old.map(item=>item===next&&!item.attachment?{...item,photoPreparationDone:true}:item))
    setNotice('Kept original quality where safe compression was not possible.')
   }finally{if(controller.current===job)controller.current=null}
  })()
  return()=>{live=false;job.abort();if(controller.current===job)controller.current=null}
 },[next,setItems])
 useEffect(()=>{if(!items.length)setNotice('')},[items.length])
 const cancel=()=>{
  controller.current?.abort()
  setItems(old=>old.map(item=>pendingPhoto(item)?{...item,photoPreparationDone:true}:item))
  setNotice('Remaining photos kept unchanged.')
 }
 return {busyId:next?.id||'',notice,isPreparing:()=>allowed.current&&current.current.some(pendingPhoto),cancel}
}
export type PhotoPreparation=ReturnType<typeof useAttachmentPhotoPreparation>
