import {attachmentMediaMime} from './mediaPresentation'
import {timestampToMillis,type ChatAttachment} from './chat'

export type SharedMediaMessage={id:string;senderId:string;text:string;createdAt:unknown;attachment?:ChatAttachment;deletedAt?:unknown;pending?:boolean}
export type SharedMediaKind='Media'|'Links'|'Docs'|'Audio'
export type SharedMediaEntry={key:string;message:SharedMediaMessage;kind:SharedMediaKind;label:string;link?:string;attachment?:ChatAttachment}
export function collectSharedItems(messages:SharedMediaMessage[]):SharedMediaEntry[]{
 const entries:SharedMediaEntry[]=[]
 for(const message of messages){
  if(message.deletedAt||message.pending)continue
  if(message.attachment){
   const a=message.attachment,mime=attachmentMediaMime(a)
   const kind=mime.startsWith('image/')||mime.startsWith('video/')?'Media':mime.startsWith('audio/')?'Audio':'Docs'
   entries.push({key:message.id+':file',message,kind,label:a.name,attachment:a})
  }
  const links=new Set<string>()
  for(const match of message.text.matchAll(/https?:\/\/[^\s<>"']+/gi)){
   const candidate=match[0].replace(/[.,!?;:]+$/,'')
   try{
    const url=new URL(candidate)
    if(!['https:','http:'].includes(url.protocol)||url.username||url.password||!url.hostname)continue
    links.add(url.href)
   }catch{/* Invalid URL is ordinary text. */}
  }
  for(const link of links)entries.push({key:message.id+':'+link,message,kind:'Links',label:link,link})
 }
 return entries.sort((a,b)=>timestampToMillis(b.message.createdAt)-timestampToMillis(a.message.createdAt))
}


// Message metadata is sufficient for a local review; never fetch a file just to
// learn its size. Zero/missing/invalid legacy sizes are unknown, not free bytes.
export function knownSharedFileSize(attachment?:ChatAttachment):number|null{
 const size=attachment?.size
 return typeof size==='number'&&Number.isSafeInteger(size)&&size>0?size:null
}

export type SharedFileCategory='Photos'|'Videos'|'Audio'|'Documents'
export type SharedFileUsage={count:number;knownBytes:number;unknownCount:number}
export function sharedFileCategory(attachment:ChatAttachment):SharedFileCategory{
 const mime=attachmentMediaMime(attachment)
 return mime.startsWith('image/')?'Photos':mime.startsWith('video/')?'Videos':mime.startsWith('audio/')?'Audio':'Documents'
}
export function summarizeSharedFiles(entries:SharedMediaEntry[]){
 const total:SharedFileUsage={count:0,knownBytes:0,unknownCount:0}
 const categories:Record<SharedFileCategory,SharedFileUsage>={
  Photos:{...total},Videos:{...total},Audio:{...total},Documents:{...total}
 }
 for(const entry of entries){
  if(!entry.attachment)continue
  const size=knownSharedFileSize(entry.attachment)
  for(const usage of [total,categories[sharedFileCategory(entry.attachment)]]){
   usage.count++
   if(size===null)usage.unknownCount++
   else usage.knownBytes+=size
  }
 }
 return {total,categories}
}
export function largestSharedFiles(entries:SharedMediaEntry[]){
 return entries.filter(entry=>entry.attachment).sort((a,b)=>
  (knownSharedFileSize(b.attachment)??-1)-(knownSharedFileSize(a.attachment)??-1))
}
