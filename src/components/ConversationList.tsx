import { useEffect, useMemo, useState } from 'react'
import { Archive, MessageCircle, MoreVertical, Pin, Plus, Star, X } from 'lucide-react'
import { collection, doc, getDoc, onSnapshot, query as firestoreQuery, where } from 'firebase/firestore'
import { firestoreDb } from '../lib/firebase'
import { createConversationId, timestampToMillis, type ChatConversation, type ChatUser } from '../lib/chat'

type ConversationListProps = {
  userId: string | null
  search: string
  filter?: 'All' | 'Unread' | 'Favorites' | 'Archived' | 'Groups'
  activeUserId?: string | null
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
    {user.photoURL ? <img src={user.photoURL} alt="" /> : user.displayName.trim().charAt(0).toUpperCase()}
  </span>
}

type LocalInbox = Record<string,{favorite?:boolean;pinned?:boolean;archived?:boolean;readAt?:number;forceUnread?:boolean}>
function loadInbox(uid:string|null):LocalInbox {try{return JSON.parse(localStorage.getItem('chater:inbox:'+uid)||'{}')}catch{return {}}}
export default function ConversationList({ userId, search, filter='All', activeUserId, onOpen, onStartConversation, onFindPeople }: ConversationListProps) {
  const [prefs,setPrefs]=useState<LocalInbox>(()=>loadInbox(userId))
  const [menuId,setMenuId]=useState<string|null>(null)
  const savePrefs=(next:LocalInbox)=>{if(userId)try{localStorage.setItem('chater:inbox:'+userId, JSON.stringify(next))}catch{/* Device preference is optional. */}}
  const updatePreference=(id:string,patch:LocalInbox[string])=>{
    setPrefs(current=>{const next={...current,[id]:{...current[id],...patch}};savePrefs(next);return next})
  }
  useEffect(()=>{setPrefs(loadInbox(userId));setMenuId(null)},[userId])

  const [conversations, setConversations] = useState<ChatConversation[]>([])
  const [contacts, setContacts] = useState<ChatUser[]>([])
  const [busy, setBusy] = useState(false)
  const [contactsBusy, setContactsBusy] = useState(false)
  const [notice, setNotice] = useState('')
  useEffect(()=>{
    if (!userId||!activeUserId) return
    const found=conversations.find(item=>item.user.uid===activeUserId)
    const at=found?timestampToMillis(found.lastMessageAt):0
    if(at>0) setPrefs(current=>{
      if((current[activeUserId]?.readAt||0)>=at)return current
      const next={...current,[activeUserId]:{...current[activeUserId],readAt:at}}
      try{localStorage.setItem('chater:inbox:'+userId,JSON.stringify(next))}catch{/* Optional device preference. */}
      return next
    })
  },[userId,activeUserId,conversations])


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
              photoURL: typeof profile.photoURL === 'string' ? profile.photoURL : ''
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
              photoURL: typeof profile.photoURL === 'string' ? profile.photoURL : ''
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
  const contactOnlyItems: InboxItem[] = contacts
    .filter(contact => !conversationUserIds.has(contact.uid))
    .map(contact => ({
      id: 'contact:' + contact.uid,
      user: contact,
      lastMessageText: '',
      lastMessageSenderId: '',
      lastMessageAt: null
    }))
  const inboxItems = [...conversations, ...contactOnlyItems].sort((left, right) => {
    const pinDifference=Number(!!prefs[right.user.uid]?.pinned)-Number(!!prefs[left.user.uid]?.pinned)
    if(pinDifference)return pinDifference
    const recentDifference = timestampToMillis(right.lastMessageAt) - timestampToMillis(left.lastMessageAt)
    return recentDifference || left.user.displayName.localeCompare(right.user.displayName)
  })

  const isUnread=(item:InboxItem)=>!!prefs[item.user.uid]?.forceUnread || (item.lastMessageSenderId!==userId && timestampToMillis(item.lastMessageAt)>(prefs[item.user.uid]?.readAt||0))
  const filteredItems = useMemo(() => {
    const term = search.trim().replace(/^@/, '').toLowerCase()
    return inboxItems.filter(item=>{
      const preference=prefs[item.user.uid]||{}
      if(filter==='Archived'?!preference.archived:preference.archived)return false
      if(filter==='Favorites'&&!preference.favorite)return false
      if(filter==='Unread'&&!preference.forceUnread&&!(item.lastMessageSenderId!==userId && timestampToMillis(item.lastMessageAt)>(preference.readAt||0)))return false
      if(filter==='Groups')return false
      return !term||item.user.displayName.toLowerCase().includes(term)||item.user.username.toLowerCase().includes(term)||item.lastMessageText.toLowerCase().includes(term)
    })
  }, [inboxItems, search, prefs, filter,userId])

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
    {(busy || contactsBusy) && inboxItems.length === 0 && <p className="conversation-list-loading" role="status">Loading your conversations and contacts…</p>}
    {!busy && !contactsBusy && !notice && inboxItems.length === 0 && <div className="empty-state chat-empty conversation-list-empty">
      <div className="conversation-empty-icon"><MessageCircle size={34}/></div>
      <p className="eyebrow">YOUR CHATS</p>
      <h2>Your conversations<br/>start here.</h2>
      <p className="empty-description">People you add to your Chater contacts will appear here. You can message anyone directly, reply whenever you want, or block an account.</p>
      <button className="primary-button" onClick={onStartConversation}><Plus size={17}/> Start a conversation</button>
      <button className="text-button" onClick={onFindPeople}>Find people by username</button>
    </div>}
    {!busy && !contactsBusy && inboxItems.length > 0 && filteredItems.length === 0 && <p className="conversation-list-loading">No chats match this selection.</p>}
    <div className="conversation-list">
      {filteredItems.map(item => <div className="inbox-row" key={item.id}><button
        type="button"
        className="conversation-list-item"
        onClick={() => {updatePreference(item.user.uid,{readAt:timestampToMillis(item.lastMessageAt),forceUnread:false});onOpen(item.user)}}
        aria-label={'Open conversation with ' + item.user.displayName}
      >
        <ConversationAvatar user={item.user}/>
        <span className="conversation-list-copy">
          <strong>{item.user.displayName}{prefs[item.user.uid]?.favorite&&<Star size={13}/>} {prefs[item.user.uid]?.pinned&&<Pin size={13}/>}</strong>
          <span>{item.lastMessageSenderId === userId ? 'You: ' : ''}{item.lastMessageText || 'Start chatting'}</span>
        </span>
        <time>{formatConversationTime(item.lastMessageAt)}{isUnread(item)&&<span className="inbox-unread-dot" aria-label="Unread"/>}</time>
      </button><button type="button" className="inbox-action-button" aria-label={'Chat options for '+item.user.displayName} onClick={()=>setMenuId(menuId===item.user.uid?null:item.user.uid)}><MoreVertical size={18}/></button>
      {menuId===item.user.uid&&<div className="inbox-actions" role="menu" aria-label="Inbox chat options"><button type="button" role="menuitem" onClick={()=>{updatePreference(item.user.uid,{pinned:!prefs[item.user.uid]?.pinned});setMenuId(null)}}><Pin size={16}/>{prefs[item.user.uid]?.pinned?'Unpin':'Pin chat'}</button><button type="button" role="menuitem" onClick={()=>{updatePreference(item.user.uid,{favorite:!prefs[item.user.uid]?.favorite});setMenuId(null)}}><Star size={16}/>{prefs[item.user.uid]?.favorite?'Remove from favorites':'Add to favorites'}</button><button type="button" role="menuitem" onClick={()=>{updatePreference(item.user.uid,{archived:!prefs[item.user.uid]?.archived});setMenuId(null)}}><Archive size={16}/>{prefs[item.user.uid]?.archived?'Unarchive':'Archive chat'}</button><button type="button" role="menuitem" onClick={()=>{updatePreference(item.user.uid,{readAt:timestampToMillis(item.lastMessageAt),forceUnread:!isUnread(item)});setMenuId(null)}}>{isUnread(item)?'Mark as read':'Mark as unread'}</button><button type="button" role="menuitem" onClick={()=>setMenuId(null)}><X size={16}/>Close</button></div>}
      </div>)}

    </div>
  </section>
}
