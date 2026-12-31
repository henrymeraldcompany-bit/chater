import {useEffect,useRef,useState,type Dispatch,type SetStateAction} from 'react'
import type {QueuedAttachment} from './attachmentQueue'
import {canMakeSmallerPhoto,makeSmallerPhoto} from './photoCompression'
import {audioCompressionMime,canOptimizeAudio,optimizeWaveAudio} from './audioCompression'

const pendingPhoto=(entry:QueuedAttachment)=>!entry.photoPreparationDone&&!entry.originalFile&&canMakeSmallerPhoto(entry)

// Process one photo at a time on-device before enabling Send. Preserve the
// selected original when the encoder cannot safely improve it; never retry
// an uploaded ticket or transform documents, GIFs, motion photos or videos.
export function useAttachmentPhotoPreparation(items:QueuedAttachment[],setItems:Dispatch<SetStateAction<QueuedAttachment[]>>,enabled:boolean){
 const controller=useRef<AbortController|null>(null)
 const current=useRef(items);current.current=items
 const allowed=useRef(enabled);allowed.current=enabled
 const [notice,setNotice]=useState('')
 const [audioJob,setAudioJob]=useState<{id:string;progress:number}|null>(null)
 const audioController=useRef<AbortController|null>(null)
 useEffect(()=>()=>{audioController.current?.abort();audioController.current=null},[])
 useEffect(()=>{if(!enabled&&audioController.current){audioController.current.abort();audioController.current=null;setAudioJob(null)}},[enabled])
 const next=enabled&&!audioJob?items.find(pendingPhoto):undefined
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
  if(audioController.current){audioController.current.abort();audioController.current=null;setAudioJob(null);setNotice('Audio optimization stopped. Original retained.');return}
  controller.current?.abort()
  setItems(old=>old.map(item=>pendingPhoto(item)?{...item,photoPreparationDone:true}:item))
  setNotice('Remaining photos kept unchanged.')
 }
 const optimizeAudio=async(entry:QueuedAttachment)=>{
  if(!allowed.current||audioController.current||current.current.some(pendingPhoto)||!current.current.includes(entry)||!canOptimizeAudio(entry)||!audioCompressionMime())return
  const job=new AbortController();audioController.current=job;setAudioJob({id:entry.id,progress:0});setNotice('')
  try{const file=await optimizeWaveAudio(entry.file,job.signal,progress=>{if(audioController.current===job&&!job.signal.aborted)setAudioJob({id:entry.id,progress})});if(audioController.current===job&&!job.signal.aborted&&allowed.current)setItems(old=>old.map(item=>item===entry&&!item.attachment?{...item,file,originalFile:item.file,audioOptimized:true}:item))}
  catch(error){if(audioController.current===job&&!job.signal.aborted&&allowed.current)setNotice((error instanceof Error?error.message:'Could not optimize audio.')+' Original retained.')}
  finally{if(audioController.current===job){audioController.current=null;setAudioJob(null)}}
 }
 const restoreAudio=(entry:QueuedAttachment)=>{if(!allowed.current||audioController.current||current.current.some(pendingPhoto)||!entry.audioOptimized||!entry.originalFile||entry.attachment)return;setItems(old=>old.map(item=>item===entry&&!item.attachment?{...item,file:entry.originalFile!,originalFile:undefined,audioOptimized:false}:item));setNotice('Original audio restored.')}
 return {busyId:audioJob?.id||next?.id||'',audioJob,notice,isPreparing:()=>!!audioController.current||allowed.current&&current.current.some(pendingPhoto),cancel,optimizeAudio,restoreAudio,canOptimizeAudio:(entry:QueuedAttachment)=>allowed.current&&!!audioCompressionMime()&&canOptimizeAudio(entry)}
}
export type PhotoPreparation=ReturnType<typeof useAttachmentPhotoPreparation>
