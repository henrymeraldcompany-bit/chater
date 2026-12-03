import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { QRCodeSVG } from 'qrcode.react'
import {
  ArrowLeft, Bell, BellOff, Camera, Check, ChevronRight, Copy, Download, Flag, History, ImagePlus, LayoutGrid,
  MessageCircle, MoreVertical, Palette, Pencil, Pin, Plus, Search, Send, ShieldCheck, Forward,
  Trash2, Users, X
} from 'lucide-react'
import {
  addDoc, arrayRemove, arrayUnion, collection, deleteDoc, doc, getDoc,
  getDocs, limit, onSnapshot, orderBy, query as firestoreQuery,
  runTransaction, serverTimestamp, setDoc, updateDoc, where, writeBatch
} from 'firebase/firestore'
import { firestoreDb } from '../lib/firebase'
import GroupWorkspaceTools from './GroupWorkspaceTools'
import { deleteChaterMedia, isChaterMediaUrl, uploadChaterMedia } from '../lib/media'

type ChaterGroup = {
  id: string
  name: string
  description: string
  ownerId: string
  adminIds: string[]
  memberIds: string[]
  photoURL: string
  lastMessageText: string
  lastMessageSenderId: string
  lastMessageAt: unknown
  onlyAdminsCanSend: boolean
  membersCanAddMembers: boolean
  membersCanChangePhoto: boolean
  inviteCode: string
  invitePolicy: 'approval' | 'open'
  inviteEnabled: boolean
}

type GroupReaction = { uid: string; emoji: string }

type GroupMessage = {
  id: string
  senderId: string
  senderName: string
  text: string
  kind: 'text' | 'announcement'
  createdAt: unknown
  pinned: boolean
  replyTo?: { messageId: string; senderName: string; text: string }
}

type GroupMember = {
  uid: string
  username: string
  displayName: string
  photoURL: string
}

type GroupMediaUser = {
  uid: string
  getIdToken(forceRefresh?: boolean): Promise<string>
}

type GroupJoinRequest = {
  id: string
  userId: string
  displayName: string
  status: 'pending' | 'accepted' | 'rejected'
  createdAt: unknown
}

type GroupActivityAction = 'group_created' | 'member_added' | 'member_removed' | 'admin_promoted' | 'admin_demoted' | 'owner_transferred' | 'settings_updated' | 'invite_updated' | 'join_request_accepted' | 'join_request_declined' | 'group_photo_updated' | 'group_photo_removed'

type GroupMessageReport = {
  id: string
  reporterUid: string
  messageId: string
  reportedUid: string
  messagePreview: string
  reason: 'spam' | 'harassment' | 'inappropriate' | 'impersonation' | 'other'
  status: 'open' | 'reviewed' | 'actioned'
  createdAt: unknown
}

type GroupActivityEntry = {
  id: string
  actorUid: string
  actorName: string
  action: GroupActivityAction
  targetUid: string
  detail: string
  createdAt: unknown
}

type PublicGroupInvite = {
  code: string
  groupId: string
  groupName: string
  description: string
  policy: 'approval' | 'open'
  active: boolean
}

type GroupsScreenProps = {
  userId: string
  displayName: string
  mediaUser?: GroupMediaUser
  generalWallpaper?: string
  generalWallpaperImageUrl?: string
  inviteCode?: string
  onSignIn?: () => void
}

function groupFromSnapshot(id: string, data: Record<string, unknown>): ChaterGroup {
  return {
    id,
    name: typeof data.name === 'string' ? data.name : 'Chater group',
    description: typeof data.description === 'string' ? data.description : '',
    ownerId: typeof data.ownerId === 'string' ? data.ownerId : '',
    adminIds: Array.isArray(data.adminIds) ? data.adminIds.filter((item): item is string => typeof item === 'string') : [],
    memberIds: Array.isArray(data.memberIds) ? data.memberIds.filter((item): item is string => typeof item === 'string') : [],
    photoURL: typeof data.photoURL === 'string' ? data.photoURL : '',
    lastMessageText: typeof data.lastMessageText === 'string' ? data.lastMessageText : '',
    lastMessageSenderId: typeof data.lastMessageSenderId === 'string' ? data.lastMessageSenderId : '',
    lastMessageAt: data.lastMessageAt ?? null,
    onlyAdminsCanSend: data.onlyAdminsCanSend === true,
    membersCanAddMembers: data.membersCanAddMembers !== false,
    membersCanChangePhoto: data.membersCanChangePhoto !== false,
    inviteCode: typeof data.inviteCode === 'string' ? data.inviteCode : '',
    invitePolicy: data.invitePolicy === 'open' ? 'open' : 'approval',
    inviteEnabled: data.inviteEnabled !== false
  }
}

function formatGroupTime(value: unknown): string {
  if (!value || typeof value !== 'object' || !('toDate' in value)) return ''
  try {
    const date = (value as { toDate(): Date }).toDate()
    return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(date)
  } catch {
    return ''
  }
}

function formatMemberName(profile: GroupMember | undefined, uid: string): string {
  return profile?.displayName || profile?.username || (uid === '' ? 'Chater member' : 'Member')
}

async function findPublicGroupMember(rawUsername: string, currentUserId: string): Promise<GroupMember> {
  const db = firestoreDb
  if (!db) throw new Error('Chater cannot connect to the member directory right now.')
  const username = rawUsername.trim().replace(/^@/, '').toLowerCase()
  if (!/^[a-z0-9_]{3,20}$/.test(username)) {
    throw new Error('Enter a valid Chater username (3–20 letters, numbers or underscores).')
  }
  const usernameSnapshot = await getDoc(doc(db, 'usernames', username))
  if (!usernameSnapshot.exists()) throw new Error('No Chater account uses that username.')
  const uid = usernameSnapshot.data()?.uid
  if (typeof uid !== 'string' || !uid || uid === currentUserId) {
    throw new Error('Choose another Chater member.')
  }
  const profileSnapshot = await getDoc(doc(db, 'users', uid))
  if (!profileSnapshot.exists()) throw new Error('That Chater profile is not available.')
  const profile = profileSnapshot.data() as Record<string, unknown>
  return {
    uid,
    username,
    displayName: typeof profile.displayName === 'string' && profile.displayName.trim() ? profile.displayName.trim() : username,
    photoURL: typeof profile.photoURL === 'string' ? profile.photoURL : ''
  }
}

function makeInviteCode(): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('')
}

function makeInviteUrl(code: string): string {
  const url = new URL(import.meta.env.BASE_URL, window.location.origin)
  url.searchParams.set('groupInvite', code)
  return url.toString()
}

function isGroupThemeColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value)
}

export default function GroupsScreen({
  userId, displayName, mediaUser, generalWallpaper = 'default',
  generalWallpaperImageUrl = '', inviteCode = '', onSignIn
}: GroupsScreenProps) {
  const [groups, setGroups] = useState<ChaterGroup[]>([])
  const [activeGroup, setActiveGroup] = useState<ChaterGroup | null>(null)
  const [messages, setMessages] = useState<GroupMessage[]>([])
  const [mutedGroupIds, setMutedGroupIds] = useState<string[]>([])
  const [groupTypingUsers, setGroupTypingUsers] = useState<string[]>([])
  const [groupReadReceipts, setGroupReadReceipts] = useState<{ uid: string; lastReadMessageId: string }[]>([])
  const [activeMessageReactions, setActiveMessageReactions] = useState<GroupReaction[]>([])
  const [members, setMembers] = useState<GroupMember[]>([])
  const [groupsBusy, setGroupsBusy] = useState(true)
  const [messageDraft, setMessageDraft] = useState('')
  const [forwardingMessage, setForwardingMessage] = useState<GroupMessage | null>(null)
  const [mentionIds, setMentionIds] = useState<string[]>([])
  const [replyingTo, setReplyingTo] = useState<GroupMessage | null>(null)
  const longPressTimer = useRef<number | null>(null)
  const longPressTriggered = useRef(false)
  const lastGroupReceiptRef = useRef('')
  const groupTypingTimerRef = useRef<number | null>(null)
  const [messageSearchOpen, setMessageSearchOpen] = useState(false)
  const [messageSearch, setMessageSearch] = useState('')
  const [announcementMode, setAnnouncementMode] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [groupName, setGroupName] = useState('')
  const [groupDescription, setGroupDescription] = useState('')
  const [createUsername, setCreateUsername] = useState('')
  const [selectedMembers, setSelectedMembers] = useState<GroupMember[]>([])
  const [memberLookupBusy, setMemberLookupBusy] = useState(false)
  const [memberLookupNotice, setMemberLookupNotice] = useState('')
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [memberUsername, setMemberUsername] = useState('')
  const [groupSearch, setGroupSearch] = useState('')
  const [memberSearch, setMemberSearch] = useState('')
  const [pendingDeleteMessageId, setPendingDeleteMessageId] = useState('')
  const [groupMenuOpen, setGroupMenuOpen] = useState(false)
  const [selectedMessageId, setSelectedMessageId] = useState('')
  const [editMessageId, setEditMessageId] = useState('')
  const [editMessageDraft, setEditMessageDraft] = useState('')
  const [groupThemeOpen, setGroupThemeOpen] = useState(false)
  const [groupThemeColorDraft, setGroupThemeColorDraft] = useState('#173b4a')
  const [groupThemeBusy, setGroupThemeBusy] = useState(false)
  const [groupAppearance, setGroupAppearance] = useState({ color: '', imageUrl: '' })
  const [groupPhotoBusy, setGroupPhotoBusy] = useState(false)
  const [editOnlyAdminsCanSend, setEditOnlyAdminsCanSend] = useState(false)
  const [editMembersCanAddMembers, setEditMembersCanAddMembers] = useState(true)
  const [editMembersCanChangePhoto, setEditMembersCanChangePhoto] = useState(true)
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)
  const [transferOwnerTarget, setTransferOwnerTarget] = useState<GroupMember | null>(null)
  const [editInfoOpen, setEditInfoOpen] = useState(false)
  const [editGroupName, setEditGroupName] = useState('')
  const [editGroupDescription, setEditGroupDescription] = useState('')
  const [inviteCodeDraft, setInviteCodeDraft] = useState('')
  const [invitePolicyDraft, setInvitePolicyDraft] = useState<'approval' | 'open'>('approval')
  const [inviteBusy, setInviteBusy] = useState(false)
  const [joinRequests, setJoinRequests] = useState<GroupJoinRequest[]>([])
  const [groupActivity, setGroupActivity] = useState<GroupActivityEntry[]>([])
  const [groupReports, setGroupReports] = useState<GroupMessageReport[]>([])
  const [reportMessageId, setReportMessageId] = useState('')
  const [reportReason, setReportReason] = useState<GroupMessageReport['reason']>('spam')
  const [inviteInfo, setInviteInfo] = useState<PublicGroupInvite | null>(null)
  const [inviteBusyState, setInviteBusyState] = useState(false)
  const [inviteStatus, setInviteStatus] = useState('')
  const [watchJoinRequest, setWatchJoinRequest] = useState(false)
  const [workspaceToolsOpen, setWorkspaceToolsOpen] = useState(false)
  const photoInputRef = useRef<HTMLInputElement | null>(null)
  const themeImageInputRef = useRef<HTMLInputElement | null>(null)
  const processedInviteRef = useRef('')
  const activeGroupId = activeGroup?.id ?? ''
  const activeGroupMemberIds = activeGroup?.memberIds.join('|') ?? ''
  const isAdmin = Boolean(activeGroup && activeGroup.adminIds.includes(userId))
  const isOwner = Boolean(activeGroup && activeGroup.ownerId === userId)
  const canAddMembers = Boolean(activeGroup && (isAdmin || activeGroup.membersCanAddMembers))
  const canChangeGroupPhoto = Boolean(activeGroup && (isAdmin || activeGroup.membersCanChangePhoto))
  const groupInviteUrl = activeGroup?.inviteCode ? makeInviteUrl(activeGroup.inviteCode) : ''
  const groupThreadStyle: CSSProperties | undefined = groupAppearance.imageUrl
    ? { backgroundImage: `linear-gradient(#0004,#0004), url("${groupAppearance.imageUrl}")`, backgroundSize: 'cover', backgroundPosition: 'center' }
    : generalWallpaperImageUrl && !groupAppearance.color
      ? { backgroundImage: `linear-gradient(#0004,#0004), url("${generalWallpaperImageUrl}")`, backgroundSize: 'cover', backgroundPosition: 'center' }
      : groupAppearance.color
        ? { backgroundColor: groupAppearance.color, backgroundImage: 'none' }
        : undefined

  useEffect(() => {
    if (!activeGroup) return
    setInviteCodeDraft(activeGroup.inviteCode)
    setInvitePolicyDraft(activeGroup.invitePolicy)
  }, [activeGroupId, activeGroup?.inviteCode, activeGroup?.invitePolicy])

  useEffect(() => {
    if (!activeGroup) return
    const handleGroupBack = (event: Event) => {
      if (selectedMessageId) {
        setSelectedMessageId('')
        event.preventDefault()
        return
      }
      if (editMessageId) {
        setEditMessageId('')
        setEditMessageDraft('')
        event.preventDefault()
        return
      }
      if (groupMenuOpen) {
        setGroupMenuOpen(false)
        event.preventDefault()
        return
      }
      if (groupThemeOpen) {
        setGroupThemeOpen(false)
        event.preventDefault()
        return
      }
      if (detailsOpen) {
        setDetailsOpen(false)
        setEditInfoOpen(false)
        setDeleteConfirmOpen(false)
        event.preventDefault()
        return
      }
      if (messageSearchOpen) {
        setMessageSearchOpen(false)
        setMessageSearch('')
        event.preventDefault()
        return
      }
      setActiveGroup(null)
      setNotice('')
      event.preventDefault()
    }
    window.addEventListener('chater:android-back', handleGroupBack)
    return () => window.removeEventListener('chater:android-back', handleGroupBack)
  }, [activeGroup, selectedMessageId, editMessageId, groupMenuOpen, groupThemeOpen, detailsOpen, messageSearchOpen])

  useEffect(() => {
    const db = firestoreDb
    if (!db || !userId) {
      setGroups([])
      setGroupsBusy(false)
      return
    }
    setGroupsBusy(true)
    return onSnapshot(
      firestoreQuery(collection(db, 'groups'), where('memberIds', 'array-contains', userId)),
      snapshot => {
        const next = snapshot.docs
          .map(item => groupFromSnapshot(item.id, item.data() as Record<string, unknown>))
          .filter(group => group.memberIds.includes(userId))
          .sort((left, right) => left.name.localeCompare(right.name))
        setGroups(next)
        setActiveGroup(current => current ? next.find(group => group.id === current.id) || null : null)
        setGroupsBusy(false)
      },
      () => {
        setGroups([])
        setGroupsBusy(false)
        setNotice('Your groups could not be loaded. Check that the latest Chater group security rules are published.')
      }
    )
  }, [userId])

  useEffect(() => {
    const db = firestoreDb
    if (!db || !activeGroupId) {
      setMessages([])
      setMembers([])
      return
    }
    let active = true
    const messagesQuery = firestoreQuery(
      collection(db, 'groups', activeGroupId, 'messages'),
      orderBy('createdAt', 'asc')
    )
    const stopMessages = onSnapshot(messagesQuery, snapshot => {
      if (!active) return
      const nextMessages = snapshot.docs.map(item => {
        const data = item.data() as Record<string, unknown>
        return {
          id: item.id,
          senderId: typeof data.senderId === 'string' ? data.senderId : '',
          senderName: typeof data.senderName === 'string' ? data.senderName : 'Chater member',
          text: typeof data.text === 'string' ? data.text : '',
          kind: data.kind === 'announcement' ? 'announcement' as const : 'text' as const,
          createdAt: data.createdAt,
          pinned: data.pinned === true,
          replyTo: data.replyTo && typeof data.replyTo === 'object' ? data.replyTo as GroupMessage['replyTo'] : undefined
        }
      }).filter(message => message.senderId && message.text)
      setMessages(nextMessages)
      const latest = nextMessages[nextMessages.length - 1]
      if (latest && latest.id !== lastGroupReceiptRef.current) {
        lastGroupReceiptRef.current = latest.id
        void setDoc(doc(db, 'groups', activeGroupId, 'readReceipts', userId), {
          uid: userId, lastReadMessageId: latest.id, readAt: serverTimestamp()
        }, { merge: true }).catch(() => undefined)
      }
    }, () => {
      if (active) setNotice('Group messages could not be loaded. Check your connection and group permissions.')
    })
    void Promise.all(activeGroupMemberIds.split('|').filter(Boolean).map(async uid => {
      try {
        const profileSnapshot = await getDoc(doc(db, 'users', uid))
        if (!profileSnapshot.exists()) return {
          uid, username: '', displayName: uid === userId ? displayName : 'Chater member', photoURL: ''
        }
        const profile = profileSnapshot.data() as Record<string, unknown>
        return {
          uid,
          username: typeof profile.username === 'string' ? profile.username : '',
          displayName: typeof profile.displayName === 'string' && profile.displayName.trim()
            ? profile.displayName.trim()
            : (typeof profile.username === 'string' ? profile.username : 'Chater member'),
          photoURL: typeof profile.photoURL === 'string' ? profile.photoURL : ''
        }
      } catch {
        return { uid, username: '', displayName: uid === userId ? displayName : 'Chater member', photoURL: '' }
      }
    })).then(profiles => {
      if (active) setMembers(profiles)
    })
    return () => {
      active = false
      stopMessages()
    }
  }, [activeGroupId, activeGroupMemberIds, displayName, userId])

  useEffect(() => {
    const db = firestoreDb
    lastGroupReceiptRef.current = ''
    if (!db || !activeGroupId) {
      setGroupTypingUsers([])
      setGroupReadReceipts([])
      return
    }
    const stopTyping = onSnapshot(collection(db, 'groups', activeGroupId, 'typing'), snapshot => {
      const now = Date.now()
      const names = snapshot.docs.flatMap(item => {
        const data = item.data() as Record<string, unknown>
        const updatedAt = data.updatedAt && typeof data.updatedAt === 'object' && 'toMillis' in data.updatedAt
          ? Number((data.updatedAt as { toMillis: () => number }).toMillis())
          : 0
        if (item.id === userId || data.isTyping !== true || !updatedAt || now - updatedAt > 10000) return []
        return [typeof data.displayName === 'string' && data.displayName.trim() ? data.displayName : 'A member']
      })
      setGroupTypingUsers(names)
    }, () => setGroupTypingUsers([]))
    const stopReceipts = onSnapshot(collection(db, 'groups', activeGroupId, 'readReceipts'), snapshot => {
      setGroupReadReceipts(snapshot.docs.map(item => {
        const data = item.data() as Record<string, unknown>
        return { uid: item.id, lastReadMessageId: typeof data.lastReadMessageId === 'string' ? data.lastReadMessageId : '' }
      }))
    }, () => setGroupReadReceipts([]))
    return () => { stopTyping(); stopReceipts() }
  }, [activeGroupId, userId])

  useEffect(() => {
    const db = firestoreDb
    if (!db || !activeGroupId || !selectedMessageId) { setActiveMessageReactions([]); return }
    return onSnapshot(collection(db, 'groups', activeGroupId, 'messages', selectedMessageId, 'reactions'), snapshot => {
      setActiveMessageReactions(snapshot.docs.map(item => {
        const data = item.data() as Record<string, unknown>
        return { uid: item.id, emoji: typeof data.emoji === 'string' ? data.emoji : '' }
      }).filter(item => item.emoji))
    }, () => setActiveMessageReactions([]))
  }, [activeGroupId, selectedMessageId])

  const setGroupTyping = (isTyping: boolean) => {
    const db = firestoreDb
    if (!db || !activeGroupId) return
    void setDoc(doc(db, 'groups', activeGroupId, 'typing', userId), {
      uid: userId,
      displayName: displayName.trim().slice(0, 50) || 'Chater member',
      isTyping,
      updatedAt: serverTimestamp()
    }, { merge: true }).catch(() => undefined)
  }

  const handleGroupDraftChange = (value: string) => {
    setMessageDraft(value)
    if (groupTypingTimerRef.current !== null) window.clearTimeout(groupTypingTimerRef.current)
    setGroupTyping(Boolean(value.trim()))
    if (value.trim()) {
      groupTypingTimerRef.current = window.setTimeout(() => {
        setGroupTyping(false)
        groupTypingTimerRef.current = null
      }, 1600)
    }
  }

  useEffect(() => () => {
    if (groupTypingTimerRef.current !== null) window.clearTimeout(groupTypingTimerRef.current)
    const db = firestoreDb
    if (db && activeGroupId) {
      void setDoc(doc(db, 'groups', activeGroupId, 'typing', userId), {
        uid: userId, displayName: displayName.trim().slice(0, 50) || 'Chater member',
        isTyping: false, updatedAt: serverTimestamp()
      }, { merge: true }).catch(() => undefined)
    }
  }, [activeGroupId, userId, displayName])

  useEffect(() => {
    const db = firestoreDb
    if (!db || !userId || !activeGroupId) {
      setGroupAppearance({ color: '', imageUrl: '' })
      return
    }
    return onSnapshot(doc(db, 'users', userId, 'groupPreferences', activeGroupId), snapshot => {
      if (typeof snapshot.exists !== 'function' || !snapshot.exists()) {
        setGroupAppearance({ color: '', imageUrl: '' })
        setMutedGroupIds([])
        return
      }
      const saved = snapshot.data() as Record<string, unknown>
      setGroupAppearance({
        color: isGroupThemeColor(saved.color) ? saved.color : '',
        imageUrl: isChaterMediaUrl(saved.imageUrl) ? saved.imageUrl : ''
      })
      setMutedGroupIds(saved.muted === true ? [activeGroupId] : [])
    }, () => { setGroupAppearance({ color: '', imageUrl: '' }); setMutedGroupIds([]) })
  }, [activeGroupId, userId])

  useEffect(() => {
    const db = firestoreDb
    if (!db || !activeGroup || !isAdmin) {
      setJoinRequests([])
      return
    }
    return onSnapshot(collection(db, 'groups', activeGroup.id, 'joinRequests'), snapshot => {
      const pendingRequests: GroupJoinRequest[] = snapshot.docs.map(item => {
        const data = item.data() as Record<string, unknown>
        const status: GroupJoinRequest['status'] =
          data.status === 'accepted' ? 'accepted'
            : data.status === 'rejected' ? 'rejected'
              : 'pending'
        return {
          id: item.id,
          userId: typeof data.userId === 'string' ? data.userId : item.id,
          displayName: typeof data.displayName === 'string' ? data.displayName : 'Chater member',
          status,
          createdAt: data.createdAt
        }
      })
      setJoinRequests(pendingRequests.filter(item => item.status === 'pending'))
    }, () => setJoinRequests([]))
  }, [activeGroupId, isAdmin])

  useEffect(() => {
    const db = firestoreDb
    if (!db || !inviteCode) return
    let active = true
    void getDoc(doc(db, 'groupInvites', inviteCode)).then(snapshot => {
      if (!active) return
      if (!snapshot.exists()) {
        setInviteInfo(null)
        setInviteStatus('This group invitation is unavailable or has been disabled.')
        return
      }
      const data = snapshot.data() as Record<string, unknown>
      const info: PublicGroupInvite = {
        code: inviteCode,
        groupId: typeof data.groupId === 'string' ? data.groupId : '',
        groupName: typeof data.groupName === 'string' ? data.groupName : 'Chater group',
        description: typeof data.description === 'string' ? data.description : '',
        policy: data.policy === 'open' ? 'open' : 'approval',
        active: data.active === true
      }
      setInviteInfo(info)
      if (!info.active || !info.groupId) setInviteStatus('This group invitation has been disabled.')
      else if (!userId) setInviteStatus('Sign in to continue with this group invitation.')
    }).catch(() => {
      if (active) setInviteStatus('Chater could not load this group invitation. Check your connection and try again.')
    })
    return () => { active = false }
  }, [inviteCode, userId])

  useEffect(() => {
    const db = firestoreDb
    if (!db || !userId || groupsBusy || !inviteInfo?.active || !inviteCode) return
    const attemptKey = userId + ':' + inviteCode
    if (processedInviteRef.current === attemptKey) return
    processedInviteRef.current = attemptKey
    let active = true
    const requestRef = doc(db, 'groups', inviteInfo.groupId, 'joinRequests', userId)
    const handleInvite = async () => {
      setInviteBusyState(true)
      setInviteStatus('')
      try {
        const alreadyJoined = groups.find(group => group.id === inviteInfo.groupId)
        if (alreadyJoined) {
          setActiveGroup(alreadyJoined)
          setInviteStatus('You are already a member of ' + inviteInfo.groupName + '.')
          return
        }
        const existingRequest = inviteInfo.policy === 'approval' ? await getDoc(requestRef) : null
        if (existingRequest?.exists()) {
          const saved = existingRequest.data() as Record<string, unknown>
          if (saved.status === 'pending') {
            setInviteStatus('Your request to join this group is already waiting for an administrator.')
            setWatchJoinRequest(true)
            return
          }
          if (saved.status === 'accepted') {
            const acceptedGroup = await getDoc(doc(db, 'groups', inviteInfo.groupId))
            if (acceptedGroup.exists()) setActiveGroup(groupFromSnapshot(acceptedGroup.id, acceptedGroup.data() as Record<string, unknown>))
            setInviteStatus('Your request was accepted. Welcome to the group.')
            return
          }
          if (saved.status === 'rejected') {
            setInviteStatus('This group request was declined. You cannot submit another request using this invitation.')
            return
          }
        }
        if (inviteInfo.policy === 'open') {
          await updateDoc(doc(db, 'groups', inviteInfo.groupId), {
            memberIds: arrayUnion(userId),
            updatedAt: serverTimestamp()
          })
          const joined = await getDoc(doc(db, 'groups', inviteInfo.groupId))
          if (joined.exists()) setActiveGroup(groupFromSnapshot(joined.id, joined.data() as Record<string, unknown>))
          setInviteStatus('You joined ' + inviteInfo.groupName + '.')
        } else {
          await setDoc(requestRef, {
            userId,
            displayName: displayName.trim() || 'Chater member',
            status: 'pending',
            inviteCode,
            createdAt: serverTimestamp()
          })
          setInviteStatus('Your request to join ' + inviteInfo.groupName + ' has been sent to its administrators.')
          setWatchJoinRequest(true)
        }
      } catch (error) {
        if (active) setInviteStatus(error instanceof Error ? error.message : 'Chater could not process this group invitation.')
      } finally {
        if (active) setInviteBusyState(false)
      }
    }
    void handleInvite()
    return () => { active = false }
  }, [displayName, groups, groupsBusy, inviteCode, inviteInfo?.active, inviteInfo?.groupId, inviteInfo?.groupName, inviteInfo?.policy, userId])

  useEffect(() => {
    const db = firestoreDb
    if (!db || !userId || !inviteInfo || !watchJoinRequest) return
    return onSnapshot(doc(db, 'groups', inviteInfo.groupId, 'joinRequests', userId), async snapshot => {
      if (!snapshot.exists()) return
      const saved = snapshot.data() as Record<string, unknown>
      if (saved.status === 'accepted') {
        setInviteStatus('Your request was accepted. Welcome to the group.')
        const groupSnapshot = await getDoc(doc(db, 'groups', inviteInfo.groupId))
        if (groupSnapshot.exists()) setActiveGroup(groupFromSnapshot(groupSnapshot.id, groupSnapshot.data() as Record<string, unknown>))
        setWatchJoinRequest(false)
      } else if (saved.status === 'rejected') {
        setInviteStatus('The group administrators did not approve your request.')
        setWatchJoinRequest(false)
      }
    })
  }, [inviteInfo?.groupId, userId, watchJoinRequest])

  useEffect(() => {
    const db = firestoreDb
    if (!db || !activeGroup || !isAdmin) {
      setGroupActivity([])
      return
    }
    const activityQuery = firestoreQuery(
      collection(db, 'groups', activeGroup.id, 'activity'),
      orderBy('createdAt', 'desc'),
      limit(30)
    )
    return onSnapshot(activityQuery, snapshot => {
      setGroupActivity(snapshot.docs.map(item => {
        const data = item.data() as Record<string, unknown>
        const action = data.action
        const knownActions: GroupActivityAction[] = [
          'group_created', 'member_added', 'member_removed', 'admin_promoted', 'admin_demoted',
          'owner_transferred', 'settings_updated', 'invite_updated', 'join_request_accepted',
          'join_request_declined', 'group_photo_updated', 'group_photo_removed'
        ]
        return {
          id: item.id,
          actorUid: typeof data.actorUid === 'string' ? data.actorUid : '',
          actorName: typeof data.actorName === 'string' ? data.actorName : 'Group administrator',
          action: knownActions.includes(action as GroupActivityAction) ? action as GroupActivityAction : 'settings_updated',
          targetUid: typeof data.targetUid === 'string' ? data.targetUid : '',
          detail: typeof data.detail === 'string' ? data.detail : '',
          createdAt: data.createdAt
        }
      }))
    }, () => setGroupActivity([]))
  }, [activeGroupId, isAdmin])

  useEffect(() => {
    const db = firestoreDb
    if (!db || !activeGroup || !isAdmin) {
      setGroupReports([])
      return
    }
    const reportsQuery = firestoreQuery(
      collection(db, 'groups', activeGroup.id, 'reports'),
      orderBy('createdAt', 'desc'),
      limit(30)
    )
    return onSnapshot(reportsQuery, snapshot => {
      setGroupReports(snapshot.docs.map(item => {
        const data = item.data() as Record<string, unknown>
        const reason = data.reason
        const status = data.status
        return {
          id: item.id,
          reporterUid: typeof data.reporterUid === 'string' ? data.reporterUid : '',
          messageId: typeof data.messageId === 'string' ? data.messageId : '',
          reportedUid: typeof data.reportedUid === 'string' ? data.reportedUid : '',
          messagePreview: typeof data.messagePreview === 'string' ? data.messagePreview : '',
          reason: reason === 'harassment' || reason === 'inappropriate' || reason === 'impersonation' || reason === 'other' ? reason : 'spam',
          status: status === 'reviewed' || status === 'actioned' ? status : 'open',
          createdAt: data.createdAt
        }
      }))
    }, () => setGroupReports([]))
  }, [activeGroupId, isAdmin])

  const filteredGroupMessages = useMemo(() => {
    const term = messageSearch.trim().toLowerCase()
    if (!term) return messages
    return messages.filter(message =>
      message.text.toLowerCase().includes(term) || message.senderName.toLowerCase().includes(term)
    )
  }, [messages, messageSearch])

  const mentionQuery = useMemo(() => {
    const match = messageDraft.match(/(?:^|\\s)@([a-zA-Z0-9_]*)$/)
    return match ? match[1].toLowerCase() : null
  }, [messageDraft])
  const mentionSuggestions = useMemo(() => {
    if (mentionQuery === null) return []
    return members.filter(member => member.uid !== userId
      && member.username.toLowerCase().includes(mentionQuery))
      .slice(0, 6)
  }, [members, mentionQuery, userId])

  const selectGroupMention = (member: GroupMember) => {
    setMessageDraft(current => current.replace(/(?:^|\\s)@[a-zA-Z0-9_]*$/, match => match.slice(0, 1) + '@' + member.username + ' '))
    setMentionIds(current => Array.from(new Set([...current, member.uid])).slice(0, 10))
  }

  const visibleGroups = useMemo(() => {
    const search = groupSearch.trim().toLowerCase()
    return groups.filter(group => !search || group.name.toLowerCase().includes(search) || group.description.toLowerCase().includes(search))
  }, [groups, groupSearch])

  const resetCreate = () => {
    setCreateOpen(false)
    setGroupName('')
    setGroupDescription('')
    setCreateUsername('')
    setSelectedMembers([])
    setMemberLookupNotice('')
    setNotice('')
  }

  const addMemberToSelection = async () => {
    if (!createUsername.trim()) return
    setMemberLookupBusy(true)
    setMemberLookupNotice('')
    try {
      const profile = await findPublicGroupMember(createUsername, userId)
      if (selectedMembers.some(member => member.uid === profile.uid)) {
        setMemberLookupNotice('That member has already been added.')
      } else if (selectedMembers.length >= 19) {
        setMemberLookupNotice('A new group can start with up to 20 members.')
      } else {
        setSelectedMembers(current => [...current, profile])
        setCreateUsername('')
      }
    } catch (error) {
      setMemberLookupNotice(error instanceof Error ? error.message : 'The member could not be found.')
    } finally {
      setMemberLookupBusy(false)
    }
  }

  const recordGroupActivity = async (
    groupId: string,
    action: GroupActivityAction,
    targetUid = '',
    detail = ''
  ) => {
    const db = firestoreDb
    if (!db) return
    try {
      await addDoc(collection(db, 'groups', groupId, 'activity'), {
        actorUid: userId,
        actorName: displayName.trim().slice(0, 50) || 'Chater member',
        action,
        targetUid,
        detail: detail.replace(/\\s+/g, ' ').slice(0, 180),
        createdAt: serverTimestamp()
      })
    } catch {
      // An audit-write outage must not undo an already completed group action.
    }
  }

  const createGroup = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const db = firestoreDb
    const name = groupName.trim().replace(/\s+/g, ' ')
    const description = groupDescription.trim().replace(/\s+/g, ' ')
    if (!db || !userId) {
      setMemberLookupNotice('Sign in to create a Chater group.')
      return
    }
    if (name.length < 2 || name.length > 50) {
      setMemberLookupNotice('Group names must be 2–50 characters.')
      return
    }
    if (description.length > 180) {
      setMemberLookupNotice('Group descriptions must be 180 characters or fewer.')
      return
    }
    if (selectedMembers.length < 1) {
      setMemberLookupNotice('Add at least one other Chater member to create a group.')
      return
    }
    setBusy(true)
    setMemberLookupNotice('')
    try {
      const groupId = crypto.randomUUID().replace(/-/g, '')
      const groupRef = doc(db, 'groups', groupId)
      const inviteCode = makeInviteCode()
      const inviteRef = doc(db, 'groupInvites', inviteCode)
      await runTransaction(db, async transaction => {
        transaction.set(groupRef, {
          name,
          description,
          photoURL: '',
          ownerId: userId,
          adminIds: [userId],
          memberIds: [userId, ...selectedMembers.map(member => member.uid)],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          lastMessageText: '',
          lastMessageSenderId: '',
          lastMessageAt: null,
          onlyAdminsCanSend: false,
          membersCanAddMembers: true,
          membersCanChangePhoto: true,
          inviteCode,
          invitePolicy: 'approval',
          inviteEnabled: true
        })
        transaction.set(inviteRef, {
          groupId,
          groupName: name,
          description,
          policy: 'approval',
          active: true,
          createdBy: userId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        })
      })
      await recordGroupActivity(groupId, 'group_created', userId, name)
      resetCreate()
      setNotice('Your group has been created. Its invite link is ready in Group info.')
    } catch (error) {
      setMemberLookupNotice(error instanceof Error ? error.message : 'Chater could not create this group. Check the group security rules and try again.')
    } finally {
      setBusy(false)
    }
  }

  const sendGroupMessage = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const db = firestoreDb
    const group = activeGroup
    const text = messageDraft.replace(/\r\n?/g, '\n').trim()
    if (!db || !group || !group.memberIds.includes(userId) || (group.onlyAdminsCanSend && !isAdmin) || !text || text.length > 4000 || busy) return
    setBusy(true)
    setNotice('')
    try {
      const groupRef = doc(db, 'groups', group.id)
      const messageRef = doc(collection(db, 'groups', group.id, 'messages'))
      await runTransaction(db, async transaction => {
        const snapshot = await transaction.get(groupRef)
        const data = snapshot.data()
        if (!snapshot.exists() || !Array.isArray(data?.memberIds) || !data.memberIds.includes(userId)) {
          throw new Error('You are no longer a member of this group.')
        }
        transaction.set(messageRef, {
          senderId: userId,
          senderName: displayName.trim() || 'Chater member',
          text,
          kind: announcementMode && isAdmin ? 'announcement' : 'text',
          createdAt: serverTimestamp(),
          mentionIds: mentionIds.slice(0, 10),
          ...(replyingTo ? { replyTo: { messageId: replyingTo.id, senderName: replyingTo.senderName, text: replyingTo.text.slice(0, 300) } } : {})
        })
        transaction.update(groupRef, {
          lastMessageText: text.replace(/\s+/g, ' ').slice(0, 180),
          lastMessageSenderId: userId,
          lastMessageAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        })
      })
      setMessageDraft('')
      setGroupTyping(false)
      if (groupTypingTimerRef.current !== null) window.clearTimeout(groupTypingTimerRef.current)
      setReplyingTo(null)
      setMentionIds([])
      setAnnouncementMode(false)
    } catch (error) {
      setNotice(error instanceof Error && error.message
        ? error.message
        : 'The group message could not be sent. Check your connection and group permissions.')
    } finally {
      setBusy(false)
    }
  }

  const toggleCurrentGroupMute = async () => {
    const db = firestoreDb
    const group = activeGroup
    if (!db || !group || !userId) return
    const muted = mutedGroupIds.includes(group.id)
    setBusy(true)
    try {
      await setDoc(doc(db, 'users', userId, 'groupPreferences', group.id), {
        muted: !muted,
        updatedAt: serverTimestamp()
      }, { merge: true })
      setNotice(!muted ? 'Group muted for this account.' : 'Group unmuted for this account.')
      setGroupMenuOpen(false)
    } catch {
      setNotice('Group notification preference could not be saved.')
    } finally { setBusy(false) }
  }

  const forwardGroupMessageTo = async (destination: ChaterGroup) => {
    const db = firestoreDb
    const source = activeGroup
    const original = forwardingMessage
    if (!db || !source || !original || destination.id === source.id || !destination.memberIds.includes(userId)) return
    setBusy(true)
    setNotice('')
    try {
      const groupRef = doc(db, 'groups', destination.id)
      const messageRef = doc(collection(db, 'groups', destination.id, 'messages'))
      const forwardedText = ('↪ Forwarded\n' + original.text).slice(0, 4000)
      await runTransaction(db, async transaction => {
        const snapshot = await transaction.get(groupRef)
        const data = snapshot.data()
        if (!snapshot.exists() || !Array.isArray(data?.memberIds) || !data.memberIds.includes(userId)) {
          throw new Error('You are no longer a member of that group.')
        }
        if (data.onlyAdminsCanSend === true && (!Array.isArray(data.adminIds) || !data.adminIds.includes(userId))) {
          throw new Error('Only administrators can send messages in that group.')
        }
        transaction.set(messageRef, {
          senderId: userId,
          senderName: displayName.trim() || 'Chater member',
          text: forwardedText,
          kind: 'text',
          mentionIds: [],
          createdAt: serverTimestamp()
        })
        transaction.update(groupRef, {
          lastMessageText: forwardedText.replace(/\s+/g, ' ').slice(0, 180),
          lastMessageSenderId: userId,
          lastMessageAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        })
      })
      setForwardingMessage(null)
      setNotice('Message forwarded to ' + destination.name + '.')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'The message could not be forwarded to that group.')
    } finally { setBusy(false) }
  }

  const submitGroupMessageReport = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const db = firestoreDb
    const group = activeGroup
    const message = messages.find(item => item.id === reportMessageId)
    if (!db || !group || !message || message.senderId === userId) return
    setBusy(true)
    setNotice('')
    try {
      const reportRef = doc(db, 'groups', group.id, 'reports', userId + '_' + message.id)
      await setDoc(reportRef, {
        reporterUid: userId,
        messageId: message.id,
        reportedUid: message.senderId,
        messagePreview: message.text.replace(/\s+/g, ' ').slice(0, 180),
        reason: reportReason,
        status: 'open',
        createdAt: serverTimestamp()
      })
      setReportMessageId('')
      setSelectedMessageId('')
      setNotice('Your report has been sent to the group administrators.')
    } catch {
      setNotice('This message may already have been reported by you, or Chater could not submit the report.')
    } finally { setBusy(false) }
  }

  const reviewGroupMessageReport = async (report: GroupMessageReport, status: 'reviewed' | 'actioned') => {
    const db = firestoreDb
    const group = activeGroup
    if (!db || !group || !isAdmin || report.status !== 'open') return
    setBusy(true)
    try {
      await updateDoc(doc(db, 'groups', group.id, 'reports', report.id), {
        status, reviewedBy: userId, reviewedAt: serverTimestamp()
      })
    } catch {
      setNotice('This message report could not be updated. Check group permissions and Firestore Rules.')
    } finally { setBusy(false) }
  }

  const editGroupMessage = async () => {
    const db = firestoreDb
    const group = activeGroup
    const message = messages.find(item => item.id === editMessageId)
    const text = editMessageDraft.trim()
    if (!db || !group || !message || message.senderId !== userId || !text || text.length > 4000) return
    setBusy(true)
    try {
      await updateDoc(doc(db, 'groups', group.id, 'messages', message.id), { text })
      setEditMessageId('')
      setEditMessageDraft('')
      setSelectedMessageId('')
    } catch {
      setNotice('This message could not be edited. Check that the updated Chater group rules are published.')
    } finally { setBusy(false) }
  }

  const toggleGroupReaction = async (message: GroupMessage, emoji: string) => {
    const db = firestoreDb
    const group = activeGroup
    if (!db || !group || !group.memberIds.includes(userId)) return
    setBusy(true)
    try {
      const reactionRef = doc(db, 'groups', group.id, 'messages', message.id, 'reactions', userId)
      const saved = await getDoc(reactionRef)
      if (saved.exists() && saved.data().emoji === emoji) {
        await deleteDoc(reactionRef)
      } else {
        await setDoc(reactionRef, { userId, emoji, updatedAt: serverTimestamp() })
      }
    } catch {
      setNotice('Your group reaction could not be saved. Check that the latest group rules are published.')
    } finally { setBusy(false) }
  }

  const togglePinnedMessage = async (message: GroupMessage) => {
    const db = firestoreDb
    const group = activeGroup
    if (!db || !group || !isAdmin) return
    setBusy(true)
    try {
      await updateDoc(doc(db, 'groups', group.id, 'messages', message.id), { pinned: !message.pinned })
      setSelectedMessageId('')
    } catch {
      setNotice('This message could not be pinned. Check that the updated Chater group rules are published.')
    } finally { setBusy(false) }
  }

  const exportGroupChat = () => {
    const contents = messages.map(message => '[' + formatGroupTime(message.createdAt) + '] ' + message.senderName + ': ' + message.text).join('\\n')
    const file = new Blob([contents || 'No messages in this group.'], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(file)
    const link = document.createElement('a')
    link.href = url
    link.download = 'chater-' + (activeGroup?.name || 'group').toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-chat.txt'
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
    setGroupMenuOpen(false)
  }

  const deleteGroupMessage = async (messageId: string) => {
    const db = firestoreDb
    const group = activeGroup
    if (!db || !group || !pendingDeleteMessageId || !messages.some(message => message.id === messageId)) return
    const message = messages.find(item => item.id === messageId)
    if (!message || (message.senderId !== userId && !isAdmin)) return
    setBusy(true)
    setNotice('')
    try {
      await deleteDoc(doc(db, 'groups', group.id, 'messages', messageId))
      setPendingDeleteMessageId('')
    } catch {
      setNotice('Chater could not delete that group message. Check your connection and permissions.')
    } finally {
      setBusy(false)
    }
  }

  const addMemberToGroup = async () => {
    const db = firestoreDb
    const group = activeGroup
    if (!db || !group || !(isAdmin || group.membersCanAddMembers) || !memberUsername.trim()) return
    setMemberLookupBusy(true)
    setMemberLookupNotice('')
    try {
      const profile = await findPublicGroupMember(memberUsername, userId)
      if (group.memberIds.includes(profile.uid)) {
        setMemberLookupNotice('That person is already in this group.')
      } else if (group.memberIds.length >= 200) {
        setMemberLookupNotice('This group has reached its current 200-member limit.')
      } else {
        await updateDoc(doc(db, 'groups', group.id), {
          memberIds: arrayUnion(profile.uid),
          updatedAt: serverTimestamp()
        })
        if (isAdmin) await recordGroupActivity(group.id, 'member_added', profile.uid, profile.displayName)
        setMemberUsername('')
        setMemberLookupNotice('Member added to the group.')
      }
    } catch (error) {
      setMemberLookupNotice(error instanceof Error ? error.message : 'Chater could not add this member.')
    } finally {
      setMemberLookupBusy(false)
    }
  }

  const saveGroupThemeColor = async (color: string) => {
    const db = firestoreDb
    const group = activeGroup
    if (!db || !group || !/^#[0-9a-fA-F]{6}$/.test(color)) return
    setGroupThemeBusy(true)
    try {
      const previousImage = groupAppearance.imageUrl
      await setDoc(doc(db, 'users', userId, 'groupPreferences', group.id), {
        color: color.toLowerCase(), imageUrl: '', updatedAt: serverTimestamp()
      }, { merge: true })
      setGroupAppearance({ color: color.toLowerCase(), imageUrl: '' })
      setGroupThemeColorDraft(color.toLowerCase())
      if (previousImage && mediaUser) await deleteChaterMedia(mediaUser, previousImage).catch(() => undefined)
    } catch {
      setNotice('This personal group theme could not be saved.')
    } finally { setGroupThemeBusy(false) }
  }

  const uploadGroupThemeImage = async (file: File) => {
    const db = firestoreDb
    const group = activeGroup
    if (!db || !group || !mediaUser) return
    if (!file.type.startsWith('image/') || file.size > 8 * 1024 * 1024) {
      setNotice('Choose an image file that is 8 MB or smaller.')
      return
    }
    setGroupThemeBusy(true)
    let uploaded = ''
    try {
      uploaded = await uploadChaterMedia(mediaUser, file, {
        category: 'wallpaper', scope: 'group', groupId: group.id
      })
      await setDoc(doc(db, 'users', userId, 'groupPreferences', group.id), {
        color: '', imageUrl: uploaded, updatedAt: serverTimestamp()
      }, { merge: true })
      const previousImage = groupAppearance.imageUrl
      setGroupAppearance({ color: '', imageUrl: uploaded })
      if (previousImage && previousImage !== uploaded) await deleteChaterMedia(mediaUser, previousImage).catch(() => undefined)
      setNotice('Your personal theme for this group has been saved.')
    } catch (error) {
      if (uploaded) await deleteChaterMedia(mediaUser, uploaded).catch(() => undefined)
      setNotice(error instanceof Error ? error.message : 'The group theme image could not be uploaded.')
    } finally { setGroupThemeBusy(false) }
  }

  const resetGroupTheme = async () => {
    const db = firestoreDb
    const group = activeGroup
    if (!db || !group) return
    setGroupThemeBusy(true)
    try {
      const previousImage = groupAppearance.imageUrl
      await setDoc(doc(db, 'users', userId, 'groupPreferences', group.id), {
        color: '', imageUrl: '', updatedAt: serverTimestamp()
      }, { merge: true })
      setGroupAppearance({ color: '', imageUrl: '' })
      setGroupThemeColorDraft('#173b4a')
      if (previousImage && mediaUser) await deleteChaterMedia(mediaUser, previousImage).catch(() => undefined)
      setGroupThemeOpen(false)
    } catch {
      setNotice('The group has kept your current personal theme because it could not be reset.')
    } finally { setGroupThemeBusy(false) }
  }

  const uploadGroupPhoto = async (file: File) => {
    const db = firestoreDb
    const group = activeGroup
    if (!db || !group || !mediaUser || !canChangeGroupPhoto) return
    if (!file.type.startsWith('image/') || file.size > 5 * 1024 * 1024) {
      setNotice('Choose a group picture that is an image and no larger than 5 MB.')
      return
    }
    setGroupPhotoBusy(true)
    let uploaded = ''
    try {
      uploaded = await uploadChaterMedia(mediaUser, file, { category: 'group', groupId: group.id })
      await updateDoc(doc(db, 'groups', group.id), {
        photoURL: uploaded, photoUpdatedAt: serverTimestamp(), updatedAt: serverTimestamp()
      })
      if (isAdmin) await recordGroupActivity(group.id, 'group_photo_updated', '', 'Group picture updated')
      if (group.photoURL && group.photoURL !== uploaded) await deleteChaterMedia(mediaUser, group.photoURL).catch(() => undefined)
      setNotice('Group picture updated.')
    } catch (error) {
      if (uploaded) await deleteChaterMedia(mediaUser, uploaded).catch(() => undefined)
      setNotice(error instanceof Error ? error.message : 'The group picture could not be updated.')
    } finally { setGroupPhotoBusy(false) }
  }

  const removeGroupPhoto = async () => {
    const db = firestoreDb
    const group = activeGroup
    if (!db || !group || !canChangeGroupPhoto || !group.photoURL) return
    setGroupPhotoBusy(true)
    try {
      await updateDoc(doc(db, 'groups', group.id), {
        photoURL: '', photoUpdatedAt: serverTimestamp(), updatedAt: serverTimestamp()
      })
      if (isAdmin) await recordGroupActivity(group.id, 'group_photo_removed', '', 'Group picture removed')
      if (mediaUser) await deleteChaterMedia(mediaUser, group.photoURL).catch(() => undefined)
      setNotice('Group picture removed.')
    } catch {
      setNotice('The group picture could not be removed.')
    } finally { setGroupPhotoBusy(false) }
  }

  const saveGroupInvite = async () => {
    const db = firestoreDb
    const group = activeGroup
    const code = inviteCodeDraft.trim().toLowerCase()
    if (!db || !group || !isAdmin) return
    if (!/^[a-z0-9][a-z0-9_-]{4,31}$/.test(code)) {
      setMemberLookupNotice('Use 5–32 characters: lowercase letters, numbers, hyphens or underscores.')
      return
    }
    setInviteBusy(true)
    setMemberLookupNotice('')
    try {
      const batch = writeBatch(db)
      if (group.inviteCode && group.inviteCode !== code) {
        batch.set(doc(db, 'groupInvites', group.inviteCode), {
          active: false, updatedAt: serverTimestamp()
        }, { merge: true })
      }
      batch.update(doc(db, 'groups', group.id), {
        inviteCode: code, invitePolicy: invitePolicyDraft, inviteEnabled: true, updatedAt: serverTimestamp()
      })
      batch.set(doc(db, 'groupInvites', code), {
        groupId: group.id,
        groupName: group.name,
        description: group.description,
        policy: invitePolicyDraft,
        active: true,
        createdBy: userId,
        updatedAt: serverTimestamp()
      }, { merge: true })
      await batch.commit()
      await recordGroupActivity(group.id, 'invite_updated', '', invitePolicyDraft === 'open' ? 'Open link enabled' : 'Admin approval required')
      setMemberLookupNotice('Group invite link saved.')
    } catch (error) {
      setMemberLookupNotice(error instanceof Error ? error.message : 'Chater could not save this group invite link.')
    } finally { setInviteBusy(false) }
  }

  const copyGroupInvite = async () => {
    if (!groupInviteUrl) return
    try {
      await navigator.clipboard.writeText(groupInviteUrl)
      setMemberLookupNotice('Group invite link copied.')
    } catch {
      setMemberLookupNotice('Copy is unavailable in this browser. Select and copy the invite link.')
    }
  }

  const reviewJoinRequest = async (request: GroupJoinRequest, accept: boolean) => {
    const db = firestoreDb
    const group = activeGroup
    if (!db || !group || !isAdmin) return
    setBusy(true)
    try {
      const batch = writeBatch(db)
      if (accept && !group.memberIds.includes(request.userId)) {
        batch.update(doc(db, 'groups', group.id), {
          memberIds: arrayUnion(request.userId), updatedAt: serverTimestamp()
        })
      }
      batch.update(doc(db, 'groups', group.id, 'joinRequests', request.id), {
        status: accept ? 'accepted' : 'rejected',
        reviewedBy: userId,
        reviewedAt: serverTimestamp()
      })
      await batch.commit()
      await recordGroupActivity(group.id, accept ? 'join_request_accepted' : 'join_request_declined', request.userId, request.displayName)
      setMemberLookupNotice(accept ? 'Member request accepted.' : 'Member request declined.')
    } catch (error) {
      setMemberLookupNotice(error instanceof Error ? error.message : 'This join request could not be updated.')
    } finally { setBusy(false) }
  }

  const saveGroupInfo = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const db = firestoreDb
    const group = activeGroup
    const name = editGroupName.trim().replace(/\s+/g, ' ')
    const description = editGroupDescription.trim().replace(/\s+/g, ' ')
    if (!db || !group || !isAdmin) return
    if (name.length < 2 || name.length > 50 || description.length > 180) {
      setMemberLookupNotice('Use a group name of 2–50 characters and a description up to 180 characters.')
      return
    }
    setBusy(true)
    setMemberLookupNotice('')
    try {
      const batch = writeBatch(db)
      batch.update(doc(db, 'groups', group.id), {
        name,
        description,
        onlyAdminsCanSend: editOnlyAdminsCanSend,
        membersCanAddMembers: editMembersCanAddMembers,
        membersCanChangePhoto: editMembersCanChangePhoto,
        updatedAt: serverTimestamp()
      })
      if (group.inviteCode) {
        batch.set(doc(db, 'groupInvites', group.inviteCode), {
          groupName: name,
          description,
          updatedAt: serverTimestamp()
        }, { merge: true })
      }
      await batch.commit()
      await recordGroupActivity(group.id, 'settings_updated', '', name)
      setEditInfoOpen(false)
      setMemberLookupNotice('Group information updated.')
    } catch {
      setMemberLookupNotice('Chater could not save the group information.')
    } finally {
      setBusy(false)
    }
  }

  const changeMemberRole = async (member: GroupMember) => {
    const db = firestoreDb
    const group = activeGroup
    if (!db || !group || !isOwner || member.uid === userId) return
    setMemberLookupNotice('')
    try {
      const promoting = !group.adminIds.includes(member.uid)
      await updateDoc(doc(db, 'groups', group.id), {
        adminIds: promoting ? arrayUnion(member.uid) : arrayRemove(member.uid),
        updatedAt: serverTimestamp()
      })
      await recordGroupActivity(group.id, promoting ? 'admin_promoted' : 'admin_demoted', member.uid, member.displayName)
    } catch {
      setMemberLookupNotice('Only the group owner can change administrator roles.')
    }
  }

  const transferGroupOwnership = async (member: GroupMember) => {
    const db = firestoreDb
    const group = activeGroup
    if (!db || !group || !isOwner || member.uid === userId) return
    setBusy(true)
    setMemberLookupNotice('')
    try {
      await runTransaction(db, async transaction => {
        const groupRef = doc(db, 'groups', group.id)
        const snapshot = await transaction.get(groupRef)
        if (!snapshot.exists()) throw new Error('This group no longer exists.')
        const data = snapshot.data() as Record<string, unknown>
        const memberIds = Array.isArray(data.memberIds)
          ? data.memberIds.filter((uid): uid is string => typeof uid === 'string')
          : []
        const adminIds = Array.isArray(data.adminIds)
          ? data.adminIds.filter((uid): uid is string => typeof uid === 'string')
          : []
        if (data.ownerId !== userId || !memberIds.includes(member.uid)) {
          throw new Error('Only the current owner can transfer ownership to an existing member.')
        }
        transaction.update(groupRef, {
          ownerId: member.uid,
          adminIds: [...new Set([...adminIds, userId, member.uid])],
          updatedAt: serverTimestamp()
        })
      })
      await recordGroupActivity(group.id, 'owner_transferred', member.uid, member.displayName)
      setTransferOwnerTarget(null)
      setMemberLookupNotice(member.displayName + ' is now the group owner. You remain an administrator.')
    } catch (error) {
      setMemberLookupNotice(error instanceof Error ? error.message : 'Chater could not transfer group ownership.')
    } finally {
      setBusy(false)
    }
  }

  const removeMember = async (member: GroupMember) => {
    const db = firestoreDb
    const group = activeGroup
    if (!db || !group || !isOwner || member.uid === userId) return
    setMemberLookupNotice('')
    try {
      await updateDoc(doc(db, 'groups', group.id), {
        memberIds: arrayRemove(member.uid),
        adminIds: arrayRemove(member.uid),
        updatedAt: serverTimestamp()
      })
      await recordGroupActivity(group.id, 'member_removed', member.uid, member.displayName)
    } catch {
      setMemberLookupNotice('Chater could not remove that member. Check your group permissions.')
    }
  }

  const leaveGroup = async () => {
    const db = firestoreDb
    const group = activeGroup
    if (!db || !group || isOwner) return
    setBusy(true)
    try {
      await updateDoc(doc(db, 'groups', group.id), {
        memberIds: arrayRemove(userId),
        adminIds: arrayRemove(userId),
        updatedAt: serverTimestamp()
      })
      setActiveGroup(null)
      setDetailsOpen(false)
      setNotice('You have left the group.')
    } catch {
      setNotice('Chater could not remove you from this group. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  const deleteGroup = async () => {
    const db = firestoreDb
    const group = activeGroup
    if (!db || !group || !isOwner) return
    setBusy(true)
    setNotice('')
    try {
      if (group.inviteCode) {
        await updateDoc(doc(db, 'groupInvites', group.inviteCode), {
          active: false,
          updatedAt: serverTimestamp()
        })
      }
      const messagesRef = collection(db, 'groups', group.id, 'messages')
      while (true) {
        const page = await getDocs(firestoreQuery(messagesRef, limit(400)))
        if (page.empty) break
        const batch = writeBatch(db)
        page.docs.forEach(item => batch.delete(item.ref))
        await batch.commit()
      }
      await deleteDoc(doc(db, 'groups', group.id))
      setActiveGroup(null)
      setDeleteConfirmOpen(false)
      setDetailsOpen(false)
      setNotice('The group and its messages have been deleted.')
    } catch {
      setNotice('Chater could not delete every group message. The group has been kept so you can retry.')
    } finally {
      setBusy(false)
    }
  }

  if (!firestoreDb || !userId) {
    return <section className="groups-area">
      {inviteCode && inviteInfo
        ? <section className="group-invite-landing" role="dialog" aria-label="Group invitation">
            <header className="group-popup-header"><strong>Group invitation</strong><button type="button" className="icon-button" aria-label="Close invitation" onClick={() => setInviteStatus('')}><X size={19}/></button></header>
            <h2>{inviteInfo.groupName}</h2><p>{inviteInfo.description || 'You have been invited to a Chater group.'}</p>
            <p>{inviteInfo.policy === 'open' ? 'This is an open invite. You can join immediately after signing in.' : 'Your request will be sent to the group administrators for approval.'}</p>
            <button type="button" className="primary-button" onClick={onSignIn}>Sign in to continue</button>
          </section>
        : <div className="empty-state feature-empty"><Users size={38}/><h1>Groups</h1><p>Sign in with a verified Chater account to create and join group conversations.</p><button type="button" className="secondary-button" onClick={onSignIn}>Sign in</button></div>}
    </section>
  }

  if (activeGroup) {
    return createPortal(<section
      className="public-profile-screen conversation-entry-screen live-conversation-screen group-conversation-screen"
      role="dialog"
      aria-modal="true"
      aria-label={'Group conversation ' + activeGroup.name}
      data-chat-theme="default"
    >
      <header className="public-profile-toolbar conversation-entry-toolbar group-conversation-toolbar">
        <button type="button" className="icon-button" aria-label="Back to groups" onClick={() => { setActiveGroup(null); setDetailsOpen(false); setNotice('') }}><ArrowLeft size={21}/></button>
        <span className="profile-avatar conversation-entry-avatar group-conversation-avatar" aria-label={activeGroup.name + ' group picture'}>
          {isChaterMediaUrl(activeGroup.photoURL) ? <img src={activeGroup.photoURL} alt=""/> : activeGroup.name.slice(0, 1).toUpperCase()}
        </span>
        <div className="group-conversation-title">
          <strong>{activeGroup.name}</strong>
          <span>{activeGroup.memberIds.length} members</span>
        </div>
        <div className="conversation-menu-anchor">
          <button
            type="button"
            className="conversation-menu-trigger"
            aria-label="Chat options"
            aria-haspopup="menu"
            aria-expanded={groupMenuOpen}
            onClick={() => setGroupMenuOpen(open => !open)}
          ><MoreVertical size={22}/></button>
          {groupMenuOpen && <div className="conversation-dropdown" role="menu" aria-label="Chat options menu">
            <button type="button" role="menuitem" onClick={() => { setDetailsOpen(true); setGroupMenuOpen(false) }}><Users size={18}/>Group info</button>
            <button type="button" role="menuitem" onClick={() => { setMessageSearchOpen(true); setMessageSearch(''); setGroupMenuOpen(false) }}><Search size={18}/>Search</button>
            <button type="button" role="menuitem" onClick={() => { setGroupThemeOpen(true); setGroupMenuOpen(false) }}><Palette size={18}/>Chat theme</button>
             <button type="button" role="menuitem" onClick={() => void toggleCurrentGroupMute()} disabled={busy}>{mutedGroupIds.includes(activeGroup.id) ? <Bell size={18}/> : <BellOff size={18}/ >}{mutedGroupIds.includes(activeGroup.id) ? 'Unmute group' : 'Mute group'}</button>
            <button type="button" role="menuitem" onClick={() => { setWorkspaceToolsOpen(true); setGroupMenuOpen(false) }}><LayoutGrid size={18}/>Group tools</button>
            <button type="button" role="menuitem" onClick={exportGroupChat}><Download size={18}/>Export chat</button>
          </div>}
        </div>
      </header>
      {workspaceToolsOpen && <GroupWorkspaceTools groupId={activeGroup.id} userId={userId} displayName={activeGroup.name} isAdmin={isAdmin} onClose={() => setWorkspaceToolsOpen(false)} />}
      {messageSearchOpen && <div className="conversation-search-bar" role="search">
        <Search size={18}/>
        <input autoFocus aria-label="Search messages" placeholder="Search in this group" value={messageSearch} onChange={event => setMessageSearch(event.target.value)}/>
        <span>{messageSearch.trim() ? filteredGroupMessages.length + ' found' : ''}</span>
        <button type="button" aria-label="Close search" onClick={() => { setMessageSearch(''); setMessageSearchOpen(false) }}><X size={18}/></button>
      </div>}
      {detailsOpen && <section className="group-info-panel" aria-label="Group information">
        <header className="group-popup-header">
          <div className="group-info-title"><strong>{activeGroup.name}</strong><span>{activeGroup.description || 'No group description yet.'}</span></div>
          <button type="button" className="icon-button" aria-label="Close group info" onClick={() => { setDetailsOpen(false); setEditInfoOpen(false); setDeleteConfirmOpen(false) }}><X size={19}/></button>
        </header>
        <div className="group-photo-settings">
          <span className="group-info-photo">{isChaterMediaUrl(activeGroup.photoURL) ? <img src={activeGroup.photoURL} alt={activeGroup.name + ' group picture'}/> : activeGroup.name.slice(0, 1).toUpperCase()}</span>
          <div className="group-photo-copy"><strong>Group picture</strong><small>{canChangeGroupPhoto ? 'Members can change this picture' : 'Only administrators can change this picture'}</small></div>
          {canChangeGroupPhoto && <button type="button" className="secondary-button group-photo-action" disabled={groupPhotoBusy} onClick={() => photoInputRef.current?.click()}><Camera size={15}/>{groupPhotoBusy ? 'Saving…' : 'Change'}</button>}
          {canChangeGroupPhoto && activeGroup.photoURL && <button type="button" className="text-button group-photo-remove" disabled={groupPhotoBusy} onClick={() => void removeGroupPhoto()}>Remove</button>}
          <input ref={photoInputRef} className="wallpaper-hidden-input" type="file" accept="image/*" aria-label="Choose group picture" onChange={event => { const picked = event.target.files?.[0]; if (picked) void uploadGroupPhoto(picked); event.currentTarget.value = '' }}/>
        </div>
        {isAdmin && <button type="button" className="text-button group-edit-info-trigger" onClick={() => {
          setEditGroupName(activeGroup.name)
          setEditGroupDescription(activeGroup.description)
          setEditOnlyAdminsCanSend(activeGroup.onlyAdminsCanSend)
          setEditMembersCanAddMembers(activeGroup.membersCanAddMembers)
          setEditMembersCanChangePhoto(activeGroup.membersCanChangePhoto)
          setEditInfoOpen(open => !open)
        }}>{editInfoOpen ? 'Cancel edit' : 'Edit group settings'}</button>}
        {editInfoOpen && <form className="group-edit-info-form" onSubmit={saveGroupInfo}>
          <label>Group name<input value={editGroupName} onChange={event => setEditGroupName(event.target.value)} minLength={2} maxLength={50} required/></label>
          <label>Description<textarea value={editGroupDescription} onChange={event => setEditGroupDescription(event.target.value)} maxLength={180} rows={2}/></label>
          <label className="group-admin-only-setting"><input type="checkbox" checked={editOnlyAdminsCanSend} onChange={event => setEditOnlyAdminsCanSend(event.target.checked)}/>Only administrators can send messages</label>
          <label className="group-admin-only-setting"><input type="checkbox" checked={editMembersCanAddMembers} onChange={event => setEditMembersCanAddMembers(event.target.checked)}/>Allow members to add people</label>
          <label className="group-admin-only-setting"><input type="checkbox" checked={editMembersCanChangePhoto} onChange={event => setEditMembersCanChangePhoto(event.target.checked)}/>Allow members to change the group picture</label>
          <div className="group-popup-actions"><button type="button" className="secondary-button" onClick={() => setEditInfoOpen(false)}>Cancel</button><button type="submit" className="primary-button" disabled={busy}>{busy ? 'Saving…' : 'Save settings'}</button></div>
        </form>}
        <section className="group-invite-settings">
          <div className="group-info-heading"><strong>Group invite link</strong>{activeGroup.inviteEnabled && <span>{activeGroup.invitePolicy === 'open' ? 'Open join' : 'Admin approval'}</span>}</div>
          {activeGroup.inviteEnabled && groupInviteUrl
            ? <>
                <div className="group-invite-link-row"><input aria-label="Group invite link" readOnly value={groupInviteUrl}/><button type="button" className="secondary-button" onClick={() => void copyGroupInvite()}><Copy size={15}/>Copy</button></div>
                <div className="group-invite-qr" aria-label="Scan to join this group">
                  <QRCodeSVG value={groupInviteUrl} size={184} level="M" includeMargin bgColor="#ffffff" fgColor="#101010" title="Group invitation QR code"/>
                  <span>Scan to open this group's invitation</span>
                </div>
              </>
            : <p className="group-inline-notice">This invite link is currently disabled.</p>}
          {isAdmin && <div className="group-invite-admin-controls">
            <label>Customize invite code<input aria-label="Customize invite code" value={inviteCodeDraft} onChange={event => setInviteCodeDraft(event.target.value)} placeholder="my-group-link" maxLength={32}/></label>
            <label>Who can join from this link<select aria-label="Invite link joining policy" value={invitePolicyDraft} onChange={event => setInvitePolicyDraft(event.target.value as 'approval' | 'open')}><option value="approval">Request to join — admin approval</option><option value="open">Open link — join immediately</option></select></label>
            <button type="button" className="primary-button" disabled={inviteBusy} onClick={() => void saveGroupInvite()}>{inviteBusy ? 'Saving link…' : 'Save invite link'}</button>
          </div>}
          <p className="group-create-footnote">{isAdmin ? 'You can customize the link and choose whether people need approval.' : 'Ask a group administrator to change invite-link settings.'}</p>
        </section>
        {isAdmin && joinRequests.length > 0 && <section className="group-join-requests">
          <div className="group-info-heading"><strong>Join requests</strong><span>{joinRequests.length} waiting</span></div>
          {joinRequests.map(request => <div className="group-join-request" key={request.id}>
            <span><strong>{request.displayName}</strong><small>Wants to join this group</small></span>
            <button type="button" className="secondary-button" disabled={busy} onClick={() => void reviewJoinRequest(request, false)}>Decline</button>
            <button type="button" className="primary-button" disabled={busy} onClick={() => void reviewJoinRequest(request, true)}>Accept</button>
          </div>)}
        </section>}
        {isAdmin && <section className="group-activity-log" aria-label="Recent group activity">
          <div className="group-info-heading"><strong><History size={15}/> Recent group activity</strong><span>{groupActivity.length} records</span></div>
          {groupActivity.length === 0
            ? <p className="group-inline-notice">Administrator actions will appear here.</p>
            : <div className="group-activity-list">{groupActivity.map(entry => <article className="group-activity-entry" key={entry.id}>
                <div><strong>{entry.actorName}</strong><span>{entry.action.replace(/_/g, ' ')}</span></div>
                {entry.detail && <small>{entry.detail}</small>}
                <time>{formatGroupTime(entry.createdAt)}</time>
              </article>)}</div>}
        </section>}
        {isAdmin && <section className="group-activity-log group-report-queue" aria-label="Group message reports">
          <div className="group-info-heading"><strong><Flag size={15}/> Message reports</strong><span>{groupReports.filter(item => item.status === 'open').length} open</span></div>
          {groupReports.length === 0 ? <p className="group-inline-notice">No message reports have been submitted.</p>
            : <div className="group-activity-list">{groupReports.map(report => <article className="group-activity-entry" key={report.id}>
              <div><strong>{report.reason.replace(/_/g, ' ')}</strong><span>{report.status}</span></div>
              {report.messagePreview && <small>{report.messagePreview}</small>}
              <small>Reported account: {report.reportedUid.slice(0, 12)}</small>
              {report.status === 'open' && <div className="group-report-actions">
                <button type="button" className="secondary-button" disabled={busy} onClick={() => void reviewGroupMessageReport(report, 'reviewed')}>Mark reviewed</button>
                <button type="button" className="primary-button" disabled={busy} onClick={() => void reviewGroupMessageReport(report, 'actioned')}>Mark actioned</button>
              </div>}
              <time>{formatGroupTime(report.createdAt)}</time>
            </article>)}</div>}
        </section>}
        <div className="group-info-heading"><strong>Members ({members.length || activeGroup.memberIds.length})</strong>{isOwner && <span>Group owner</span>}</div>
        <input aria-label="Search group members" className="group-member-search" value={memberSearch} onChange={event => setMemberSearch(event.target.value)} placeholder="Search members by name or username"/>
        <div className="group-member-list">
          {activeGroup.memberIds.filter(uid => {
            const profile = members.find(item => item.uid === uid)
            const term = memberSearch.trim().toLowerCase()
            return !term || formatMemberName(profile, uid).toLowerCase().includes(term) || profile?.username.toLowerCase().includes(term)
          }).map(uid => {
            const profile = members.find(item => item.uid === uid)
            const memberIsAdmin = activeGroup.adminIds.includes(uid)
            return <div className="group-member-row" key={uid}>
              <span className="group-member-avatar">{profile?.photoURL && isChaterMediaUrl(profile.photoURL) ? <img src={profile.photoURL} alt=""/> : formatMemberName(profile, uid).slice(0, 1).toUpperCase()}</span>
              <span className="group-member-name"><strong>{formatMemberName(profile, uid)}</strong><small>{uid === activeGroup.ownerId ? 'Owner' : memberIsAdmin ? 'Administrator' : 'Member'}</small></span>
              {isOwner && uid !== userId && <div className="group-member-actions">
                <button type="button" className="text-button" onClick={() => void changeMemberRole(profile || { uid, username: '', displayName: 'Member', photoURL: '' })}>{memberIsAdmin ? 'Demote' : 'Make admin'}</button>
                <button type="button" className="text-button" onClick={() => setTransferOwnerTarget(profile || { uid, username: '', displayName: 'Member', photoURL: '' })}>Transfer ownership</button>
                <button type="button" className="text-button danger-text" onClick={() => void removeMember(profile || { uid, username: '', displayName: 'Member', photoURL: '' })}>Remove</button>
              </div>}
            </div>
          })}
        </div>
        {canAddMembers && <div className="group-add-member">
          <label htmlFor="group-add-username">Add a Chater member by username</label>
          <div><input id="group-add-username" value={memberUsername} onChange={event => setMemberUsername(event.target.value)} placeholder="@username" autoCapitalize="none" autoCorrect="off"/><button type="button" className="primary-button" disabled={memberLookupBusy || !memberUsername.trim()} onClick={() => void addMemberToGroup()}>{memberLookupBusy ? 'Adding…' : 'Add'}</button></div>
        </div>}
        {memberLookupNotice && <p className="group-inline-notice" role="status">{memberLookupNotice}</p>}
        <div className="group-admin-actions">
          {!isOwner && <button type="button" className="secondary-button" disabled={busy} onClick={() => void leaveGroup()}>Leave group</button>}
          {isOwner && <button type="button" className="secondary-button danger-button" onClick={() => setDeleteConfirmOpen(true)}><Trash2 size={16}/>Delete group</button>}
        </div>
        {transferOwnerTarget && <div className="group-delete-confirm" role="dialog" aria-modal="true" aria-label="Confirm ownership transfer">
          <button type="button" className="group-popup-close" aria-label="Close ownership transfer confirmation" onClick={() => setTransferOwnerTarget(null)}><X size={17}/></button>
          <strong>Transfer group ownership?</strong>
          <p>{transferOwnerTarget.displayName} will become the owner. You will remain an administrator, and the new owner will control future ownership transfers and member-role changes.</p>
          <div><button type="button" className="secondary-button" disabled={busy} onClick={() => setTransferOwnerTarget(null)}>Cancel</button><button type="button" className="primary-button" disabled={busy} onClick={() => void transferGroupOwnership(transferOwnerTarget)}>{busy ? 'Transferring…' : 'Confirm transfer'}</button></div>
        </div>}
        {deleteConfirmOpen && <div className="group-delete-confirm" role="group" aria-label="Confirm group deletion">
          <button type="button" className="group-popup-close" aria-label="Close delete confirmation" onClick={() => setDeleteConfirmOpen(false)}><X size={17}/></button>
          <strong>Delete this group?</strong><p>This permanently removes the group and its Chater group messages for every member.</p>
          <div><button type="button" className="secondary-button" disabled={busy} onClick={() => setDeleteConfirmOpen(false)}>Cancel</button><button type="button" className="primary-button danger-button" disabled={busy} onClick={() => void deleteGroup()}>{busy ? 'Deleting…' : 'Delete group'}</button></div>
        </div>}
      </section>}
      {groupTypingUsers.length > 0 && <p className="group-typing-indicator" role="status">{groupTypingUsers.length === 1 ? groupTypingUsers[0] + " is typing…" : groupTypingUsers.slice(0, 2).join(" and ") + " are typing…"}</p>}
      <div className="conversation-thread group-message-thread" role="log" aria-label={activeGroup.name + ' messages'} aria-live="polite" data-general-wallpaper={generalWallpaper} style={groupThreadStyle}>
        {messages.some(message => message.pinned) && <button type="button" className="group-pinned-banner" onClick={() => { const pinned = messages.find(message => message.pinned); if (pinned) document.getElementById('group-message-' + pinned.id)?.scrollIntoView({ behavior: 'smooth', block: 'center' }) }}><Pin size={15}/><span>{messages.find(message => message.pinned)?.text || 'Pinned message'}</span></button>}
        {messages.length === 0 ? <div className="group-empty-chat"><MessageCircle size={30}/><strong>No group messages yet</strong><span>Send the first message to everyone in this group.</span></div> : filteredGroupMessages.length === 0 ? <p className="group-inline-notice" role="status">No messages match your search.</p> : filteredGroupMessages.map(message => <article
          id={'group-message-' + message.id}
          key={message.id}
          className={'chat-message ' + (message.senderId === userId ? 'chat-message-sent' : 'chat-message-received') + ' group-chat-message' + (message.kind === 'announcement' ? ' group-announcement' : '') + (message.pinned ? ' group-message-pinned' : '')}
          onContextMenu={event => { event.preventDefault(); setSelectedMessageId(message.id); setEditMessageId(''); setPendingDeleteMessageId('') }}
          onPointerDown={() => { longPressTriggered.current = false; if (longPressTimer.current !== null) window.clearTimeout(longPressTimer.current); longPressTimer.current = window.setTimeout(() => { longPressTriggered.current = true; setSelectedMessageId(message.id); setEditMessageId(''); setPendingDeleteMessageId('') }, 520) }}
          onPointerUp={() => { if (longPressTimer.current !== null) window.clearTimeout(longPressTimer.current); longPressTimer.current = null }}
          onPointerLeave={() => { if (longPressTimer.current !== null) window.clearTimeout(longPressTimer.current); longPressTimer.current = null }}
          onPointerCancel={() => { if (longPressTimer.current !== null) window.clearTimeout(longPressTimer.current); longPressTimer.current = null }}
        >
          {message.kind === 'announcement' && <span className="group-announcement-label"><ShieldCheck size={13}/>Group announcement</span>}
          {message.pinned && <span className="group-message-pin-label"><Pin size={12}/>Pinned</span>}
          {message.replyTo && <div className="group-message-quote"><strong>{message.replyTo.senderName}</strong><span>{message.replyTo.text}</span></div>}
          {message.senderId !== userId && <span className="group-message-sender">{message.senderName}</span>}
          <p>{message.text}</p><time>{formatGroupTime(message.createdAt)}</time>
           {message.senderId === userId && (() => {
             const messageIndex = messages.findIndex(item => item.id === message.id)
             const seenCount = groupReadReceipts.filter(receipt => receipt.uid !== userId && messages.findIndex(item => item.id === receipt.lastReadMessageId) >= messageIndex).length
             return seenCount > 0 ? <small className="group-message-seen">Seen by {seenCount}</small> : null
           })()}
        </article>)}
      </div>
      {selectedMessageId && (() => {
        const selected = messages.find(message => message.id === selectedMessageId)
        if (!selected) return null
        return <div className="group-message-action-sheet" role="dialog" aria-label="Message actions">
          <div className="group-message-action-sheet-head"><strong>Message options</strong><button type="button" aria-label="Close message options" onClick={() => setSelectedMessageId('')}><X size={17}/></button></div>
          <div className="group-reaction-picker" role="group" aria-label="React to message">
            {['👍', '❤️', '😂', '😮', '🙏'].map(emoji => {
              const count = activeMessageReactions.filter(item => item.emoji === emoji).length
              const selectedReaction = activeMessageReactions.some(item => item.uid === userId && item.emoji === emoji)
              return <button type="button" key={emoji} className={selectedReaction ? 'selected' : ''} aria-pressed={selectedReaction} disabled={busy} onClick={() => void toggleGroupReaction(selected, emoji)}>{emoji}{count > 0 && <small>{count}</small>}</button>
            })}
          </div>
          {selected.senderId === userId && <button type="button" onClick={() => { setEditMessageId(selected.id); setEditMessageDraft(selected.text) }}><Pencil size={17}/>Edit message</button>}
          {isAdmin && <button type="button" onClick={() => void togglePinnedMessage(selected)}><Pin size={17}/>{selected.pinned ? 'Unpin message' : 'Pin message'}</button>}
          {selected.senderId !== userId && <button type="button" onClick={() => { setReportMessageId(selected.id); setReportReason('spam'); setSelectedMessageId('') }}><Flag size={17}/>Report message</button>}
          <button type="button" onClick={() => { setForwardingMessage(selected); setSelectedMessageId('') }}><Forward size={17}/>Forward to group</button>
           <button type="button" onClick={() => { setReplyingTo(selected); setSelectedMessageId('') }}><MessageCircle size={17}/>Reply</button>
          {(selected.senderId === userId || isAdmin) && <button type="button" className="danger-text" onClick={() => setPendingDeleteMessageId(selected.id)}><Trash2 size={17}/>Delete message</button>}
          {pendingDeleteMessageId === selected.id && <div className="group-message-delete-confirm"><span>Delete this message?</span><button type="button" disabled={busy} onClick={() => void deleteGroupMessage(selected.id)}>Confirm</button><button type="button" onClick={() => setPendingDeleteMessageId('')}>Cancel</button></div>}
          <button type="button" onClick={() => setSelectedMessageId('')}>Close</button>
        </div>
      })()}
      {forwardingMessage && <section className="group-message-edit-sheet group-forward-sheet" role="dialog" aria-modal="true" aria-label="Forward group message">
        <header className="group-popup-header"><strong>Forward message</strong><button type="button" className="icon-button" aria-label="Close forwarding" disabled={busy} onClick={() => setForwardingMessage(null)}><X size={18}/></button></header>
        <p className="group-forward-preview">{forwardingMessage.text.slice(0, 180)}</p>
        <div className="group-forward-targets">
          {groups.filter(group => group.id !== activeGroup.id && group.memberIds.includes(userId)).map(group => <button type="button" key={group.id} disabled={busy} onClick={() => void forwardGroupMessageTo(group)}>
            <span className="group-list-avatar">{group.name.slice(0, 1).toUpperCase()}</span><span><strong>{group.name}</strong><small>{group.memberIds.length} members</small></span><Forward size={16}/>
          </button>)}
          {groups.filter(group => group.id !== activeGroup.id && group.memberIds.includes(userId)).length === 0 && <p className="group-inline-notice">You do not have another group available for forwarding yet.</p>}
        </div>
      </section>}
      {reportMessageId && <form className="group-message-edit-sheet group-report-sheet" role="dialog" aria-modal="true" aria-label="Report group message" onSubmit={submitGroupMessageReport}>
        <header className="group-popup-header"><strong>Report message</strong><button type="button" className="icon-button" aria-label="Close report form" onClick={() => setReportMessageId('')}><X size={18}/></button></header>
        <p className="group-inline-notice">Choose the reason that best describes the problem. Group administrators can review this report.</p>
        <label>Reason<select aria-label="Report reason" value={reportReason} onChange={event => setReportReason(event.target.value as GroupMessageReport['reason'])}>
          <option value="spam">Spam or unwanted promotion</option><option value="harassment">Harassment or bullying</option><option value="inappropriate">Inappropriate content</option><option value="impersonation">Impersonation</option><option value="other">Something else</option>
        </select></label>
        <div><button type="button" className="secondary-button" onClick={() => setReportMessageId('')}>Cancel</button><button type="submit" className="primary-button" disabled={busy}>{busy ? 'Sending…' : 'Submit report'}</button></div>
      </form>}
      {editMessageId && <form className="group-message-edit-sheet" role="dialog" aria-label="Edit message" onSubmit={event => { event.preventDefault(); void editGroupMessage() }}>
        <header className="group-popup-header"><strong>Edit message</strong><button type="button" className="icon-button" aria-label="Close edit message" onClick={() => { setEditMessageId(''); setEditMessageDraft('') }}><X size={18}/></button></header>
        <label>Message<textarea autoFocus rows={3} maxLength={4000} value={editMessageDraft} onChange={event => setEditMessageDraft(event.target.value)}/></label>
        <div><button type="button" className="secondary-button" onClick={() => { setEditMessageId(''); setEditMessageDraft('') }}>Cancel</button><button type="submit" className="primary-button" disabled={busy || !editMessageDraft.trim()}>{busy ? 'Saving…' : 'Save'}</button></div>
      </form>}
      {groupThemeOpen && <section className="group-theme-panel" role="dialog" aria-modal="true" aria-label="Personal group theme">
        <header className="group-popup-header"><div><strong>Personal group theme</strong><small>Only you will see this customization.</small></div><button type="button" className="icon-button" aria-label="Close group theme" onClick={() => setGroupThemeOpen(false)}><X size={19}/></button></header>
        <div className="group-theme-swatches" role="group" aria-label="Choose a group background colour">
          {['#173b4a','#17243c','#183d31','#45283c','#4b351c','#25343a','#34313e','#171b20'].map(color => <button key={color} type="button" aria-label={'Theme colour ' + color} aria-pressed={groupAppearance.color.toLowerCase() === color} style={{backgroundColor:color}} onClick={() => void saveGroupThemeColor(color)}/>)}
        </div>
        <label className="group-theme-custom-color">Custom colour<input type="color" aria-label="Custom group theme colour" value={groupThemeColorDraft} onChange={event => setGroupThemeColorDraft(event.target.value)} /></label>
        <button type="button" className="secondary-button" disabled={groupThemeBusy} onClick={() => void saveGroupThemeColor(groupThemeColorDraft)}>Apply colour</button>
        <input ref={themeImageInputRef} className="wallpaper-hidden-input" type="file" accept="image/*" aria-label="Choose personal group theme image" onChange={event => { const picked = event.target.files?.[0]; if (picked) void uploadGroupThemeImage(picked); event.currentTarget.value = '' }}/>
        <button type="button" className="secondary-button" disabled={groupThemeBusy || !mediaUser} onClick={() => themeImageInputRef.current?.click()}><ImagePlus size={16}/>{groupThemeBusy ? 'Saving…' : groupAppearance.imageUrl ? 'Change theme image' : 'Upload theme image'}</button>
        {groupAppearance.imageUrl && <button type="button" className="text-button danger-text" disabled={groupThemeBusy} onClick={() => void resetGroupTheme()}>Remove personal image</button>}
        {(groupAppearance.color || groupAppearance.imageUrl) && <button type="button" className="text-button" disabled={groupThemeBusy} onClick={() => void resetGroupTheme()}>Use general chat theme</button>}
      </section>}
      {notice && <p className="group-notice" role="status">{notice}</p>}
      {activeGroup.onlyAdminsCanSend && !isAdmin && <p className="group-read-only-note">Only group administrators can send messages here.</p>}
      <form className="conversation-entry-composer live-conversation-composer group-message-composer" onSubmit={sendGroupMessage}>
        {replyingTo && <div className="group-reply-preview"><div><strong>Replying to {replyingTo.senderName}</strong><span>{replyingTo.text}</span></div><button type="button" aria-label="Cancel reply" onClick={() => setReplyingTo(null)}><X size={16}/></button></div>}
        {mentionSuggestions.length > 0 && <div className="group-mention-suggestions" role="listbox" aria-label="Mention a group member">
          {mentionSuggestions.map(member => <button type="button" role="option" aria-selected="false" key={member.uid} onClick={() => selectGroupMention(member)}>
            <span>{member.displayName.slice(0, 1).toUpperCase()}</span><strong>{member.displayName}</strong><small>@{member.username}</small>
          </button>)}
        </div>}
        <textarea aria-label="Group message" rows={1} maxLength={4000} value={messageDraft} onChange={event => handleGroupDraftChange(event.target.value)} placeholder="Message or @mention" disabled={busy || (activeGroup.onlyAdminsCanSend && !isAdmin)}/>
        <div className="group-message-send-actions">{isAdmin && <label><input type="checkbox" checked={announcementMode} onChange={event => setAnnouncementMode(event.target.checked)}/>Announcement</label>}<button type="submit" aria-label="Send group message" disabled={busy || !messageDraft.trim() || (activeGroup.onlyAdminsCanSend && !isAdmin)}><Send size={19}/></button></div>
      </form>
    </section>, document.body)
  }

  return <section className="groups-area">
    {inviteCode && inviteStatus && <section className="group-invite-status" role="status">
      <button type="button" className="icon-button" aria-label="Dismiss invitation message" onClick={() => setInviteStatus('')}><X size={17}/></button>
      <strong>{inviteInfo?.groupName || 'Group invitation'}</strong><span>{inviteBusyState ? 'Processing invitation…' : inviteStatus}</span>
    </section>}
    <div className="groups-heading-row"><div><h1>Groups</h1></div><button type="button" className="primary-button group-create-trigger" onClick={() => { setCreateOpen(true); setNotice('') }}><Plus size={15}/>Create group</button></div>
    <label className="group-search"><Users size={18}/><input value={groupSearch} onChange={event => setGroupSearch(event.target.value)} placeholder="Search your groups"/></label>
    {notice && <p className="group-notice" role="status">{notice}</p>}
    {groupsBusy ? <p className="group-loading" role="status">Loading your groups…</p> : visibleGroups.length === 0 ? <div className="group-empty-state"><span><Users size={28}/></span><strong>{groups.length ? 'No matching groups' : 'Your group chats start here'}</strong><p>{groups.length ? 'Try another group name.' : 'Create a group, add members by username, and start a conversation together.'}</p><button type="button" className="secondary-button" onClick={() => setCreateOpen(true)}><Plus size={16}/>Create your first group</button></div> : <div className="group-list">{visibleGroups.map(group => <button type="button" className="group-list-item" key={group.id} onClick={() => { setActiveGroup(group); setNotice('') }}>
      <span className="group-list-avatar">{isChaterMediaUrl(group.photoURL) ? <img src={group.photoURL} alt=""/> : group.name.slice(0, 1).toUpperCase()}</span>
      <span className="group-list-copy"><strong>{group.name}</strong><small>{group.lastMessageText || group.description || (group.memberIds.length + ' members')}</small></span>
      <span className="group-list-meta"><small>{formatGroupTime(group.lastMessageAt)}</small><ChevronRight size={17}/></span>
    </button>)}</div>}
    {createOpen && <div className="group-create-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) resetCreate() }}>
      <form className="group-create-panel" role="dialog" aria-modal="true" aria-labelledby="group-create-title" onSubmit={createGroup}>
        <header><div><p className="eyebrow">CHATER GROUPS</p><h2 id="group-create-title">Create a group</h2></div><button type="button" className="icon-button" aria-label="Close group creation" onClick={resetCreate}><X size={20}/></button></header>
        <label>Group name<input value={groupName} onChange={event => setGroupName(event.target.value)} minLength={2} maxLength={50} required placeholder="e.g. Weekend plans"/></label>
        <label>Description (optional)<textarea value={groupDescription} onChange={event => setGroupDescription(event.target.value)} maxLength={180} rows={2} placeholder="What is this group for?"/></label>
        <label>Add members by username<input value={createUsername} onChange={event => setCreateUsername(event.target.value)} placeholder="@username" autoCapitalize="none" autoCorrect="off"/></label>
        <button type="button" className="secondary-button group-add-selected" disabled={!createUsername.trim() || memberLookupBusy} onClick={() => void addMemberToSelection()}>{memberLookupBusy ? 'Looking up member…' : 'Add member'}</button>
        {selectedMembers.length > 0 && <div className="group-selected-members"><strong>Members to add ({selectedMembers.length})</strong>{selectedMembers.map(member => <div key={member.uid}><span>{member.displayName} <small>@{member.username}</small></span><button type="button" aria-label={'Remove ' + member.displayName} onClick={() => setSelectedMembers(current => current.filter(item => item.uid !== member.uid))}><X size={16}/></button></div>)}</div>}
        {memberLookupNotice && <p className="group-inline-notice" role="alert">{memberLookupNotice}</p>}
        <p className="group-create-footnote">You will be the group owner and first administrator. Groups can contain up to 200 members.</p>
        <button type="submit" className="primary-button" disabled={busy || memberLookupBusy || selectedMembers.length === 0}>{busy ? 'Creating group…' : 'Create group'} <Check size={16}/></button>
      </form>
    </div>}
  </section>
}
