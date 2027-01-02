import type {Firestore} from 'firebase/firestore'
import {isValidChatMessage,MAX_CHAT_MESSAGE_LENGTH,type ChatAttachment} from './chat'
import {createTextForwardBatch,sameTextForwardRow,type TextForwardRow} from './textForwardBatch'
import {createAttachmentForward,sameAttachment,validForwardFile,type AttachmentForwardSource} from './attachmentForward'
import {assertNotCancelled} from './attachmentQueue'
import type {ForwardDestination} from './forwarding'
export const MAX_MIXED_FORWARD=5
export type MixedForwardRow=TextForwardRow&({kind:'text';attachment?:undefined}|{kind:'file';attachment:ChatAttachment})
export type MixedForwardSelection={scope:'direct'|'group';id:string;initialId:string;choices:MixedForwardRow[]}
type Candidate=TextForwardRow&{attachment?:ChatAttachment;pending?:boolean;deletedAt?:unknown}
const validId=(id:unknown):id is string=>typeof id==='string'&&id.length>0&&id.length<=160&&!id.includes('/')
function eligible(row:Candidate){
 return !row.pending&&!row.deletedAt&&validId(row.id)&&validId(row.senderId)&&typeof row.text==='string'&&row.text.length<=MAX_CHAT_MESSAGE_LENGTH&&(row.attachment?validForwardFile(row.attachment):isValidChatMessage(row.text))
}
export function mixedForwardChoices(rows:readonly Candidate[],initialId:string):MixedForwardRow[]{
 const candidates=rows.filter(eligible)
 const at=candidates.findIndex(row=>row.id===initialId)
 if(at<0)return []
 const start=Math.max(0,Math.min(at-10,candidates.length-21))
 return candidates.slice(start,start+21).map(row=>row.attachment?{id:row.id,senderId:row.senderId,text:row.text,kind:'file',attachment:{...row.attachment}}:{id:row.id,senderId:row.senderId,text:row.text,kind:'text'})
}
export function sameMixedForwardRow(a:MixedForwardRow,b:MixedForwardRow){
 return a.kind===b.kind&&sameTextForwardRow(a,b)&&sameAttachment(a.attachment,b.attachment)
}
/** Reuse both verified forwarding paths, one ordered immutable session,
 * one frozen destination group membership and shared file upload pacing. */
export function createMixedForwardBatch(db:Firestore,uid:string,source:MixedForwardSelection,rows:readonly MixedForwardRow[],destination:ForwardDestination){
 if(!rows.length||rows.length>MAX_MIXED_FORWARD||new Set(rows.map(row=>row.id)).size!==rows.length||!validId(source.id)||!validId(destination.id)||rows.some(row=>!eligible(row)||(row.kind==='file'?!row.attachment:row.kind!=='text'||!!row.attachment)||!source.choices.some(candidate=>sameMixedForwardRow(candidate,row))))throw Error('Select up to five available messages or files.')
 const members:{ids?:readonly string[]}={}
 const pace={nextUploadAt:0}
 let confirmed=0,inFlight=false,stoppable=false
 let available:(row:MixedForwardRow)=>boolean=()=>false
 const ordered=source.choices.filter(candidate=>rows.some(row=>sameMixedForwardRow(candidate,row)))
 if(ordered.length!==rows.length)throw Error('Selected messages could not be verified.')
 const entries=ordered.map(row=>{
  if(row.kind==='text'){
   const original:MixedForwardRow={...row}
   const text={id:row.id,senderId:row.senderId,text:row.text}
   const transfer=createTextForwardBatch(db,uid,{scope:source.scope,id:source.id,initialId:row.id,choices:[text]},[text],destination,{members})
   return {kind:'text' as const,source:original,transfer}
  }
  const original:MixedForwardRow={...row,attachment:{...row.attachment}}
  const file:AttachmentForwardSource={scope:source.scope,id:source.id,messageId:row.id,senderId:row.senderId,text:row.text,attachment:{...row.attachment}}
  return {kind:'file' as const,source:original,commitStarted:false,transfer:createAttachmentForward(db,uid,file,destination,{members,pace,stillAvailable:()=>available(original)})}
 })
 const send=async(signal:AbortSignal,stillAvailable:(row:MixedForwardRow)=>boolean,progress:(done:number,total:number,status:string,canStop:boolean)=>void)=>{
  if(inFlight)throw Error('Forwarding is already in progress.')
  inFlight=true;available=stillAvailable
  try{
   while(confirmed<entries.length){
    assertNotCancelled(signal)
    const entry=entries[confirmed]
    if(entry.kind==='text'){
     stoppable=false;progress(confirmed,entries.length,'Checking and sending text…',false)
     await entry.transfer.send(signal,()=>available(entry.source),()=>undefined)
    }else{
     stoppable=!entry.commitStarted
     progress(confirmed,entries.length,entry.commitStarted?'Checking delivery…':'Checking private file…',stoppable)
     await entry.transfer.send(signal,status=>{
      if(status==='Sending…')entry.commitStarted=true
      stoppable=!entry.commitStarted
      progress(confirmed,entries.length,status,stoppable)
     })
    }
    confirmed++;stoppable=false
    progress(confirmed,entries.length,'Confirmed',false)
   }
  }finally{inFlight=false;stoppable=false}
 }
 return {send,confirmedCount:()=>confirmed,total:entries.length,canStop:()=>stoppable,hasPrepared:()=>{const entry=entries[confirmed];return entry?.kind==='file'&&entry.transfer.hasPrepared()}}
}
