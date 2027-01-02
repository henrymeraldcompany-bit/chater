import {mixedForwardChoices} from '../lib/mixedForwardBatch'
import {submitAccountReport} from '../lib/accountReport'
import {readDirectAttachmentRecovery,saveDirectAttachmentRecovery,clearDirectAttachmentRecovery,checkDirectAttachmentRecovery,type DirectAttachmentRecovery} from '../lib/directAttachmentRecovery'
import {useInterfaceLanguage,type InterfaceLanguage} from '../lib/interfaceLanguage'
import DateExportDialog from './DateExportDialog'
import type {DateExportRequest} from '../lib/exportDateRange'
import {readDirectRecovery,saveDirectRecovery,clearDirectRecovery,readDirectCaption,saveDirectCaption,clearDirectCaption,type DirectRecovery} from '../lib/directDraftRecovery'
import {validRecoveredMessageId,validRecoveredReplyId} from '../lib/groupDraftRecovery'
import {hiddenStateKey,useHiddenMessageSync} from '../lib/hiddenMessageSync'
import {clearKey,clearStamp,readChatClearBefore,rememberChatClear,clearChatForAccount} from '../lib/chatClearState'
import {fileForwardChoices} from '../lib/attachmentForwardBatch'
import {useModalKeyboardFocus,preferredChatScroll} from '../lib/modalKeyboardFocus'
import {textForwardChoices} from '../lib/textForwardBatch'
import {sameAttachment} from '../lib/attachmentForward'
import ChatJumpLatest from './ChatJumpLatest'
import {isThreadNearLatest,scrollThreadToLatest,NewBelowTracker} from '../lib/threadScroll'
import ChatAttachmentGallery from './ChatAttachmentGallery'
import {galleryItems,type GallerySelection} from '../lib/attachmentGallery'
import ChatDateSearch from './ChatDateSearch'
import {useAttachmentPhotoPreparation} from '../lib/useAttachmentPhotoPreparation'
import AttachmentQueuePanel from './AttachmentQueuePanel'
import {assertNotCancelled,MAX_QUEUED_ATTACHMENTS,prepareAttachmentSelection,queueAttachment,sendAttachmentQueue,UPLOAD_SPACING_MS,waitForUploadSlot,type QueuedAttachment} from '../lib/attachmentQueue'
import {sendDirectMessage,createDirectTextSend} from '../lib/directMessageSend'
import {legacyDirectMute,type DirectNotificationControls} from '../lib/directNotifications'
import {changeSharedPin,useSharedPin,visiblePinnedMessage} from '../lib/sharedPin'
import PinnedMessageBanner from './PinnedMessageBanner'
import {isStoredWallpaper,resolveChaterMedia} from '../lib/media'
import {usePeerAvailability,formatAvailability} from '../lib/availability'
import {prepareWallpaper,readPendingWallpaper,storePendingWallpaper,fileFromWallpaperData,type PendingWallpaper} from '../lib/wallpaperUpload'
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import {
  ArrowLeft, ArrowUpRight, Phone, Video, Check, CheckCheck, Clock, Plus, Mic, ChevronLeft, ChevronRight, Download,
  Flag, FolderOpen, ImagePlus, MoreVertical, Palette, Search, ShieldBan, Copy, Reply, Pencil, Pin, Star, Paperclip,
  ShieldCheck, Smartphone, Forward, Trash2, UserRound, Volume2, VolumeX, X
} from 'lucide-react'
import {
  doc, getDoc, onSnapshot, runTransaction, serverTimestamp, setDoc, updateDoc, deleteField
} from 'firebase/firestore'
import { firestoreDb, firebaseApp } from '../lib/firebase'
import {getAuth} from 'firebase/auth'
import {fetchRecentChatExport,fetchChatExportPrivacy,RECENT_EXPORT_LIMIT} from '../lib/recentChatExport'
import { createConversationId, isValidChatMessage, normalizeChatMessage, timestampToMillis, messageReceipt, REACTION_EMOJIS, chatDayLabel, type ChatMessage, type ChatUser } from '../lib/chat'
import { ATTACHMENT_EXTENSIONS, uploadPrivateAttachment } from '../lib/attachments'
import PrivateAttachment from './PrivateAttachment'
import ChatMediaBrowser from './ChatMediaBrowser'
import VoiceRecorder from './VoiceRecorder'
import {Languages} from 'lucide-react'
import {EncryptedArchiveDialog,type ArchiveRequest} from './ChatArchiveDialogs'
import {encryptChatArchive,downloadEncryptedChatArchive} from '../lib/chatArchive'
import LocalTranslationDialog from './LocalTranslationDialog'
import {translationTarget,translationStillVisible,type TranslationTarget} from '../lib/localTranslation'
import ForwardMessageDialog from './ForwardMessageDialog'
import { attachmentMediaMime } from '../lib/mediaPresentation'
import {buildVisibleChatExport,downloadChatText,isLocallyVisibleMessage} from '../lib/chatExport'
import {commitReadReceipt,useReadPresentation} from '../lib/readPresentation'
import {markInboxPresented,commitInboxReadState} from '../lib/inboxPreferences'
import {createDirectHistorySession,emptyDirectHistory} from '../lib/directHistorySession'

type ConversationScreenProps = {
  currentUserId: string
  currentUserPhoto?: string
  directMutes?: DirectNotificationControls
  target: ChatUser
  isBlocked: boolean
  readReceiptsEnabled?: boolean
  onClose: () => void
  onBlock: (targetUid: string) => Promise<void>
  onUnblock: (targetUid: string) => Promise<void>
  onViewContact?: () => void
  onCall?: (kind:'voice'|'video')=>void
  generalWallpaper?: string
  generalWallpaperImageUrl?: string
  onWallpaperUpload?: (file: File, conversationId: string, signal?:AbortSignal) => Promise<string>
}

type MenuPage = 'main' | 'more' | 'theme'
type ChatTheme = 'default' | 'midnight' | 'forest' | 'rose' | 'custom'

const chatThemes: { id: ChatTheme; label: string }[] = [
  { id: 'default', label: 'Default' },
  { id: 'midnight', label: 'Midnight' },
  { id: 'forest', label: 'Forest' },
  { id: 'rose', label: 'Rose' },
  { id: 'custom', label: 'Custom image' }
]

function formatMessageTime(value: unknown,language:InterfaceLanguage="en"): string {
  const millis = timestampToMillis(value)
  if (!millis) return ''
  return new Intl.DateTimeFormat(language==='fr'?'fr':undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date(millis))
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
    return isStoredWallpaper(stored) ? resolveChaterMedia(stored) : ''
  } catch {
    return ''
  }
}

export default function ConversationScreen({
  currentUserId,
  currentUserPhoto = '',
  directMutes,
  target,
  isBlocked,
  readReceiptsEnabled=true,
  onClose,
  onBlock,
  onUnblock,
  onViewContact,
  onCall,
  generalWallpaper = 'default',
  generalWallpaperImageUrl = '',
  onWallpaperUpload
}: ConversationScreenProps) {
  const {language,t}=useInterfaceLanguage()
  const [history,setHistory]=useState(emptyDirectHistory)
  const messages=history.messages
  const messagesConfirmed=history.confirmed
  const messagesBusy=history.busy
  const [historyRetry,setHistoryRetry]=useState(0)
  const historySession=useRef<ReturnType<typeof createDirectHistorySession>|null>(null)
  const prependAnchor=useRef<{id:string;offset:number}|null>(null)
  const previousMessageIds=useRef(new Set<string>())
  const loadOlder=()=>{historySession.current?.loadOlder()}
  const cancelOlder=()=>{historySession.current?.cancelOlder()}
  const draftKey = 'chater:draft:' + currentUserId + ':' + createConversationId(currentUserId, target.uid)
  const localMessageKey = 'chater:message-actions:' + currentUserId + ':' + createConversationId(currentUserId, target.uid)
  const [attachmentQueue,setAttachmentQueue]=useState<QueuedAttachment[]>([])
 const photoPreparation=useAttachmentPhotoPreparation(attachmentQueue,setAttachmentQueue,!isBlocked)
  const [voiceRecorderOpen,setVoiceRecorderOpen]=useState(false)
  const [attachmentStage,setAttachmentStage]=useState('')
  const sendInFlight=useRef(false)
  const textSend=useRef<ReturnType<typeof createDirectTextSend>|null>(null)
  const nextUploadAt=useRef(0)
  const attachmentMounted=useRef(true)
  const [uploadProgress,setUploadProgress]=useState<number|null>(null)
  const [mediaOpen,setMediaOpen]=useState(false)
  const [gallery,setGallery]=useState<GallerySelection|null>(null)
  const attachmentInputRef=useRef<HTMLInputElement|null>(null)
  const uploadAbortRef=useRef<AbortController|null>(null)
  useEffect(()=>{attachmentMounted.current=true;return()=>{attachmentMounted.current=false;uploadAbortRef.current?.abort();textSend.current=null}},[])
  useEffect(()=>{if(isBlocked)uploadAbortRef.current?.abort()},[isBlocked])
  const [fileRecovery,setFileRecovery]=useState(()=>readDirectAttachmentRecovery(currentUserId,target.uid))
  const [fileRecoveryNotice,setFileRecoveryNotice]=useState('')
  const [fileChecking,setFileChecking]=useState(false)
  const fileCheckBusy=useRef(false)
  const [checkingRecovery,setCheckingRecovery]=useState(()=>!!readDirectRecovery(currentUserId,target.uid)||!!readDirectCaption(currentUserId,target.uid))
  const [needsAttachment,setNeedsAttachment]=useState(false)
  const captionIntent=useRef(false)
  const [recovery,setRecovery]=useState<DirectRecovery|null>(null)
  const [recoveryStatus,setRecoveryStatus]=useState('')
  const suppressDraftSave=useRef(!!fileRecovery)
  const [messageDraft, setMessageDraft] = useState(() => { if(checkingRecovery||fileRecovery)return '';try { return localStorage.getItem(draftKey) || '' } catch { return '' } })
  const recoveryAccessReady=!isBlocked&&!history.fatal&&!history.busy&&(messagesConfirmed||history.knownEmpty)
  useEffect(()=>{
    if(!checkingRecovery||!recoveryAccessReady||fileRecovery)return
    const saved=readDirectRecovery(currentUserId,target.uid),caption=readDirectCaption(currentUserId,target.uid)
    setCheckingRecovery(false)
    if(saved){
      suppressDraftSave.current=true;setRecovery(saved);setMessageDraft(saved.text)
      setRecoveryStatus('A previous send may have succeeded. Tap Send to check or retry the same message. Nothing is sent automatically.')
    }else if(caption){
      suppressDraftSave.current=true;captionIntent.current=true;setNeedsAttachment(true);setMessageDraft(caption.text)
      setRecoveryStatus('Attachment caption restored. Choose the file again before sending.')
    }else{
      try{setMessageDraft(localStorage.getItem(draftKey)||'')}catch{setMessageDraft('')}
    }
  },[checkingRecovery,recoveryAccessReady,currentUserId,target.uid,draftKey,fileRecovery])
  // The old local draft must not survive an attempted send as a fresh draft.
  // If storage was inaccessible from the start, the in-memory path still works.
  const removeLegacyDraft=()=>{
    let existed=false
    try{existed=localStorage.getItem(draftKey)!==null;localStorage.removeItem(draftKey);return true}catch{return !existed}
  }
  // Store captions synchronously before a file can be sent. Never keep a
  // caption in the legacy text slot, which has no attachment-intent marker.
  const rememberCaption=(value:string)=>{
    if(!removeLegacyDraft())return false
    if(!saveDirectCaption(currentUserId,target.uid,value)){
      if(!captionIntent.current)try{if(messageDraft.trim())localStorage.setItem(draftKey,messageDraft)}catch{/* keep the in-memory draft */}
      return false
    }
    suppressDraftSave.current=true;captionIntent.current=true
    return true
  }
  const keepCaptionAsText=()=>{
    if(!recoveryAccessReady||!needsAttachment||sendInFlight.current||fileRecovery)return
    try{if(messageDraft.trim())localStorage.setItem(draftKey,messageDraft);else localStorage.removeItem(draftKey)}catch{setMessageNotice('Could not save the text draft. Keep this chat open.');return}
    if(!clearDirectCaption(currentUserId,target.uid)){removeLegacyDraft();setMessageNotice('Could not clear the saved caption. Try again.');return}
    captionIntent.current=false;suppressDraftSave.current=false;setNeedsAttachment(false);setRecoveryStatus('');setMessageNotice('Caption is now an unsent text message. Review it before sending.')
  }
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null)
  const [editMessage, setEditMessage] = useState<ChatMessage | null>(null)
  const [forwardMessage,setForwardMessage]=useState<ChatMessage|null>(null)
  const [translateTarget,setTranslateTarget]=useState<TranslationTarget|null>(null)
  const [actionMessage, setActionMessage] = useState<ChatMessage | null>(null)
  const actionOpener=useRef<HTMLElement|null>(null)
  const actionModal=useModalKeyboardFocus(!!actionMessage,undefined,()=>setActionMessage(null),actionOpener.current)
  const [confirmRetract, setConfirmRetract] = useState<ChatMessage | null>(null)
  const [hiddenIds, setHiddenIds] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem(localMessageKey) || '{}').hidden || [] } catch { return [] } })
  const [starredIds, setStarredIds] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem(localMessageKey) || '{}').starred || [] } catch { return [] } })
  const [starredOnly, setStarredOnly] = useState(false)
  const [peerReadAt, setPeerReadAt] = useState(0)
  const [peerTyping, setPeerTyping] = useState(false)
  const lastReadRef=useRef(0)
  const lastTypingRef=useRef(0)
  const typingTimer=useRef<number|null>(null)
  const peerTypingTimer=useRef<number|null>(null)
  const [peerDeliveredAt,setPeerDeliveredAt] = useState(0)
  const [reactionAnchor,setReactionAnchor] = useState({top:80,left:12})
  const [allReactions,setAllReactions] = useState(false)
  const [reactionDetails,setReactionDetails] = useState<string|null>(null)
  const [messageInfo,setMessageInfo] = useState<string|null>(null)
  const [highlighted,setHighlighted] = useState('')
  const [newMessageCount,setNewMessageCount] = useState(0)
  const newBelow=useRef(new NewBelowTracker())
  const clearNewMessages=useCallback(()=>setNewMessageCount(newBelow.current.clear()),[])
  const [atLatest,setAtLatest] = useState(true)
  const scrollThread=useRef<HTMLDivElement|null>(null)
  const previousLastId=useRef('')
  const nearEnd=useRef(true)
  const jumpTimer=useRef<number|null>(null)
  const pressRef=useRef<{timer:number;x:number;y:number}|null>(null)
  const stopPress=()=>{if(pressRef.current){window.clearTimeout(pressRef.current.timer);pressRef.current=null}}
  const openActions=(message:ChatMessage, element:HTMLElement)=>{
   actionOpener.current=element.querySelector<HTMLElement>('button[data-message-action]')
    stopPress()
    const rect=element.getBoundingClientRect()
    const width=Math.min(340,window.innerWidth-24)
    setReactionAnchor({left:Math.max(12,Math.min(rect.left,window.innerWidth-width-12)),top:Math.max(12,Math.min(rect.top>72?rect.top-62:rect.bottom+8,window.innerHeight-164))})
    setAllReactions(false);setActionMessage(message)
  }
  useEffect(()=>()=>{if(pressRef.current)window.clearTimeout(pressRef.current.timer)},[])

  const [messageSending, setMessageSending] = useState(false)
  const reactionOpener=useRef<HTMLElement|null>(null)
  const reactionsModal=useModalKeyboardFocus(!!reactionDetails,'[data-dialog-close]',()=>setReactionDetails(null),reactionOpener.current)
  const infoModal=useModalKeyboardFocus(!!messageInfo&&messages.some(m=>m.id===messageInfo&&!m.deletedAt),'[data-dialog-close]',()=>setMessageInfo(null),actionOpener.current)
  const retractModal=useModalKeyboardFocus(!!confirmRetract,'[data-dialog-cancel]',()=>{if(!messageSending)setConfirmRetract(null)},actionOpener.current)
  const [messageNotice, setMessageNotice] = useState('')
  const [blockConfirmOpen, setBlockConfirmOpen] = useState(false)
  const [blockBusy, setBlockBusy] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [menuPage, setMenuPage] = useState<MenuPage>('main')
  const [searchOpen, setSearchOpen] = useState(false)
  const [dateSearchOpen,setDateSearchOpen]=useState(false)
  useEffect(()=>{if(dateSearchOpen&&(isBlocked||!messagesConfirmed||history.fatal))setDateSearchOpen(false)},[dateSearchOpen,isBlocked,messagesConfirmed,history.fatal])
  const [messageSearch, setMessageSearch] = useState('')
  const [reportOpen, setReportOpen] = useState(false)
  const [reportReason, setReportReason] = useState('spam')
  const [reportBusy, setReportBusy] = useState(false)
  const reportInFlight=useRef(false)
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false)
  const [clearBusy, setClearBusy] = useState(false)
  const [chatTheme, setChatTheme] = useState<ChatTheme>(() => readChatTheme(currentUserId, createConversationId(currentUserId, target.uid)))
  const [chatThemeImageUrl, setChatThemeImageUrl] = useState(() => readChatThemeImage(currentUserId, createConversationId(currentUserId, target.uid)))
  const [wallpaperUploadBusy, setWallpaperUploadBusy] = useState(false)
  const [pendingChatWallpaper,setPendingChatWallpaper]=useState<PendingWallpaper|null>(()=>readPendingWallpaper(currentUserId,createConversationId(currentUserId,target.uid)))
  const chatWallpaperVersion=useRef(0)
  const chatWallpaperAbort=useRef<AbortController|null>(null)
  const beginChatWallpaperOperation=()=>{
    const version=++chatWallpaperVersion.current
    chatWallpaperAbort.current?.abort();chatWallpaperAbort.current=null
    return version
  }
  const muted=directMutes?.isMuted(target.uid)??legacyDirectMute(currentUserId,target.uid)
  const [clearBefore, setClearBefore] = useState(() => readChatClearBefore(currentUserId,createConversationId(currentUserId, target.uid)))
  const messageEndRef = useRef<HTMLDivElement | null>(null)
  const goToEnd=()=>{nearEnd.current=scrollThreadToLatest(scrollThread.current);setAtLatest(nearEnd.current);if(nearEnd.current)clearNewMessages()}
  const jumpToMessage=(id:string)=>{
    if(hiddenIds.includes(id)||!messages.some(m=>m.id===id&&(!clearBefore||timestampToMillis(m.createdAt)>clearBefore))){
      setMessageNotice('That message is no longer visible in your chat.');return
    }
    nearEnd.current=false;setAtLatest(false);setSearchOpen(false);setMessageSearch('');setStarredOnly(false);setHighlighted(id)
    if(jumpTimer.current!==null)clearTimeout(jumpTimer.current)
    jumpTimer.current=window.setTimeout(()=>setHighlighted(''),1800)
  }
  useEffect(()=>{
    if(!highlighted)return
    Array.from(scrollThread.current?.querySelectorAll<HTMLElement>('[data-message-id]')||[]).find(el=>el.dataset.messageId===highlighted)?.scrollIntoView?.({behavior:preferredChatScroll(),block:'center'})
  },[highlighted])
  const menuRef = useRef<HTMLDivElement | null>(null)
  const chatWallpaperInputRef = useRef<HTMLInputElement | null>(null)
  const conversationId = createConversationId(currentUserId, target.uid)

  const [recentExportBusy,setRecentExportBusy]=useState(false)
  const [archiveOpen,setArchiveOpen]=useState(false)
 const [dateExportOpen,setDateExportOpen]=useState(false)
  const recentExportRequest=useRef<object|null>(null)
  const recentExportContext=useRef({hiddenIds,clearBefore,isBlocked,history})
  recentExportContext.current={hiddenIds,clearBefore,isBlocked,history}
  useLayoutEffect(()=>{setRecentExportBusy(false);return()=>{recentExportRequest.current=null}},[currentUserId,conversationId])
  const clearOwner=useRef(currentUserId+':'+conversationId)
  useLayoutEffect(()=>{clearOwner.current=currentUserId+':'+conversationId;return()=>{clearOwner.current=''}},[currentUserId,conversationId])
  // Layout cleanup invalidates work synchronously on an account/thread change
  // or close, even if fetch ignores abort or a promise has already resolved.
  // The prepared, owner/thread-scoped preview remains available for retry.
  useLayoutEffect(()=>()=>{chatWallpaperVersion.current++;chatWallpaperAbort.current?.abort();chatWallpaperAbort.current=null},[currentUserId,conversationId])

  useEffect(() => {
    if (!editMessage&&!checkingRecovery&&!recovery&&!fileRecovery&&!suppressDraftSave.current) try { if(messageDraft)localStorage.setItem(draftKey, messageDraft);else localStorage.removeItem(draftKey) } catch { /* Optional local draft */ }
  }, [messageDraft, draftKey, editMessage,checkingRecovery,recovery,fileRecovery])
  useEffect(() => {
    try { localStorage.setItem(localMessageKey, JSON.stringify({hidden: hiddenIds, starred: starredIds})) } catch { /* Device-only preferences. */ }
  }, [hiddenIds, starredIds, localMessageKey])
  useEffect(() => {
    const revision=++chatWallpaperVersion.current
    const localPending=readPendingWallpaper(currentUserId,conversationId)
    setPendingChatWallpaper(localPending)
    setWallpaperUploadBusy(false)
    const image = readChatThemeImage(currentUserId, conversationId)
    const theme = readChatTheme(currentUserId, conversationId)
    setChatTheme(localPending?'custom':theme)
    setChatThemeImageUrl(image)

    if (!firestoreDb) return
    let active = true
    void getDoc(doc(firestoreDb, 'users', currentUserId, 'chatPreferences', conversationId)).then(snapshot => {
      if (!active || revision!==chatWallpaperVersion.current || !snapshot.exists()) return
      const saved = snapshot.data() as Record<string, unknown>
      const savedTheme = chatThemes.some(item => item.id === saved.theme) ? saved.theme as ChatTheme : theme
      const savedImage = isStoredWallpaper(saved.imageUrl) ? resolveChaterMedia(saved.imageUrl) : image
      const pending=readPendingWallpaper(currentUserId,conversationId)
      const confirmed= snapshot.metadata?.fromCache===false && snapshot.metadata?.hasPendingWrites===false
      const matches=!!(confirmed&&pending?.remoteUrl&&pending.remoteUrl===savedImage&&savedTheme==='custom')
      setChatTheme(pending&&!matches?'custom':savedTheme)
      setChatThemeImageUrl(savedImage)
      if(matches){storePendingWallpaper(currentUserId,conversationId,null);setPendingChatWallpaper(null)}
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
      if(event.defaultPrevented)return
      if(dateExportOpen){setDateExportOpen(false)}else if(archiveOpen){setArchiveOpen(false)}else if(translateTarget){setTranslateTarget(null)}else if(dateSearchOpen){setDateSearchOpen(false)}else if (voiceRecorderOpen) { setVoiceRecorderOpen(false) } else if (reactionDetails) { setReactionDetails(null) } else if (messageInfo) { setMessageInfo(null) } else if (mediaOpen) {
        setMediaOpen(false)
      } else if (confirmRetract) {
        if(!messageSending)setConfirmRetract(null)
      } else if (actionMessage) {
        setActionMessage(null)
      } else if (clearConfirmOpen) {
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
      } else {
        handled = false
      }
      if (handled) event.preventDefault()
    }

    window.addEventListener('chater:android-back', handleAndroidBack)
    return () => window.removeEventListener('chater:android-back', handleAndroidBack)
  }, [dateExportOpen,archiveOpen,translateTarget,voiceRecorderOpen, reactionDetails, messageInfo, mediaOpen, actionMessage, confirmRetract, messageSending, blockConfirmOpen, clearConfirmOpen, menuOpen, menuPage, reportOpen, searchOpen,dateSearchOpen])

  useEffect(() => {
    setHistory(emptyDirectHistory);previousLastId.current='';previousMessageIds.current=new Set();prependAnchor.current=null
    nearEnd.current=true;setAtLatest(true);setNewMessageCount(newBelow.current.reset());lastReadRef.current=0
    if(!firestoreDb){
      setHistory({...emptyDirectHistory,busy:false,fatal:true,error:'Chater cannot connect to its message database right now.'})
      return
    }
    const session=createDirectHistorySession(firestoreDb,conversationId,currentUserId,target.uid,(next,prepend)=>{
      if(prepend){
        const thread=scrollThread.current
        if(thread){
          const bounds=thread.getBoundingClientRect()
          const first=Array.from(thread.querySelectorAll<HTMLElement>('[data-message-id]')).find(el=>{const rect=el.getBoundingClientRect();return rect.bottom>bounds.top&&rect.top<bounds.bottom})
          if(first?.dataset.messageId)prependAnchor.current={id:first.dataset.messageId,offset:first.getBoundingClientRect().top-bounds.top}
        }
      }
      if(next.fatal){
        setActionMessage(null);setReplyTo(null);setEditMessage(null);setForwardMessage(null);setTranslateTarget(null);setArchiveOpen(false);setConfirmRetract(null)
        setMessageInfo(null);setReactionDetails(null);setMediaOpen(false);setHighlighted('')
      }
      setHistory(next)
    })
    historySession.current=session
    return()=>{session.dispose();if(historySession.current===session)historySession.current=null}
  },[conversationId,currentUserId,target.uid,historyRetry])
  useEffect(()=>{
    const owner=currentUserId+':'+conversationId
    setClearBefore(readChatClearBefore(currentUserId,conversationId))
    const local=()=>{if(clearOwner.current===owner)setClearBefore(old=>Math.max(old,readChatClearBefore(currentUserId,conversationId)))}
    window.addEventListener('storage',local)
    if(!firestoreDb)return()=>window.removeEventListener('storage',local)
    const stop=onSnapshot(doc(firestoreDb,'users',currentUserId,'inboxPreferences',target.uid),{includeMetadataChanges:true},snap=>{
      if(clearOwner.current!==owner||snap.metadata?.fromCache!==false||snap.metadata.hasPendingWrites||!snap.exists?.())return
      const stamp=clearStamp(snap.data()?.clearedThrough)
      if(stamp){rememberChatClear(currentUserId,target.uid,stamp);setClearBefore(old=>Math.max(old,stamp))}
    },()=>{/* Preserve confirmed local clear floor; reconnect resumes listener. */})
    return()=>{stop();window.removeEventListener('storage',local)}
  },[currentUserId,conversationId,target.uid])


  const hiddenSync=useHiddenMessageSync(firestoreDb,currentUserId,"direct",conversationId,messagesConfirmed&&!history.fatal,setHiddenIds)
  useLayoutEffect(()=>{
    const anchor=prependAnchor.current,thread=scrollThread.current
    if(!anchor||!thread)return
    prependAnchor.current=null
    const row=Array.from(thread.querySelectorAll<HTMLElement>('[data-message-id]')).find(el=>el.dataset.messageId===anchor.id)
    if(row)thread.scrollTop+=row.getBoundingClientRect().top-thread.getBoundingClientRect().top-anchor.offset
    nearEnd.current=isThreadNearLatest(thread)
    setAtLatest(nearEnd.current)
  },[messages])

  useEffect(() => {
    setNewMessageCount(newBelow.current.update(messages,messagesConfirmed&&!history.fatal,!nearEnd.current,currentUserId,hiddenIds,clearBefore))
    const previousIds=previousMessageIds.current
    previousMessageIds.current=new Set(messages.map(m=>m.id))
    const last=messages.at(-1)
    if(!last||last.id===previousLastId.current)return
    const first=!previousLastId.current
    previousLastId.current=last.id
    // A removal or prepend is not an incoming message. Do not pull a user
    // away from their current history position because an old row changed.
    if(!first&&previousIds.has(last.id))return
    if(first||nearEnd.current||last.senderId===currentUserId){
      messageEndRef.current?.scrollIntoView?.({behavior:first?'instant':preferredChatScroll(),block:'end'})
      clearNewMessages()
    }
  }, [messages,currentUserId,messagesConfirmed,history.fatal,hiddenIds,clearBefore,clearNewMessages])

  useEffect(()=>{
    if(!messagesConfirmed)return
    const current=(id:string)=>messages.find(m=>m.id===id&&(!clearBefore||timestampToMillis(m.createdAt)>clearBefore)&&!hiddenIds.includes(m.id))
    if(actionMessage){const row=current(actionMessage.id);if(!row||row.deletedAt&&!actionMessage.deletedAt)setActionMessage(null);else if(row&&row.text!==actionMessage.text)setActionMessage(row)}
    if(forwardMessage&&!current(forwardMessage.id))setForwardMessage(null)
    if(replyTo&&!current(replyTo.id))setReplyTo(null)
    if(editMessage&&!current(editMessage.id)){setEditMessage(null);setMessageDraft('')}
    if(forwardMessage?.attachment){const row=current(forwardMessage.id);if(!row||row.deletedAt||row.text!==forwardMessage.text||!sameAttachment(row.attachment,forwardMessage.attachment))setForwardMessage(null)}
    if(confirmRetract&&!current(confirmRetract.id))setConfirmRetract(null)
    if(messageInfo&&!current(messageInfo))setMessageInfo(null)
    if(reactionDetails&&!current(reactionDetails))setReactionDetails(null)
  },[messages,messagesConfirmed,actionMessage,forwardMessage,confirmRetract,messageInfo,reactionDetails,clearBefore,hiddenIds,replyTo,editMessage])

  const hasThread=messages.length>0
  useEffect(()=>{
    if(!firestoreDb||isBlocked||!hasThread){setPeerReadAt(0);setPeerDeliveredAt(0);setPeerTyping(false);return}
    const ref=doc(firestoreDb,'conversations',conversationId,'presence',target.uid)
    const stop=onSnapshot(ref,snapshot=>{
      if(typeof snapshot.data!=='function')return
      const data=snapshot.data()
      setPeerReadAt(data?.readMessageId?timestampToMillis(data.readAt):0)
      setPeerDeliveredAt(data?.deliveredMessageId?timestampToMillis(data.deliveredAt):0)
      const ttl=7000-(Date.now()-timestampToMillis(data?.typingAt))
      setPeerTyping(data?.typing===true&&ttl>0)
      if(peerTypingTimer.current!==null)window.clearTimeout(peerTypingTimer.current)
      if(data?.typing&&ttl>0)peerTypingTimer.current=window.setTimeout(()=>setPeerTyping(false),ttl)
    },()=>{setPeerReadAt(0);setPeerDeliveredAt(0);setPeerTyping(false)})
    return()=>{stop();if(peerTypingTimer.current!==null)window.clearTimeout(peerTypingTimer.current)}
  },[conversationId,target.uid,isBlocked,hasThread])

  const latestInbound=messages.filter(message=>message.recipientId===currentUserId&&message.senderId===target.uid&&!message.pending&&!message.deletedAt&&!hiddenIds.includes(message.id)&&timestampToMillis(message.createdAt)>Math.max(0,clearBefore)).at(-1)
  const readStamp=timestampToMillis(latestInbound?.createdAt)
  useReadPresentation({
    thread:scrollThread,scopeKey:currentUserId+':'+conversationId+':'+readReceiptsEnabled,messageId:latestInbound?.id||'',
    enabled:!!firestoreDb&&messagesConfirmed&&!isBlocked&&atLatest&&!searchOpen&&!dateSearchOpen&&!starredOnly&&!mediaOpen&&!gallery&&!menuOpen&&!actionMessage&&!messageInfo&&!reactionDetails&&!forwardMessage&&!translateTarget&&!archiveOpen&&!dateExportOpen&&!confirmRetract&&!reportOpen&&!clearConfirmOpen&&!blockConfirmOpen&&!editMessage&&!voiceRecorderOpen,
    onPresented:async()=>{
      if(!firestoreDb||!latestInbound)return true
      markInboxPresented({uid:currentUserId,peerUid:target.uid,at:readStamp})
      // This is an owner-only sync; it never changes the other person's ticks.
      const synced=commitInboxReadState(firestoreDb,currentUserId,target.uid,{readAt:readStamp,forceUnread:false}).then(()=>true,()=>false)
      if(!readReceiptsEnabled||readStamp<=lastReadRef.current)return synced
      lastReadRef.current=readStamp
      try{await commitReadReceipt(firestoreDb,'conversations',conversationId,currentUserId,latestInbound);return synced}
      catch{if(lastReadRef.current===readStamp)lastReadRef.current=0;return false}
    }
  })

  const signalTyping=(value:string)=>{
    if(!firestoreDb||isBlocked||messages.length===0)return
    const db=firestoreDb
    const ref=doc(db,'conversations',conversationId,'presence',currentUserId)
    const sendTyping=(typing:boolean)=>void setDoc(ref,{typing,typingAt:serverTimestamp()},{merge:true}).catch(()=>undefined)
    if(typingTimer.current!==null)window.clearTimeout(typingTimer.current)
    if(!value.trim()){sendTyping(false);lastTypingRef.current=0;return}
    if(Date.now()-lastTypingRef.current>2500){lastTypingRef.current=Date.now();sendTyping(true)}
    typingTimer.current=window.setTimeout(()=>{sendTyping(false);lastTypingRef.current=0},4000)
  }
  useEffect(()=>()=>{if(typingTimer.current!==null)window.clearTimeout(typingTimer.current)},[])

  const closeMenu = () => {
    setMenuOpen(false)
    setMenuPage('main')
  }

  const finishFileRecovery=(row:DirectAttachmentRecovery,notice:string)=>{
    if(!removeLegacyDraft()||!clearDirectCaption(currentUserId,target.uid)||!clearDirectAttachmentRecovery(currentUserId,target.uid,row.attachment.ticketId)){setFileRecoveryNotice('Could not clear this recovery record. Try again.');return}
    suppressDraftSave.current=false;captionIntent.current=false;setNeedsAttachment(false);setMessageDraft('');setReplyTo(null)
    setAttachmentQueue(old=>old.filter(entry=>entry.attachment?.ticketId!==row.attachment.ticketId))
    setFileRecovery(null);setFileRecoveryNotice('');setMessageNotice(notice)
  }
  const verifyFileRecovery=async()=>{
    if(!firestoreDb||!fileRecovery||!recoveryAccessReady||fileCheckBusy.current||sendInFlight.current)return
    const row=fileRecovery
    fileCheckBusy.current=true;setFileChecking(true);setFileRecoveryNotice('')
    try{
      const result=await checkDirectAttachmentRecovery(firestoreDb,currentUserId,target.uid,row)
      if(!attachmentMounted.current)return
      if(result==='confirmed')finishFileRecovery(row,'The original file message is confirmed. Nothing was sent again.')
      else setFileRecoveryNotice(result==='missing'?'No matching file message exists on the server now. It may have been removed. Nothing was recreated.':'The original file message was changed, removed, or does not match. Nothing was changed.')
    }catch{if(attachmentMounted.current)setFileRecoveryNotice('Could not confirm the original file message. Reconnect and check again. Nothing was sent.')}
    finally{fileCheckBusy.current=false;if(attachmentMounted.current)setFileChecking(false)}
  }

  const handleSendMessage = async (event?: FormEvent<HTMLFormElement>, recording?: File) => {
    event?.preventDefault()
    const items=recording?[queueAttachment(recording)]:attachmentQueue
    const db=firestoreDb
    if (!db || isBlocked || checkingRecovery || needsAttachment || fileRecovery || fileCheckBusy.current || sendInFlight.current||photoPreparation.isPreparing() || messageSending || (!isValidChatMessage(messageDraft)&&!items.length)) return
    const text = normalizeChatMessage(messageDraft)
    if(recovery&&(!recoveryAccessReady||items.length||(replyTo&&replyTo.id!==recovery.replyToId)||editMessage||text!==recovery.text)){setMessageNotice('Wait for confirmed chat access before checking the interrupted message.');return}
    sendInFlight.current=true;setMessageSending(true);setMessageNotice('')
    const controller=new AbortController()
    uploadAbortRef.current=controller
    let sentCount=0
    const resetCaption=()=>{captionIntent.current=false;setNeedsAttachment(false);if(recovery||textSend.current)clearDirectRecovery(currentUserId,target.uid,textSend.current?.messageId||recovery?.messageId);removeLegacyDraft();suppressDraftSave.current=false;setRecovery(null);setRecoveryStatus('');textSend.current=null;setMessageDraft('');setReplyTo(null);signalTyping('')}
    try {
      if (editMessage) {
        textSend.current=null
        await changeOwnMessage(editMessage, text)
        setEditMessage(null)
        try{setMessageDraft(localStorage.getItem(draftKey)||'')}catch{setMessageDraft('')}
        return
      }
      if(items.length){
        if(!rememberCaption(messageDraft))throw Error('Could not save the attachment caption. Keep this chat open and try again.')
        textSend.current=null;setRecoveryStatus('')
        if(recording)setAttachmentQueue(items)
        await sendAttachmentQueue(items,controller.signal,{
          upload:async (file,resumeTicket)=>{
            const wait=Math.max(0,nextUploadAt.current-performance.now())
            if(wait>0){setAttachmentStage('Waiting for upload slot…');await waitForUploadSlot(wait,controller.signal)}
            assertNotCancelled(controller.signal)
            setAttachmentStage('Uploading');setUploadProgress(0)
            try{return await uploadPrivateAttachment(file,currentUserId,'direct',target.uid,conversationId,controller.signal,progress=>{if(attachmentMounted.current)setUploadProgress(progress)},{remember:true,resumeTicket})}
            finally{nextUploadAt.current=performance.now()+UPLOAD_SPACING_MS;setUploadProgress(null)}
          },
          ready:(item,attachment)=>{if(attachmentMounted.current)setAttachmentQueue(old=>old.map(entry=>entry.id===item.id?{...entry,attachment}:entry))},
          commit:async(attachment,first)=>{
            const record:DirectAttachmentRecovery={attachment,text:first?text:'',at:Date.now(),...(first&&replyTo?{replyToId:replyTo.id}:{})}
            if(!saveDirectAttachmentRecovery(currentUserId,target.uid,record)){
              setMessageNotice('This tab could not keep recovery information. The uploaded file has not been sent. Remove it to select again.')
              throw Error('Could not retain the file recovery record. No message was sent.')
            }
            if(attachmentMounted.current){setFileRecovery(record);setFileRecoveryNotice('')}
            if(first){if(!removeLegacyDraft()||!clearDirectCaption(currentUserId,target.uid))throw Error('Could not clear the saved caption. Please check the interrupted file.');suppressDraftSave.current=true}
            setAttachmentStage('Confirming message…')
            await sendDirectMessage(db,conversationId,currentUserId,target.uid,record.text,record.replyToId,attachment,controller.signal)
            if(!clearDirectAttachmentRecovery(currentUserId,target.uid,attachment.ticketId))throw Error('The file message needs a confirmation check.')
            if(attachmentMounted.current)setFileRecovery(null)
          },
          sent:(item,first)=>{
            sentCount++
            if(!attachmentMounted.current)return
            setAttachmentQueue(old=>old.filter(entry=>entry.id!==item.id))
            if(first)resetCaption()
          }
        })
      }else{
        if(!removeLegacyDraft())throw Error('Could not clear the saved draft. Please retry.');suppressDraftSave.current=true
        const fast=messagesConfirmed&&messages.some(m=>!m.pending)
        const replyId=recovery?.replyToId??replyTo?.id
        if(!textSend.current?.matches(conversationId,currentUserId,target.uid,text,replyId))textSend.current=createDirectTextSend(db,conversationId,currentUserId,target.uid,text,replyId,recovery??undefined)
        let record=recovery
        if(!record&&recoveryAccessReady&&(!replyId||validRecoveredReplyId(replyId))&&validRecoveredMessageId(textSend.current.messageId)){
          const next:DirectRecovery={messageId:textSend.current.messageId,text,at:Date.now(),parentSeen:!!replyId||fast||textSend.current.parentSeen,...(replyId?{replyToId:replyId}:{})}
          if(saveDirectRecovery(currentUserId,target.uid,next)){record=next;setRecovery(next);setRecoveryStatus('If sending is interrupted, return to this chat or reload this tab to check the same message.')}
          else setRecoveryStatus('Recovery storage is unavailable. Keep this chat open to retry.')
        }else if(!record)setRecoveryStatus('Keep this chat open to retry this send.')
        await textSend.current.send(controller.signal,fast,()=>{
          if(record&&!record.parentSeen){
            const next={...record,parentSeen:true}
            if(!saveDirectRecovery(currentUserId,target.uid,next))throw Error('Could not update the recovery record. No new message was sent; try again.')
            record=next;if(attachmentMounted.current)setRecovery(next)
          }
        })
        if(attachmentMounted.current)resetCaption()
      }
    } catch (error) {
      if(!attachmentMounted.current)return
      const code=typeof error==='object'&&error!==null&&'code' in error?String(error.code||''):''
      const explanation=controller.signal.aborted?(items.length?'Stopped sending. Check any interrupted file before sending remaining files.':'Stopped sending. Tap Send to retry this draft.'):code==='permission-denied'
        ? 'This message could not be confirmed. Check your connection and the recipient’s permissions.'
        : error instanceof Error?error.message:'Your message could not be sent. Check your connection and try again.'
      setMessageNotice((sentCount>0?sentCount+' file'+(sentCount===1?'':'s')+' sent. ':'')+explanation)
    } finally {
      if(uploadAbortRef.current===controller)uploadAbortRef.current=null
      sendInFlight.current=false
      if(attachmentMounted.current){setAttachmentStage('');setUploadProgress(null);setMessageSending(false)}
    }
  }

  const changeOwnMessage = async (message: ChatMessage, text?: string) => {
    if (!firestoreDb || message.senderId !== currentUserId) return
    const db = firestoreDb
    await runTransaction(db, async tx => {
      const threadRef = doc(db, 'conversations', conversationId)
      const thread = await tx.get(threadRef)
      const ref = doc(db, 'conversations', conversationId, 'messages', message.id)
      tx.update(ref, text === undefined ? {text: '', deletedAt: serverTimestamp(), reactions: {}, attachment: deleteField()} : {text, editedAt: serverTimestamp()})
      if (thread.exists() && thread.data()?.lastMessageId === message.id) {
        tx.update(threadRef, {lastMessageText: text === undefined ? 'Message deleted' : 'Message edited'})
      }
    })
  }
  const reactTo = async (message: ChatMessage, emoji: string) => {
    if (!firestoreDb || isBlocked || message.deletedAt) return
    try {
      await updateDoc(doc(firestoreDb,'conversations',conversationId,'messages',message.id),
        {['reactions.' + currentUserId]: message.reactions?.[currentUserId] === emoji ? deleteField() : emoji})
    } catch { setMessageNotice('Could not update the reaction. Check your connection or block status.') }
    setActionMessage(null)
  }
  const retract = async () => {
    if (!confirmRetract || messageSending) return
    setMessageSending(true)
    try { await changeOwnMessage(confirmRetract); setConfirmRetract(null); setActionMessage(null) }
    catch { setMessageNotice('Could not delete the message for everyone. The deletion window may have expired.') }
    finally { setMessageSending(false) }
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
    if (!firestoreDb || reportInFlight.current) return
    const scope=currentUserId+':'+conversationId
    reportInFlight.current=true
    setReportBusy(true)
    setMessageNotice('')
    try {
      await submitAccountReport(firestoreDb,currentUserId,target.uid,reportReason)
      if(clearOwner.current!==scope)return
      setReportOpen(false)
      setMessageNotice(t('Your private report was submitted. You can check its receipt in Settings → Help.'))
    } catch {
      if(clearOwner.current===scope)setMessageNotice(t('Report submission was not confirmed. Check My reports in Settings → Help before retrying. Wait at least 30 seconds between reports.'))
    } finally {
      reportInFlight.current=false
      if(clearOwner.current===scope)setReportBusy(false)
    }
  }

  const handleClearChat = async () => {
    if (clearBusy) return
    setClearBusy(true)
    setMessageNotice('')
    try {
      if(!firestoreDb)throw Error('Connect to Chater first.')
      const owner=currentUserId+':'+conversationId
      const stamp=await clearChatForAccount(firestoreDb,currentUserId,target.uid)
      if(clearOwner.current!==owner)return
      setClearBefore(old=>Math.max(old,stamp))
      setClearConfirmOpen(false)
      setMessageNotice('Chat cleared for your account. The other participant keeps their copy.')
    } catch {
      if(clearOwner.current===currentUserId+':'+conversationId)setMessageNotice('Could not confirm the clear action. Check your connection and retry.')
    } finally {
      setClearBusy(false)
    }
  }

  const handleExportChat = () => {
    closeMenu()
    const result=buildVisibleChatExport({
      messages,hidden:new Set(hiddenIds),clearBefore,serverConfirmed:messagesConfirmed&&!messagesBusy,
      currentUserId,peerId:target.uid,peerName:target.displayName,peerUsername:target.username
    })
    if(result.status==='not-ready'){setMessageNotice('Connect to Chater and wait for the chat to sync before exporting.');return}
    if(result.status==='empty'){setMessageNotice('There are no confirmed visible messages to export.');return}
    if(result.status!=='ready')return
    try{
      downloadChatText(result.text,result.filename)
      setMessageNotice('Text export prepared: '+result.count+' confirmed visible message'+(result.count===1?'':'s')+'. '+(history.mayHaveOlder?'Older unloaded messages and media not included. Load older messages to expand the export.':'Media not included.'))
    }catch{setMessageNotice('Your browser could not start the text download. Please try again.')}
  }

  const exportRecentHistory=async(archive?:ArchiveRequest,dateExport?:DateExportRequest):Promise<boolean>=>{
    if(archive?.range)dateExport={range:archive.range,signal:archive.signal}
    if(recentExportRequest.current||!firestoreDb||!firebaseApp||isBlocked||!messagesConfirmed||messagesBusy||history.fatal||archive?.signal.aborted||dateExport?.signal.aborted)return false
    const auth=getAuth(firebaseApp),operation={}
    if(auth.currentUser?.uid!==currentUserId)return false
    recentExportRequest.current=operation;setRecentExportBusy(true);closeMenu();setMessageNotice(dateExport?'Preparing selected date range…':'Preparing recent chat history…')
    const current=()=>recentExportRequest.current===operation&&auth.currentUser?.uid===currentUserId
    const active=()=>current()&&!archive?.signal.aborted&&!dateExport?.signal.aborted&&!recentExportContext.current.isBlocked&&recentExportContext.current.history.confirmed&&!recentExportContext.current.history.fatal
    try{
      const fresh=await fetchRecentChatExport(firestoreDb,currentUserId,target.uid,active,dateExport?.range,dateExport?.page?.after)
      if(!active())return false
      const latest=recentExportContext.current
      const hidden=new Set([...latest.hiddenIds,...fresh.hiddenIds,...latest.history.missingIds])
      try{const local=JSON.parse(localStorage.getItem(localMessageKey)||'{}').hidden;if((archive||dateExport)&&local!==undefined&&(!Array.isArray(local)||local.some((id:unknown)=>typeof id!=='string')))return false;if(Array.isArray(local))for(const id of local)if(typeof id==='string')hidden.add(id)}catch{if(archive||dateExport)return false}
      if(archive||dateExport){const pending=JSON.parse(localStorage.getItem('chater:hidden-pending:'+currentUserId+':'+hiddenStateKey('direct',conversationId))||'[]');if(!Array.isArray(pending)||((archive||dateExport)&&pending.some((id:unknown)=>typeof id!=='string')))return false;for(const id of pending)if(typeof id==='string')hidden.add(id)}
      // Live history may have confirmed a retraction after the export query.
      for(const row of latest.history.messages)if(row.deletedAt||row.pending)hidden.add(row.id)
      const result=buildVisibleChatExport({messages:fresh.messages,hidden,clearBefore:Math.max(fresh.clearBefore,latest.clearBefore,readChatClearBefore(currentUserId,conversationId)),serverConfirmed:true,currentUserId,peerId:target.uid,peerName:target.displayName,peerUsername:target.username,recentLimit:{limit:RECENT_EXPORT_LIMIT,truncated:fresh.limited,range:dateExport?.range,page:dateExport?.page?.number}})
      if(result.status!=='ready'){if(result.status==='empty'&&dateExport?.onPage&&!archive&&active()){dateExport.onPage({next:fresh.next,count:0});return true}setMessageNotice('There are no confirmed visible messages to export.');return false}
      if(archive){
        const pendingKey='chater:hidden-pending:'+currentUserId+':'+hiddenStateKey('direct',conversationId)
        const hiddenAt=localStorage.getItem(localMessageKey),pendingAt=localStorage.getItem(pendingKey),clearAt=readChatClearBefore(currentUserId,conversationId)
        const sealed=await encryptChatArchive(result.text,archive.secret,archive.signal)
        if(!active())return false
        const verified=await fetchChatExportPrivacy(firestoreDb,currentUserId,target.uid,active)
        if(verified.clearBefore!==fresh.clearBefore||JSON.stringify([...verified.hiddenIds].sort())!==JSON.stringify([...fresh.hiddenIds].sort()))return false
        const now=recentExportContext.current
        if(!active()||now.hiddenIds!==latest.hiddenIds||now.clearBefore!==latest.clearBefore||now.history.messages!==latest.history.messages||localStorage.getItem(localMessageKey)!==hiddenAt||localStorage.getItem(pendingKey)!==pendingAt||readChatClearBefore(currentUserId,conversationId)!==clearAt)return false
        downloadEncryptedChatArchive(sealed)
        setMessageNotice('Encrypted text archive prepared: '+result.count+' confirmed visible messages. Keep the passphrase safe. Media not included.')
        return true
      }
      downloadChatText(result.text,result.filename)
      if(dateExport?.onPage){dateExport.onPage({next:fresh.next,count:result.count});setMessageNotice('History part prepared: '+result.count+' confirmed visible messages.');return true}
      setMessageNotice((dateExport?'Dated text export prepared: ':'Recent text export prepared: ')+result.count+' confirmed visible messages. '+(fresh.limited?(dateExport?'Older messages within these dates beyond the 300-row limit are not included. ':'Older messages beyond the 300-row limit are not included. '):'')+'Media not included.')
      return true
    }catch{if(current()&&!archive?.signal.aborted&&!dateExport?.signal.aborted)setMessageNotice('Could not confirm recent chat history and privacy. Reconnect and try again.');return false}
    finally{if(recentExportRequest.current===operation){recentExportRequest.current=null;setRecentExportBusy(false)}}
  }

  const saveChatAppearance = async (theme: ChatTheme, imageUrl: string,version:number) => {
    if(version!==chatWallpaperVersion.current)return false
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
      if(version===chatWallpaperVersion.current)setMessageNotice('This chat theme is saved to your Chater account.')
      return true
    } catch {
      if(version===chatWallpaperVersion.current)setMessageNotice('This chat theme is active on this device, but could not sync to your account. Check your connection and retry sync.')
      return false
    }
  }

  const updatePendingChatWallpaper=(pending:PendingWallpaper|null)=>{
    setPendingChatWallpaper(pending);storePendingWallpaper(currentUserId,conversationId,pending)
  }
  const handleThemeChange=async(theme:ChatTheme)=>{
    const version=beginChatWallpaperOperation();setWallpaperUploadBusy(false);updatePendingChatWallpaper(null);closeMenu()
    await saveChatAppearance(theme,'',version)
  }
  const syncChatWallpaper=async(pending:PendingWallpaper,file:File|undefined,version:number)=>{
    if(!onWallpaperUpload)throw Error('Image wallpapers are not configured yet.')
    setMessageNotice('Wallpaper applied on this device. Syncing…')
    if(version!==chatWallpaperVersion.current)return
    let imageUrl=pending.remoteUrl
    if(!imageUrl){
      const controller=new AbortController();chatWallpaperAbort.current=controller
      try{imageUrl=await onWallpaperUpload(file||fileFromWallpaperData(pending.dataUrl),conversationId,controller.signal)}
      finally{if(chatWallpaperAbort.current===controller)chatWallpaperAbort.current=null}
    }
    if(version!==chatWallpaperVersion.current)return
    updatePendingChatWallpaper({...pending,remoteUrl:imageUrl})
    const saved=await saveChatAppearance('custom',imageUrl,version)
    if(saved&&version===chatWallpaperVersion.current)updatePendingChatWallpaper(null)
  }
  const handleChatWallpaperFile=async(file:File)=>{
    if(!onWallpaperUpload){setMessageNotice('Image wallpapers are not configured yet.');return}
    const version=beginChatWallpaperOperation()
    setWallpaperUploadBusy(true);setMessageNotice('Preparing a smaller wallpaper…')
    try{
      const prepared=await prepareWallpaper(file)
      if(version!==chatWallpaperVersion.current)return
      const pending={dataUrl:prepared.dataUrl}
      updatePendingChatWallpaper(pending);setChatTheme('custom');closeMenu()
      await syncChatWallpaper(pending,prepared.file,version)
    }catch(error){if(version===chatWallpaperVersion.current)setMessageNotice(error instanceof Error?error.message+' You can retry sync from Chat theme.':'Wallpaper sync failed. Retry from Chat theme.')}
    finally{if(version===chatWallpaperVersion.current)setWallpaperUploadBusy(false)}
  }
  const retryChatWallpaper=async()=>{
    if(!pendingChatWallpaper)return
    const version=beginChatWallpaperOperation();setWallpaperUploadBusy(true);closeMenu()
    try{await syncChatWallpaper(pendingChatWallpaper,undefined,version)}
    catch{if(version===chatWallpaperVersion.current)setMessageNotice('Wallpaper is active on this device. Retry sync when connected.')}
    finally{if(version===chatWallpaperVersion.current)setWallpaperUploadBusy(false)}
  }
  const handleRemoveChatWallpaper=async()=>{await handleThemeChange('default')}

  const handleMuteToggle = async () => {
    if(!directMutes?.ready||directMutes.pendingPeer)return
    closeMenu()
    try{
      await directMutes.changeMute(target.uid,!muted)
      setMessageNotice(muted?'Chat alerts unmuted.':'Chat alerts muted.')
    }catch{setMessageNotice('Could not sync chat alerts. Check your connection and try again.')}
  }

  const hiddenMessageSet=new Set(hiddenIds)
  const locallyVisibleMessages=messages.filter(message=>!message.deletedAt&&isLocallyVisibleMessage(message,hiddenMessageSet,clearBefore))
  useEffect(()=>{if(archiveOpen&&(!messagesConfirmed||history.fatal||isBlocked))setArchiveOpen(false);if(dateExportOpen&&(!messagesConfirmed||history.fatal||isBlocked))setDateExportOpen(false)},[archiveOpen,dateExportOpen,messagesConfirmed,history.fatal,isBlocked])
  const canTranslate=translationStillVisible(translateTarget,locallyVisibleMessages,messagesConfirmed&&!history.fatal&&!isBlocked)
  useEffect(()=>{if(translateTarget&&!canTranslate)setTranslateTarget(null)},[translateTarget,canTranslate])
  const visibleMessages=starredOnly?locallyVisibleMessages.filter(message=>starredIds.includes(message.id)):locallyVisibleMessages
  const filteredMessages = searchOpen && messageSearch.trim()
    ? visibleMessages.filter(message => (message.text+' '+(message.attachment?.name||'')).toLowerCase().includes(messageSearch.trim().toLowerCase()))
    : visibleMessages

  const sharedPin=useSharedPin('direct',conversationId,!isBlocked&&messages.some(m=>!m.pending))
  const pinnedMessage=visiblePinnedMessage(sharedPin.pin,messages,m=>isLocallyVisibleMessage(m,hiddenMessageSet,clearBefore))
  const unloadedPin=!!(sharedPin.pin&&history.mayHaveOlder&&!clearBefore&&!history.missingIds.has(sharedPin.pin.messageId)&&!hiddenMessageSet.has(sharedPin.pin.messageId)&&!messages.some(m=>m.id===sharedPin.pin?.messageId))
  const olderControl=<button type="button" className="secondary-button history-older-button" disabled={!history.canLoadOlder&&!history.loadingOlder} onClick={history.loadingOlder?cancelOlder:loadOlder} aria-label={history.loadingOlder?t('Cancel loading older messages'):undefined}>{t(history.loadingOlder?'Loading… tap to cancel':history.canLoadOlder?'Load older messages':'Connect to load older messages')}</button>
  const [pinBusy,setPinBusy]=useState(false)
  const changePin=async(messageId:string|null)=>{
    if(!firestoreDb||!sharedPin.ready||isBlocked||pinBusy)return
    setPinBusy(true);setActionMessage(null)
    try{await changeSharedPin(firestoreDb,'direct',conversationId,currentUserId,sharedPin.pin,messageId);setMessageNotice(messageId?'Message pinned for both of you.':'Message unpinned.')}
    catch(error){setMessageNotice(error instanceof Error?error.message:'Could not change the pinned message.')}
    finally{setPinBusy(false)}
  }
  const canCheckAvailability=!isBlocked&&messagesConfirmed&&messages.some(message=>!message.pending)
  useEffect(()=>{
    if(actionMessage&&messages.some(m=>m.id===actionMessage.id&&m.deletedAt))setActionMessage(null)
    if(messageInfo&&messages.some(m=>m.id===messageInfo&&m.deletedAt))setMessageInfo(null)
  },[messages,actionMessage,messageInfo])
  const peerAvailability=usePeerAvailability(target.uid,canCheckAvailability,currentUserId)
  const peerAvailabilityLabel=formatAvailability(peerAvailability,Date.now(),language)
  const activeWallpaperImage = pendingChatWallpaper?.dataUrl||chatThemeImageUrl || (chatTheme === 'default' ? generalWallpaperImageUrl : '')
  const conversationThreadStyle = activeWallpaperImage
    ? { backgroundImage: `linear-gradient(#0005,#0005), url("${activeWallpaperImage}")`, backgroundSize: 'cover', backgroundPosition: 'center' }
    : undefined

  return <section className="public-profile-screen conversation-entry-screen live-conversation-screen" role="dialog" aria-modal="true" aria-label={t('Conversation with ')+target.displayName} data-chat-theme={chatTheme} data-general-wallpaper={generalWallpaper}>
    <header className="public-profile-toolbar conversation-entry-toolbar">
      <button type="button" className="icon-button" lang={language} aria-label={t("Back to chats")} onClick={onClose}><ArrowLeft size={21}/></button>
      <span className="profile-avatar conversation-entry-avatar" aria-label={target.displayName+t(' profile picture')}>
        {target.photoURL ? <img src={resolveChaterMedia(target.photoURL)} alt="" /> : target.displayName.trim().charAt(0).toUpperCase()}
      </span>
      <div className="conversation-contact-identity"><strong>{target.displayName}</strong><span className={'contact-availability'+(!peerTyping&&peerAvailability?.online?' peer-online-status':'')} lang={language} aria-label={t("Contact online and last seen")}>{peerTyping&&!isBlocked?t('typing…'):peerAvailabilityLabel||(!isBlocked&&hasThread?t('last seen unavailable'):'@'+target.username)}</span></div>
      {onCall&&!isBlocked&&messages.some(m=>!m.pending)&&<span className="conversation-call-buttons"><button type="button" className="icon-button" lang={language} aria-label={t("Voice call")} onClick={()=>onCall('voice')}><Phone size={19}/></button><button type="button" className="icon-button" lang={language} aria-label={t("Video call")} onClick={()=>onCall('video')}><Video size={21}/></button></span>}
      <div className="conversation-menu-anchor" ref={menuRef}>
        <button
          type="button"
          className="conversation-menu-trigger"
          lang={language} aria-label={t("Chat options")}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={() => { setMenuOpen(open => !open); setMenuPage('main') }}
        ><MoreVertical size={22}/></button>
        {menuOpen && <div className="conversation-dropdown" role="menu" lang={language} aria-label={t("Chat options menu")}>
          {menuPage === 'main' && <>
            <button type="button" role="menuitem" onClick={() => { closeMenu(); onViewContact?.() }}><UserRound size={18}/>{t("View contact")}</button>
            <button type="button" role="menuitem" onClick={() => { setSearchOpen(true); setMessageSearch(''); closeMenu() }}><Search size={18}/>{t("Search")}</button>
            <button type="button" role="menuitem" onClick={() => {setStarredOnly(value=>!value);closeMenu()}}><Star size={18}/>{t(starredOnly?'Show all messages':'Starred messages')}</button>
            <button type="button" role="menuitem" onClick={() => { setMessageNotice('');setReportOpen(true); closeMenu() }}><Flag size={18}/>{t("Report")}</button>
            <button type="button" role="menuitem" onClick={() => { setBlockConfirmOpen(true); closeMenu() }}>{isBlocked ? <ShieldCheck size={18}/> : <ShieldBan size={18}/>} {t(isBlocked?'Unblock':'Block')}</button>
            <button type="button" role="menuitem" disabled={!directMutes?.ready||!!directMutes.pendingPeer} title={!directMutes?.ready?t('Connect to sync your alert settings'):undefined} onClick={()=>void handleMuteToggle()}>{muted ? <Volume2 size={18}/> : <VolumeX size={18}/>} {t(muted?'Unmute notifications':'Mute notifications')}</button>
            <button type="button" role="menuitem" onClick={() => setMenuPage('theme')}><Palette size={18}/>{t("Chat theme")}</button>
            <button type="button" role="menuitem" onClick={() => setMenuPage('more')}><FolderOpen size={18}/>{t("More")+" "}<ChevronRight className="conversation-menu-chevron" size={17}/></button>
          </>}
          {menuPage === 'theme' && <>
            <button type="button" className="conversation-menu-back" onClick={() => setMenuPage('main')}><ChevronLeft size={18}/>{t("Back")}</button>
            {chatThemes.filter(theme => theme.id !== 'custom').map(theme => <button type="button" role="menuitemradio" aria-checked={chatTheme === theme.id && !chatThemeImageUrl&&!pendingChatWallpaper} key={theme.id} onClick={() => void handleThemeChange(theme.id)}><span className={'conversation-theme-dot theme-' + theme.id}/>{theme.label}{chatTheme === theme.id && !chatThemeImageUrl&&!pendingChatWallpaper && <Check size={17}/>}</button>)}
            <button type="button" role="menuitem" disabled={wallpaperUploadBusy || !onWallpaperUpload} onClick={() => chatWallpaperInputRef.current?.click()}><ImagePlus size={18}/>{t(wallpaperUploadBusy?'Uploading image…':(chatThemeImageUrl||pendingChatWallpaper)?'Change wallpaper image':'Add image as chat theme')}</button>
            {pendingChatWallpaper&&!wallpaperUploadBusy&&<button type="button" role="menuitem" onClick={()=>void retryChatWallpaper()}>{t("Retry wallpaper sync")}</button>}{(chatThemeImageUrl||pendingChatWallpaper) && <button type="button" role="menuitem" onClick={() => void handleRemoveChatWallpaper()}><X size={18}/>{t("Remove personal image")}</button>}
          </>}
          {menuPage === 'more' && <>
            <button type="button" className="conversation-menu-back" onClick={() => setMenuPage('main')}><ChevronLeft size={18}/>{t("Back")}</button>
            <button type="button" role="menuitem" onClick={() => { closeMenu(); setMediaOpen(true) }}><FolderOpen size={18}/>{t("Media, links, and docs")}</button>
            <button type="button" role="menuitem" onClick={() => { closeMenu(); setClearConfirmOpen(true) }}><Trash2 size={18}/>{t("Clear chat")}</button>
            <button type="button" role="menuitem" onClick={handleExportChat}><Download size={18}/>{t("Export visible chat (text only)")}</button>
            <button type="button" role="menuitem" disabled={recentExportBusy||isBlocked||!messagesConfirmed||messagesBusy||history.fatal} onClick={()=>{closeMenu();setDateExportOpen(true)}}><Download size={18}/>{t("Export by date")}</button>
            <button type="button" role="menuitem" disabled={recentExportBusy||isBlocked||!messagesConfirmed||messagesBusy||history.fatal} onClick={()=>void exportRecentHistory()}><Download size={18}/>{t(recentExportBusy?'Preparing history…':'Export recent history (up to 300)')}</button>
            <button type="button" role="menuitem" disabled={recentExportBusy||isBlocked||!messagesConfirmed||messagesBusy||history.fatal} onClick={()=>{closeMenu();setArchiveOpen(true)}}><Download size={18}/>{t("Export encrypted archive")}</button>
            <button type="button" role="menuitem" onClick={() => { closeMenu(); setMessageNotice('To add Chater to your home screen, open your browser menu and choose “Add to Home screen”. Individual chat shortcuts are not supported yet.') }}><Smartphone size={18}/>{t("Add shortcut")}</button>
          </>}
        </div>}
      </div>
    </header>
    <input
      ref={chatWallpaperInputRef}
      className="wallpaper-hidden-input"
      type="file"
      accept="image/*"
      lang={language} aria-label={t("Choose this chat wallpaper image")}
      disabled={wallpaperUploadBusy}
      onChange={event => {
        const file = event.target.files?.[0]
        if (file) void handleChatWallpaperFile(file)
        event.currentTarget.value = ''
      }}
    />

    {searchOpen && <div className="conversation-search-bar">
      <Search size={18}/>
      <input autoFocus lang={language} aria-label={t("Search messages")} placeholder={t("Search in this chat")} value={messageSearch} onChange={event => setMessageSearch(event.target.value)}/>
      <span>{messageSearch.trim() ? filteredMessages.length+t(history.mayHaveOlder?' found in loaded messages':' found') : ''}</span>
      <button type="button" disabled={isBlocked||!messagesConfirmed||!firestoreDb} className="date-search-trigger" lang={language} aria-label={t("Search message history")} onClick={()=>setDateSearchOpen(true)}>{t("History")}</button>
      <button type="button" lang={language} aria-label={t("Close message search")} onClick={() => { setSearchOpen(false); setMessageSearch('') }}><X size={18}/></button>
    </div>}

    {blockConfirmOpen && <div className="conversation-block-confirm" role="group" lang={language} aria-label={t(isBlocked?'Confirm unblock':'Confirm block')}>
      <div><strong>{t(isBlocked?'Allow this account to contact you?':'Block this account?')}</strong><p>{'@'+target.username+t(isBlocked?' will be able to send you messages again.':' will no longer be able to send you messages. You can unblock them later.')}</p></div>
      <div className="conversation-block-actions">
        <button type="button" className="secondary-button" disabled={blockBusy} onClick={() => setBlockConfirmOpen(false)}>{t("Cancel")}</button>
        <button type="button" className="primary-button" disabled={blockBusy} onClick={()=>void handleBlockAction()}>{t(blockBusy?'Saving…':isBlocked?'Unblock account':'Block account')}</button>
      </div>
    </div>}

    {clearConfirmOpen && <div className="conversation-block-confirm" role="group" lang={language} aria-label={t("Confirm clear chat")}>
      <div><strong>{t("Clear this chat?")}</strong><p>{t("This clears older messages from your account on connected devices. The other participant keeps their copy, and new messages will appear here.")}</p></div>
      <div className="conversation-block-actions">
        <button type="button" className="secondary-button" disabled={clearBusy} onClick={() => setClearConfirmOpen(false)}>{t("Cancel")}</button>
        <button type="button" className="primary-button" disabled={clearBusy} onClick={() => void handleClearChat()}>{t(clearBusy?'Clearing…':'Clear chat')}</button>
      </div>
    </div>}

    {reportOpen && <form className="conversation-block-confirm conversation-report-form" onSubmit={handleReport} lang={language} aria-label={t("Report this account")}>
      <div><strong>{t('Report @')}{target.username}</strong><p>{t("Choose a reason. Only report identifiers and the reason are stored privately; no messages are copied. Please wait at least 30 seconds between account reports.")}</p></div>
      <label htmlFor="conversation-report-reason">{t("Reason")}</label>
      <select id="conversation-report-reason" disabled={reportBusy} value={reportReason} onChange={event => setReportReason(event.target.value)}>
        <option value="spam">{t("Spam")}</option>
        <option value="harassment">{t("Harassment or bullying")}</option>
        <option value="impersonation">{t("Impersonation")}</option>
        <option value="inappropriate">{t("Inappropriate content")}</option>
        <option value="other">{t("Something else")}</option>
      </select>
      <div className="conversation-block-actions">
        <button type="button" className="secondary-button" disabled={reportBusy} onClick={() => setReportOpen(false)}>{t("Cancel")}</button>
        <button type="submit" className="primary-button" disabled={reportBusy}>{t(reportBusy?'Submitting…':'Submit report')}</button>
      </div>
    </form>}

    {unloadedPin&&<div className="history-pin-placeholder"><Pin size={18}/><span>{t("Pinned message may be in older history.")}</span><button className="text-button" type="button" disabled={!history.canLoadOlder} onClick={loadOlder}>{t("Load older")}</button></div>}
    {pinnedMessage&&sharedPin.pin&&<PinnedMessageBanner text={pinnedMessage.text} attachment={pinnedMessage.attachment} by={sharedPin.pin.pinnedBy===currentUserId?t('you'):target.displayName} onJump={()=>jumpToMessage(pinnedMessage.id)} onUnpin={()=>void changePin(null)} busy={pinBusy}/>}
    <div ref={scrollThread} className="conversation-thread" role="log" aria-label={t("Messages")} aria-live="polite" style={conversationThreadStyle} onScroll={event=>{const el=event.currentTarget;nearEnd.current=isThreadNearLatest(el);setAtLatest(nearEnd.current);if(nearEnd.current)clearNewMessages()}}>
      {messagesBusy && <p className="conversation-thread-notice" role="status">{t("Loading messages…")}</p>}
      {history.error&&<div className="history-status" role="status">{history.error}{(history.fatal||!history.canLoadOlder)&&<button className="text-button" type="button" onClick={()=>setHistoryRetry(n=>n+1)}>{t("Retry history")}</button>}</div>}
      {history.mayHaveOlder&&!history.fatal&&<div className="history-status">{(searchOpen||starredOnly)&&<span>{t("Showing loaded messages only. Load older messages to expand results.")}</span>}{olderControl}</div>}
      {!messagesBusy && !history.fatal && (history.knownEmpty||messagesConfirmed) && messages.length === 0 && <div className="conversation-start-note"><strong>{t("No messages yet")}</strong><p>{t("Start the conversation. There are no message requests or approval steps on Chater.")}</p></div>}
      {!messagesBusy&&!history.fatal&&!history.knownEmpty&&!messagesConfirmed&&!messages.length&&<p className="conversation-thread-notice" role="status">{t("Waiting for chat history to sync…")}</p>}
      {searchOpen && messageSearch.trim() && filteredMessages.length === 0 && <p className="conversation-thread-notice" role="status">{t(history.mayHaveOlder?'No matches in loaded messages.':'No matching messages found.')}</p>}
      {filteredMessages.map((message,index) => {
        const sent = message.senderId === currentUserId
        const receipt=messageReceipt(message,peerDeliveredAt,peerReadAt,readReceiptsEnabled)
        const counts=Object.values(message.reactions||{}).filter(emoji=>REACTION_EMOJIS.includes(emoji)).reduce<Record<string,number>>((out,emoji)=>{out[emoji]=(out[emoji]||0)+1;return out},{})
        const hasReactions=!message.deletedAt&&Object.keys(counts).length>0
        const day=chatDayLabel(message.createdAt,language)
        const mediaType=message.attachment?attachmentMediaMime(message.attachment):''
        const mediaOnly=!message.text&&!message.deletedAt&&(mediaType.startsWith('image/')||mediaType.startsWith('video/'))
        return <Fragment key={message.id}>{day&&(index===0||chatDayLabel(filteredMessages[index-1].createdAt,language)!==day)&&<span className="chat-date-divider" lang={language}>{day}</span>}
          <article data-message-id={message.id} className={'chat-message direct-chat-bubble '+(sent?'chat-message-sent':'chat-message-received')+(hasReactions?' has-reactions':'')+(mediaOnly?' media-only-bubble':'')+(highlighted===message.id?' chat-message-highlight':'')}
          onContextMenu={event=>{event.preventDefault();openActions(message,event.currentTarget)}}
          onPointerDown={event=>{if(event.button!==0||(event.target as HTMLElement).closest('button,a,input'))return;const element=event.currentTarget;stopPress();pressRef.current={x:event.clientX,y:event.clientY,timer:window.setTimeout(()=>openActions(message,element),450)}}}
          onPointerMove={event=>{const press=pressRef.current;if(press&&Math.hypot(event.clientX-press.x,event.clientY-press.y)>10)stopPress()}}
          onPointerUp={stopPress} onPointerCancel={stopPress} onPointerLeave={stopPress}>
          {message.forwarded&&!message.deletedAt&&<small className="chat-forward-label"><Forward size={13}/>{t("Forwarded")}</small>}
          {message.replyToId && !message.deletedAt && (() => {
            const source=messages.find(item=>item.id===message.replyToId)
            const available=source&&!source.deletedAt&&!hiddenIds.includes(source.id)&&(!clearBefore||timestampToMillis(source.createdAt)>clearBefore)
            const unloaded=!source&&history.mayHaveOlder&&!history.missingIds.has(message.replyToId!)&&!hiddenIds.includes(message.replyToId!)&&!clearBefore
            if(unloaded)return <button type="button" className="chat-reply-quote chat-quote-jump" disabled={!history.canLoadOlder} onClick={loadOlder}><strong>{t("Original message not loaded")}</strong><span>{t("Load older messages")}</span></button>
            return <button type="button" className="chat-reply-quote chat-quote-jump" disabled={!available} onClick={()=>jumpToMessage(message.replyToId!)}><strong>{available?(source.senderId===currentUserId?t('You'):target.displayName):t('Original message unavailable')}</strong>{available&&<span>{source.text||source.attachment?.name||t('Message')}</span>}</button>
          })()}
          {message.momentReplyId && !message.deletedAt && <blockquote className="chat-reply-quote">{t("Reply to a Moment")}</blockquote>}
          {message.attachment&&!message.deletedAt&&<PrivateAttachment attachment={message.attachment} scope="direct" id={conversationId} message={message.id} senderPhoto={sent?currentUserPhoto:target.photoURL} sent={sent} onOpenGallery={messagesConfirmed&&!isBlocked&&!message.pending?blob=>setGallery({id:message.id,blob}):undefined}/>}
          <div className="chat-bubble-body">{!!message.text&&<p>{message.text}</p>}
          <div className="chat-message-meta"><time>{message.editedAt && !message.deletedAt ? t('Edited · ') : ''}{formatMessageTime(message.createdAt,language)}</time>{sent&&<span className="chat-receipt" data-receipt={receipt} lang={language} aria-label={t(receipt==='pending'?'Sending':receipt==='sent'?'Sent':receipt==='delivered'?'Delivered':'Read')}>{receipt==='pending'?<Clock size={14}/>:receipt==='sent'?<Check size={16}/>:<CheckCheck size={17}/>}</span>}{starredIds.includes(message.id)&&<Star size={12}/>}<button type="button" data-message-action lang={language} aria-label={t("Message actions")} onClick={event=>openActions(message,event.currentTarget.closest('article')!)}><MoreVertical size={14}/></button></div></div>
          {hasReactions&&<button type="button" className="chat-reactions" lang={language} aria-label={t("Message reactions")} onClick={e=>{reactionOpener.current=e.currentTarget;setReactionDetails(message.id)}}>{Object.entries(counts).map(([emoji,count])=><span key={emoji}>{emoji}{count>1&&<small>{count}</small>}</span>)}</button>}
        </article></Fragment>
      })}
      <div ref={messageEndRef}/>
    </div>
    <ChatJumpLatest away={!atLatest&&!searchOpen&&!dateSearchOpen&&!starredOnly&&!mediaOpen&&!gallery&&!history.fatal} newMessageCount={newMessageCount} onClick={goToEnd}/>
    {dateSearchOpen&&firestoreDb&&!isBlocked&&messagesConfirmed&&!history.fatal&&<ChatDateSearch key={currentUserId+':'+conversationId} db={firestoreDb} scope="conversations" id={conversationId} uid={currentUserId} allowed={!isBlocked&&messagesConfirmed&&!history.fatal} hiddenIds={hiddenIds} hiddenKey={localMessageKey} clearBefore={clearBefore} clearKey={clearKey(currentUserId,conversationId)} senderName={()=>target.displayName} onClose={()=>setDateSearchOpen(false)}/>}
    {reactionDetails&&<div className="chat-action-overlay" onClick={event=>{if(event.target===event.currentTarget)setReactionDetails(null)}}><section ref={reactionsModal} tabIndex={-1} className="chat-action-sheet" role="dialog" aria-modal="true" aria-label={t("Message reactions")}><div className="groups-heading"><h3>{t("Reactions")}</h3><button className="icon-button" lang={language} data-dialog-close aria-label={t("Close reactions")} onClick={()=>setReactionDetails(null)}><X size={18}/></button></div>{Object.entries(messages.find(item=>item.id===reactionDetails)?.reactions||{}).filter(([,emoji])=>REACTION_EMOJIS.includes(emoji)).map(([uid,emoji])=><div className="chat-reaction-detail" key={uid}><span>{uid===currentUserId?t('You'):target.displayName}</span><span>{emoji}</span>{uid===currentUserId&&!isBlocked&&<button type="button" className="text-button" onClick={()=>{const msg=messages.find(item=>item.id===reactionDetails);if(msg)void reactTo(msg,emoji);setReactionDetails(null)}}>{t("Remove")}</button>}</div>)}</section></div>}
    {messageInfo&&(()=>{const msg=messages.find(item=>item.id===messageInfo);if(!msg||msg.deletedAt)return null;const state=messageReceipt(msg,peerDeliveredAt,peerReadAt,readReceiptsEnabled);return <div className="chat-action-overlay" onClick={e=>{if(e.target===e.currentTarget)setMessageInfo(null)}}><section ref={infoModal} tabIndex={-1} className="chat-action-sheet" role="dialog" aria-modal="true" aria-label={t("Message info")}><div className="groups-heading"><h3>{t("Message info")}</h3><button className="icon-button" lang={language} data-dialog-close aria-label={t("Close message info")} onClick={()=>setMessageInfo(null)}><X size={18}/></button></div><p>{msg.text||msg.attachment?.name}</p><p>{t('Sent: ')}{formatMessageTime(msg.createdAt,language)||t('Pending')}</p><p>{t('Delivered: ')}{t(state==='delivered'||state==='read'?'Confirmed':'Not confirmed yet')}</p><p>{t('Read: ')}{t(state==='read'?'Confirmed':'Not confirmed')}</p></section></div>})()}


    {gallery&&<ChatAttachmentGallery key={gallery.id} items={messagesConfirmed&&!isBlocked?galleryItems(locallyVisibleMessages):[]} selection={gallery} scope="direct" id={conversationId} onClose={()=>setGallery(null)} hasOlder={history.mayHaveOlder} onLoadOlder={loadOlder} loadingOlder={history.loadingOlder} canLoadOlder={history.canLoadOlder}/>}
    {mediaOpen&&<ChatMediaBrowser archive={firestoreDb?{db:firestoreDb,uid:currentUserId,scope:"direct",id:conversationId,peer:target.uid}:undefined} archiveAllowed={messagesConfirmed&&!messagesBusy&&!history.fatal&&!isBlocked} messages={locallyVisibleMessages} scope="direct" id={conversationId} memberName={uid=>uid===currentUserId?t('You'):target.displayName} onClose={()=>setMediaOpen(false)} onJump={id=>{setMediaOpen(false);jumpToMessage(id)}} historyPartial={history.mayHaveOlder} onLoadOlder={loadOlder} onCancelOlder={cancelOlder} loadingOlder={history.loadingOlder} canLoadOlder={history.canLoadOlder}/>}
    {starredOnly && <div className="conversation-message-notice">{t("Starred messages on this device ")}<button type="button" className="text-button" onClick={()=>setStarredOnly(false)}>{t("Show all")}</button></div>}
    {dateExportOpen&&messagesConfirmed&&!history.fatal&&!isBlocked&&<DateExportDialog key={currentUserId+":"+conversationId} onClose={()=>setDateExportOpen(false)} onExport={request=>exportRecentHistory(undefined,request)}/>}
    {archiveOpen&&messagesConfirmed&&!history.fatal&&!isBlocked&&<EncryptedArchiveDialog onClose={()=>setArchiveOpen(false)} onExport={exportRecentHistory}/>}
    {translateTarget&&canTranslate&&<LocalTranslationDialog key={currentUserId+':'+conversationId+':'+translateTarget.id} text={translateTarget.text} returnFocus={actionOpener.current} onClose={()=>setTranslateTarget(null)}/>}
    {forwardMessage&&<ForwardMessageDialog returnFocus={actionOpener.current} key={currentUserId+":"+forwardMessage.id} uid={currentUserId} text={forwardMessage.text} mixedSelection={{scope:"direct",id:conversationId,initialId:forwardMessage.id,choices:messagesConfirmed&&!isBlocked?mixedForwardChoices(filteredMessages,forwardMessage.id):[]}} textSelection={!forwardMessage.attachment?{scope:"direct",id:conversationId,initialId:forwardMessage.id,choices:messagesConfirmed&&!isBlocked?textForwardChoices(filteredMessages,forwardMessage.id):[]}:undefined} attachmentSelection={forwardMessage.attachment?{scope:"direct",id:conversationId,initialId:forwardMessage.id,choices:messagesConfirmed&&!isBlocked?fileForwardChoices("direct",conversationId,filteredMessages,forwardMessage.id):[]}:undefined} attachmentSource={forwardMessage.attachment?{scope:"direct",id:conversationId,messageId:forwardMessage.id,senderId:forwardMessage.senderId,text:forwardMessage.text,attachment:forwardMessage.attachment}:undefined} onClose={()=>setForwardMessage(null)} onSent={name=>{setForwardMessage(null);setMessageNotice('Forwarded to '+name+'.')}}/>}
    {actionMessage && <div className="chat-action-overlay" role="presentation" onClick={event=>{if(event.target===event.currentTarget)setActionMessage(null)}}><section ref={actionModal} tabIndex={-1} className="chat-action-sheet" role="dialog" aria-modal="true" aria-label={t("Message actions")}>
      {!actionMessage.deletedAt && !isBlocked && <div className={'chat-reaction-picker floating-reactions'+(allReactions?' expanded':'')} style={reactionAnchor}>{(allReactions?REACTION_EMOJIS:REACTION_EMOJIS.slice(0,6)).map(emoji=><button type="button" aria-pressed={actionMessage.reactions?.[currentUserId]===emoji} lang={language} aria-label={t('React ')+emoji} key={emoji} onClick={()=>void reactTo(actionMessage,emoji)}>{emoji}</button>)}<button type="button" lang={language} aria-label={t(allReactions?'Fewer reactions':'More reactions')} onClick={()=>setAllReactions(value=>!value)}>{allReactions?<X size={19}/>:<Plus size={19}/>}</button></div>}
      {actionMessage.senderId===currentUserId&&<button type="button" onClick={()=>{setMessageInfo(actionMessage.id);setActionMessage(null)}}><CheckCheck size={18}/>{t("Message info")}</button>}
      {!actionMessage.deletedAt && !isBlocked && !checkingRecovery && !recovery && !fileRecovery && !messageSending && !attachmentQueue[0]?.attachment && <button type="button" onClick={()=>{setReplyTo(actionMessage);setEditMessage(null);setActionMessage(null)}}><Reply size={18}/>{t("Reply")}</button>}
      {!actionMessage.deletedAt && <button type="button" onClick={()=>{if(!navigator.clipboard){setMessageNotice('Clipboard access is not available here.');setActionMessage(null);return}void navigator.clipboard.writeText(actionMessage.text).then(()=>setMessageNotice('Message copied.')).catch(()=>setMessageNotice('Could not copy the message.'));setActionMessage(null)}}><Copy size={18}/>{t("Copy")}</button>}
      {messagesConfirmed&&!history.fatal&&!isBlocked&&translationStillVisible(translationTarget(actionMessage),locallyVisibleMessages,true)&&<button type="button" onClick={()=>{setTranslateTarget(translationTarget(actionMessage));setActionMessage(null)}}><Languages size={18}/>{t("Translate message")}</button>}
      {!actionMessage.deletedAt&&!actionMessage.pending&&!isBlocked&&messagesConfirmed&&(!!actionMessage.attachment||isValidChatMessage(actionMessage.text))&&<button type="button" onClick={()=>{setForwardMessage(actionMessage);setActionMessage(null)}}><Forward size={18}/>{t("Forward")}</button>}
      {!isBlocked&&sharedPin.ready&&!actionMessage.pending&&(!actionMessage.deletedAt||sharedPin.pin?.messageId===actionMessage.id)&&<button type="button" disabled={pinBusy} onClick={()=>void changePin(sharedPin.pin?.messageId===actionMessage.id?null:actionMessage.id)}><Pin size={18}/>{t(sharedPin.pin?.messageId===actionMessage.id?'Unpin message':sharedPin.pin?'Replace pinned message':'Pin for both')}</button>}
      <button type="button" onClick={()=>{const id=actionMessage.id;setStarredIds(ids=>ids.includes(id)?ids.filter(value=>value!==id):[...ids,id]);setActionMessage(null)}}><Star size={18}/>{t(starredIds.includes(actionMessage.id)?'Unstar message':'Star message')}</button>
      {actionMessage.senderId===currentUserId && !actionMessage.deletedAt && !isBlocked && !checkingRecovery && !needsAttachment && !recovery && !fileRecovery && !messageSending && !attachmentQueue.length && Date.now()-timestampToMillis(actionMessage.createdAt)<15*60000 && <button type="button" onClick={()=>{setEditMessage(actionMessage);setMessageDraft(actionMessage.text);setReplyTo(null);setActionMessage(null)}}><Pencil size={18}/>{t("Edit message")}</button>}
      <button type="button" onClick={()=>{hiddenSync.hide(actionMessage.id,messagesConfirmed&&!actionMessage.pending);setActionMessage(null)}}><Trash2 size={18}/>{t("Delete for me")}</button>
      {actionMessage.senderId===currentUserId && !actionMessage.deletedAt && !isBlocked && Date.now()-timestampToMillis(actionMessage.createdAt)<2*86400000 && <button type="button" onClick={()=>{setMessageNotice('');setConfirmRetract(actionMessage);setActionMessage(null)}}><Trash2 size={18}/>{t("Delete for everyone")}</button>}
      <button type="button" onClick={()=>setActionMessage(null)}><X size={18}/>{t("Cancel")}</button>
    </section></div>}
    {confirmRetract&&<div className="chat-action-overlay"><section ref={retractModal} tabIndex={-1} className="chat-action-sheet" role="dialog" aria-modal="true" lang={language} aria-label={t("Confirm delete for everyone")} aria-busy={messageSending}><strong>{t("Delete this message for everyone?")}</strong>{messageNotice&&<p role="alert">{messageNotice}</p>}<div className="conversation-block-actions"><button type="button" data-dialog-cancel className="secondary-button" disabled={messageSending} onClick={()=>setConfirmRetract(null)}>{t("Cancel")}</button><button type="button" className="primary-button" disabled={messageSending} onClick={()=>void retract()}>{t(messageSending?"Saving…":"Delete message")}</button></div></section></div>}
    <AttachmentQueuePanel resumeContext={{uid:currentUserId,scope:'direct',targetUid:target.uid,conversationId:conversationId}} onResumeChoice={(entry,ticket)=>setAttachmentQueue(old=>old.map(item=>item.id===entry.id?{...item,resumeTicket:ticket}:{...item,resumeTicket:undefined}))} photo={photoPreparation} items={fileRecovery&&!messageSending?[]:attachmentQueue} busy={messageSending} progress={uploadProgress} stage={attachmentStage} onStop={()=>uploadAbortRef.current?.abort()} onRemove={(entry)=>{if(fileRecovery)return;if(attachmentQueue.length===1){if(messageDraft.trim()){if(!rememberCaption(messageDraft)){setMessageNotice('Could not save the attachment caption. Try again.');return}setNeedsAttachment(true)}else{clearDirectCaption(currentUserId,target.uid);captionIntent.current=false;suppressDraftSave.current=false}setReplyTo(null)}setAttachmentQueue(old=>old.filter(item=>item.id!==entry.id))}}/>
    {(replyTo || editMessage) && <div className="chat-composer-context"><span>{editMessage?t('Editing message'):t('Replying to ')+(replyTo?.senderId===currentUserId?t('yourself'):target.displayName)}<small>{replyTo&&messages.some(m=>m.id===replyTo.id&&m.deletedAt)?'Original message is no longer available.':(editMessage||replyTo)?.text}</small></span><button type="button" lang={language} aria-label={t("Cancel reply or edit")} disabled={messageSending||!!recovery||!!fileRecovery||!!attachmentQueue[0]?.attachment} onClick={()=>{if(editMessage){try{setMessageDraft(localStorage.getItem(draftKey)||'')}catch{setMessageDraft('')}};setReplyTo(null);setEditMessage(null)}}><X size={18}/></button></div>}
    {hiddenSync.notice&&<p className="conversation-message-notice" role="status">{hiddenSync.notice}</p>}{hiddenSync.pending.length>0&&<button type="button" className="text-button" disabled={hiddenSync.busy} onClick={()=>void hiddenSync.retry()}>{t(hiddenSync.busy?'Syncing hidden messages…':'Retry hidden-message sync')}</button>}
    {fileRecovery&&!messageSending&&<section className="conversation-block-confirm" aria-label="Interrupted private file send">
      <strong>Check an interrupted file send</strong>
      <p className="accent-help">Check the original message on the server. No file will be uploaded or sent again. After reopening, the original file and other selected files must be selected again.</p>
      <p>{fileRecovery.attachment.name}</p>{fileRecovery.text&&<p>{fileRecovery.text}</p>}
      {fileRecoveryNotice&&<p role="status">{fileRecoveryNotice}</p>}
      <div className="conversation-block-actions"><button type="button" className="secondary-button" disabled={fileChecking} onClick={()=>finishFileRecovery(fileRecovery,'Recovery dismissed. Any already-sent message is unchanged.')}>Dismiss file recovery</button><button type="button" className="primary-button" disabled={fileChecking||!recoveryAccessReady} onClick={()=>void verifyFileRecovery()}>{fileChecking?'Checking…':'Check file message'}</button></div>
    </section>}
    {needsAttachment&&!fileRecovery&&recoveryAccessReady&&<section className="conversation-block-confirm" aria-label={t("Recovered attachment caption")}><strong>{t("Unsent attachment caption")}</strong><p className="accent-help">{t("The original file is not retained. Choose it again or explicitly keep the caption as an unsent text message.")}</p><button type="button" className="secondary-button" disabled={messageSending} onClick={keepCaptionAsText}>{t("Keep as text message")}</button></section>}
    {checkingRecovery&&!fileRecovery&&<div className="accent-help group-draft-status" role="status">{t("Checking chat access before restoring your interrupted message…")}</div>}
    {recoveryStatus&&<div className="accent-help group-draft-status" role="status">{recoveryStatus}{recovery?.replyToId&&!replyTo&&<span> The original reply reference is preserved.</span>}{recovery&&<button type="button" className="text-button" disabled={messageSending} onClick={()=>{if(!clearDirectRecovery(currentUserId,target.uid,recovery.messageId)||!removeLegacyDraft()){setMessageNotice('Could not discard recovery. Please retry.');return}textSend.current=null;suppressDraftSave.current=false;setRecovery(null);setReplyTo(null);setMessageDraft('');setRecoveryStatus('Recovery discarded. A message already sent is not deleted.');setMessageNotice('')}}>{t("Discard recovery")}</button>}</div>}
    {messageNotice && <p className="conversation-message-notice" role="status">{messageNotice}</p>}
    {voiceRecorderOpen&&!isBlocked&&<VoiceRecorder autoStart onReady={recording=>{setVoiceRecorderOpen(false);setMessageNotice('');void handleSendMessage(undefined,recording)}} onCancel={()=>setVoiceRecorderOpen(false)}/>}
    {isBlocked
      ? <div className="conversation-blocked-state"><ShieldBan size={19}/><p>{t("You blocked this account. Unblock them to send messages again.")}</p></div>
      : !voiceRecorderOpen&&<form className="conversation-entry-composer live-conversation-composer" onSubmit={event=>void handleSendMessage(event)}>
          <input ref={attachmentInputRef} type="file" hidden multiple accept={ATTACHMENT_EXTENSIONS.map(ext=>"."+ext).join(",")} lang={language} aria-label={t("Choose private attachment")} onChange={event=>{const chosen=Array.from(event.target.files||[]);event.currentTarget.value='';if(!chosen.length||isBlocked||editMessage||checkingRecovery||recovery||fileRecovery||sendInFlight.current||photoPreparation.isPreparing())return;try{const selected=prepareAttachmentSelection(chosen);if(attachmentQueue.length+selected.length>MAX_QUEUED_ATTACHMENTS)throw Error('Choose up to 5 files at a time. Remove a file first.');if(needsAttachment&&!recoveryAccessReady)return;if(!rememberCaption(messageDraft))throw Error('Could not save the attachment caption. Keep this chat open and try again.');setNeedsAttachment(false);setRecoveryStatus('');setAttachmentQueue(old=>[...old,...selected]);setMessageNotice('')}catch(error){setMessageNotice(error instanceof Error?error.message:'Could not select files.')}}}/>
          <button type="button" className="chat-attach-button" lang={language} aria-label={t("Attach a file")} disabled={checkingRecovery||needsAttachment&&!recoveryAccessReady||!!recovery||!!fileRecovery||messageSending||!!editMessage||voiceRecorderOpen||attachmentQueue.length>=MAX_QUEUED_ATTACHMENTS||!!photoPreparation.busyId} onClick={()=>attachmentInputRef.current?.click()}><Paperclip size={21}/></button>
          <textarea
            lang={language} aria-label={t("Message")}
            placeholder={t("Write a message…")}
            rows={1}
            maxLength={4000}
            value={messageDraft}
            onChange={event=>{const value=event.target.value;if(captionIntent.current||attachmentQueue.length||needsAttachment){if(!rememberCaption(value)){setMessageNotice('Could not save the attachment caption. Try again.');return}if(!value.trim()&&!attachmentQueue.length){captionIntent.current=false;suppressDraftSave.current=false;setNeedsAttachment(false)}}else suppressDraftSave.current=false;setRecoveryStatus('');setMessageDraft(value);signalTyping(value)}}
            disabled={checkingRecovery||needsAttachment&&!recoveryAccessReady||!!recovery||!!fileRecovery||messageSending||!!attachmentQueue[0]?.attachment}
          />
          {!messageDraft.trim()&&!attachmentQueue.length&&!editMessage?<button type="button" lang={language} aria-label={t("Record voice message")} disabled={checkingRecovery||!!recovery||!!fileRecovery||messageSending||voiceRecorderOpen} onClick={()=>setVoiceRecorderOpen(true)}><Mic size={21}/></button>:<button type="submit" lang={language} aria-label={t(recovery?'Check or retry message':'Send message')} disabled={checkingRecovery||needsAttachment||!!fileRecovery||!!recovery&&!recoveryAccessReady||messageSending||!!photoPreparation.busyId||voiceRecorderOpen || (!isValidChatMessage(messageDraft)&&!attachmentQueue.length)}><ArrowUpRight size={19}/></button>}
        </form>}
  </section>
}
