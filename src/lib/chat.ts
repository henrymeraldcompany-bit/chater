export type ChatUser = {
  uid: string
  username: string
  displayName: string
  photoURL: string
}

export type MomentReplyContext = {
  momentId: string
  ownerUid: string
  mediaType: 'image' | 'video' | 'audio'
  caption: string
}

export function isMomentReplyContext(value: unknown): value is MomentReplyContext {
  if (!value || typeof value !== 'object') return false
  const context = value as Record<string, unknown>
  return typeof context.momentId === 'string' && context.momentId.length > 0 &&
    typeof context.ownerUid === 'string' && context.ownerUid.length > 0 &&
    (context.mediaType === 'image' || context.mediaType === 'video' || context.mediaType === 'audio') &&
    typeof context.caption === 'string' && context.caption.length <= 180
}

export type ChatMessage = {
  id: string
  senderId: string
  recipientId: string
  text: string
  createdAt: unknown
  deliveredAt?: unknown
  editedAt?: unknown
  deletedForEveryone?: boolean
  pinned?: boolean
  replyTo?: { messageId: string; senderId: string; senderName: string; text: string }
  forwardedFrom?: { messageId: string; senderId: string }
  momentReply?: MomentReplyContext
}

export type ChatConversation = {
  id: string
  user: ChatUser
  lastMessageText: string
  lastMessageSenderId: string
  lastMessageAt: unknown
  muted?: boolean
  unread?: boolean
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
