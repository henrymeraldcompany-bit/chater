import { deleteField, doc, runTransaction, serverTimestamp, type Firestore } from 'firebase/firestore'
import { isValidChatMessage, normalizeChatMessage, timestampToMillis } from './chat'

export type GroupMessageActionTarget={id:string;senderId:string;createdAt:unknown;pending?:boolean;deletedAt?:unknown}
export const GROUP_EDIT_WINDOW=15*60*1000
export const GROUP_DELETE_WINDOW=48*60*60*1000

export function availableGroupActions(message:GroupMessageActionTarget,uid:string,admin:boolean,now=Date.now()){
  const sent=timestampToMillis(message.createdAt)
  const valid=!!sent&&!message.pending&&!message.deletedAt&&now>=sent
  return {
    edit:valid&&message.senderId===uid&&now-sent<GROUP_EDIT_WINDOW,
    retract:valid&&(message.senderId===uid||admin)&&now-sent<GROUP_DELETE_WINDOW
  }
}

export async function reviseGroupMessage(db:Firestore, groupId:string, uid:string, messageId:string, text?:string){
  if(text!==undefined&&!isValidChatMessage(text))throw Error('Enter a message.')
  const thread=doc(db,'groups',groupId)
  const message=doc(db,'groups',groupId,'messages',messageId)
  await runTransaction(db,async tx=>{
    const g=await tx.get(thread)
    const m=await tx.get(message)
    const group=g.data(),original=m.data()
    if(!g.exists()||!m.exists()||!group||!original||!Array.isArray(group.memberIds)||!group.memberIds.includes(uid))throw Error('This group message is unavailable.')
    const permissions=availableGroupActions({id:messageId,senderId:original.senderId,createdAt:original.createdAt,deletedAt:original.deletedAt},uid,Array.isArray(group.adminIds)&&group.adminIds.includes(uid))
    if(text===undefined?!permissions.retract:!permissions.edit)throw Error('The permitted time window has expired or you cannot change this message.')
    tx.update(message,text===undefined?{text:'',deletedAt:serverTimestamp(),deletedBy:uid,reactions:{},attachment:deleteField(),mentionBindings:deleteField()}:{text:normalizeChatMessage(text),editedAt:serverTimestamp(),mentionBindings:deleteField()})
    if(group.lastMessageId===messageId)tx.update(thread,{lastMessageText:text===undefined?'Message deleted':'Message edited',updatedAt:serverTimestamp()})
  })
}
