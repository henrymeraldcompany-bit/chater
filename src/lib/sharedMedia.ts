import {attachmentMediaMime} from './mediaPresentation'
import {timestampToMillis,type ChatAttachment} from './chat'

export type SharedMediaMessage={id:string;senderId:string;text:string;createdAt:unknown;attachment?:ChatAttachment;deletedAt?:unknown;pending?:boolean}
export type SharedMediaKind='Media'|'Links'|'Docs'|'Audio'
type Entry={key:string;message:SharedMediaMessage;kind:SharedMediaKind;label:string;link?:string;attachment?:ChatAttachment}
export function collectSharedItems(messages:SharedMediaMessage[]):Entry[]{
 const entries:Entry[]=[]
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
