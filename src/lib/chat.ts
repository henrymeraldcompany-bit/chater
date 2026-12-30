export type ChatUser = {
  uid: string
  username: string
  displayName: string
  photoURL: string
}

export type ChatMessage = {
  id: string
  senderId: string
  recipientId: string
  text: string
  createdAt: unknown
  forwarded?: boolean
  replyToId?: string
  momentReplyId?: string
  attachment?: ChatAttachment
  editedAt?: unknown
  deletedAt?: unknown
  reactions?: Record<string, string>
  pending?: boolean
}

export type ChatAttachment = {ticketId:string;name:string;mime:string;size:number}

export type ChatConversation = {
  id: string
  user: ChatUser
  lastMessageText: string
  lastMessageSenderId: string
  lastMessageAt: unknown
  lastMessageId?:string
}

export const MAX_CHAT_MESSAGE_LENGTH = 4000

export function createConversationId(firstUid: string, secondUid: string): string {
  if (!firstUid || !secondUid || firstUid === secondUid) {
    throw new Error('A conversation requires two different Chater accounts.')
  }
  return [firstUid, secondUid].sort().map(uid => encodeURIComponent(uid)).join('__')
}

export function normalizeChatMessage(value: string): string {
  return value.replace(/\r\n?/g, '\n').trim()
}

export function isValidChatMessage(value: string): boolean {
  const normalized = normalizeChatMessage(value)
  return normalized.length > 0 && normalized.length <= MAX_CHAT_MESSAGE_LENGTH
}

export function timestampToMillis(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (value && typeof value === 'object' && 'toMillis' in value) {
    const toMillis = (value as { toMillis?: unknown }).toMillis
    if (typeof toMillis === 'function') {
      try {
        const millis = (toMillis as (this: unknown) => number).call(value)
        return Number.isFinite(millis) ? millis : 0
      } catch {
        return 0
      }
    }
  }
  return 0
}

export const REACTION_EMOJIS = ['👍','❤️','😂','😮','😢','🙏','🔥','😍','🥰','😊','🤣','😁','👏','🙌','💯','🎉','💙','💚','💜','💔','😅','🤔','😎','😴','😡','😭','😬','🤯','😱','🤗','😇','🤩','🤝','👀','✅','❌','⭐','✨','💪','👎','🫶','🥳','😋','🤭','🫡','💀','🙈','😤']

export function messageReceipt(message: ChatMessage, deliveredAt: number, readAt: number, showRead: boolean): 'pending'|'sent'|'delivered'|'read' {
  const stamp = timestampToMillis(message.createdAt)
  if (message.pending || !stamp) return 'pending'
  if (showRead && readAt >= stamp) return 'read'
  return Math.max(deliveredAt, readAt) >= stamp ? 'delivered' : 'sent'
}

export function chatDayLabel(value: unknown,language:"en"|"fr"="en"): string {
  const stamp=timestampToMillis(value)
  if(!stamp)return ''
  const date=new Date(stamp),today=new Date(),yesterday=new Date()
  yesterday.setDate(today.getDate()-1)
  if(date.toDateString()===today.toDateString())return language==='fr'?'Aujourd’hui':'Today'
  if(date.toDateString()===yesterday.toDateString())return language==='fr'?'Hier':'Yesterday'
  return new Intl.DateTimeFormat(language==='fr'?'fr':undefined,{year:'numeric',month:'short',day:'numeric'}).format(date)
}
