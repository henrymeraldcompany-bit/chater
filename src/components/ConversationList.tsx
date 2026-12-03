import { useEffect, useMemo, useState } from 'react'
import { Archive, MessageCircle, Plus, VolumeX } from 'lucide-react'
import { collection, doc, getDoc, onSnapshot, query as firestoreQuery, runTransaction, serverTimestamp, where } from 'firebase/firestore'
import { firestoreDb } from '../lib/firebase'
import { createConversationId, timestampToMillis, type ChatConversation, type ChatUser } from '../lib/chat'
import { isChaterMediaUrl } from '../lib/media'

type ConversationListProps = {
  userId: string | null
  search: string
  onOpen: (user: ChatUser) => void
  onStartConversation: () => void
  onFindPeople: () => void
}

type InboxItem = {
  id: string
  user: ChatUser
  lastMessageText: string
  lastMessageSenderId: string
  lastMessageAt: unknown
}

type IncomingMessageRequest = {
  id: string
  senderUid: string
  user: ChatUser
  previewText: string
  messageText: string
}

function formatConversationTime(value: unknown): string {
  const millis = timestampToMillis(value)
  if (!millis) return ''
  const date = new Date(millis)
  const today = new Date()
  if (date.toDateString() === today.toDateString()) {
    return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(date)
  }
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(date)
}

function readChatClearBefore(conversationId: string): number {
  try {
    const stored = Number(window.localStorage.getItem('chater:chat-cleared-at:' + conversationId) || 0)
    return Number.isFinite(stored) && stored > 0 ? stored : 0
  } catch {
    return 0
  }
}

function ConversationAvatar({ user }: { user: ChatUser }) {
  return <span className="profile-avatar conversation-list-avatar" aria-label={user.displayName + ' profile picture'}>
    {isChaterMediaUrl(user.photoURL) ? <img src={user.photoURL} alt="" /> : user.displayName.trim().charAt(0).toUpperCase()}
  </span>
}

export default function ConversationList({ userId, search, onOpen, onStartConversation, onFindPeople }: ConversationListProps) {
  const [conversations, setConversations] = useState<ChatConversation[]>([])
  const [contacts, setContacts] = useState<ChatUser[]>([])
  const [incomingRequests, setIncomingRequests] = useState<IncomingMessageRequest[]>([])
  const [conversationStates, setConversationStates] = useState<Record<string, { archived: boolean; muted: boolean; readAt: unknown }>>({})
  const [showArchived, setShowArchived] = useState(false)
  const [busy, setBusy] = useState(false)
  const [contactsBusy, setContactsBusy] = useState(false)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    if (!userId || !firestoreDb) {
      setConversations([])
      setBusy(false)
      return
    }
    const db = firestoreDb
    let active = true
    setBusy(true)
    setNotice('')
    const conversationsQuery = firestoreQuery(
      collection(db, 'conversations'),
      where('participants', 'array-contains', userId)
    )
    const unsubscribe = onSnapshot(conversationsQuery, snapshot => {
      void (async () => {
        const items = await Promise.all(snapshot.docs.map(async item => {
          const data = item.data() as Record<string, unknown>
          const participants = Array.isArray(data.participants)
            ? data.participants.filter((value): value is string => typeof value === 'string')
            : []
          const otherUid = participants.find(uid => uid !== userId)
          if (!otherUid || participants.length !== 2) return null
          let profile: Record<string, unknown> = {}
          try {
            const profileSnapshot = await getDoc(doc(db, 'users', otherUid))
            if (profileSnapshot.exists()) profile = profileSnapshot.data() as Record<string, unknown>
          } catch {
            // Keep the conversation visible even if a profile read is temporarily unavailable.
          }
          const username = typeof profile.username === 'string' ? profile.username : ''
          const displayName = typeof profile.displayName === 'string' && profile.displayName.trim()
            ? profile.displayName.trim()
            : username || 'Chater member'
          const clearedBefore = readChatClearBefore(createConversationId(userId, otherUid))
          const messageTime = timestampToMillis(data.lastMessageAt)
          const isClearedOnThisDevice = clearedBefore > 0 && messageTime <= clearedBefore
          return {
            id: item.id,
            user: {
              uid: otherUid,
              username,
              displayName,
              photoURL: isChaterMediaUrl(profile.photoURL) ? profile.photoURL : ''
            },
            lastMessageText: isClearedOnThisDevice ? '' : typeof data.lastMessageText === 'string' ? data.lastMessageText : '',
            lastMessageSenderId: isClearedOnThisDevice ? '' : typeof data.lastMessageSenderId === 'string' ? data.lastMessageSenderId : '',
            lastMessageAt: isClearedOnThisDevice ? null : data.lastMessageAt
          } satisfies ChatConversation
        }))
        if (!active) return
        setConversations(items.filter((item): item is ChatConversation => item !== null)
          .sort((left, right) => timestampToMillis(right.lastMessageAt) - timestampToMillis(left.lastMessageAt)))
        setBusy(false)
      })().catch(() => {
        if (active) {
          setBusy(false)
          setNotice('Your conversations could not be loaded. Check your connection and try again.')
        }
      })
    }, () => {
      if (!active) return
      setBusy(false)
      setNotice('Your conversations could not be loaded. Publish Chater’s latest Firestore rules and try again.')
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [userId])

  useEffect(() => {
    if (!userId || !firestoreDb) {
      setIncomingRequests([])
      return
    }
    const db = firestoreDb
    let active = true
    const unsubscribe = onSnapshot(collection(db, 'users', userId, 'messageRequests'), snapshot => {
      void (async () => {
        const requests = await Promise.all(snapshot.docs.map(async item => {
          const data = item.data() as Record<string, unknown>
          if (data.status !== 'pending') return null
          const senderUid = typeof data.senderUid === 'string' ? data.senderUid : item.id
          if (!senderUid || senderUid === userId) return null
          let profile: Record<string, unknown> = {}
          try {
            const profileSnapshot = await getDoc(doc(db, 'users', senderUid))
            if (profileSnapshot.exists()) profile = profileSnapshot.data() as Record<string, unknown>
          } catch { /* Keep the request visible with a safe fallback identity. */ }
          const username = typeof profile.username === 'string' ? profile.username : ''
          const displayName = typeof profile.displayName === 'string' && profile.displayName.trim()
            ? profile.displayName.trim()
            : username || 'Chater member'
          return {
            id: senderUid,
            senderUid,
            user: {
              uid: senderUid,
              username,
              displayName,
              photoURL: isChaterMediaUrl(profile.photoURL) ? profile.photoURL : ''
            },
            previewText: typeof data.previewText === 'string' ? data.previewText : '',
            messageText: typeof data.messageText === 'string' ? data.messageText : ''
          } satisfies IncomingMessageRequest
        }))
        if (active) setIncomingRequests(requests.filter((item): item is IncomingMessageRequest => item !== null))
      })().catch(() => {
        if (active) setNotice('Your message requests could not be loaded. Check your connection and Firestore Rules.')
      })
    }, () => {
      if (active) setNotice('Your message requests could not be loaded. Publish the latest Firestore Rules and try again.')
    })
    return () => { active = false; unsubscribe() }
  }, [userId])

  const decideMessageRequest = async (request: IncomingMessageRequest, status: 'accepted' | 'rejected') => {
    if (!userId || !firestoreDb) return
    try {
      const db = firestoreDb
      const incomingRef = doc(db, 'users', userId, 'messageRequests', request.senderUid)
      const outgoingRef = doc(db, 'users', request.senderUid, 'sentMessageRequests', userId)
      const conversationId = createConversationId(userId, request.senderUid)
      const conversationRef = doc(db, 'conversations', conversationId)
      const messageRef = doc(collection(db, 'conversations', conversationId, 'messages'))
      await runTransaction(db, async transaction => {
        const [incomingSnapshot, outgoingSnapshot, conversationSnapshot] = await Promise.all([
          transaction.get(incomingRef),
          transaction.get(outgoingRef),
          transaction.get(conversationRef)
        ])
        if (!incomingSnapshot.exists() || !outgoingSnapshot.exists()) {
          throw new Error('The original message request could not be found.')
        }
        const incomingData = incomingSnapshot.data() as Record<string, unknown>
        if (incomingData.status !== 'pending') return
        const now = serverTimestamp()
        transaction.update(incomingRef, { status, updatedAt: now })
        transaction.update(outgoingRef, { status, updatedAt: now })
        if (status === 'accepted' && !conversationSnapshot.exists()) {
          const initialText = request.messageText || request.previewText
          if (!initialText.trim()) throw new Error('This message request has no message content.')
          const summary = initialText.replace(/\\s+/g, ' ').slice(0, 180)
          transaction.set(conversationRef, {
            participants: [userId, request.senderUid].sort(),
            createdAt: now,
            updatedAt: now,
            lastMessageText: summary,
            lastMessageSenderId: request.senderUid,
            lastMessageAt: now
          })
          transaction.set(messageRef, {
            senderId: request.senderUid,
            recipientId: userId,
            text: initialText,
            createdAt: now
          })
        }
      })
      setNotice(status === 'accepted' ? 'Message request accepted. The original message is now in your conversation.' : 'Message request declined.')
    } catch {
      setNotice('Chater could not update this message request. Check your connection and Firestore Rules.')
    }
  }

  useEffect(() => {
    if (!userId || !firestoreDb) {
      setConversationStates({})
      return
    }
    return onSnapshot(collection(firestoreDb, 'users', userId, 'conversationStates'), snapshot => {
      const next: Record<string, { archived: boolean; muted: boolean; readAt: unknown }> = {}
      snapshot.docs.forEach(item => {
        const data = item.data() as Record<string, unknown>
        next[item.id] = {
          archived: data.archived === true,
          muted: data.muted === true,
          readAt: data.readAt
        }
      })
      setConversationStates(next)
    }, () => setNotice('Your saved chat settings could not be loaded. Check your connection and Firestore Rules.'))
  }, [userId])

  // Saved contacts are subscribed independently from conversations, so adding
  // someone to contacts makes them appear here even before the first message.
  useEffect(() => {
    if (!userId || !firestoreDb) {
      setContacts([])
      setContactsBusy(false)
      return
    }
    const db = firestoreDb
    let active = true
    setContactsBusy(true)
    const unsubscribe = onSnapshot(collection(db, 'users', userId, 'contacts'), snapshot => {
      void (async () => {
        const contactUsers = await Promise.all(snapshot.docs.map(async link => {
          const linkData = link.data() as Record<string, unknown>
          const contactUid = typeof linkData.uid === 'string' ? linkData.uid : link.id
          if (!contactUid || contactUid === userId) return null
          try {
            const profileSnapshot = await getDoc(doc(db, 'users', contactUid))
            if (!profileSnapshot.exists()) return null
            const profile = profileSnapshot.data() as Record<string, unknown>
            const username = typeof profile.username === 'string' ? profile.username.trim().toLowerCase() : ''
            const displayName = typeof profile.displayName === 'string' && profile.displayName.trim()
              ? profile.displayName.trim()
              : username || 'Chater member'
            return {
              uid: contactUid,
              username,
              displayName,
              photoURL: isChaterMediaUrl(profile.photoURL) ? profile.photoURL : ''
            } satisfies ChatUser
          } catch {
            return null
          }
        }))
        if (!active) return
        const uniqueContacts = new Map<string, ChatUser>()
        contactUsers.forEach(contact => {
          if (contact) uniqueContacts.set(contact.uid, contact)
        })
        setContacts([...uniqueContacts.values()].sort((left, right) => left.displayName.localeCompare(right.displayName)))
        setContactsBusy(false)
      })().catch(() => {
        if (active) {
          setContactsBusy(false)
          setNotice('Your saved contacts could not be loaded. Check your connection and try again.')
        }
      })
    }, () => {
      if (!active) return
      setContactsBusy(false)
      setNotice('Your saved contacts could not be loaded. Publish Chater’s latest Firestore rules and try again.')
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [userId])

  const conversationUserIds = new Set(conversations.map(item => item.user.uid))
  const conversationItems = conversations.map(item => {
    const state = conversationStates[item.id]
    return {
      ...item,
      archived: state?.archived === true,
      muted: state?.muted === true,
      unread: item.lastMessageSenderId !== userId &&
        timestampToMillis(item.lastMessageAt) > timestampToMillis(state?.readAt)
    }
  })
  const visibleConversations = conversationItems.filter(item => item.archived === showArchived)
  const contactOnlyItems: InboxItem[] = showArchived ? [] : contacts
    .filter(contact => !conversationUserIds.has(contact.uid))
    .map(contact => ({
      id: 'contact:' + contact.uid,
      user: contact,
      lastMessageText: '',
      lastMessageSenderId: '',
      lastMessageAt: null
    }))
  const inboxItems = [...visibleConversations, ...contactOnlyItems].sort((left, right) => {
    const recentDifference = timestampToMillis(right.lastMessageAt) - timestampToMillis(left.lastMessageAt)
    return recentDifference || left.user.displayName.localeCompare(right.user.displayName)
  })

  const filteredItems = useMemo(() => {
    const term = search.trim().replace(/^@/, '').toLowerCase()
    if (!term) return inboxItems
    return inboxItems.filter(item =>
      item.user.displayName.toLowerCase().includes(term) ||
      item.user.username.toLowerCase().includes(term) ||
      item.lastMessageText.toLowerCase().includes(term)
    )
  }, [inboxItems, search])

  if (!userId) {
    return <section className="conversation-list-section" aria-label="Your conversations">
      <h1 className="a11y-heading">Chats</h1>
      <div className="empty-state chat-empty">
        <div className="conversation-empty-icon"><MessageCircle size={34}/></div>
        <p className="eyebrow">YOUR CHATER INBOX</p>
        <h2>Conversations start here.</h2>
        <p className="empty-description">Find any Chater member. Sign in to send a message, reply whenever you want, or block an account from contacting you.</p>
        <button className="primary-button" onClick={onStartConversation}><Plus size={17}/> Start a conversation</button>
        <button className="text-button" onClick={onFindPeople}>Find people by username</button>
      </div>
    </section>
  }

  return <section className="conversation-list-section" aria-label="Your conversations">
    <h1 className="a11y-heading">Chats</h1>
    {notice && <p className="conversation-list-notice" role="status">{notice}</p>}
    <div className="conversation-inbox-filters" role="group" aria-label="Conversation filters">
      <button type="button" className={!showArchived ? 'active' : ''} aria-pressed={!showArchived} onClick={() => setShowArchived(false)}>Chats</button>
      <button type="button" className={showArchived ? 'active' : ''} aria-pressed={showArchived} onClick={() => setShowArchived(true)}><Archive size={14}/>Archived</button>
    </div>
    {!showArchived && incomingRequests.length > 0 && <section className="message-request-inbox" aria-label="Message requests">
      <div className="message-request-inbox-heading"><strong>Message requests</strong><span>{incomingRequests.length} waiting</span></div>
      {incomingRequests.map(request => <article className="message-request-inbox-item" key={request.id}>
        <button type="button" className="message-request-person" onClick={() => onOpen(request.user)}>
          <ConversationAvatar user={request.user}/>
          <span><strong>{request.user.displayName}</strong><small>{request.previewText || 'Wants to start a conversation'}</small></span>
        </button>
        <div className="message-request-inbox-actions">
          <button type="button" className="message-request-decline" onClick={() => void decideMessageRequest(request, 'rejected')}>Decline</button>
          <button type="button" className="message-request-accept" onClick={() => void decideMessageRequest(request, 'accepted')}>Accept</button>
        </div>
      </article>)}
    </section>}
    {(busy || contactsBusy) && inboxItems.length === 0 && <p className="conversation-list-loading" role="status">Loading your conversations and contacts…</p>}
    {!busy && !contactsBusy && !notice && inboxItems.length === 0 && <div className="empty-state chat-empty conversation-list-empty">
      <div className="conversation-empty-icon"><MessageCircle size={34}/></div>
      <p className="eyebrow">YOUR CHATS</p>
      <h2>Your conversations<br/>start here.</h2>
      <p className="empty-description">People you add to your Chater contacts will appear here. You can message anyone directly, reply whenever you want, or block an account.</p>
      <button className="primary-button" onClick={onStartConversation}><Plus size={17}/> Start a conversation</button>
      <button className="text-button" onClick={onFindPeople}>Find people by username</button>
    </div>}
    {!busy && !contactsBusy && inboxItems.length > 0 && filteredItems.length === 0 && <p className="conversation-list-loading">No chats or contacts match this search.</p>}
    <div className="conversation-list">
      {filteredItems.map(item => <button
        type="button"
        className="conversation-list-item"
        key={item.id}
        onClick={() => onOpen(item.user)}
        aria-label={'Open conversation with ' + item.user.displayName}
      >
        <ConversationAvatar user={item.user}/>
        <span className="conversation-list-copy">
          <strong>{item.user.displayName}</strong>
          <span>{item.lastMessageSenderId === userId ? 'You: ' : ''}{item.lastMessageText || 'Start chatting'}</span>
          {'unread' in item && item.unread === true && <small className="conversation-unread-badge">Unread</small>}
        </span>
        <span className="conversation-list-meta">
          {'muted' in item && item.muted === true && <VolumeX size={14} aria-label="Muted conversation"/>}
          <time>{formatConversationTime(item.lastMessageAt)}</time>
        </span>
      </button>)}
    </div>
  </section>
}
