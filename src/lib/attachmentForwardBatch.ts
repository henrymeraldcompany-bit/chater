import type {Firestore} from 'firebase/firestore'
import type {ChatAttachment} from './chat'
import {createAttachmentForward,sameAttachment,validForwardFile,type AttachmentForwardSource} from './attachmentForward'
import {assertNotCancelled} from './attachmentQueue'
import type {ForwardDestination} from './forwarding'

export const MAX_FORWARD_FILES=5
export type FileForwardSelection={scope:'direct'|'group';id:string;initialId:string;choices:AttachmentForwardSource[]}
type Candidate={id:string;senderId:string;text:string;attachment?:ChatAttachment;pending?:boolean;deletedAt?:unknown}
export function sameFileForwardRow(a:AttachmentForwardSource,b:AttachmentForwardSource){
 return a.scope===b.scope&&a.id===b.id&&a.messageId===b.messageId&&a.senderId===b.senderId&&a.text===b.text&&sameAttachment(a.attachment,b.attachment)
}
export function fileForwardChoices(scope:'direct'|'group',id:string,rows:readonly Candidate[],initialId:string):AttachmentForwardSource[]{
 const eligible=rows.filter(row=>!row.pending&&!row.deletedAt&&row.attachment&&validForwardFile(row.attachment))
 const at=eligible.findIndex(row=>row.id===initialId)
 if(at<0)return []
 const start=Math.max(0,Math.min(at-10,eligible.length-21))
 return eligible.slice(start,start+21).map(row=>({scope,id,messageId:row.id,senderId:row.senderId,text:row.text,attachment:{...row.attachment!}}))
}

/** Sequential, explicitly selected files. One destination and frozen group
 * member set for the entire picker; each copy is independently authorized,
 * with its own deterministic attachment message ID and prepared-copy retry. */
export function createAttachmentForwardBatch(db:Firestore,uid:string,selection:FileForwardSelection,rows:readonly AttachmentForwardSource[],destination:ForwardDestination){
 if(!rows.length||rows.length>MAX_FORWARD_FILES||new Set(rows.map(row=>row.messageId)).size!==rows.length||rows.some(row=>row.id!==selection.id||row.scope!==selection.scope||!validForwardFile(row.attachment)||!selection.choices.some(candidate=>sameFileForwardRow(candidate,row))))throw Error('Select up to five available files.')
 const frozen:{ids?:readonly string[]}={}
 const pace={nextUploadAt:0}
 let confirmed=0,inFlight=false,stoppable=false
 let available:(row:AttachmentForwardSource)=>boolean=()=>false
 const entries=rows.map(row=>{
  const source={...row,attachment:{...row.attachment}}
  return {commitStarted:false,transfer:createAttachmentForward(db,uid,source,destination,{members:frozen,pace,stillAvailable:()=>available(source)})}
 })
 const send=async(signal:AbortSignal,stillAvailable:(row:AttachmentForwardSource)=>boolean,progress:(done:number,total:number,status:string,canStop:boolean)=>void)=>{
  if(inFlight)throw Error('Forwarding is already in progress.')
  available=stillAvailable;inFlight=true
  try{
   while(confirmed<entries.length){
    assertNotCancelled(signal)
    const current=entries[confirmed]
    stoppable=!current.commitStarted
    progress(confirmed,entries.length,current.commitStarted?'Checking delivery…':'Checking private file…',stoppable)
    await current.transfer.send(signal,status=>{
     if(status==='Sending…')current.commitStarted=true
     stoppable=!current.commitStarted
     progress(confirmed,entries.length,status,stoppable)
    })
    confirmed++;stoppable=false
    progress(confirmed,entries.length,'Confirmed',false)
   }
  }finally{inFlight=false;stoppable=false}
 }
 return {send,confirmedCount:()=>confirmed,total:entries.length,canStop:()=>stoppable,hasPrepared:()=>!!entries[confirmed]?.transfer.hasPrepared()}
}
