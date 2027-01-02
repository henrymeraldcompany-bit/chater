import {useEffect,useRef,useState,type Dispatch,type SetStateAction} from 'react'
import type {QueuedAttachment} from './attachmentQueue'
import {canMakeSmallerPhoto,makeSmallerPhoto} from './photoCompression'
import {audioCompressionMime,canOptimizeAudio,optimizeAudioFile} from './audioCompression'
import {videoCompressionMime,canOptimizeVideo,optimizeVideo} from './videoCompression'

const pendingPhoto=(entry:QueuedAttachment)=>!entry.photoPreparationDone&&!entry.originalFile&&canMakeSmallerPhoto(entry)

// Process one photo at a time on-device before enabling Send. Preserve the
// selected original when the encoder cannot safely improve it; never retry
// an uploaded ticket or transform documents, GIFs, motion photos or videos.
export function useAttachmentPhotoPreparation(items:QueuedAttachment[],setItems:Dispatch<SetStateAction<QueuedAttachment[]>>,enabled:boolean){
 const controller=useRef<AbortController|null>(null)
 const current=useRef(items);current.current=items
 const allowed=useRef(enabled);allowed.current=enabled
 const [notice,setNotice]=useState('')
 const [mediaJob,setMediaJob]=useState<{id:string;progress:number;kind:'audio'|'video'}|null>(null)
 const mediaController=useRef<AbortController|null>(null)
 useEffect(()=>()=>{mediaController.current?.abort();mediaController.current=null},[])
 useEffect(()=>{if(!enabled&&mediaController.current){mediaController.current.abort();mediaController.current=null;setMediaJob(null)}},[enabled])
 const next=enabled&&!mediaJob?items.find(pendingPhoto):undefined
 useEffect(()=>{
  if(!next)return
  const job=new AbortController();controller.current=job
  let live=true
  void (async()=>{
   try{
    const smaller=await makeSmallerPhoto(next.file,job.signal)
    if(!live||job.signal.aborted||!allowed.current)return
    setItems(old=>old.map(item=>item===next&&!item.attachment?{...item,originalFile:item.file,file:smaller,resumeTicket:undefined,photoPreparationDone:true}:item))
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
  if(mediaController.current){mediaController.current.abort();mediaController.current=null;setMediaJob(null);setNotice('Media optimization stopped. Original retained.');return}
  controller.current?.abort()
  setItems(old=>old.map(item=>pendingPhoto(item)?{...item,photoPreparationDone:true}:item))
  setNotice('Remaining photos kept unchanged.')
 }
 const optimizeMedia=async(entry:QueuedAttachment,kind:'audio'|'video')=>{
  const eligible=kind==='audio'?canOptimizeAudio:canOptimizeVideo
  const mime=kind==='audio'?audioCompressionMime:videoCompressionMime
  const optimize=kind==='audio'?optimizeAudioFile:optimizeVideo
  if(!allowed.current||mediaController.current||current.current.some(pendingPhoto)||!current.current.includes(entry)||!eligible(entry)||!mime())return
  const job=new AbortController();mediaController.current=job;setMediaJob({id:entry.id,progress:0,kind});setNotice('')
  try{const file=await optimize(entry.file,job.signal,progress=>{if(mediaController.current===job&&!job.signal.aborted)setMediaJob({id:entry.id,progress,kind})});if(mediaController.current===job&&!job.signal.aborted&&allowed.current)setItems(old=>old.map(item=>item===entry&&!item.attachment?{...item,file,resumeTicket:undefined,originalFile:item.file,audioOptimized:kind==='audio',videoOptimized:kind==='video'}:item))}
  catch(error){if(mediaController.current===job&&!job.signal.aborted&&allowed.current)setNotice((error instanceof Error?error.message:'Could not optimize media.')+' Original retained.')}
  finally{if(mediaController.current===job){mediaController.current=null;setMediaJob(null)}}
 }
 const restoreMedia=(entry:QueuedAttachment)=>{if(!allowed.current||mediaController.current||current.current.some(pendingPhoto)||(!entry.audioOptimized&&!entry.videoOptimized)||!entry.originalFile||entry.attachment)return;setItems(old=>old.map(item=>item===entry&&!item.attachment?{...item,file:entry.originalFile!,resumeTicket:undefined,originalFile:undefined,audioOptimized:false,videoOptimized:false}:item));setNotice('Original media restored.')}

 return {busyId:mediaJob?.id||next?.id||'',mediaJob,notice,isPreparing:()=>!!mediaController.current||allowed.current&&current.current.some(pendingPhoto),cancel,optimizeAudio:(entry:QueuedAttachment)=>optimizeMedia(entry,'audio'),optimizeVideo:(entry:QueuedAttachment)=>optimizeMedia(entry,'video'),restoreMedia,canOptimizeVideo:(entry:QueuedAttachment)=>allowed.current&&!!videoCompressionMime()&&canOptimizeVideo(entry),canOptimizeAudio:(entry:QueuedAttachment)=>allowed.current&&!!audioCompressionMime()&&canOptimizeAudio(entry)}
}
export type PhotoPreparation=ReturnType<typeof useAttachmentPhotoPreparation>
