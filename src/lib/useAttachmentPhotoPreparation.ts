import {useEffect,useRef,useState,type Dispatch,type SetStateAction} from 'react'
import type {QueuedAttachment} from './attachmentQueue'
import {canMakeSmallerPhoto,makeSmallerPhoto} from './photoCompression'

export function useAttachmentPhotoPreparation(items:QueuedAttachment[],setItems:Dispatch<SetStateAction<QueuedAttachment[]>>,enabled:boolean){
 const controller=useRef<AbortController|null>(null)
 const active=useRef(true)
 const allowed=useRef(enabled);allowed.current=enabled
 const [busyId,setBusyId]=useState('')
 const [notice,setNotice]=useState('')
 const current=useRef(items);current.current=items
 useEffect(()=>{active.current=true;return()=>{active.current=false;controller.current?.abort()}},[])
 useEffect(()=>{if(!enabled)controller.current?.abort()},[enabled])
 useEffect(()=>{if(items.length===0)setNotice('')},[items.length])
 const makeSmaller=async(entry:QueuedAttachment)=>{
  if(controller.current||!allowed.current||entry.originalFile||!canMakeSmallerPhoto(entry)||!current.current.some(item=>item===entry))return
  const job=new AbortController()
  controller.current=job;setBusyId(entry.id);setNotice('')
  try{
   const smaller=await makeSmallerPhoto(entry.file,job.signal)
   if(!active.current||job.signal.aborted||!allowed.current||controller.current!==job)return
   // Apply only to the still-selected, unuploaded original. Preserve the real
   // File rather than re-encoding it whenever the user chooses Original.
   setItems(old=>old.map(item=>item===entry&&!item.attachment?{...item,originalFile:item.file,file:smaller}:item))
   setNotice('Smaller photo ready. Review the new size before sending.')
  }catch(error){
   if(active.current&&controller.current===job&&!job.signal.aborted)setNotice(error instanceof Error?error.message:'Could not resize this photo. Original retained.')
  }finally{
   if(controller.current===job){controller.current=null;if(active.current)setBusyId('')}
  }
 }
 const restore=(entry:QueuedAttachment)=>{
  if(controller.current||!allowed.current||!entry.originalFile||entry.attachment)return
  setItems(old=>old.map(item=>item===entry?{id:item.id,file:entry.originalFile!}:item));setNotice('Original photo restored.')
 }
 return {busyId,notice,enabled,isPreparing:()=>controller.current!==null,makeSmaller,restore,cancel:()=>{controller.current?.abort();setNotice('Photo conversion cancelled. Original retained.')}}
}
export type PhotoPreparation=ReturnType<typeof useAttachmentPhotoPreparation>
