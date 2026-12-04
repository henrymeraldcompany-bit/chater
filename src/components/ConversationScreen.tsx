import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  ArrowLeft, ArrowUpRight, Bookmark, Check, ChevronLeft, ChevronRight, CirclePlay, Download,
  Flag, FolderOpen, Forward, ImagePlus, MessageCircle, MoreVertical, Palette, Pencil,
  Pin, Search, ShieldBan, ShieldCheck, Smartphone, Trash2, UserRound, Volume2, VolumeX, X
} from 'lucide-react'
import {
  addDoc, collection, deleteDoc, doc, getDoc, getDocs, limit, onSnapshot, orderBy,
  query as firestoreQuery, runTransaction, serverTimestamp, setDoc, updateDoc, where
} from 'firebase/firestore'
import { firestoreDb } from '../lib/firebase'
import { createConversationId, isMomentReplyContext, isValidChatMessage, normalizeChatMessage, timestampToMillis, type ChatMessage, type ChatUser } from '../lib/chat'
import { isChaterMediaUrl } from '../lib/media'

type ConversationScreenProps = {
  currentUserId: string
  target: ChatUser
  isBlocked: boolean
  onClose: () => void
  onBlock: (targetUid: string) => Promise<void>
  onUnblock: (targetUid: string) => Promise<void>
  generalWallpaper?: string
  generalWallpaperImageUrl?: string
  onWallpaperUpload?: (file: File, conversationId: string) => Promise<string>
  onWallpaperDelete?: (mediaUrl: string) => Promise<void>
}

type MenuPage = 'main' | 'more' | 'theme' | 'saved'
type ChatTheme = 'default' | 'midnight' | 'forest' | 'rose' | 'custom'
type SavedChatMessage = { id: string; conversationId: string; sourceMessageId: string; senderUid: string; text: string; note: string }

const REACTION_EMOJIS = ['👍', '❤️', '😂', '😮', '🙏'] as const

const chatThemes: { id: ChatTheme; label: string }[] = [
  { id: 'default', label: 'Default' },
  { id: 'midnight', label: 'Midnight' },
  { id: 'forest', label: 'Forest' },
  { id: 'rose', label: 'Rose' },
  { id: 'custom', label: 'Custom image' }
]

function formatMessageTime(value: unknown): string {
  const millis = timestampToMillis(value)
  if (!millis) return ''
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date(millis))
}

function chatPreferenceKey(userId: string, conversationId: string): string {
  return 'chater:chat-theme:' + userId + ':' + conversationId
}

function readChatTheme(userId: string, conversationId: string): ChatTheme {
  try {
    const stored = window.localStorage.getItem(chatPreferenceKey(userId, conversationId))
    return chatThemes.some(theme => theme.id === stored) ? stored as ChatTheme : 'default'
  } catch {
    return 'default'
  }
}

function readChatThemeImage(userId: string, conversationId: string): string {
  try {
    const stored = window.localStorage.getItem('chater:chat-theme-image:' + userId + ':' + conversationId) || ''
    return isChaterMediaUrl(stored) ? stored : ''
  } catch {
    return ''
  }
}

function readMutedPreference(userId: string, conversationId: string): boolean {
  try {
    return window.localStorage.getItem('chater:chat-muted:' + userId + ':' + conversationId) === 'true'
  } catch {
    return false
  }
}

function readChatClearBefore(conversationId: string): number {
  try {
    const stored = Number(window.localStorage.getItem('chater:chat-cleared-at:' + conversationId) || 0)
    return Number.isFinite(stored) && stored > 0 ? stored : 0
  } catch {
    return 0
  }
}

export default function ConversationScreen({
  currentUserId,
  target,
  isBlocked,
  onClose,
  onBlock,
  onUnblock,
  generalWallpaper = 'default',
  generalWallpaperImageUrl = '',
  onWallpaperUpload,
  onWallpaperDelete
}: ConversationScreenProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [messageDraft, setMessageDraft] = useState('')
  const [messagesBusy, setMessagesBusy] = useState(true)
  const [messageSending, setMessageSending] = useState(false)
  const [messageNotice, setMessageNotice] = useState('')
  const [messageRequestStatus, setMessageRequestStatus] = useState<'none' | 'pending' | 'accepted' | 'rejected'>('none')
  const [messageRequestFromCurrentUser, setMessageRequestFromCurrentUser] = useState(false)
  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null)
  const [editingMessageId, setEditingMessageId] = useState('')
  const [editingMessageDraft, setEditingMessageDraft] = useState('')
  const [selectedMessageId, setSelectedMessageId] = useState('')
  const [messageReactions, setMessageReactions] = useState<Record<string, { userId: string; emoji: string }[]>>({})
  const [forwardingMessage, setForwardingMessage] = useState<ChatMessage | null>(null)
  const [forwardTargets, setForwardTargets] = useState<ChatUser[]>([])
  const [forwardTargetsBusy, setForwardTargetsBusy] = useState(false)
  const [forwardSending, setForwardSending] = useState(false)
  const [savedMessages, setSavedMessages] = useState<SavedChatMessage[]>([])
  const [savedMessagesBusy, setSavedMessagesBusy] = useState(false)
  const [blockConfirmOpen, setBlockConfirmOpen] = useState(false)
  const [blockBusy, setBlockBusy] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [menuPage, setMenuPage] = useState<MenuPage>('main')
  const [contactInfoOpen, setContactInfoOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [messageSearch, setMessageSearch] = useState('')
  const [reportOpen, setReportOpen] = useState(false)
  const [reportReason, setReportReason] = useState('spam')
  const [reportBusy, setReportBusy] = useState(false)
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false)
  const [clearBusy, setClearBusy] = useState(false)
  const [chatTheme, setChatTheme] = useState<ChatTheme>(() => readChatTheme(currentUserId, createConversationId(currentUserId, target.uid)))
  const [chatThemeImageUrl, setChatThemeImageUrl] = useState(() => readChatThemeImage(currentUserId, createConversationId(currentUserId, target.uid)))
  const [wallpaperUploadBusy, setWallpaperUploadBusy] = useState(false)
  const [muted, setMuted] = useState(() => readMutedPreference(currentUserId, createConversationId(currentUserId, target.uid)))
  const [otherTyping, setOtherTyping] = useState(false)
  const [otherLastReadMessageId, setOtherLastReadMessageId] = useState('')
  const [clearBefore, setClearBefore] = useState(() => readChatClearBefore(createConversationId(currentUserId, target.uid)))
  const messageEndRef = useRef<HTMLDivElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const chatWallpaperInputRef = useRef<HTMLInputElement | null>(null)
  const messagePressTimerRef = useRef<number | null>(null)
  const otherTypingTimerRef = useRef<number | null>(null)
  const lastReadReceiptMessageRef = useRef('')
  const conversationId = createConversationId(currentUserId, target.uid)
  const messageIdsKey = messages.map(message => message.id).join('|')

  // Keep the fixed chat panel inside Android's visible viewport when the
  // software keyboard opens. visualViewport changes even when 100dvh does not.
  useEffect(() => {
    const root = document.documentElement
    const updateVisibleViewport = () => {
      const viewport = window.visualViewport
      const height = Math.max(240, Math.round(viewport?.height ?? window.innerHeight))
      const offsetTop = Math.max(0, Math.round(viewport?.offsetTop ?? 0))
      root.style.setProperty('--chater-visual-viewport-height', height + 'px')
      root.style.setProperty('--chater-visual-viewport-top', offsetTop + 'px')
    }
    updateVisibleViewport()
    const viewport = window.visualViewport
    viewport?.addEventListener('resize', updateVisibleViewport)
    viewport?.addEventListener('scroll', updateVisibleViewport)
    window.addEventListener('resize', updateVisibleViewport)
    return () => {
      viewport?.removeEventListener('resize', updateVisibleViewport)
      viewport?.removeEventListener('scroll', updateVisibleViewport)
      window.removeEventListener('resize', updateVisibleViewport)
      root.style.removeProperty('--chater-visual-viewport-height')
      root.style.removeProperty('--chater-visual-viewport-top')
    }
  }, [])

  useEffect(() => {
    const image = readChatThemeImage(currentUserId, conversationId)
    const theme = readChatTheme(currentUserId, conversationId)
    setChatTheme(theme)
    setChatThemeImageUrl(image)
    setMuted(readMutedPreference(currentUserId, conversationId))
    setClearBefore(readChatClearBefore(conversationId))
    lastReadReceiptMessageRef.current = ''
    if (!firestoreDb) return
    let active = true
    void getDoc(doc(firestoreDb, 'users', currentUserId, 'conversationStates', conversationId)).then(snapshot => {
      if (!active || !snapshot.exists()) return
      const savedState = snapshot.data() as Record<string, unknown>
      setMuted(savedState.muted === true)
      try {
        window.localStorage.setItem('chater:chat-muted:' + currentUserId + ':' + conversationId, String(savedState.muted === true))
      } catch { /* Firestore remains the source of truth. */ }
    }).catch(() => {
      // Keep the device-scoped cached state if the account preference cannot load.
    })
    void getDoc(doc(firestoreDb, 'users', currentUserId, 'chatPreferences', conversationId)).then(snapshot => {
      if (!active || !snapshot.exists()) return
      const saved = snapshot.data() as Record<string, unknown>
      const savedTheme = chatThemes.some(item => item.id === saved.theme) ? saved.theme as ChatTheme : theme
      const savedImage = isChaterMediaUrl(saved.imageUrl) ? saved.imageUrl : image
      setChatTheme(savedTheme)
      setChatThemeImageUrl(savedImage)
      try {
        window.localStorage.setItem(chatPreferenceKey(currentUserId, conversationId), savedTheme)
        const key = 'chater:chat-theme-image:' + currentUserId + ':' + conversationId
        if (savedImage) window.localStorage.setItem(key, savedImage)
        else window.localStorage.removeItem(key)
      } catch { /* Firestore remains the source of truth. */ }
    }).catch(() => {
      // Local account-scoped preferences remain available if chat preference rules are not published yet.
    })
    return () => { active = false }
  }, [currentUserId, conversationId])

  useEffect(() => {
    if (!menuOpen) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false)
        setMenuPage('main')
      }
    }
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && menuRef.current && !menuRef.current.contains(event.target)) {
        setMenuOpen(false)
        setMenuPage('main')
      }
    }
    document.addEventListener('keydown', closeOnEscape)
    document.addEventListener('pointerdown', closeOutside)
    return () => {
      document.removeEventListener('keydown', closeOnEscape)
      document.removeEventListener('pointerdown', closeOutside)
    }
  }, [menuOpen])

  useEffect(() => {
    const handleAndroidBack = (event: Event) => {
      let handled = true
      if (clearConfirmOpen) {
        setClearConfirmOpen(false)
      } else if (reportOpen) {
        setReportOpen(false)
      } else if (blockConfirmOpen) {
        setBlockConfirmOpen(false)
      } else if (searchOpen) {
        setSearchOpen(false)
        setMessageSearch('')
      } else if (menuOpen) {
        if (menuPage !== 'main') setMenuPage('main')
        else setMenuOpen(false)
      } else if (contactInfoOpen) {
        setContactInfoOpen(false)
      } else {
        handled = false
      }
      if (handled) event.preventDefault()
    }

    window.addEventListener('chater:android-back', handleAndroidBack)
    return () => window.removeEventListener('chater:android-back', handleAndroidBack)
  }, [blockConfirmOpen, clearConfirmOpen, contactInfoOpen, menuOpen, menuPage, reportOpen, searchOpen])

  useEffect(() => {
    if (!firestoreDb) {
      setMessageRequestStatus('none')
      setMessageRequestFromCurrentUser(false)
      return
    }

    let incoming: Record<string, unknown> | null = null
    let outgoing: Record<string, unknown> | null = null
    const applyRequestState = () => {
      const request = outgoing || incoming
      if (!request) {
        setMessageRequestStatus('none')
        setMessageRequestFromCurrentUser(false)
        return
      }
      const status = request.status
      setMessageRequestStatus(status === 'pending' || status === 'accepted' || status === 'rejected' ? status : 'none')
      setMessageRequestFromCurrentUser(Boolean(outgoing))
    }
    const incomingRef = doc(firestoreDb, 'users', currentUserId, 'messageRequests', target.uid)
    const outgoingRef = doc(firestoreDb, 'users', currentUserId, 'sentMessageRequests', target.uid)
    const readRequestSnapshot = (snapshot: { exists?: () => boolean; data?: () => unknown }) => {
      if (typeof snapshot.exists === 'function' && !snapshot.exists()) return null
      if (typeof snapshot.data !== 'function') return null
      const data = snapshot.data()
      return data && typeof data === 'object' ? data as Record<string, unknown> : null
    }
    const unsubscribeIncoming = onSnapshot(incomingRef, snapshot => {
      incoming = readRequestSnapshot(snapshot)
      applyRequestState()
    }, () => {
      setMessageNotice('Incoming message request status could not be loaded. Check your connection and Firestore Rules.')
    })
    const unsubscribeOutgoing = onSnapshot(outgoingRef, snapshot => {
      outgoing = readRequestSnapshot(snapshot)
      applyRequestState()
    }, () => {
      setMessageNotice('Sent message request status could not be loaded. Check your connection and Firestore Rules.')
    })
    return () => {
      unsubscribeIncoming()
      unsubscribeOutgoing()
    }
  }, [currentUserId, target.uid])

  useEffect(() => {
    if (!firestoreDb) {
      setMessagesBusy(false)
      setMessageNotice('Chater cannot connect to its message database right now.')
      return
    }
    setMessages([])
    setMessagesBusy(true)
    const messagesQuery = firestoreQuery(
      collection(firestoreDb, 'conversations', conversationId, 'messages'),
      orderBy('createdAt', 'asc')
    )
    return onSnapshot(messagesQuery, snapshot => {
      const nextMessages = snapshot.docs.map(item => {
        const data = item.data() as Record<string, unknown>
        return {
          id: item.id,
          senderId: typeof data.senderId === 'string' ? data.senderId : '',
          recipientId: typeof data.recipientId === 'string' ? data.recipientId : '',
          text: typeof data.text === 'string' ? data.text : '',
          createdAt: data.createdAt,
          deliveredAt: data.deliveredAt,
          editedAt: data.editedAt,
          deletedForEveryone: data.deletedForEveryone === true,
          pinned: data.pinned === true,
          ...(data.forwardedFrom && typeof data.forwardedFrom === 'object' ? { forwardedFrom: data.forwardedFrom as NonNullable<ChatMessage['forwardedFrom']> } : {}),
          ...(data.replyTo && typeof data.replyTo === 'object' ? { replyTo: data.replyTo as NonNullable<ChatMessage['replyTo']> } : {}),
          ...(isMomentReplyContext(data.momentReply) ? { momentReply: data.momentReply } : {})
        }
      }).filter(message => message.senderId && message.recipientId && message.text)
      setMessages(nextMessages)
      setMessagesBusy(false)
    }, () => {
      setMessagesBusy(false)
      setMessageNotice('This conversation could not be loaded. Publish Chater’s latest Firestore rules and try again.')
    })
  }, [conversationId])

  const hasActiveConversation = messages.length > 0 || messageRequestStatus === 'accepted'

  useEffect(() => {
    if (!firestoreDb || !hasActiveConversation || !messages.length || messageRequestStatus === 'pending' || messageRequestStatus === 'rejected') return
    const latestMessage = messages[messages.length - 1]
    if (!latestMessage || lastReadReceiptMessageRef.current === latestMessage.id) return
    lastReadReceiptMessageRef.current = latestMessage.id
    void Promise.all([
      setDoc(doc(firestoreDb, 'conversations', conversationId, 'readReceipts', currentUserId), {
        uid: currentUserId,
        lastReadMessageId: latestMessage.id,
        readAt: serverTimestamp()
      }, { merge: true }),
      setDoc(doc(firestoreDb, 'users', currentUserId, 'conversationStates', conversationId), {
        readAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      }, { merge: true })
    ]).catch(() => {
      lastReadReceiptMessageRef.current = ''
    })
  }, [conversationId, currentUserId, hasActiveConversation, messageRequestStatus, messages])

  useEffect(() => {
    if (!firestoreDb || !hasActiveConversation || messageRequestStatus === 'pending' || messageRequestStatus === 'rejected') {
      setOtherLastReadMessageId('')
      setOtherTyping(false)
      return
    }
    const receiptRef = doc(firestoreDb, 'conversations', conversationId, 'readReceipts', target.uid)
    const typingRef = doc(firestoreDb, 'conversations', conversationId, 'typing', target.uid)
    const unsubscribeReceipt = onSnapshot(receiptRef, snapshot => {
      const data = snapshot.exists() ? snapshot.data() as Record<string, unknown> : {}
      setOtherLastReadMessageId(typeof data.lastReadMessageId === 'string' ? data.lastReadMessageId : '')
    }, () => setOtherLastReadMessageId(''))
    const unsubscribeTyping = onSnapshot(typingRef, snapshot => {
      const data = snapshot.exists() ? snapshot.data() as Record<string, unknown> : {}
      const updatedAt = timestampToMillis(data.updatedAt)
      const isFresh = updatedAt > 0 && Date.now() - updatedAt < 8000
      setOtherTyping(data.isTyping === true && isFresh)
      if (otherTypingTimerRef.current !== null) window.clearTimeout(otherTypingTimerRef.current)
      if (data.isTyping === true && isFresh) {
        otherTypingTimerRef.current = window.setTimeout(() => setOtherTyping(false), Math.max(100, 8000 - (Date.now() - updatedAt)))
      }
    }, () => setOtherTyping(false))
    return () => {
      unsubscribeReceipt()
      unsubscribeTyping()
      if (otherTypingTimerRef.current !== null) window.clearTimeout(otherTypingTimerRef.current)
    }
  }, [conversationId, hasActiveConversation, messageRequestStatus, target.uid])

  useEffect(() => {
    if (!firestoreDb) return
    const typingRef = doc(firestoreDb, 'conversations', conversationId, 'typing', currentUserId)
    const active = hasActiveConversation && !isBlocked &&
      messageRequestStatus !== 'pending' && messageRequestStatus !== 'rejected' &&
      messageDraft.trim().length > 0
    if (!active) {
      void setDoc(typingRef, { uid: currentUserId, isTyping: false, updatedAt: serverTimestamp() }, { merge: true }).catch(() => undefined)
      return
    }
    const timer = window.setTimeout(() => {
      void setDoc(typingRef, { uid: currentUserId, isTyping: true, updatedAt: serverTimestamp() }, { merge: true }).catch(() => undefined)
    }, 300)
    return () => window.clearTimeout(timer)
  }, [conversationId, currentUserId, hasActiveConversation, isBlocked, messageDraft, messageRequestStatus])

  useEffect(() => {
    const db = firestoreDb
    if (!db) {
      setSavedMessages([])
      setSavedMessagesBusy(false)
      return
    }
    setSavedMessagesBusy(true)
    const savedQuery = firestoreQuery(
      collection(db, 'users', currentUserId, 'savedMessages'),
      orderBy('createdAt', 'desc'),
      limit(100)
    )
    return onSnapshot(savedQuery, snapshot => {
      setSavedMessages(snapshot.docs.map(item => {
        const data = item.data() as Record<string, unknown>
        return {
          id: item.id,
          conversationId: typeof data.conversationId === 'string' ? data.conversationId : '',
          sourceMessageId: typeof data.sourceMessageId === 'string' ? data.sourceMessageId : '',
          senderUid: typeof data.senderUid === 'string' ? data.senderUid : '',
          text: typeof data.text === 'string' ? data.text : '',
          note: typeof data.note === 'string' ? data.note : ''
        }
      }).filter(item => item.conversationId === conversationId))
      setSavedMessagesBusy(false)
    }, () => {
      setSavedMessages([])
      setSavedMessagesBusy(false)
      setMessageNotice('Saved messages could not be loaded. Check Firestore Rules and your connection.')
    })
  }, [conversationId, currentUserId])

  useEffect(() => {
    const db = firestoreDb
    if (!db || !messages.length) return
    const undelivered = messages.filter(message =>
      message.senderId !== currentUserId && message.deliveredAt == null
    )
    if (!undelivered.length) return
    void Promise.all(undelivered.map(message => updateDoc(
      doc(db, 'conversations', conversationId, 'messages', message.id),
      { deliveredAt: serverTimestamp() }
    ).catch(() => undefined)))
  }, [conversationId, currentUserId, messages])

  useEffect(() => {
    messageEndRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'end' })
  }, [messages])

  useEffect(() => {
    const db = firestoreDb
    if (!db || !messageIdsKey) {
      setMessageReactions({})
      return
    }
    const messageIds = messageIdsKey.split('|')
    const unsubscribers = messageIds.map(messageId => onSnapshot(
      collection(db, 'conversations', conversationId, 'messages', messageId, 'reactions'),
      snapshot => {
        const reactions = snapshot.docs.map(item => {
          const data = item.data() as Record<string, unknown>
          return {
            userId: typeof data.userId === 'string' ? data.userId : item.id,
            emoji: typeof data.emoji === 'string' ? data.emoji : ''
          }
        }).filter(item => item.emoji && item.userId)
        setMessageReactions(current => ({ ...current, [messageId]: reactions }))
      },
      () => setMessageReactions(current => ({ ...current, [messageId]: [] }))
    ))
    return () => unsubscribers.forEach(unsubscribe => unsubscribe())
  }, [conversationId, messageIdsKey])


  const closeMenu = () => {
    setMenuOpen(false)
    setMenuPage('main')
  }

  const handleSendMessage = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!firestoreDb || isBlocked || messageSending || !isValidChatMessage(messageDraft)) return
    const text = normalizeChatMessage(messageDraft)
    setMessageSending(true)
    setMessageNotice('')
    try {
      const db = firestoreDb
      const conversationRef = doc(db, 'conversations', conversationId)
      const messageRef = doc(collection(db, 'conversations', conversationId, 'messages'))
      const incomingRequestRef = doc(db, 'users', currentUserId, 'messageRequests', target.uid)
      const outgoingRequestRef = doc(db, 'users', currentUserId, 'sentMessageRequests', target.uid)
      const participants = [currentUserId, target.uid].sort()
      const result = await runTransaction(db, async transaction => {
        const [conversationSnapshot, incomingRequestSnapshot, outgoingRequestSnapshot] = await Promise.all([
          transaction.get(conversationRef),
          transaction.get(incomingRequestRef),
          transaction.get(outgoingRequestRef)
        ])
        const messageSummary = text.replace(/\\s+/g, ' ').slice(0, 180)
        const latestMessage = {
          lastMessageText: messageSummary,
          lastMessageSenderId: currentUserId,
          lastMessageAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        }
        if (!conversationSnapshot.exists()) {
          const requestSnapshot = incomingRequestSnapshot.exists() ? incomingRequestSnapshot : outgoingRequestSnapshot
          if (!requestSnapshot.exists()) {
            const requestData = {
              senderUid: currentUserId,
              recipientUid: target.uid,
              conversationId,
              previewText: messageSummary,
              messageText: text,
              status: 'pending',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp()
            }
            transaction.set(doc(db, 'users', target.uid, 'messageRequests', currentUserId), requestData)
            transaction.set(doc(db, 'users', currentUserId, 'sentMessageRequests', target.uid), requestData)
            return 'requested'
          }
          const requestStatus = requestSnapshot.data()?.status
          if (requestStatus === 'pending') return 'pending'
          if (requestStatus === 'rejected') return 'rejected'
          if (requestStatus !== 'accepted') throw new Error('This message request is not available.')
          transaction.set(conversationRef, {
            participants,
            createdAt: serverTimestamp(),
            ...latestMessage
          })
        } else {
          const existingParticipants = conversationSnapshot.data()?.participants
          if (!Array.isArray(existingParticipants) ||
            existingParticipants.length !== 2 ||
            !participants.every(uid => existingParticipants.includes(uid))) {
            throw new Error('This conversation is not available for these accounts.')
          }
          transaction.update(conversationRef, latestMessage)
        }
        transaction.set(messageRef, {
          senderId: currentUserId,
          recipientId: target.uid,
          text,
          createdAt: serverTimestamp(),
          ...(replyingTo ? {
            replyTo: {
              messageId: replyingTo.id,
              senderId: replyingTo.senderId,
              senderName: replyingTo.senderId === currentUserId ? 'You' : target.displayName,
              text: replyingTo.deletedForEveryone ? 'This message was deleted' : replyingTo.text.slice(0, 300)
            }
          } : {})
        })
        return 'sent'
      })
      if (result === 'requested') {
        setMessageDraft('')
        setMessageNotice('Your message request has been sent. The recipient must accept it before the conversation can begin.')
        return
      }
      if (result === 'pending') {
        setMessageNotice('Your message request is still waiting for the recipient.')
        return
      }
      if (result === 'rejected') {
        setMessageNotice('This message request was declined. You cannot send another message in this conversation.')
        return
      }
      setMessageDraft('')
      setReplyingTo(null)
    } catch (error) {
      const code = typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code || '')
        : ''
      setMessageNotice(code === 'permission-denied'
        ? 'This message was not sent. The recipient may have blocked your account, or the latest Firestore rules have not been published yet.'
        : error instanceof Error && error.message
          ? error.message
          : 'Your message could not be sent. Check your connection and try again.')
    } finally {
      setMessageSending(false)
    }
  }

  const handleMessageRequestDecision = async (status: 'accepted' | 'rejected') => {
    if (!firestoreDb || messageRequestFromCurrentUser || messageRequestStatus !== 'pending') return
    setMessageSending(true)
    setMessageNotice('')
    try {
      const db = firestoreDb
      const incomingRef = doc(db, 'users', currentUserId, 'messageRequests', target.uid)
      const outgoingRef = doc(db, 'users', target.uid, 'sentMessageRequests', currentUserId)
      const existingConversationRef = doc(db, 'conversations', conversationId)
      const firstMessageRef = doc(collection(db, 'conversations', conversationId, 'messages'))
      await runTransaction(db, async transaction => {
        const [incomingSnapshot, outgoingSnapshot, conversationSnapshot] = await Promise.all([
          transaction.get(incomingRef),
          transaction.get(outgoingRef),
          transaction.get(existingConversationRef)
        ])
        if (!incomingSnapshot.exists() || !outgoingSnapshot.exists()) {
          throw new Error('The original message request could not be found.')
        }
        const incomingData = incomingSnapshot.data() as Record<string, unknown>
        if (incomingData.status !== 'pending') return
        const momentReply = isMomentReplyContext(incomingData.momentReply)
          ? { momentReply: incomingData.momentReply }
          : {}
        const now = serverTimestamp()
        transaction.update(incomingRef, { status, updatedAt: now })
        transaction.update(outgoingRef, { status, updatedAt: now })
        if (status === 'accepted' && !conversationSnapshot.exists()) {
          const initialText = typeof incomingData.messageText === 'string'
            ? incomingData.messageText
            : typeof incomingData.previewText === 'string' ? incomingData.previewText : ''
          if (!initialText.trim()) throw new Error('This message request has no message content.')
          const summary = initialText.replace(/\\s+/g, ' ').slice(0, 180)
          transaction.set(existingConversationRef, {
            participants: [currentUserId, target.uid].sort(),
            createdAt: now,
            updatedAt: now,
            lastMessageText: summary,
            lastMessageSenderId: target.uid,
            lastMessageAt: now
          })
          transaction.set(firstMessageRef, {
            senderId: target.uid,
            recipientId: currentUserId,
            text: initialText,
            createdAt: now,
            ...momentReply
          })
        }
      })
      setMessageNotice(status === 'accepted'
        ? 'Message request accepted. The original message is now in your conversation.'
        : 'Message request declined.')
    } catch {
      setMessageNotice('Chater could not update this message request. Check your connection and Firestore Rules.')
    } finally {
      setMessageSending(false)
    }
  }

  const clearMessagePressTimer = () => {
    if (messagePressTimerRef.current !== null) {
      window.clearTimeout(messagePressTimerRef.current)
      messagePressTimerRef.current = null
    }
  }

  const startMessagePressTimer = (messageId: string) => {
    clearMessagePressTimer()
    messagePressTimerRef.current = window.setTimeout(() => {
      setSelectedMessageId(messageId)
      messagePressTimerRef.current = null
    }, 520)
  }

  const toggleMessageReaction = async (message: ChatMessage, emoji: string) => {
    if (!firestoreDb) return
    const reactionRef = doc(firestoreDb, 'conversations', conversationId, 'messages', message.id, 'reactions', currentUserId)
    const existing = (messageReactions[message.id] || []).find(item => item.userId === currentUserId)
    try {
      if (existing?.emoji === emoji) {
        await deleteDoc(reactionRef)
      } else {
        await setDoc(reactionRef, { userId: currentUserId, emoji, updatedAt: serverTimestamp() })
      }
      setSelectedMessageId('')
    } catch {
      setMessageNotice('Your reaction could not be saved. Check your connection and Firestore Rules.')
    }
  }

  const saveMessageEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const nextText = normalizeChatMessage(editingMessageDraft)
    if (!firestoreDb || !editingMessageId || !isValidChatMessage(nextText)) return
    try {
      await updateDoc(doc(firestoreDb, 'conversations', conversationId, 'messages', editingMessageId), {
        text: nextText,
        editedAt: serverTimestamp()
      })
      setEditingMessageId('')
      setEditingMessageDraft('')
      setSelectedMessageId('')
      setMessageNotice('Message edited.')
    } catch {
      setMessageNotice('This message could not be edited. Only its sender can edit it.')
    }
  }

  const deleteMessageForEveryone = async (message: ChatMessage) => {
    if (!firestoreDb || message.senderId !== currentUserId) return
    try {
      await updateDoc(doc(firestoreDb, 'conversations', conversationId, 'messages', message.id), {
        deletedForEveryone: true,
        deletedAt: serverTimestamp()
      })
      setSelectedMessageId('')
      setMessageNotice('Message deleted for everyone.')
    } catch {
      setMessageNotice('This message could not be deleted. Only its sender can delete it.')
    }
  }

  const togglePinnedMessage = async (message: ChatMessage) => {
    if (!firestoreDb) return
    try {
      await updateDoc(doc(firestoreDb, 'conversations', conversationId, 'messages', message.id), {
        pinned: !message.pinned
      })
      setSelectedMessageId('')
    } catch {
      setMessageNotice('This message could not be pinned.')
    }
  }

  const openForwardPicker = async (message: ChatMessage) => {
    const db = firestoreDb
    if (!db || message.deletedForEveryone) return
    setForwardingMessage(message)
    setForwardTargets([])
    setForwardTargetsBusy(true)
    setSelectedMessageId('')
    try {
      const snapshot = await getDocs(firestoreQuery(
        collection(db, 'conversations'),
        where('participants', 'array-contains', currentUserId)
      ))
      const otherIds = [...new Set(snapshot.docs.flatMap(item => {
        const participants = item.data().participants
        return Array.isArray(participants)
          ? participants.filter((uid): uid is string => typeof uid === 'string' && uid !== currentUserId)
          : []
      }))].filter(uid => uid !== target.uid)
      const profiles = await Promise.all(otherIds.map(async uid => {
        const profileSnapshot = await getDoc(doc(db, 'users', uid))
        if (!profileSnapshot.exists()) return null
        const data = profileSnapshot.data() as Record<string, unknown>
        return {
          uid,
          username: typeof data.username === 'string' ? data.username : '',
          displayName: typeof data.displayName === 'string' && data.displayName.trim() ? data.displayName.trim() : 'Chater member',
          photoURL: isChaterMediaUrl(data.photoURL) ? data.photoURL : ''
        } satisfies ChatUser
      }))
      setForwardTargets(profiles.filter((item): item is ChatUser => item !== null))
    } catch {
      setMessageNotice('Existing chats could not be loaded for forwarding. Check your connection and Firestore Rules.')
    } finally {
      setForwardTargetsBusy(false)
    }
  }

  const forwardMessageTo = async (destination: ChatUser) => {
    const db = firestoreDb
    const original = forwardingMessage
    if (!db || !original || original.deletedForEveryone || destination.uid === currentUserId) return
    setForwardSending(true)
    try {
      const destinationConversationId = createConversationId(currentUserId, destination.uid)
      const conversationRef = doc(db, 'conversations', destinationConversationId)
      const messageRef = doc(collection(db, 'conversations', destinationConversationId, 'messages'))
      const forwardedText = original.text
      await runTransaction(db, async transaction => {
        const snapshot = await transaction.get(conversationRef)
        if (!snapshot.exists()) throw new Error('Forwarding is available only in existing accepted conversations.')
        const participants = snapshot.data()?.participants
        if (!Array.isArray(participants) || participants.length !== 2 ||
          !participants.includes(currentUserId) || !participants.includes(destination.uid)) {
          throw new Error('This destination conversation is not available.')
        }
        const summary = ('↪ ' + forwardedText.replace(/\\s+/g, ' ')).slice(0, 180)
        transaction.update(conversationRef, {
          lastMessageText: summary,
          lastMessageSenderId: currentUserId,
          lastMessageAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        })
        transaction.set(messageRef, {
          senderId: currentUserId,
          recipientId: destination.uid,
          text: forwardedText,
          forwardedFrom: {
            messageId: original.id,
            senderId: original.senderId
          },
          createdAt: serverTimestamp()
        })
      })
      setForwardingMessage(null)
      setMessageNotice('Message forwarded to ' + destination.displayName + '.')
    } catch (error) {
      setMessageNotice(error instanceof Error ? error.message : 'This message could not be forwarded.')
    } finally {
      setForwardSending(false)
    }
  }

  const saveMessageForLater = async (message: ChatMessage) => {
    const db = firestoreDb
    if (!db || message.deletedForEveryone) return
    const savedId = encodeURIComponent(conversationId + '_' + message.id)
    try {
      const savedRef = doc(db, 'users', currentUserId, 'savedMessages', savedId)
      const existing = await getDoc(savedRef)
      if (existing.exists()) {
        setSelectedMessageId('')
        setMessageNotice('This message is already in your private saved list.')
        return
      }
      await setDoc(savedRef, {
        conversationId, sourceMessageId: message.id, senderUid: message.senderId,
        text: message.text, note: '', createdAt: serverTimestamp(), updatedAt: serverTimestamp()
      })
      setSelectedMessageId('')
      setMessageNotice('Message saved privately to your Chater account.')
    } catch {
      setMessageNotice('This message could not be saved. Check your connection and Firestore Rules.')
    }
  }

  const updateSavedMessageNote = async (saved: SavedChatMessage, note: string) => {
    const db = firestoreDb
    if (!db || note.length > 1200) return
    try {
      await updateDoc(doc(db, 'users', currentUserId, 'savedMessages', saved.id), { note, updatedAt: serverTimestamp() })
      setMessageNotice('Your private note has been saved.')
    } catch {
      setMessageNotice('Your private note could not be saved. Check your connection and Firestore Rules.')
    }
  }

  const removeSavedMessage = async (saved: SavedChatMessage) => {
    const db = firestoreDb
    if (!db) return
    try {
      await deleteDoc(doc(db, 'users', currentUserId, 'savedMessages', saved.id))
      setMessageNotice('Message removed from your private saved list.')
    } catch {
      setMessageNotice('This saved message could not be removed.')
    }
  }

  const handleBlockAction = async () => {
    setBlockBusy(true)
    setMessageNotice('')
    try {
      if (isBlocked) await onUnblock(target.uid)
      else await onBlock(target.uid)
      setBlockConfirmOpen(false)
      setMessageNotice(isBlocked
        ? 'You have unblocked @' + target.username + '.'
        : '@' + target.username + ' can no longer contact you on Chater.')
    } catch {
      setMessageNotice('Chater could not update your block list. Check your connection and try again.')
    } finally {
      setBlockBusy(false)
    }
  }

  const handleReport = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!firestoreDb || reportBusy) return
    setReportBusy(true)
    try {
      await addDoc(collection(firestoreDb, 'reports'), {
        reporterUid: currentUserId,
        reportedUid: target.uid,
        conversationId,
        reason: reportReason,
        createdAt: serverTimestamp()
      })
      setReportOpen(false)
      setMessageNotice('Thank you. Your report has been submitted for review.')
    } catch {
      setMessageNotice('Your report could not be submitted. Publish Chater’s latest Firestore rules and try again.')
    } finally {
      setReportBusy(false)
    }
  }

  const handleClearChat = async () => {
    if (clearBusy) return
    setClearBusy(true)
    setMessageNotice('')
    try {
      // Clear only this member's local view. Never delete the shared message
      // documents or erase the other participant's copy of the conversation.
      const clearedAt = Date.now()
      window.localStorage.setItem('chater:chat-cleared-at:' + conversationId, String(clearedAt))
      setClearBefore(clearedAt)
      setClearConfirmOpen(false)
      setMessageNotice('Chat cleared on this device. The other participant keeps their copy.')
    } catch {
      setMessageNotice('This device could not save the cleared-chat preference. Check your browser storage and try again.')
    } finally {
      setClearBusy(false)
    }
  }

  const handleExportChat = () => {
    const exported = messages.map(message => {
      const sender = message.senderId === currentUserId ? 'You' : target.displayName
      const timestamp = formatMessageTime(message.createdAt)
      return '[' + timestamp + '] ' + sender + ': ' + message.text
    }).join('\\n')
    const file = new Blob([exported || 'No messages in this conversation.'], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(file)
    const link = document.createElement('a')
    link.href = url
    link.download = 'chater-' + target.username + '-chat.txt'
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
    closeMenu()
    setMessageNotice('Chat export prepared.')
  }

  const saveChatAppearance = async (theme: ChatTheme, imageUrl: string): Promise<boolean> => {
    setChatTheme(theme)
    setChatThemeImageUrl(imageUrl)
    try {
      window.localStorage.setItem(chatPreferenceKey(currentUserId, conversationId), theme)
      const imageKey = 'chater:chat-theme-image:' + currentUserId + ':' + conversationId
      if (imageUrl) window.localStorage.setItem(imageKey, imageUrl)
      else window.localStorage.removeItem(imageKey)
    } catch {
      // Keep the selection active in this conversation if local storage is unavailable.
    }
    if (!firestoreDb) {
      setMessageNotice('This chat theme is active on this device, but cannot sync without the Chater database.')
      return false
    }
    try {
      await setDoc(doc(firestoreDb, 'users', currentUserId, 'chatPreferences', conversationId), {
        theme,
        imageUrl,
        updatedAt: serverTimestamp()
      }, { merge: true })
      setMessageNotice('This chat theme is saved to your Chater account.')
      return true
    } catch {
      setMessageNotice('This chat theme is active on this device, but could not sync to your account. Publish the latest Firestore rules and check your connection.')
      return false
    }
  }

  const handleThemeChange = async (theme: ChatTheme) => {
    await saveChatAppearance(theme, '')
    closeMenu()
  }

  const handleChatWallpaperFile = async (file: File) => {
    if (!onWallpaperUpload) {
      setMessageNotice('Image wallpapers are not configured yet.')
      return
    }
    setWallpaperUploadBusy(true)
    setMessageNotice('Uploading this chat wallpaper…')
    try {
      const previousImageUrl = chatThemeImageUrl
      const imageUrl = await onWallpaperUpload(file, conversationId)
      const saved = await saveChatAppearance('custom', imageUrl)
      if (saved && previousImageUrl && previousImageUrl !== imageUrl && onWallpaperDelete) {
        try {
          await onWallpaperDelete(previousImageUrl)
        } catch {
          setMessageNotice('Your new chat wallpaper is saved, but the previous image could not be cleaned up from Cloudflare R2.')
        }
      }
      closeMenu()
    } catch (error) {
      setMessageNotice(error instanceof Error ? error.message : 'The chat wallpaper could not be uploaded.')
    } finally {
      setWallpaperUploadBusy(false)
    }
  }

  const handleRemoveChatWallpaper = async () => {
    const previousImageUrl = chatThemeImageUrl
    const saved = await saveChatAppearance('default', '')
    if (!saved) return
    if (previousImageUrl && onWallpaperDelete) {
      setWallpaperUploadBusy(true)
      try {
        await onWallpaperDelete(previousImageUrl)
        setMessageNotice('Personal chat wallpaper removed and deleted from Cloudflare R2.')
      } catch (error) {
        setMessageNotice(error instanceof Error
          ? 'The wallpaper was removed from this chat, but its stored image could not be deleted: ' + error.message
          : 'The wallpaper was removed from this chat, but its stored image could not be deleted from Cloudflare R2.')
      } finally {
        setWallpaperUploadBusy(false)
      }
    }
    closeMenu()
  }

  const saveConversationState = async (updates: { muted?: boolean }) => {
    if (!firestoreDb) {
      setMessageNotice('Your chat preference could not sync because Chater is offline.')
      return false
    }
    try {
      await setDoc(doc(firestoreDb, 'users', currentUserId, 'conversationStates', conversationId), {
        ...updates,
        updatedAt: serverTimestamp()
      }, { merge: true })
      if (typeof updates.muted === 'boolean') {
        setMuted(updates.muted)
        try {
          window.localStorage.setItem('chater:chat-muted:' + currentUserId + ':' + conversationId, String(updates.muted))
        } catch { /* Firestore remains the source of truth. */ }
      }
      return true
    } catch {
      setMessageNotice('Your chat preference could not sync to your Chater account. Check your connection and Firestore Rules.')
      return false
    }
  }

  const handleMuteToggle = async () => {
    const nextMuted = !muted
    if (await saveConversationState({ muted: nextMuted })) {
      closeMenu()
      setMessageNotice(nextMuted ? 'This conversation is muted on your Chater account.' : 'This conversation is unmuted on your Chater account.')
    }
  }

  const visibleMessages = messages.filter(message => timestampToMillis(message.createdAt) > clearBefore)
  const filteredMessages = searchOpen && messageSearch.trim()
    ? visibleMessages.filter(message => message.text.toLowerCase().includes(messageSearch.trim().toLowerCase()))
    : visibleMessages

  const activeWallpaperImage = chatThemeImageUrl || (chatTheme === 'default' ? generalWallpaperImageUrl : '')
  const conversationThreadStyle = activeWallpaperImage
    ? { backgroundImage: `linear-gradient(#0005,#0005), url("${activeWallpaperImage}")`, backgroundSize: 'cover', backgroundPosition: 'center' }
    : undefined

  return <section className="public-profile-screen conversation-entry-screen live-conversation-screen" role="dialog" aria-modal="true" aria-label={'Conversation with ' + target.displayName} data-chat-theme={chatTheme} data-general-wallpaper={generalWallpaper}>
    <header className="public-profile-toolbar conversation-entry-toolbar">
      <button type="button" className="icon-button" aria-label="Back to chats" onClick={onClose}><ArrowLeft size={21}/></button>
      <span className="profile-avatar conversation-entry-avatar" aria-label={target.displayName + ' profile picture'}>
        {isChaterMediaUrl(target.photoURL) ? <img src={target.photoURL} alt="" /> : target.displayName.trim().charAt(0).toUpperCase()}
      </span>
      <div><strong>{target.displayName}</strong><span>@{target.username}</span></div>
      <div className="conversation-menu-anchor" ref={menuRef}>
        <button
          type="button"
          className="conversation-menu-trigger"
          aria-label="Chat options"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={() => { setMenuOpen(open => !open); setMenuPage('main') }}
        ><MoreVertical size={22}/></button>
        {menuOpen && <div className="conversation-dropdown" role="menu" aria-label="Chat options menu">
          {menuPage === 'main' && <>
            <button type="button" role="menuitem" onClick={() => { setContactInfoOpen(open => !open); closeMenu() }}><UserRound size={18}/>View contact</button>
            <button type="button" role="menuitem" onClick={() => { setSearchOpen(true); setMessageSearch(''); closeMenu() }}><Search size={18}/>Search</button>
            <button type="button" role="menuitem" onClick={() => { setReportOpen(true); closeMenu() }}><Flag size={18}/>Report</button>
            <button type="button" role="menuitem" onClick={() => { setBlockConfirmOpen(true); closeMenu() }}>{isBlocked ? <ShieldCheck size={18}/> : <ShieldBan size={18}/>} {isBlocked ? 'Unblock' : 'Block'}</button>
            <button type="button" role="menuitem" onClick={() => void handleMuteToggle()}>{muted ? <Volume2 size={18}/> : <VolumeX size={18}/>} {muted ? 'Unmute notifications' : 'Mute notifications'}</button>
            <button type="button" role="menuitem" onClick={() => setMenuPage('saved')}><Bookmark size={18}/>Saved messages ({savedMessages.length})</button>
            <button type="button" role="menuitem" onClick={() => setMenuPage('theme')}><Palette size={18}/>Chat theme</button>
            <button type="button" role="menuitem" onClick={() => setMenuPage('more')}><FolderOpen size={18}/>More <ChevronRight className="conversation-menu-chevron" size={17}/></button>
          </>}
          {menuPage === 'saved' && <>
            <button type="button" className="conversation-menu-back" onClick={() => setMenuPage('main')}><ChevronLeft size={18}/>Back</button>
            <div className="conversation-saved-panel">
              <strong>Saved messages and private notes</strong>
              {savedMessagesBusy && <p>Loading saved messages…</p>}
              {!savedMessagesBusy && savedMessages.length === 0 && <p>No saved messages in this conversation yet. Long-press a message and choose Save.</p>}
              {savedMessages.map(saved => <article className="conversation-saved-item" key={saved.id}>
                <p>{saved.text}</p>
                <small>{saved.senderUid === currentUserId ? 'You' : target.displayName}</small>
                <label>Private note<textarea rows={2} maxLength={1200} defaultValue={saved.note} aria-label="Private note for saved message" onBlur={event => { const value=event.currentTarget.value; if(value!==saved.note) void updateSavedMessageNote(saved,value) }}/></label>
                <button type="button" className="text-button danger-text" onClick={() => void removeSavedMessage(saved)}>Remove saved message</button>
              </article>)}
            </div>
          </>}
          {menuPage === 'theme' && <>
            <button type="button" className="conversation-menu-back" onClick={() => setMenuPage('main')}><ChevronLeft size={18}/>Back</button>
            {chatThemes.filter(theme => theme.id !== 'custom').map(theme => <button type="button" role="menuitemradio" aria-checked={chatTheme === theme.id && !chatThemeImageUrl} key={theme.id} onClick={() => void handleThemeChange(theme.id)}><span className={'conversation-theme-dot theme-' + theme.id}/>{theme.label}{chatTheme === theme.id && !chatThemeImageUrl && <Check size={17}/>}</button>)}
            <button type="button" role="menuitem" disabled={wallpaperUploadBusy || !onWallpaperUpload} onClick={() => chatWallpaperInputRef.current?.click()}><ImagePlus size={18}/>{wallpaperUploadBusy ? 'Uploading image…' : chatThemeImageUrl ? 'Change wallpaper image' : 'Add image as chat theme'}</button>
            {chatThemeImageUrl && <button type="button" role="menuitem" disabled={wallpaperUploadBusy} onClick={() => void handleRemoveChatWallpaper()}><X size={18}/>{wallpaperUploadBusy ? 'Removing image…' : 'Remove personal image'}</button>}
          </>}
          {menuPage === 'more' && <>
            <button type="button" className="conversation-menu-back" onClick={() => setMenuPage('main')}><ChevronLeft size={18}/>Back</button>
            <button type="button" role="menuitem" onClick={() => { closeMenu(); setMessageNotice('Media, links, and documents will appear here when chat attachments are available.') }}><FolderOpen size={18}/>Media, links, and docs</button>
            <button type="button" role="menuitem" onClick={() => { closeMenu(); setClearConfirmOpen(true) }}><Trash2 size={18}/>Clear chat</button>
            <button type="button" role="menuitem" onClick={handleExportChat}><Download size={18}/>Export chat</button>
            <button type="button" role="menuitem" onClick={() => { closeMenu(); setMessageNotice('To add Chater to your home screen, open your browser menu and choose “Add to Home screen”. Individual chat shortcuts are not supported yet.') }}><Smartphone size={18}/>Add shortcut</button>
          </>}
        </div>}
      </div>
    </header>
    <input
      ref={chatWallpaperInputRef}
      className="wallpaper-hidden-input"
      type="file"
      accept="image/*"
      aria-label="Choose this chat wallpaper image"
      disabled={wallpaperUploadBusy}
      onChange={event => {
        const file = event.target.files?.[0]
        if (file) void handleChatWallpaperFile(file)
        event.currentTarget.value = ''
      }}
    />

    {contactInfoOpen && <section className="conversation-contact-card" aria-label="Contact information">
      <button type="button" className="conversation-panel-close" aria-label="Close contact information" onClick={() => setContactInfoOpen(false)}><X size={17}/></button>
      <span className="profile-avatar conversation-contact-avatar">{isChaterMediaUrl(target.photoURL) ? <img src={target.photoURL} alt=""/> : target.displayName.trim().charAt(0).toUpperCase()}</span>
      <strong>{target.displayName}</strong>
      <span>@{target.username}</span>
      <small>Chater member</small>
    </section>}

    {searchOpen && <div className="conversation-search-bar">
      <Search size={18}/>
      <input autoFocus aria-label="Search messages" placeholder="Search in this chat" value={messageSearch} onChange={event => setMessageSearch(event.target.value)}/>
      <span>{messageSearch.trim() ? filteredMessages.length + ' found' : ''}</span>
      <button type="button" aria-label="Close message search" onClick={() => { setSearchOpen(false); setMessageSearch('') }}><X size={18}/></button>
    </div>}

    {blockConfirmOpen && <div className="conversation-block-confirm" role="group" aria-label={isBlocked ? 'Confirm unblock' : 'Confirm block'}>
      <div><strong>{isBlocked ? 'Allow this account to contact you?' : 'Block this account?'}</strong><p>{isBlocked ? '@' + target.username + ' will be able to send you messages again.' : '@' + target.username + ' will no longer be able to send you messages. You can unblock them later.'}</p></div>
      <div className="conversation-block-actions">
        <button type="button" className="secondary-button" disabled={blockBusy} onClick={() => setBlockConfirmOpen(false)}>Cancel</button>
        <button type="button" className="primary-button" disabled={blockBusy} onClick={()=>void handleBlockAction()}>{blockBusy ? 'Saving…' : isBlocked ? 'Unblock account' : 'Block account'}</button>
      </div>
    </div>}

    {clearConfirmOpen && <div className="conversation-block-confirm" role="group" aria-label="Confirm clear chat">
      <div><strong>Clear this chat?</strong><p>This clears the messages from your view on this device only. The other participant keeps their copy, and new messages will appear here.</p></div>
      <div className="conversation-block-actions">
        <button type="button" className="secondary-button" disabled={clearBusy} onClick={() => setClearConfirmOpen(false)}>Cancel</button>
        <button type="button" className="primary-button" disabled={clearBusy} onClick={() => void handleClearChat()}>{clearBusy ? 'Clearing…' : 'Clear chat'}</button>
      </div>
    </div>}

    {reportOpen && <form className="conversation-block-confirm conversation-report-form" onSubmit={handleReport} aria-label="Report this account">
      <div><strong>Report @{target.username}</strong><p>Choose the reason that best describes your report. Our team can review the account and conversation.</p></div>
      <label htmlFor="conversation-report-reason">Reason</label>
      <select id="conversation-report-reason" value={reportReason} onChange={event => setReportReason(event.target.value)}>
        <option value="spam">Spam</option>
        <option value="harassment">Harassment or bullying</option>
        <option value="impersonation">Impersonation</option>
        <option value="inappropriate">Inappropriate content</option>
        <option value="other">Something else</option>
      </select>
      <div className="conversation-block-actions">
        <button type="button" className="secondary-button" disabled={reportBusy} onClick={() => setReportOpen(false)}>Cancel</button>
        <button type="submit" className="primary-button" disabled={reportBusy}>{reportBusy ? 'Submitting…' : 'Submit report'}</button>
      </div>
    </form>}

    <div className="conversation-thread" role="log" aria-label="Messages" aria-live="polite" style={conversationThreadStyle}>
      {messagesBusy && <p className="conversation-thread-notice" role="status">Loading messages…</p>}
      {!messagesBusy && messages.length === 0 && messageRequestStatus === 'pending' && (
        <div className="message-request-state">
          <strong>{messageRequestFromCurrentUser ? 'Message request sent' : 'Message request'}</strong>
          <p>{messageRequestFromCurrentUser ? 'Your request is waiting for this person. You can send messages after they accept.' : target.displayName + ' wants to start a conversation with you.'}</p>
          {!messageRequestFromCurrentUser && <div className="message-request-actions">
            <button type="button" className="secondary-button" disabled={messageSending} onClick={() => void handleMessageRequestDecision('rejected')}>Decline</button>
            <button type="button" className="primary-button" disabled={messageSending} onClick={() => void handleMessageRequestDecision('accepted')}>{messageSending ? 'Saving…' : 'Accept request'}</button>
          </div>}
        </div>
      )}
      {!messagesBusy && messages.length === 0 && messageRequestStatus === 'rejected' && (
        <div className="message-request-state"><strong>Message request declined</strong><p>This conversation cannot continue unless the recipient changes their decision.</p></div>
      )}
      {!messagesBusy && messages.length === 0 && messageRequestStatus !== 'pending' && messageRequestStatus !== 'rejected' && (
        <div className="conversation-start-note"><strong>{messageRequestStatus === 'accepted' ? 'Request accepted' : 'No messages yet'}</strong><p>{messageRequestStatus === 'accepted' ? 'You can now start your conversation.' : 'Send a message request. The other person must accept before a private conversation begins.'}</p></div>
      )}
      {searchOpen && messageSearch.trim() && filteredMessages.length === 0 && <p className="conversation-thread-notice" role="status">No matching messages found.</p>}
      {filteredMessages.map(message => {
        const sent = message.senderId === currentUserId
        const reactions = messageReactions[message.id] || []
        const otherReadIndex = messages.findIndex(item => item.id === otherLastReadMessageId)
        const lastReadOwnMessageId = otherReadIndex >= 0
          ? messages.slice(0, otherReadIndex + 1).filter(item => item.senderId === currentUserId).at(-1)?.id
          : ''
        const reactionEmojis = [...new Set(reactions.map(item => item.emoji))]
        return <article
          key={message.id}
          className={sent ? 'chat-message chat-message-sent' : 'chat-message chat-message-received'}
          onContextMenu={event => { event.preventDefault(); setSelectedMessageId(message.id) }}
          onPointerDown={() => startMessagePressTimer(message.id)}
          onPointerUp={clearMessagePressTimer}
          onPointerLeave={clearMessagePressTimer}
          onPointerCancel={clearMessagePressTimer}
        >
          {message.pinned && <small className="conversation-pinned-label"><Pin size={11}/> Pinned</small>}
          {message.forwardedFrom && <small className="conversation-forwarded-label"><Forward size={11}/> Forwarded</small>}
          {message.momentReply && <small className="conversation-moment-reply-label"><CirclePlay size={12}/> Moment reply</small>}
          {message.momentReply && <div className="conversation-moment-reply-context">
            <strong>{message.momentReply.mediaType === 'video' ? 'Video Moment' : message.momentReply.mediaType === 'audio' ? 'Audio Moment' : 'Photo Moment'}</strong>
            {message.momentReply.caption && <span>{message.momentReply.caption}</span>}
          </div>}
          {message.replyTo && <div className="conversation-reply-quote"><strong>{message.replyTo.senderName}</strong><span>{message.replyTo.text}</span></div>}
          <p>{message.deletedForEveryone ? 'This message was deleted' : message.text}</p>
          <div className="conversation-message-meta">
            {message.editedAt != null && <small>Edited</small>}
            {sent && message.deliveredAt != null && message.id !== lastReadOwnMessageId && <small className="conversation-delivered-receipt">Delivered</small>}
            {message.id === lastReadOwnMessageId && <small className="conversation-read-receipt">Read</small>}
            <time>{formatMessageTime(message.createdAt)}</time>
          </div>
          {reactionEmojis.length > 0 && <div className="conversation-message-reactions">
            {reactionEmojis.map(emoji => {
              const count = reactions.filter(item => item.emoji === emoji).length
              const mine = reactions.some(item => item.userId === currentUserId && item.emoji === emoji)
              return <button key={emoji} type="button" className={mine ? 'selected' : ''} aria-label={emoji + ' reaction, ' + count} onClick={() => void toggleMessageReaction(message, emoji)}>{emoji} {count}</button>
            })}
          </div>}
        </article>
      })}
      {otherTyping && <p className="conversation-typing-indicator" role="status">{target.displayName} is typing…</p>}
      {selectedMessageId && (() => {
        const selected = visibleMessages.find(message => message.id === selectedMessageId)
        if (!selected) return null
        const ownMessage = selected.senderId === currentUserId
        return <div className="conversation-message-action-sheet" role="dialog" aria-label="Message actions">
          <header><strong>Message options</strong><button type="button" aria-label="Close message options" onClick={() => setSelectedMessageId('')}><X size={16}/></button></header>
          <div className="conversation-reaction-picker" aria-label="Add reaction">
            {REACTION_EMOJIS.map(emoji => <button type="button" key={emoji} aria-label={'React with ' + emoji} onClick={() => void toggleMessageReaction(selected, emoji)}>{emoji}</button>)}
          </div>
          <button type="button" onClick={() => void saveMessageForLater(selected)} disabled={selected.deletedForEveryone}><Bookmark size={16}/>Save</button>
          <button type="button" onClick={() => void openForwardPicker(selected)} disabled={selected.deletedForEveryone}><Forward size={16}/>Forward</button>
          <button type="button" onClick={() => { setReplyingTo(selected); setSelectedMessageId('') }}><MessageCircle size={16}/>Reply</button>
          {ownMessage && !selected.deletedForEveryone && <button type="button" onClick={() => { setEditingMessageId(selected.id); setEditingMessageDraft(selected.text); setSelectedMessageId('') }}><Pencil size={16}/>Edit message</button>}
          <button type="button" onClick={() => void togglePinnedMessage(selected)}><Pin size={16}/>{selected.pinned ? 'Unpin message' : 'Pin message'}</button>
          {ownMessage && !selected.deletedForEveryone && <button type="button" className="danger-text" onClick={() => void deleteMessageForEveryone(selected)}><Trash2 size={16}/>Delete for everyone</button>}
          <button type="button" onClick={() => setSelectedMessageId('')}>Close</button>
        </div>
      })()}
      {forwardingMessage && <div className="conversation-forward-sheet" role="dialog" aria-modal="true" aria-label="Forward message">
        <header><strong>Forward message</strong><button type="button" aria-label="Close forwarding" disabled={forwardSending} onClick={() => setForwardingMessage(null)}><X size={16}/></button></header>
        <p>{forwardingMessage.text.slice(0, 140)}</p>
        {forwardTargetsBusy && <small>Loading existing chats…</small>}
        {!forwardTargetsBusy && forwardTargets.length === 0 && <small>No other accepted conversations are available to forward to.</small>}
        <div className="conversation-forward-targets">{forwardTargets.map(person => <button type="button" key={person.uid} disabled={forwardSending} onClick={() => void forwardMessageTo(person)}>
          <span className="profile-avatar">{person.photoURL ? <img src={person.photoURL} alt=""/> : person.displayName.charAt(0).toUpperCase()}</span>
          <span><strong>{person.displayName}</strong><small>@{person.username}</small></span>
        </button>)}</div>
        {forwardSending && <small>Forwarding…</small>}
      </div>}
      {editingMessageId && <form className="conversation-message-edit-sheet" role="dialog" aria-label="Edit message" onSubmit={saveMessageEdit}>
        <header><strong>Edit message</strong><button type="button" aria-label="Close edit message" onClick={() => { setEditingMessageId(''); setEditingMessageDraft('') }}><X size={16}/></button></header>
        <textarea rows={3} maxLength={4000} value={editingMessageDraft} onChange={event => setEditingMessageDraft(event.target.value)} aria-label="Edited message"/>
        <div><button type="button" className="secondary-button" onClick={() => { setEditingMessageId(''); setEditingMessageDraft('') }}>Cancel</button><button type="submit" className="primary-button" disabled={!isValidChatMessage(editingMessageDraft)}>Save changes</button></div>
      </form>}
      {replyingTo && <div className="conversation-reply-composer-preview">
        <div><strong>Replying to {replyingTo.senderId === currentUserId ? 'yourself' : target.displayName}</strong><span>{replyingTo.deletedForEveryone ? 'This message was deleted' : replyingTo.text}</span></div>
        <button type="button" aria-label="Cancel reply" onClick={() => setReplyingTo(null)}><X size={16}/></button>
      </div>}
      <div ref={messageEndRef}/>
    </div>

    {messageNotice && <p className="conversation-message-notice" role="status">{messageNotice}</p>}
    {isBlocked
      ? <div className="conversation-blocked-state"><ShieldBan size={19}/><p>You blocked this account. Unblock them to send messages again.</p></div>
      : messageRequestStatus === 'pending' || messageRequestStatus === 'rejected'
        ? <div className="conversation-blocked-state"><Flag size={19}/><p>{messageRequestStatus === 'pending' ? 'A message request must be accepted before messaging is enabled.' : 'This request was declined. Messaging is disabled for this conversation.'}</p></div>
        : <form className="conversation-entry-composer live-conversation-composer" onSubmit={handleSendMessage}>
            <textarea
              aria-label="Message"
              placeholder={messageRequestStatus === 'accepted' ? 'Write a message…' : 'Write a message request…'}
              rows={1}
              maxLength={4000}
              value={messageDraft}
              onChange={event=>setMessageDraft(event.target.value)}
              disabled={messageSending}
            />
            <button type="submit" aria-label="Send message" disabled={messageSending || !isValidChatMessage(messageDraft)}>
              <ArrowUpRight size={19}/>
            </button>
          </form>}
  </section>
}
