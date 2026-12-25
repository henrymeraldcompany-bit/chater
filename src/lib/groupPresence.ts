import {timestampToMillis} from './chat'
export type GroupReceiptMessage={id:string;senderId:string;createdAt:unknown;recipientIds?:string[];pending?:boolean}
export type GroupPresence={readAt?:unknown;readMessageId?:string;deliveredAt?:unknown;deliveredMessageId?:string;typing?:boolean;typingAt?:unknown}
export type GroupReceipt='pending'|'sent'|'delivered'|'read'
export function groupRecipientStatus(message:GroupReceiptMessage, uid:string, presence:Record<string,GroupPresence>, showRead:boolean):GroupReceipt {
  const stamp=timestampToMillis(message.createdAt)
  if(message.pending||!stamp)return 'pending'
  const signal=presence[uid]
  if(!signal||!message.recipientIds?.includes(uid))return 'sent'
  if(showRead&&signal.readMessageId&&timestampToMillis(signal.readAt)>=stamp)return 'read'
  return (signal.deliveredMessageId&&timestampToMillis(signal.deliveredAt)>=stamp)||(signal.readMessageId&&timestampToMillis(signal.readAt)>=stamp)?'delivered':'sent'
}
export function groupReceipt(message:GroupReceiptMessage,presence:Record<string,GroupPresence>,showRead:boolean):GroupReceipt {
  if(message.pending||!timestampToMillis(message.createdAt))return 'pending'
  if(!message.recipientIds?.length)return 'sent'
  const states=message.recipientIds.map(uid=>groupRecipientStatus(message,uid,presence,showRead))
  return states.every(s=>s==='read')?'read':states.every(s=>s==='delivered'||s==='read')?'delivered':'sent'
}
export function activeGroupTypers(presence:Record<string,GroupPresence>, members:string[], self:string, now=Date.now()) {
  return members.filter(uid=>uid!==self&&presence[uid]?.typing===true&&timestampToMillis(presence[uid].typingAt)>now-8000&&timestampToMillis(presence[uid].typingAt)<=now+1000)
}
