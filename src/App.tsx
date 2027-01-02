import GroupInvitePrivacy from './components/GroupInvitePrivacy'
import AccountClosureReadiness from './components/AccountClosureReadiness'
import {classifyClosureGroups,isConfirmedClosureSnapshot} from './lib/accountClosureReadiness'
import {activeMomentsQuery,isActiveMomentExpiry} from './lib/activeMoments'
import {canEditMomentCaption,editMomentCaption,momentCaptionDeadline,MOMENT_CAPTION_LIMIT} from './lib/momentCaption'
import {canPhysicallyDeleteEmptyGroup,commitGroupDeparture} from './lib/groupDepartureHistory'
import ScheduledCallPlans from './components/ScheduledCallPlans'
import {readCallPlans,type ScheduledCall} from './lib/callPlans'
import {clearAccountGroupAttachmentRecoveries} from './lib/groupAttachmentRecovery'
import {clearAccountTabUploadResumes} from './lib/tabUploadResume'
import {clearAccountDirectAttachmentRecovery} from './lib/directAttachmentRecovery'
import {useSignInActivity} from './lib/signInActivity'
import SignInActivity,{SignInAlert} from './components/SignInActivity'
import {emptyProfileDetails,profileVisibility,readProfileDetails,readRestrictedProfile,saveProfileDetails,sameProfileDetails,type ProfileDetails,type ProfileVisibility} from './lib/profileDetails'
import {clearAccountDirectDrafts,clearAccountDirectCaptions} from './lib/directDraftRecovery'
import {clearSavedNoteRecovery} from './lib/savedNoteRecovery'
import {clearAccountGroupDrafts} from './lib/groupDraftRecovery'
import {InterfaceLanguageContext,readInterfaceLanguage,writeInterfaceLanguage,normalizeInterfaceLanguage,useInterfaceLanguage,type InterfaceLanguage,INTERFACE_LANGUAGE_KEY} from './lib/interfaceLanguage'
import InterfaceLanguageSettings from './components/InterfaceLanguageSettings'
import {initializeChaterAuth} from './lib/authStartup'
import ChaterHelp,{OfflineNotice} from './components/ChaterHelp'
import {useOnlineStatus} from './lib/networkStatus'
import CallFavorites from './components/CallFavorites'
import MomentAudienceSettings from './components/MomentAudienceSettings'
import {uploadChaterMedia,isStoredWallpaper,resolveChaterMedia,privateMomentParts,deleteChaterMedia} from './lib/media'
import {usePrivateMoment} from './lib/usePrivateMoment'
import {createMomentPublish,validateMomentFile,type MomentStage} from './lib/momentPublish'
import {canEditMomentPhoto,editMomentPhoto,ORIGINAL_MOMENT_PHOTO,CENTER_MOMENT_FRAMING,isOriginalMomentPhoto,isMomentPhotoFit,sameMomentFraming,NEUTRAL_MOMENT_TONE,MOMENT_TONE_CONTROLS,sameMomentTone,type MomentPhotoTone,type MomentPhotoEdit,type MomentPhotoFraming} from './lib/photoCompression'
import MomentLayoutEditor from './components/MomentLayoutEditor'
import MomentVideoEditor from './components/MomentVideoEditor'
import MomentPhotoAudioEditor from './components/MomentPhotoAudioEditor'
import {EMPTY_MOMENT_PHOTO_TEXT,PHOTO_TEXT_MAX,sameMomentPhotoText,type MomentPhotoText} from './lib/momentPhotoText'
import {MOMENT_TEXT_COLORS,momentTextForeground,renderMomentText,type MomentTextAlign,type MomentTextFont} from './lib/momentText'
import ChaterCallHistory from './components/ChaterCallHistory'
import {deleteChatLists,useChatLists} from './lib/chatLists'
import {deleteHiddenCallPreferences} from './lib/hiddenCallHistory'
import {useForegroundAvailability} from './lib/availability'
import {prepareWallpaper,clearAccountPendingWallpapers,fileFromWallpaperData,readPendingWallpaper,storePendingWallpaper,type PendingWallpaper} from './lib/wallpaperUpload'
import CallNotificationSettings from './components/CallNotificationSettings'
import {reconcileCallPush,deactivateCallPush,notifyIncomingCall,notifyMissedCall,syncMessagePushPreferences,notifyMessageForAccount} from './lib/callPush'
import MessageNotificationSettings from './components/MessageNotificationSettings'
import {useMessageQuiet} from './lib/messageQuiet'
import {clearBackgroundStyle} from './lib/backgroundMessageStyle'
import {useForegroundMessageMode,clearForegroundMessageMode} from './lib/foregroundMessageAlerts'
import MessageAlertToast from './components/MessageAlertToast'
import ChaterCalls from './components/ChaterCalls'
import ChaterCallPicker from './components/ChaterCallPicker'
import {CallInvitations,ReceivedCallInvitation} from './components/CallInvitations'
import {callLinkFromHash} from './lib/callInvitations'
import type { CallKind, CallRequest } from './lib/calls'
import AccountSwitcher from './components/AccountSwitcher'
import { accountSlotStore } from './lib/accountSlots'
import { MediaDataSaverContext, readDataSaver, writeDataSaver } from './lib/mediaDataPreference'
import { lazy, useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type MouseEvent as ReactMouseEvent } from 'react'
import { createUserWithEmailAndPassword, deleteUser, EmailAuthProvider, onAuthStateChanged, reauthenticateWithCredential, reload, sendEmailVerification, updatePassword, sendPasswordResetEmail, signInWithEmailAndPassword, signOut, updateProfile, type User } from 'firebase/auth'
import { firebaseApp, firestoreDb } from './lib/firebase'
import { collection, deleteDoc, doc, getDoc, getDocFromServer, getDocs, getDocsFromServer, onSnapshot, orderBy, query as firestoreQuery, runTransaction, serverTimestamp, setDoc, updateDoc, where } from 'firebase/firestore'
import MomentReport from './components/MomentReport'
import { ListPlus, Flag, MessageCircle, CirclePlay, Users, Phone, PhoneCall, CalendarDays, Heart, Camera, UserRound, Search, Plus, MoreHorizontal, ChevronRight, Pencil, Settings, ShieldCheck, ShieldBan, HelpCircle, Bell, X, Type, Music2, LayoutGrid, Mic, ImagePlus, Video, Check, WifiOff, ArrowLeft, QrCode, RotateCcw, RotateCw, Pause, Play, type LucideIcon } from 'lucide-react'
import {clearInboxProfileCache} from './lib/inboxProfiles'
import ConversationList from './components/ConversationList'
import DeferredSection from './components/DeferredSection'
import {useGroupNotifications} from './lib/groupNotifications'
import {useGroupReadStates} from './lib/groupReadState'
import {useDirectNotifications} from './lib/directNotifications'
import {useMissedCallAlerts} from './lib/missedCallAlerts'
import {useMomentNotifications} from './lib/momentNotifications'
import {useGroupEventReminders} from './lib/groupEventReminders'
import {clearGroupReminders} from './lib/groupReminderStore'
import MomentNotificationSettings from './components/MomentNotificationSettings'
import MomentAlertToast from './components/MomentAlertToast'
import MissedCallToast from './components/MissedCallToast'
import {GroupJoinLink} from './components/GroupInviteLinks'
import {inviteCodeFromHash,inviteCodeFromScannedUrl} from './lib/groupInviteLinks'
import LocalQRCode from './components/LocalQRCode'
import {createLocalFrameScanner} from './lib/qrScanner'
import {galleryQRValue,scanQRImage} from './lib/qrImage'
import {canScanMorePeople,peopleSearchTerm,scanMorePeople,searchPeople,type DirectorySearch} from './lib/peopleDirectory'
import { createConversationId, isValidChatMessage, normalizeChatMessage, timestampToMillis, type ChatUser } from './lib/chat'

// Load heavy conversations only after the user selects them. Keep authentication,
 // conversation list and incoming call handling on the initial dependency path.
const ConversationScreen=lazy(()=>import('./components/ConversationScreen'))
const GroupsScreen=lazy(()=>import('./components/GroupsScreen'))
const SavedMessagesScreen=lazy(()=>import('./components/SavedMessagesScreen'))
const MomentVoiceRecorder=lazy(()=>import('./components/VoiceRecorder'))

type Tab = 'Chats' | 'Moments' | 'Groups' | 'Calls' | 'You'
type Filter = 'All' | 'Unread' | 'Favorites' | 'Groups' | 'Archived' | 'Drafts'
type MomentEntry = { id: string; uid: string; displayName: string; mediaUrl: string; mediaType: 'image' | 'video' | 'audio'; caption: string; createdAt: number; expiresAt: number }
type MomentGroup = { uid: string; displayName: string; photoURL: string; previewURL: string; moments: MomentEntry[] }
type UsernameSearchResult = { uid: string; username: string; displayName: string; photoURL: string }
type QRCodeDetection = { rawValue: string }
type QRCodeDetectorLike = { detect(source: HTMLVideoElement): Promise<QRCodeDetection[]> }
type QRCodeDetectorConstructor = new (options: { formats: string[] }) => QRCodeDetectorLike
type ContactPickerRecord = { name?: string[] }
type ContactPickerManager = { select(properties: string[], options?: { multiple?: boolean }): Promise<ContactPickerRecord[]> }
type ContactNameMatch = { contactName: string; matches: UsernameSearchResult[] }

export function normalizeContactDisplayName(value: string): string {
  return value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase()
}

export function matchChaterContactsByName(contactNames: string[], profiles: UsernameSearchResult[], currentUid: string): ContactNameMatch[] {
  const uniqueNames = new Map<string, string>()
  for (const rawName of contactNames) {
    const contactName = rawName.trim().replace(/\s+/g, ' ')
    const normalizedName = normalizeContactDisplayName(contactName)
    if (normalizedName && !uniqueNames.has(normalizedName)) uniqueNames.set(normalizedName, contactName)
  }
  return [...uniqueNames.entries()].map(([normalizedName, contactName]) => ({
    contactName,
    matches: profiles.filter(profile =>
      profile.uid !== currentUid &&
      /^[a-z0-9_]{3,20}$/.test(profile.username) &&
      normalizeContactDisplayName(profile.displayName) === normalizedName
    )
  }))
}

export function extractChaterUsernameFromQR(rawValue: string): string {
  const raw = rawValue.trim()
  if (!raw) return ''
  let candidate = raw
  try {
    const parsed = new URL(raw)
    const queryUsername = parsed.searchParams.get('chater_user')
    if (queryUsername) candidate = queryUsername
    else if (parsed.protocol === 'chater:' && parsed.hostname === 'user') {
      candidate = parsed.pathname.replace(/^\/+/, '')
    } else {
      const pathMatch = parsed.pathname.match(/^\/(?:u|user)\/@?([a-z0-9_]{3,20})\/?$/i)
      if (pathMatch) candidate = pathMatch[1]
      else return ''
    }
  } catch {
    candidate = raw.replace(/^@/, '')
  }
  candidate = candidate.trim().replace(/^@/, '').toLowerCase()
  return /^[a-z0-9_]{3,20}$/.test(candidate) ? candidate : ''
}

function createChaterProfileLink(username: string): string {
  const base = new URL(import.meta.env.BASE_URL, window.location.origin)
  base.searchParams.set('chater_user', username)
  return base.toString()
}

type PublicUserProfile = UsernameSearchResult & { about: string; location: string; occupation: string }
async function syncLegacyUsername(uid: string, rawUsername: string, rawDisplayName = ''): Promise<void> {
  const db = firestoreDb
  if (!db) return
  const normalized = rawUsername.trim().replace(/^@/, '').toLowerCase()
  if (!/^[a-z0-9_]{3,20}$/.test(normalized)) return
  await runTransaction(db, async transaction => {
    const usernameRef = doc(db, 'usernames', normalized)
    const profileRef = doc(db, 'users', uid)
    const usernameSnapshot = await transaction.get(usernameRef)
    // Never claim a username that is already reserved by another account.
    if (usernameSnapshot.exists() && usernameSnapshot.data()?.uid !== uid) return
    if (!usernameSnapshot.exists()) {
      transaction.set(usernameRef, { uid, username: normalized, createdAt: serverTimestamp() })
    }
    transaction.set(profileRef, { uid, username: normalized, usernameLower: normalized, ...(rawDisplayName.trim() ? { displayName: rawDisplayName.trim(), displayNameLower: normalizeContactDisplayName(rawDisplayName) } : {}), updatedAt: serverTimestamp() }, { merge: true })
  })
}
const tabs: { label: Tab; icon: typeof MessageCircle }[] = [
  { label: 'Chats', icon: MessageCircle }, { label: 'Moments', icon: CirclePlay },
  { label: 'Groups', icon: Users }, { label: 'Calls', icon: Phone }, { label: 'You', icon: UserRound }
]
const filters: Filter[] = ['All', 'Unread', 'Favorites', 'Groups', 'Archived', 'Drafts']
const accentPresets = [
  { name: 'Cyan', value: '#00fdff8b' },
  { name: 'Ocean blue', value: '#3b82f6' },
  { name: 'Violet', value: '#a78bfa' },
  { name: 'Pink', value: '#f472b6' },
  { name: 'Rose', value: '#fb7185' },
  { name: 'Red', value: '#ef4444' },
  { name: 'Amber', value: '#f59e0b' },
  { name: 'Gold', value: '#eab308' },
  { name: 'Green', value: '#22c55e' },
  { name: 'Lime', value: '#a3e635' }
]
const ACCENT_STORAGE_KEY = 'chater:preferences:accent'
const DEFAULT_ACCENT = '#00fdff8b'
const isValidHexAccent = (value: string): boolean => /^#[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?$/.test(value)
function readSavedAccent(userId?: string | null): string {
  try {
    const storageKey = userId ? `${ACCENT_STORAGE_KEY}:${userId}` : ACCENT_STORAGE_KEY
    const migrationKey = `${storageKey}:migration-v1`
    const saved = window.localStorage.getItem(storageKey)
    const normalized = saved && isValidHexAccent(saved) ? saved.toLowerCase() : ''
    const migrationDone = window.localStorage.getItem(migrationKey) === 'done'
    if (!migrationDone) {
      window.localStorage.setItem(migrationKey, 'done')
      // Only migrate the legacy Gold value once. A user who chooses Gold afterwards
      // keeps that choice across launches.
      if (normalized === '#eab308') return DEFAULT_ACCENT
    }
    return normalized || DEFAULT_ACCENT
  } catch {
    return DEFAULT_ACCENT
  }
}
const BUBBLE_STORAGE_KEY = 'chater:preferences:bubble-style'
type BubbleStyle = 'rounded' | 'soft' | 'square'
const bubbleStyles: { id: BubbleStyle; name: string }[] = [
  { id: 'rounded', name: 'Rounded' }, { id: 'soft', name: 'Soft' }, { id: 'square', name: 'Square' }
]
function readSavedBubbleStyle(userId?: string | null): BubbleStyle {
  try {
    const key = userId ? `${BUBBLE_STORAGE_KEY}:${userId}` : BUBBLE_STORAGE_KEY
    const saved = window.localStorage.getItem(key)
    return bubbleStyles.some(item => item.id === saved) ? saved as BubbleStyle : 'rounded'
  } catch { return 'rounded' }
}
const WALLPAPER_STORAGE_KEY = 'chater:preferences:wallpaper'
type Wallpaper = 'default' | 'midnight' | 'ocean' | 'aurora' | 'sand' | 'rose'
const wallpapers: { id: Wallpaper; name: string }[] = [
  { id: 'default', name: 'Default' }, { id: 'midnight', name: 'Midnight' },
  { id: 'ocean', name: 'Ocean' }, { id: 'aurora', name: 'Aurora' },
  { id: 'sand', name: 'Sand' }, { id: 'rose', name: 'Rose' }
]
function readSavedWallpaper(userId?: string | null): Wallpaper {
  try {
    const key = userId ? `${WALLPAPER_STORAGE_KEY}:${userId}` : WALLPAPER_STORAGE_KEY
    const saved = window.localStorage.getItem(key)
    return wallpapers.some(item => item.id === saved) ? saved as Wallpaper : 'default'
  } catch { return 'default' }
}
const WALLPAPER_IMAGE_STORAGE_KEY = 'chater:preferences:wallpaper-image'
function readSavedWallpaperImage(userId?: string | null): string {
  try {
    const key = userId ? `${WALLPAPER_IMAGE_STORAGE_KEY}:${userId}` : WALLPAPER_IMAGE_STORAGE_KEY
    const saved = window.localStorage.getItem(key) || ''
    return isStoredWallpaper(saved) ? resolveChaterMedia(saved) : ''
  } catch { return '' }
}
const THEME_STORAGE_KEY = 'chater:preferences:theme'
type ThemePreference = 'dark' | 'light' | 'system'
function readSavedTheme(userId?: string | null): ThemePreference {
  try {
    const key = userId ? `${THEME_STORAGE_KEY}:${userId}` : THEME_STORAGE_KEY
    const saved = window.localStorage.getItem(key)
    return saved === 'light' || saved === 'system' || saved === 'dark' ? saved : 'dark'
  } catch { return 'dark' }
}
function BrandLogo({ className }: { className: string }) {
  return <img className={className} src={`${import.meta.env.BASE_URL}icons/chater.svg`} alt="Chater logo" />
}

function SplashScreen() {
  return <div className="splash-screen" aria-label="Chater from GOZIE"><div className="splash-brand"><BrandLogo className="brand-logo" /><span>Chater</span></div><p className="splash-footer">from <strong>GOZIE</strong></p></div>
}
function EmptyIllustration({ icon: Icon }: { icon: LucideIcon }) {
  return <div className="empty-art"><div className="empty-orbit orbit-one"/><div className="empty-orbit orbit-two"/><div className="empty-icon"><Icon size={34} strokeWidth={1.5}/></div><span className="sparkle sparkle-a">✦</span><span className="sparkle sparkle-b">✧</span></div>
}

const firebaseAuth = firebaseApp ? initializeChaterAuth(firebaseApp) : null
const CHATER_ACCOUNT_DELETION_URL = 'https://chater-account-deletion.henrymeraldcompany.workers.dev'
function ProfileAvatar({ photoURL, displayName, className = '' }: { photoURL?: string | null; displayName?: string | null; className?: string }) {
  const initial = displayName?.trim().charAt(0).toUpperCase()
  return <span className={`profile-avatar ${className}`} aria-label={displayName ? `${displayName} profile picture` : 'Default profile picture'}>
    {photoURL ? <img src={resolveChaterMedia(photoURL)} alt="" /> : initial || <UserRound size={20} />}
  </span>
}

export default function App(){
  const [language,setLanguage]=useState(readInterfaceLanguage)
  const [saveFailed,setSaveFailed]=useState(false)
  useEffect(()=>{
    const sync=(event:StorageEvent)=>{if(event.key===INTERFACE_LANGUAGE_KEY||event.key===null){setLanguage(normalizeInterfaceLanguage(event.newValue));setSaveFailed(false)}}
    window.addEventListener('storage',sync)
    return ()=>window.removeEventListener('storage',sync)
  },[])
  const changeLanguage=(value:InterfaceLanguage)=>{setLanguage(value);setSaveFailed(!writeInterfaceLanguage(value))}
  return <InterfaceLanguageContext.Provider value={language}><ChaterApp changeLanguage={changeLanguage} languageSaveFailed={saveFailed}/></InterfaceLanguageContext.Provider>
}
function ChaterApp({changeLanguage,languageSaveFailed}:{changeLanguage:(value:InterfaceLanguage)=>void;languageSaveFailed:boolean}) {
  const {language,t,systemNotice}=useInterfaceLanguage()
  const [minimumSplashDone,setMinimumSplashDone]=useState(false)
  const [authReady,setAuthReady]=useState(!firebaseAuth)
  const [startupDelay,setStartupDelay]=useState(false)
  const [startupFailed,setStartupFailed]=useState(false)
  const [startupAttempt,setStartupAttempt]=useState(0)
  const automaticStartupRetries=useRef(0)
  const networkOnline=useOnlineStatus()
  const priorNetworkOnline=useRef(networkOnline)
  const showSplash=!minimumSplashDone||(!authReady&&networkOnline&&!startupDelay&&!startupFailed)
  useEffect(()=>{
    const reconnected=!priorNetworkOnline.current&&networkOnline
    priorNetworkOnline.current=networkOnline
    // Re-arm the observer only after a real offline → online transition,
    // and only while initialization is pending. Do not sign out or use a
    // cached profile as evidence of authentication.
    if(reconnected&&!authReady){
      automaticStartupRetries.current=0
      setStartupFailed(false);setStartupDelay(true);setStartupAttempt(n=>n+1)
    }
  },[authReady,networkOnline])
  // Retry transient SDK/verification errors with bounded backoff only while
  // the app is online and visible. An initializing SDK is already waiting
  // for its own network response: do not churn its observer or fabricate a
  // session. Manual retry and actual reconnect remain available.
  useEffect(()=>{
    if(authReady){automaticStartupRetries.current=0;return}
    if(!startupFailed||!networkOnline||automaticStartupRetries.current>=2)return
    let timer:number|undefined
    const clear=()=>{if(timer!==undefined)window.clearTimeout(timer);timer=undefined}
    const arm=()=>{
      clear()
      if(document.visibilityState==='hidden')return
      timer=window.setTimeout(()=>{
        automaticStartupRetries.current++
        setStartupFailed(false);setStartupDelay(true);setStartupAttempt(n=>n+1)
      },automaticStartupRetries.current===0?3000:9000)
    }
    arm()
    document.addEventListener('visibilitychange',arm)
    return()=>{clear();document.removeEventListener('visibilitychange',arm)}
  },[authReady,startupFailed,networkOnline,startupAttempt])
  const authEpoch=useRef(0)
  const profileEditVersion=useRef(0)
  const [savedMessagesOpen,setSavedMessagesOpen]=useState(false)
  const [activeTab, setActiveTab] = useState<Tab>('Chats')
  const [callLinkCode,setCallLinkCode]=useState(()=>callLinkFromHash(window.location.hash))
  useEffect(()=>{const read=()=>setCallLinkCode(callLinkFromHash(window.location.hash));window.addEventListener('hashchange',read);return()=>window.removeEventListener('hashchange',read)},[])
  const dismissCallLink=()=>{const url=new URL(window.location.href);if(callLinkFromHash(url.hash)){url.hash='';window.history.replaceState(window.history.state,'',url.href)}setCallLinkCode('')}
  const [inviteLinkCode,setInviteLinkCode]=useState(()=>inviteCodeFromHash(window.location.hash))
  useEffect(()=>{const read=()=>setInviteLinkCode(inviteCodeFromHash(window.location.hash));window.addEventListener('hashchange',read);return()=>window.removeEventListener('hashchange',read)},[])
  const dismissInviteLink=()=>{const url=new URL(window.location.href);if(inviteCodeFromHash(url.hash)){url.hash='';window.history.replaceState(window.history.state,'',url.href)}setInviteLinkCode('')}
  const [slideDirection, setSlideDirection] = useState<'forward' | 'backward'>('forward')
  const [filter, setFilter] = useState<Filter>('All')
  const [customList,setCustomList]=useState<{uid:string;id:string}|null>(null)
  const [query, setQuery] = useState('')
  const [dialog, setDialog] = useState<'new-chat' | 'search' | 'settings' | 'register' | 'login' | 'recover' | 'moment' | 'call' | 'schedule' | 'notifications' | 'moment-audience' | 'help' | null>(null)
  const [moments, setMoments] = useState<MomentEntry[]>([])
  const [mutedMoments,setMutedMoments]=useState<string[]>([])
  const [momentMuteReady,setMomentMuteReady]=useState('')
  const [showMutedMoments,setShowMutedMoments]=useState(false)
  const [seenMomentIds,setSeenMomentIds]=useState<string[]>([])

  const [momentViewerIndex, setMomentViewerIndex] = useState<number | null>(null)
  const [momentViewerUid,setMomentViewerUid]=useState('')
  const [momentBusy, setMomentBusy] = useState(false)
  const [momentNotice, setMomentNotice] = useState('')
  const [momentStage,setMomentStage]=useState<MomentStage|null>(null)
  const momentSession=useRef<ReturnType<typeof createMomentPublish>|null>(null)
  const momentOperation=useRef<AbortController|null>(null)
  const [callPlanState, setCallPlanState] = useState<{uid:string|null;rows:ScheduledCall[]}>({uid:null,rows:[]})
  const touchStartRef = useRef<{ x: number; y: number; target: HTMLElement } | null>(null)
  const [accountPanel, setAccountPanel] = useState<'closed' | 'choices' | 'signout' | 'delete'>('closed')
  const [accountPassword, setAccountPassword] = useState('')
  const [accountBusy, setAccountBusy] = useState(false)
  const [closureUser,setClosureUser]=useState<User|null>(null)
  const [closureNotice,setClosureNotice]=useState('')
  const [accountSwitching,setAccountSwitching]=useState(false)
  const accountSwitchingRef=useRef(false)
  const handleAccountSwitch=async(operation:()=>Promise<void>)=>{
    accountSwitchingRef.current=true;authEpoch.current++;setAccountSwitching(true)
    try{const previous=observedUser.current;void deactivateCallPush(previous).catch(()=>undefined);await operation();window.location.reload()}
    catch(error){accountSwitchingRef.current=false;setAccountSwitching(false);if(observedUser.current)void reconcileCallPush(observedUser.current);throw error}
  }
  const [accountNotice, setAccountNotice] = useState('')
  const [securityPanel, setSecurityPanel] = useState(false)
  const [securityCurrentPassword, setSecurityCurrentPassword] = useState('')
  const [securityNewPassword, setSecurityNewPassword] = useState('')
  const [securityConfirmPassword, setSecurityConfirmPassword] = useState('')
  const [securityBusy, setSecurityBusy] = useState(false)
  const [securityNotice, setSecurityNotice] = useState('')
  const [securityNoticeType, setSecurityNoticeType] = useState<'success' | 'error'>('success')
  const [securityVerificationBusy, setSecurityVerificationBusy] = useState(false)
  const [username, setUsername] = useState('')
  const [searchNotice, setSearchNotice] = useState('')
  const [usernameSearchBusy, setUsernameSearchBusy] = useState(false)
  const [directoryResult,setDirectorySearch]=useState<DirectorySearch|null>(null)
  const directoryTimer=useRef<number>(0)
  const directoryInFlight=useRef<string>('')
  const [showAllPeopleResults, setShowAllPeopleResults] = useState(false)
  const [publicProfile, setPublicProfile] = useState<PublicUserProfile | null>(null)
  const [publicProfileFromChat, setPublicProfileFromChat] = useState(false)
  const [publicProfileBusy, setPublicProfileBusy] = useState(false)
  const [publicProfileNotice, setPublicProfileNotice] = useState('')
  const [callRequest,setCallRequest]=useState<CallRequest|null>(null)
  const [conversationTarget, setConversationTarget] = useState<UsernameSearchResult | null>(null)
  const [qrScannerOpen, setQrScannerOpen] = useState(false)
  const [qrScannerStatus, setQrScannerStatus] = useState('')
  const [qrCameraEnabled, setQrCameraEnabled] = useState(false)
  const [qrInviteOnly, setQrInviteOnly] = useState(false)
  const qrSession = useRef(0)
  const qrImageJob=useRef<AbortController|null>(null)
  const qrImageInput=useRef<HTMLInputElement|null>(null)
  const [qrImageBusy,setQrImageBusy]=useState(false)
  const stopQRImage=useCallback(()=>{qrImageJob.current?.abort();qrImageJob.current=null;setQrImageBusy(false)},[])
  useEffect(()=>()=>qrImageJob.current?.abort(),[])
  const closeQRScanner = useCallback(() => {
    qrSession.current++;stopQRImage()
    setQrCameraEnabled(false);setQrScannerOpen(false);setQrManualUsername('');setQrScannerStatus('')
  },[stopQRImage])
  const openQRScanner = (inviteOnly:boolean) => {
    qrSession.current++;stopQRImage()
    setQrInviteOnly(inviteOnly);setQrCameraEnabled(false);setQrManualUsername('');setQrScannerStatus('');setQrScannerOpen(true)
  }
  const [qrManualUsername, setQrManualUsername] = useState('')
  const [qrDisplayOpen, setQrDisplayOpen] = useState(false)
  const [qrCopied, setQrCopied] = useState(false)
  const qrVideoRef = useRef<HTMLVideoElement | null>(null)
  const usernameSearchRequest = useRef(0)
  const [contactSyncExpanded, setContactSyncExpanded] = useState(false)
  const [contactSyncBusy, setContactSyncBusy] = useState(false)
  const [contactSyncNotice, setContactSyncNotice] = useState('')
  const [contactMatches, setContactMatches] = useState<ContactNameMatch[]>([])
  const [savedContacts, setSavedContacts] = useState<UsernameSearchResult[]>([])
  const [savedContactsBusy, setSavedContactsBusy] = useState(false)
  const [contactActionBusy, setContactActionBusy] = useState(false)
  const [contactActionNotice, setContactActionNotice] = useState('')
  const [blockedUserIds, setBlockedUserIds] = useState<string[]>([])
  const [profileBlockConfirmation, setProfileBlockConfirmation] = useState(false)
  const [profileBlockBusy, setProfileBlockBusy] = useState(false)
  const [profileBlockNotice, setProfileBlockNotice] = useState('')
  const [registrationName, setRegistrationName] = useState('')
  const [registrationEmail, setRegistrationEmail] = useState('')
  const [registrationUsername, setRegistrationUsername] = useState('')
  const [registrationPassword, setRegistrationPassword] = useState('')
  const [registrationConfirm, setRegistrationConfirm] = useState('')
  const [registrationNotice, setRegistrationNotice] = useState('')
  const [registrationBusy, setRegistrationBusy] = useState(false)
  const [loginEmail, setLoginEmail] = useState('')
  const [loginPassword, setLoginPassword] = useState('')
  const [loginNotice, setLoginNotice] = useState('')
  const [loginBusy, setLoginBusy] = useState(false)
  const [verificationResendBusy, setVerificationResendBusy] = useState(false)
  const [passwordRecoveryBusy, setPasswordRecoveryBusy] = useState(false)
  const [passwordRecoveryNotice, setPasswordRecoveryNotice] = useState('')
  const registrationInProgress = useRef(false)
  const loginInProgress = useRef(false)
  const [authUser, setAuthUser] = useState<User | null>(null)
  const directorySearch=directoryResult?.owner===authUser?.uid&&directoryResult?.term===peopleSearchTerm(username)&&!accountSwitching?directoryResult:null
  const usernameSearchResults=directorySearch?.results??[]
  useEffect(()=>{if(filter==='Drafts'&&(!authUser?.emailVerified||accountSwitching))setFilter('All')},[filter,authUser?.emailVerified,accountSwitching])
  const activeCustomList=customList?.uid===authUser?.uid?customList?.id??null:null
  const [listRetry,setListRetry]=useState(0)
  const [listManagerOwner,setListManagerOwner]=useState<string|null>(null)
  const listManagerOpen=!!authUser?.uid&&listManagerOwner===authUser.uid
  const sharedLists=useChatLists(firestoreDb,activeTab==='Chats'&&authUser?.emailVerified&&!accountSwitching?authUser.uid:'',listRetry)
  const setListManagerOpen=(open:boolean)=>setListManagerOwner(open&&authUser?.uid?authUser.uid:null)
  const chooseCustomList=(id:string|null)=>{setFilter('All');setCustomList(id&&authUser?{uid:authUser.uid,id}:null)}
  useEffect(()=>{if(activeTab!=='Chats'||accountSwitching||!authUser?.uid)setListManagerOwner(null)},[activeTab,accountSwitching,authUser?.uid])
  const [activeGroupId,setActiveGroupId]=useState('')
  const [groupRequest,setGroupRequest]=useState<{uid:string;id:string}|null>(null)
  const messageQuiet=useMessageQuiet(authUser?.emailVerified&&!accountSwitching?authUser.uid:'')
  const foregroundMessageMode=useForegroundMessageMode(authUser?.emailVerified&&!accountSwitching?authUser.uid:'')
  const suppressForegroundMessages=messageQuiet.quiet||foregroundMessageMode==='off'
  const groupAlerts=useGroupNotifications(authUser?.emailVerified&&!accountSwitching?authUser.uid:'',activeGroupId,suppressForegroundMessages)
  const groupReads=useGroupReadStates(firestoreDb,authUser?.emailVerified&&!accountSwitching?authUser.uid:'')
  const directAlerts=useDirectNotifications(authUser?.emailVerified&&!accountSwitching?authUser.uid:'',conversationTarget?.uid||'',suppressForegroundMessages)
  const messagePushPrefs=JSON.stringify({
    mutedDirect:[...new Set([...directAlerts.mutedIds,...(directAlerts.pendingPeer?[directAlerts.pendingPeer]:[])])].sort(),
    mutedGroups:[...new Set([...groupAlerts.mutedIds,...(groupAlerts.pendingId?[groupAlerts.pendingId]:[])])].sort(),
    blocked:[...new Set(directAlerts.blocked)].sort()
  })
  useEffect(()=>{
    if(!authUser?.emailVerified||accountSwitching||!directAlerts.ready||!directAlerts.blockReady||!groupAlerts.ready)return
    const sync=()=>{void syncMessagePushPreferences(authUser,JSON.parse(messagePushPrefs)).catch(()=>undefined)}
    sync();window.addEventListener('chater:call-push-changed',sync);window.addEventListener('online',sync)
    return()=>{window.removeEventListener('chater:call-push-changed',sync);window.removeEventListener('online',sync)}
  },[authUser,accountSwitching,directAlerts.ready,directAlerts.blockReady,groupAlerts.ready,messagePushPrefs])

  const [callRecentEpoch,setCallRecentEpoch]=useState(0)
  const missedAlerts=useMissedCallAlerts(authUser?.emailVerified&&!accountSwitching?authUser.uid:'',directAlerts.blockReady,[...new Set([...blockedUserIds,...directAlerts.blocked])])
  const momentAlerts=useMomentNotifications({uid:authUser?.emailVerified&&!accountSwitching?authUser.uid:'',peers:directAlerts.recentPeers,peersReady:directAlerts.peerFeedReady,blocked:[...new Set([...blockedUserIds,...directAlerts.blocked])],blockedReady:directAlerts.blockReady,muted:mutedMoments,mutedReady:!!authUser&&momentMuteReady===authUser.uid,momentsOpen:activeTab==='Moments',seen:seenMomentIds})
  const eventReminders=useGroupEventReminders(authUser?.emailVerified&&!accountSwitching?authUser.uid:'',!missedAlerts.alert&&!directAlerts.alert&&!groupAlerts.alert&&!momentAlerts.alert&&!publicProfile&&!savedMessagesOpen&&!dialog&&momentViewerIndex===null&&!qrScannerOpen)
  const consumeGroupRequest=useCallback(()=>setGroupRequest(null),[])
  useEffect(()=>{consumeGroupRequest()},[authUser?.uid,consumeGroupRequest])
  const observedUser=useRef<User|null>(null)
  observedUser.current=authUser??closureUser
  const scheduledCallUid=authUser?.emailVerified&&!accountSwitching?authUser.uid:null
  const scheduledCalls=callPlanState.uid===scheduledCallUid&&scheduledCallUid?callPlanState.rows:[]
  useEffect(()=>{setCallPlanState({uid:scheduledCallUid,rows:readCallPlans(scheduledCallUid)})},[scheduledCallUid])
  const dataSaverUid=authUser?.uid||'guest'
  const [dataSaverOverride,setDataSaverOverride]=useState<{uid:string;enabled:boolean}|null>(null)
  const dataSaver=dataSaverOverride?.uid===dataSaverUid?dataSaverOverride.enabled:readDataSaver(dataSaverUid)
  const changeDataSaver=(enabled:boolean)=>{writeDataSaver(dataSaverUid,enabled);setDataSaverOverride({uid:dataSaverUid,enabled})}
  // Delivery is acknowledged by the recipient's running client only after
  // it has actually fetched the inbound message, not by the sender.
  useEffect(()=>{
    if(!authUser?.emailVerified||!firestoreDb)return
    const uid=authUser.uid, db=firestoreDb
    let stopped=false
    const handled=new Map<string,string>()
    const stop=onSnapshot(firestoreQuery(collection(db,'conversations'),where('participants','array-contains',uid)),snapshot=>{
      for(const thread of snapshot.docs){
        const data=thread.data(), id=data.lastMessageId
        if(typeof id!=='string'||!id||handled.get(thread.id)===id)continue
        handled.set(thread.id,id)
        void (async()=>{
          try{
            const presence=doc(db,'conversations',thread.id,'presence',uid)
            const previous=await getDoc(presence)
            const delivered=previous.data()?.deliveredAt
            const latest=timestampToMillis(data.lastMessageAt)
            if(latest&&timestampToMillis(delivered)>=latest)return
            // Fetch the entire incoming range before acknowledging its latest item.
            // A summary alone does not prove the earlier messages reached this client.
            const messageCollection=collection(db,'conversations',thread.id,'messages')
            const received=await getDocsFromServer(delivered
              ?firestoreQuery(messageCollection,where('createdAt','>',delivered),orderBy('createdAt','asc'))
              :firestoreQuery(messageCollection,orderBy('createdAt','asc')))
            const message=received.docs.filter(item=>{
              const value=item.data()
              return value.recipientId===uid&&value.senderId!==uid&&timestampToMillis(value.createdAt)>0&&!item.metadata?.hasPendingWrites
            }).at(-1)
            const inbound=message?.data()
            if(stopped||!message||!inbound)return
            await runTransaction(db,async tx=>{
              const previous=await tx.get(presence)
              if(stopped||timestampToMillis(previous.data()?.deliveredAt)>=timestampToMillis(inbound.createdAt))return
              tx.set(presence,{deliveredAt:inbound.createdAt,deliveredMessageId:message.id},{merge:true})
            })
          }catch{if(handled.get(thread.id)===id)handled.delete(thread.id)}
        })()
      }
    },()=>undefined)
    return()=>{stopped=true;stop()}
  },[authUser?.uid,authUser?.emailVerified])

  useEffect(()=>{
    setMomentMuteReady('')
    if(!authUser||!firestoreDb){setMutedMoments([]);setSeenMomentIds([]);setShowMutedMoments(false);return}
    const uid=authUser.uid
    try{setSeenMomentIds(JSON.parse(localStorage.getItem('chater:moment-seen:'+uid)||'[]'))}catch{setSeenMomentIds([])}
    setShowMutedMoments(false)
    let active=true
    const stop=onSnapshot(collection(firestoreDb,'users',uid,'mutedMoments'),{includeMetadataChanges:true},snapshot=>{
      if(!active)return
      setMutedMoments(snapshot.docs.map(item=>item.id))
      setMomentMuteReady(snapshot.metadata?.fromCache===false&&!snapshot.metadata.hasPendingWrites?uid:'')
    },()=>{if(active){setMutedMoments([]);setMomentMuteReady('')}})
    return()=>{active=false;stop()}
  },[authUser?.uid])
  const markMomentSeen=useCallback((id:string)=>{
    if(!authUser||observedUser.current?.uid!==authUser.uid)return
    setSeenMomentIds(current=>{
      if(current.includes(id))return current
      const next=[...current,id].slice(-600)
      try{localStorage.setItem('chater:moment-seen:'+authUser.uid,JSON.stringify(next))}catch{/* optional local marker */}
      return next
    })
  },[authUser?.uid])
  const toggleMomentMute=async(owner:string)=>{
    if(!authUser||!firestoreDb||owner===authUser.uid)return
    const ref=doc(firestoreDb,'users',authUser.uid,'mutedMoments',owner)
    if(mutedMoments.includes(owner))await deleteDoc(ref)
    else await setDoc(ref,{uid:owner,updatedAt:serverTimestamp()})
  }

  const [availabilityPreference,setAvailabilityPreference]=useState<{uid:string;enabled:boolean}|null>(null)
  const [availabilitySaving,setAvailabilitySaving]=useState(false)
  const availabilityEnabled=!!authUser?.emailVerified&&availabilityPreference?.uid===authUser.uid&&availabilityPreference.enabled
  useEffect(()=>{
    if(!authUser?.emailVerified||!firestoreDb){setAvailabilityPreference(null);return}
    const uid=authUser.uid
    return onSnapshot(doc(firestoreDb,'users',uid,'settings','availability'),{includeMetadataChanges:true},snapshot=>{
      if(typeof snapshot.data!=='function'||snapshot.metadata?.fromCache!==false||snapshot.metadata?.hasPendingWrites===true){setAvailabilityPreference(null);return}
      setAvailabilityPreference({uid,enabled:snapshot.data()?.sharePresence!==false})
    },()=>setAvailabilityPreference(null))
  },[authUser?.uid,authUser?.emailVerified])
  useForegroundAvailability(authUser?.uid||null,availabilityEnabled&&!accountSwitching)
  const changeAvailability=async(enabled:boolean)=>{
    if(!authUser||!firestoreDb||availabilitySaving)return
    const uid=authUser.uid
    setAvailabilitySaving(true)
    if(!enabled)setAvailabilityPreference({uid,enabled:false})
    try{
      await setDoc(doc(firestoreDb,'users',uid,'settings','availability'),{sharePresence:enabled,updatedAt:serverTimestamp()})
      if(observedUser.current?.uid===uid)setAvailabilityPreference({uid,enabled})
    }catch{
      if(observedUser.current?.uid===uid){setAvailabilityPreference({uid,enabled:!enabled});setSecurityNoticeType('error');setSecurityNotice('Online and last-seen privacy could not be saved. Try again.')}
    }finally{setAvailabilitySaving(false)}
  }
  const [readReceiptPreference,setReadReceiptPreference]=useState<{uid:string;enabled:boolean}|null>(null)
  const [receiptSaving,setReceiptSaving]=useState(false)
  const readReceiptsEnabled=!!authUser&&readReceiptPreference?.uid===authUser.uid&&readReceiptPreference.enabled
  useEffect(()=>{
    if(!authUser||!firestoreDb){setReadReceiptPreference(null);return}
    const uid=authUser.uid
    return onSnapshot(doc(firestoreDb,'users',uid,'settings','privacy'),snapshot=>{
      if(typeof snapshot.data!=='function')return
      setReadReceiptPreference({uid,enabled:snapshot.data()?.readReceipts!==false})
    },()=>setReadReceiptPreference(null))
  },[authUser?.uid])
  const [profilePhotoUrl, setProfilePhotoUrl] = useState('')
  const [profileUsername, setProfileUsername] = useState('')
  const [profileDetails, setProfileDetails] = useState<ProfileDetails>(emptyProfileDetails)
  const [profileDetailsReady,setProfileDetailsReady]=useState(false)
  const [photoBusy, setPhotoBusy] = useState(false)
  const [photoNotice, setPhotoNotice] = useState('')
  const [accent, setAccent] = useState(readSavedAccent)
  const [customHex, setCustomHex] = useState(readSavedAccent)
  const [customHexNotice, setCustomHexNotice] = useState('')
  const normalizedCustomHex = /^#?[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?$/.test(customHex.trim()) ? (customHex.trim().startsWith('#') ? customHex.trim() : `#${customHex.trim()}`) : ''
  const [theme, setTheme] = useState<ThemePreference>(readSavedTheme)
  const [wallpaper, setWallpaper] = useState<Wallpaper>(readSavedWallpaper)
  const [wallpaperImageUrl, setWallpaperImageUrl] = useState(() => readSavedWallpaperImage())
  const [bubbleStyle, setBubbleStyle] = useState<BubbleStyle>(readSavedBubbleStyle)
  const [preferencesReady, setPreferencesReady] = useState(true)
  const [appearanceNotice, setAppearanceNotice] = useState('')
  const [wallpaperUploadBusy, setWallpaperUploadBusy] = useState(false)
  const [generalPendingWallpaper,setGeneralPendingWallpaper]=useState<PendingWallpaper|null>(null)
  const generalPendingRef=useRef(generalPendingWallpaper);generalPendingRef.current=generalPendingWallpaper
  const wallpaperOp=useRef(0)
  const wallpaperAbort=useRef<AbortController|null>(null)
  const [appearanceRetry,setAppearanceRetry]=useState(0)
  const visibleWallpaperImage=generalPendingWallpaper?.dataUrl||wallpaperImageUrl
  const wallpaperInputRef = useRef<HTMLInputElement | null>(null)
  const appearanceSaveVersion = useRef(0)
  const appearanceBaseline=useRef<{uid:string;signature:string}|null>(null)
  const [profileSyncPending,setProfileSyncPending]=useState(false)
  const signInActivity=useSignInActivity(firestoreDb,authUser,!!authUser?.emailVerified&&!accountSwitching&&!accountBusy&&!profileSyncPending&&networkOnline)
  const applyAppearancePreferences = (uid: string, profile: Record<string, unknown>) => {
    const saved = profile.preferences && typeof profile.preferences === 'object'
      ? profile.preferences as Record<string, unknown>
      : {}
    const nextTheme = saved.theme === 'light' || saved.theme === 'system' || saved.theme === 'dark'
      ? saved.theme
      : readSavedTheme(uid)
    const nextWallpaper = wallpapers.some(item => item.id === saved.wallpaper)
      ? saved.wallpaper as Wallpaper
      : readSavedWallpaper(uid)
    const nextBubbleStyle = bubbleStyles.some(item => item.id === saved.bubbleStyle)
      ? saved.bubbleStyle as BubbleStyle
      : readSavedBubbleStyle(uid)
    const nextWallpaperImage = typeof saved.wallpaperImageUrl === 'string' &&
      isStoredWallpaper(saved.wallpaperImageUrl)
      ? resolveChaterMedia(saved.wallpaperImageUrl)
      : readSavedWallpaperImage(uid)
    appearanceBaseline.current={uid,signature:JSON.stringify({theme:nextTheme,wallpaper:nextWallpaper,wallpaperImageUrl:typeof saved.wallpaperImageUrl==='string'&&isStoredWallpaper(saved.wallpaperImageUrl)?saved.wallpaperImageUrl:nextWallpaperImage,bubbleStyle:nextBubbleStyle})}
    setTheme(nextTheme)
    setWallpaper(nextWallpaper)
    setBubbleStyle(nextBubbleStyle)
    setWallpaperImageUrl(nextWallpaperImage)
    setPreferencesReady(true)
  }
  useEffect(() => {
    document.documentElement.style.setProperty('--accent', accent)
    document.documentElement.style.setProperty('--accent-bright', accent)
    document.documentElement.style.setProperty('--accent-soft', `color-mix(in srgb, ${accent} 13%, transparent)`)
  }, [accent])
  useEffect(() => {
    try {
      const storageKey = authUser?.uid ? `${ACCENT_STORAGE_KEY}:${authUser.uid}` : ACCENT_STORAGE_KEY
      window.localStorage.setItem(storageKey, accent)
    } catch { /* Accent remains active for this session. */ }
  }, [accent, authUser?.uid])
  useEffect(() => {
    const root = document.documentElement
    let media: MediaQueryList | undefined
    const applyTheme = () => {
      const resolved = theme === 'system' ? (media?.matches ? 'dark' : 'light') : theme
      const themeColor = resolved === 'dark' ? '#0B1014' : '#f5f6f8'
      root.dataset.theme = resolved
      root.dataset.themePreference = theme
      document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute('content', themeColor)
    }
    try { media = window.matchMedia?.('(prefers-color-scheme: dark)') } catch { media = undefined }
    applyTheme()
    media?.addEventListener?.('change', applyTheme)
    try {
      if (preferencesReady) {
        const key = authUser?.uid ? `${THEME_STORAGE_KEY}:${authUser.uid}` : THEME_STORAGE_KEY
        window.localStorage.setItem(key, theme)
      }
    } catch { /* Theme remains active for this session. */ }
    return () => media?.removeEventListener?.('change', applyTheme)
  }, [theme, authUser?.uid, preferencesReady])
  useEffect(() => {
    document.documentElement.dataset.bubbleStyle = bubbleStyle
    try {
      if (preferencesReady) {
        const key = authUser?.uid ? `${BUBBLE_STORAGE_KEY}:${authUser.uid}` : BUBBLE_STORAGE_KEY
        window.localStorage.setItem(key, bubbleStyle)
      }
    } catch { /* Bubble style remains active for this session. */ }
  }, [bubbleStyle, authUser?.uid, preferencesReady])
  useEffect(() => {
    document.documentElement.dataset.wallpaper = wallpaper
    try {
      if (preferencesReady) {
        const key = authUser?.uid ? `${WALLPAPER_STORAGE_KEY}:${authUser.uid}` : WALLPAPER_STORAGE_KEY
        window.localStorage.setItem(key, wallpaper)
        const imageKey = authUser?.uid ? `${WALLPAPER_IMAGE_STORAGE_KEY}:${authUser.uid}` : WALLPAPER_IMAGE_STORAGE_KEY
        if (wallpaperImageUrl) window.localStorage.setItem(imageKey, wallpaperImageUrl)
        else window.localStorage.removeItem(imageKey)
      }
    } catch { /* Wallpaper remains active for this session. */ }
  }, [wallpaper, wallpaperImageUrl, authUser?.uid, preferencesReady])
  useEffect(() => {
    if (!authUser || !firestoreDb || !preferencesReady) return
    const signature=JSON.stringify({theme,wallpaper,wallpaperImageUrl,bubbleStyle})
    if(appearanceBaseline.current?.uid===authUser.uid&&appearanceBaseline.current.signature===signature)return
    appearanceBaseline.current={uid:authUser.uid,signature}
    const saveVersion = ++appearanceSaveVersion.current
    setAppearanceNotice('Saving appearance to your account…')
    void setDoc(doc(firestoreDb, 'users', authUser.uid), {
      uid: authUser.uid,
      preferences: { theme, wallpaper, wallpaperImageUrl, bubbleStyle },
      updatedAt: serverTimestamp()
    }, { merge: true }).then(() => {
      if (appearanceSaveVersion.current === saveVersion) {
        setAppearanceNotice('Appearance saved to your account.')
        if(generalPendingRef.current?.remoteUrl&&generalPendingRef.current.remoteUrl===wallpaperImageUrl){
          storePendingWallpaper(authUser.uid,'general',null);setGeneralPendingWallpaper(null);generalPendingRef.current=null
        }
      }
    }).catch(() => {
      if (appearanceSaveVersion.current === saveVersion) setAppearanceNotice('These appearance changes are active here, but could not sync to your account. Check Firestore rules and connection.')
    })
  }, [authUser?.uid, preferencesReady, theme, wallpaper, wallpaperImageUrl, bubbleStyle,appearanceRetry])
  // The SDK's initial auth callback is the source of truth, not a self-managed
  // local token or guessed account. A verified session opens immediately; profile
  // synchronization is independent and never keeps Chats behind a network wait.
  const openVerifiedSession=(user:User,epoch:number)=>{
    if(!user.emailVerified||epoch!==authEpoch.current)return
    if(closureUser?.uid===user.uid){setClosureUser(user);setAuthReady(true);return}
    const uid=user.uid
    const current=()=>authEpoch.current===epoch&&observedUser.current?.uid===uid&&!accountSwitchingRef.current
    const appearanceVersion=appearanceSaveVersion.current,profileVersion=profileEditVersion.current
    observedUser.current=user
    setAuthUser(user)
    setAuthReady(true)
    void reconcileCallPush(user).catch(()=>undefined)
    setProfileSyncPending(!!firestoreDb)
    const savedAccent=readSavedAccent(uid)
    setAccent(savedAccent);setCustomHex(savedAccent)
    setProfilePhotoUrl(resolveChaterMedia(user.photoURL));setProfileDetails(emptyProfileDetails);setProfileDetailsReady(false);const pending=readPendingWallpaper(uid,'general');generalPendingRef.current=pending;setGeneralPendingWallpaper(pending)
    let localUsername=''
    try{localUsername=window.localStorage.getItem(`chater:profile:username:${uid}`)||''}catch{/* optional cache */}
    setProfileUsername(localUsername)
    applyAppearancePreferences(uid,{})
    performance.mark?.('chater:auth-ready')
    const db=firestoreDb
    if(!db)return
    // No duplicate reload(user) for a verified session. The SDK handles token
    // restoration/refresh; the backend continues to enforce every permission.
    void getDoc(doc(db,'users',uid)).then(async snapshot=>{
      if(!current())return
      // Only a missing profile needs the additional server recovery check.
      // Never repair a deliberately removed profile from a stale local cache.
      if(!snapshot.exists()){
        const closure=await getDocFromServer(doc(db,'accountClosures',uid))
        if(!current())return
        if(closure.exists()){
          setClosureUser(user);setAuthUser(null);setDialog(null);setAccountPassword('')
          return
        }
      }
      const stored=(snapshot.data()||{}) as Record<string,unknown>
      if(appearanceSaveVersion.current===appearanceVersion){
        applyAppearancePreferences(uid,stored)
        const prefs=stored.preferences as Record<string,unknown>|undefined
        const pending=generalPendingRef.current
        if(pending?.remoteUrl&&prefs?.wallpaperImageUrl===pending.remoteUrl){storePendingWallpaper(uid,'general',null);generalPendingRef.current=null;setGeneralPendingWallpaper(null)}
      }
      if(profileEditVersion.current===profileVersion){
        const resolved=typeof stored.username==='string'?stored.username:localUsername
        const name=typeof stored.displayName==='string'?stored.displayName:(user.displayName||'')
        const visibility=profileVisibility(stored)
        if(visibility==='everyone'){
          setProfileDetails(readProfileDetails(stored,visibility));setProfileDetailsReady(true)
        }else if(visibility){
          setProfileDetails({...emptyProfileDetails,visibility});setProfileDetailsReady(false)
          try{const details=await readRestrictedProfile(db,uid,visibility);if(current()&&profileEditVersion.current===profileVersion){setProfileDetails(details);setProfileDetailsReady(true)}}catch{/* Keep restricted details unavailable until a confirmed reload. */}
          if(!current()||profileEditVersion.current!==profileVersion)return
        }
        setProfileUsername(resolved)
        if(resolved)try{localStorage.setItem(`chater:profile:username:${uid}`,resolved)}catch{/* optional cache */}
        // Repair legacy metadata only when it is missing/outdated, not on
        // every refresh. The username transaction still checks ownership.
        if(resolved&&(stored.username!==resolved||stored.usernameLower!==resolved.toLowerCase()||(name&&stored.displayNameLower!==normalizeContactDisplayName(name))))
          void syncLegacyUsername(uid,resolved,name).catch(()=>undefined)
        if(user.photoURL){
          const resolvedPhoto=resolveChaterMedia(user.photoURL)
          // Firebase Auth may still contain the historic URL. Rewrite the
          // owner's metadata as it hydrates, guarded against newer edits.
          if(resolvedPhoto!==user.photoURL)void updateProfile(user,{photoURL:resolvedPhoto}).catch(()=>undefined)
          if(stored.photoURL!==resolvedPhoto)void setDoc(doc(db,'users',uid),{uid,photoURL:resolvedPhoto,updatedAt:serverTimestamp()},{merge:true}).catch(()=>undefined)
        }
      }
      performance.mark?.('chater:profile-synchronized')
    }).catch(()=>{/* The verified SDK session and local appearance remain usable. */}).finally(()=>{if(current())setProfileSyncPending(false)})
  }
  const openVerifiedRef=useRef(openVerifiedSession);openVerifiedRef.current=openVerifiedSession
  useEffect(()=>{const timer=window.setTimeout(()=>setMinimumSplashDone(true),150);return()=>window.clearTimeout(timer)},[])
  useEffect(()=>{
    if(authReady)return
    const timer=window.setTimeout(()=>setStartupDelay(true),1600)
    return()=>window.clearTimeout(timer)
  },[authReady])
  useEffect(()=>{
    if(!firebaseAuth)return
    let alive=true,observed=false
    const startupError=()=>{if(alive){setStartupFailed(true);setStartupDelay(true)}}
    const onUser=async(user:User|null)=>{
      if(!alive)return
      observed=true
      setStartupFailed(false)
      if(registrationInProgress.current||loginInProgress.current||accountSwitchingRef.current)return
      const epoch=++authEpoch.current
      if(user&&observedUser.current&&user.uid!==observedUser.current.uid){setAccountSwitching(true);window.location.reload();return}
      if(!user){
        if(observedUser.current)clearInboxProfileCache(observedUser.current.uid)
        void deactivateCallPush(observedUser.current).catch(()=>undefined)
        observedUser.current=null;appearanceBaseline.current=null;setClosureUser(null);setClosureNotice('')
        setAuthReady(true);setProfileSyncPending(false);setPreferencesReady(true);setAuthUser(null)
        setCallPlanState({uid:null,rows:[]});setSavedMessagesOpen(false)
        setTheme(readSavedTheme());setWallpaper(readSavedWallpaper());setWallpaperImageUrl(readSavedWallpaperImage());setBubbleStyle(readSavedBubbleStyle())
        wallpaperOp.current++;wallpaperAbort.current?.abort();setGeneralPendingWallpaper(null);setWallpaperUploadBusy(false);setAppearanceNotice('');setConversationTarget(null);setPublicProfile(null);setBlockedUserIds([])
        const savedAccent=readSavedAccent();setAccent(savedAccent);setCustomHex(savedAccent)
        setProfilePhotoUrl('');setProfileUsername('');setProfileDetails(emptyProfileDetails);setProfileDetailsReady(false);setSavedContacts([]);setContactMatches([]);setContactSyncExpanded(false)
        return
      }
      // Only unverified SDK users require an additional verification lookup.
      // Never open an unverified session merely because this lookup fails.
      if(!user.emailVerified){
        try{await reload(user)}catch(error){
          if(alive&&epoch===authEpoch.current){
            const code=(error as {code?:string})?.code
            setAuthUser(null)
            // An explicit revoked/disabled/nonexistent credential requires
            // fresh sign-in; a network or unknown failure does not.
            if(['auth/user-disabled','auth/user-token-expired','auth/invalid-user-token','auth/user-not-found'].includes(code||'')){
              setAuthReady(true);setLoginNotice('This sign-in is no longer valid. Please sign in again.')
              await signOut(firebaseAuth).catch(()=>undefined)
            }else{
              // Keep private UI locked until Firebase confirms verification.
              // Retry/reconnect re-arms the observer without signing out.
              setAuthReady(false);startupError()
            }
          }
          return
        }
        if(!alive||epoch!==authEpoch.current)return
        if(!user.emailVerified){setAuthUser(null);setAuthReady(true);await signOut(firebaseAuth).catch(()=>undefined);return}
      }
      if(alive&&epoch===authEpoch.current)openVerifiedRef.current(user,epoch)
    }
    // Some slow mobile restores delay the first observer event. The SDK
    // readiness promise can independently confirm the same persisted session;
    // never infer authentication from local caches or a timer.
    let unsubscribe:(()=>void)|undefined
    try{
      unsubscribe=onAuthStateChanged(firebaseAuth,user=>{void onUser(user).catch(startupError)},startupError)
      if(typeof firebaseAuth.authStateReady==='function'){
        void firebaseAuth.authStateReady().then(()=>{if(alive&&!observed)void onUser(firebaseAuth.currentUser).catch(startupError)}).catch(startupError)
      }
    }catch{startupError()}
    return()=>{alive=false;authEpoch.current++;unsubscribe?.()}
  },[startupAttempt])
  useEffect(() => {
    if (!authUser || !firestoreDb) {
      setBlockedUserIds([])
      return
    }
    return onSnapshot(collection(firestoreDb, 'users', authUser.uid, 'blocked'), snapshot => {
      setBlockedUserIds(snapshot.docs.map(item => item.id))
    }, () => {
      setBlockedUserIds([])
    })
  }, [authUser?.uid])
  useEffect(() => {
    if (!authUser || !firestoreDb || activeTab!=='Moments') { setMoments([]); return }
    const db = firestoreDb
    const uid = authUser.uid
    const activeOwners = new Map<string,()=>void>()
    const ownerTokens = new Map<string,object>()
    const ownerMoments = new Map<string,MomentEntry[]>()
    let active = true
    setMoments([])
    const publish = () => {
      if(!active)return
      const now=Date.now()
      setMoments([...ownerMoments.values()].flat().filter(item=>item.mediaUrl&&isActiveMomentExpiry(item.expiresAt,now)).sort((left,right)=>right.createdAt-left.createdAt))
    }
    const subscribeOwner=(owner:string)=>{
      if(activeOwners.has(owner))return
      // Metadata-only acknowledgements must update the feed; local queued
      // uploads are never presented as a shared Moment.
      const cutoff=Date.now(),token={}
      ownerTokens.set(owner,token)
      const current=()=>active&&ownerTokens.get(owner)===token
      const unsubscribe=onSnapshot(activeMomentsQuery(db,owner,cutoff),{includeMetadataChanges:true},snapshot=>{
        if(!current())return
        const entries=snapshot.docs.filter(item=>item.metadata.hasPendingWrites===false&&item.data().uid===owner&&isActiveMomentExpiry(item.data().expiresAt,Date.now())).map(item=>{
          const data=item.data()
          const expiresAt=typeof data.expiresAt==='number'?data.expiresAt:0
          const savedAt=data.createdAt&&typeof data.createdAt.toMillis==='function'?data.createdAt.toMillis():typeof data.createdAt==='number'?data.createdAt:0
          return {id:item.id,uid:owner,displayName:typeof data.displayName==='string'?data.displayName:'Chater member',
            mediaUrl:resolveChaterMedia(data.mediaUrl),
            mediaType:data.mediaType==='audio'?'audio' as const:data.mediaType==='video'?'video' as const:'image' as const,
            caption:typeof data.caption==='string'?data.caption:'',createdAt:savedAt||(expiresAt?expiresAt-86400000:0),expiresAt}
        })
        ownerMoments.set(owner,entries);publish()
      },()=>{if(current()){ownerMoments.delete(owner);publish()}})
      activeOwners.set(owner,()=>{ownerTokens.delete(owner);unsubscribe()})
    }
    subscribeOwner(uid)
    const stop=onSnapshot(firestoreQuery(collection(db,'conversations'),where('participants','array-contains',uid)),snapshot=>{
      const owners=new Set([uid])
      for(const item of snapshot.docs){
        const participants=item.data().participants
        if(Array.isArray(participants)&&participants.length===2&&participants.includes(uid)){
          for(const other of participants)if(typeof other==='string'&&!blockedUserIds.includes(other))owners.add(other)
        }
      }
      for(const [owner,unsubscribe] of activeOwners)if(!owners.has(owner)){unsubscribe();activeOwners.delete(owner);ownerMoments.delete(owner)}
      for(const owner of owners)subscribeOwner(owner)
      publish()
    },()=>{for(const [owner,unsubscribe] of activeOwners)if(owner!==uid){unsubscribe();activeOwners.delete(owner);ownerMoments.delete(owner)};publish()})
    // Expired records disappear from the active feed even when no server change occurs.
    const expiryTimer=window.setInterval(publish,15000)
    return()=>{active=false;stop();for(const unsubscribe of activeOwners.values())unsubscribe();window.clearInterval(expiryTimer)}
  }, [authUser?.uid, blockedUserIds,activeTab])


  useEffect(()=>{
    setMomentBusy(false);setMomentStage(null);setMomentNotice('')
    return ()=>{momentOperation.current?.abort();momentOperation.current=null;momentSession.current=null}
  },[authUser?.uid])
  const handleShareMoment = async (file: File, caption: string) => {
    if(momentOperation.current)return
    if (!authUser?.emailVerified || !firestoreDb) {
      setMomentNotice('Sign in to publish a Moment. Your selected file has not been uploaded.')
      return
    }
    if(typeof navigator!=='undefined'&&navigator.onLine===false){setMomentNotice('You are offline. Connect and try sharing again.');return}
    const controller=new AbortController()
    momentOperation.current=controller
    const owner=authUser.uid
    const current=()=>momentOperation.current===controller&&observedUser.current?.uid===owner&&!accountSwitchingRef.current
    setMomentBusy(true);setMomentNotice('');setMomentStage(null)
    try{
      if(!momentSession.current?.matches(owner,file,caption)){
        momentSession.current=null
        momentSession.current=createMomentPublish(firestoreDb,authUser,file,caption)
      }
      const session=momentSession.current
      await session.publish(controller.signal,current,stage=>{if(current())setMomentStage(stage)})
      if(current()){momentSession.current=null;setDialog(null);setMomentNotice('')}
    }catch(error){
      if(current()){
        const detail=controller.signal.aborted?'Sharing stopped. Try again when ready.':error instanceof Error?error.message:'Check your connection and try again.'
        setMomentNotice(momentSession.current?.hasUploaded()?'Your file is already uploaded. Retry to confirm the Moment without uploading it again. '+detail:detail)
      }
    }finally{
      if(momentOperation.current===controller){momentOperation.current=null;setMomentBusy(false);setMomentStage(null)}
    }
  }
  const cancelMomentUpload=()=>{if(momentOperation.current&&!momentSession.current?.hasCommitAttempted())momentOperation.current.abort()}
  const closeMomentComposer=()=>{
    if(momentOperation.current)return
    momentSession.current=null;setMomentNotice('');setMomentStage(null);setDialog(null)
  }

  const handleScheduleCall = (target: ChatUser, kind: CallKind, at: string) => {
    if(!authUser||!scheduledCallUid||callPlanState.uid!==scheduledCallUid||accountSwitchingRef.current||blockedUserIds.includes(target.uid))return
    const next: ScheduledCall[] = [{ id: typeof crypto.randomUUID==='function'?crypto.randomUUID():String(Date.now()), target, kind, at }, ...scheduledCalls]
    setCallPlanState({uid:scheduledCallUid,rows:next})
    try { window.localStorage.setItem('chater:scheduled-chater-calls:'+authUser.uid, JSON.stringify(next)) } catch { /* The schedule remains in the current session. */ }
    setDialog(null)
  }
  const removeScheduledCall = (id:string) => {
    if(!authUser||!scheduledCallUid||callPlanState.uid!==scheduledCallUid||accountSwitchingRef.current)return
    const next=scheduledCalls.filter(item=>item.id!==id)
    setCallPlanState({uid:scheduledCallUid,rows:next})
    try { window.localStorage.setItem('chater:scheduled-chater-calls:'+authUser.uid, JSON.stringify(next)) } catch { /* The change remains in the current session. */ }
  }

  const uploadWallpaperImage = async (file:File,scope:'general'|'chat',conversationId?:string,signal?:AbortSignal):Promise<string>=>{
    if(!authUser||!authUser.emailVerified)throw Error('Verify your email to sync a wallpaper.')
    if(!file.type.startsWith('image/'))throw Error('Choose an image file for your wallpaper.')
    return uploadChaterMedia(authUser,file,{category:'wallpaper',scope,conversationId,timeoutMs:45000,signal})
  }
  const updateGeneralPending=(uid:string,pending:PendingWallpaper|null)=>{
    generalPendingRef.current=pending;setGeneralPendingWallpaper(pending)
    return storePendingWallpaper(uid,'general',pending)
  }
  const syncGeneralWallpaper=async(pending:PendingWallpaper,file:File|undefined,uid:string,version:number)=>{
    setAppearanceNotice('Wallpaper applied on this device. Syncing to your account…')
    let result=pending.remoteUrl
    if(!result){
      const controller=new AbortController();wallpaperAbort.current=controller
      result=await uploadWallpaperImage(file||fileFromWallpaperData(pending.dataUrl),'general',undefined,controller.signal)
    }
    if(version!==wallpaperOp.current||observedUser.current?.uid!==uid)return
    updateGeneralPending(uid,{...pending,remoteUrl:result})
    // If retrying only the Firestore save, force a new write without uploading another file.
    appearanceBaseline.current=null;setWallpaperImageUrl(result);setAppearanceRetry(n=>n+1)
  }
  const handleGeneralWallpaperUpload=async(file:File)=>{
    if(!authUser)return
    const uid=authUser.uid,version=++wallpaperOp.current
    wallpaperAbort.current?.abort();setWallpaperUploadBusy(true);setAppearanceNotice('Preparing a smaller wallpaper…')
    try{
      const prepared=await prepareWallpaper(file)
      if(version!==wallpaperOp.current||observedUser.current?.uid!==uid)return
      const pending={dataUrl:prepared.dataUrl}
      updateGeneralPending(uid,pending)
      await syncGeneralWallpaper(pending,prepared.file,uid,version)
    }catch(error){if(version===wallpaperOp.current)setAppearanceNotice(generalPendingRef.current?'Wallpaper is active here, but cloud sync failed. Tap Retry sync. '+(error instanceof Error?error.message:''):error instanceof Error?error.message:'Wallpaper upload failed.')}
    finally{if(version===wallpaperOp.current)setWallpaperUploadBusy(false)}
  }
  const retryGeneralWallpaper=async()=>{
    if(!authUser||!generalPendingRef.current)return
    const uid=authUser.uid,version=++wallpaperOp.current
    setWallpaperUploadBusy(true)
    try{await syncGeneralWallpaper(generalPendingRef.current,undefined,uid,version)}
    catch(error){if(version===wallpaperOp.current)setAppearanceNotice('Wallpaper is active on this device. Retry sync when connected. '+(error instanceof Error?error.message:''))}
    finally{if(version===wallpaperOp.current)setWallpaperUploadBusy(false)}
  }
  const clearGeneralWallpaper=()=>{
    wallpaperOp.current++;wallpaperAbort.current?.abort();setWallpaperUploadBusy(false)
    if(authUser)updateGeneralPending(authUser.uid,null)
    setWallpaperImageUrl('');setAppearanceNotice('')
  }
  const handlePersonalChatWallpaperUpload=async(file:File,conversationId:string,signal?:AbortSignal):Promise<string>=>{
    if(!authUser)throw Error('Sign in to add a personal chat wallpaper.')
    return uploadWallpaperImage(file,'chat',conversationId,signal)
  }

  const uploadPhotoForUser = async (user: User, file: File) => {
    if (!file.type.startsWith('image/'))throw Error('Choose an image file.')
    if (file.size > 5 * 1024 * 1024)throw Error('Your profile picture must be 5 MB or smaller.')
    const controller=new AbortController()
    const timeout=window.setTimeout(()=>controller.abort(),45000)
    try{
      const photoURL=await uploadChaterMedia(user,file,{category:'profile',timeoutMs:45000,signal:controller.signal})
      await updateProfile(user, { photoURL })
      if (firestoreDb) {
        await setDoc(doc(firestoreDb, 'users', user.uid), {
          uid: user.uid,
          photoURL,
          updatedAt: serverTimestamp()
        }, { merge: true })
      }
      setProfilePhotoUrl(photoURL)
      return photoURL
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new Error('The upload took too long. Check your connection and try again.')
      }
      throw error
    } finally {
      window.clearTimeout(timeout)
    }
  }
  const handleUsernameChange = async (nextUsername: string) => {
    if (!authUser || !firestoreDb) throw new Error('Sign in and connect to Chater to change your username.')
    const normalized = nextUsername.trim().toLowerCase()
    if (!/^[a-z0-9_]{3,20}$/.test(normalized)) {
      throw new Error('Username must be 3–20 characters using lowercase letters, numbers or underscores.')
    }
    if (normalized === profileUsername&&!profileSyncPending) return
    profileEditVersion.current++
    const db=firestoreDb
    const newRef = doc(db, 'usernames', normalized)
    const userRef = doc(db, 'users', authUser.uid)
    await runTransaction(db, async transaction => {
      const currentProfile=await transaction.get(userRef)
      const currentUsername=currentProfile.data()?.username
      const oldUsername=typeof currentUsername==='string'?currentUsername:''
      const oldRef=oldUsername?doc(db,'usernames',oldUsername):null
      const newSnapshot = await transaction.get(newRef)
      if(oldUsername===normalized&&newSnapshot.data()?.uid===authUser.uid)return
      const oldSnapshot = oldRef ? await transaction.get(oldRef) : null
      if (newSnapshot.exists()) {
        throw Object.assign(new Error('That username is already taken. Choose another username.'), { code: 'chater/username-taken' })
      }
      if (oldSnapshot?.exists() && oldSnapshot.data()?.uid !== authUser.uid) {
        throw new Error('Your current username is not owned by this account. Contact support before changing it.')
      }
      transaction.set(newRef, { uid: authUser.uid, username: normalized, createdAt: serverTimestamp() })
      if (oldRef && oldSnapshot?.exists()) transaction.delete(oldRef)
      transaction.set(userRef, { uid: authUser.uid, username: normalized, usernameLower: normalized, updatedAt: serverTimestamp() }, { merge: true })
    })
    setProfileUsername(normalized)
    try { window.localStorage.setItem(`chater:profile:username:${authUser.uid}`, normalized) } catch { /* Firestore remains the source of truth. */ }
  }
  const handleUsernameSearch = useCallback(async (rawInput:string,more?:DirectorySearch) => {
    window.clearTimeout(directoryTimer.current)
    const term=peopleSearchTerm(rawInput),owner=authUser?.uid,key=JSON.stringify([owner,term,more?.cursor??null,more?.pages??-1])
    if(directoryInFlight.current===key)return
    const requestId=++usernameSearchRequest.current
    const current=()=>requestId===usernameSearchRequest.current&&observedUser.current?.uid===owner&&!accountSwitchingRef.current
    setSearchNotice('')
    if(!more)setDirectorySearch(null)
    if(!term){setUsernameSearchBusy(false);return}
    if(!authUser?.emailVerified||!firestoreDb){setSearchNotice('Sign in with a verified Chater account to find people.');setUsernameSearchBusy(false);return}
    if(more&&(more.term!==term||!canScanMorePeople(more)))return
    directoryInFlight.current=key;setUsernameSearchBusy(true)
    try{
      const result=more?await scanMorePeople(firestoreDb,authUser.uid,more,current):await searchPeople(firestoreDb,authUser.uid,term,current)
      if(!current())return
      setDirectorySearch(result)
    }catch{
      if(current())setSearchNotice('People search is temporarily unavailable. Check your connection and try again.')
    }finally{if(current()){directoryInFlight.current='';setUsernameSearchBusy(false)}}
  },[authUser])
  const profileViewRequest=useRef(0)
  const openPublicProfile = useCallback(async (result: UsernameSearchResult, fromConversation = false) => {
    if (!authUser || result.uid === authUser.uid) return
    const request=++profileViewRequest.current
    if (!fromConversation) setConversationTarget(null)
    setPublicProfileFromChat(fromConversation)
    setPublicProfileBusy(true)
    setPublicProfileNotice('')
    setContactActionNotice('')
    setProfileBlockConfirmation(false)
    setProfileBlockNotice('')
    setPublicProfile({
      ...result, about: '', location: '', occupation: ''
    })
    try {
      if (firestoreDb) {
        const snapshot = await getDoc(doc(firestoreDb, 'users', result.uid))
        if (snapshot.exists()) {
          const data = snapshot.data() as Record<string, unknown>
          // Only a fresh profile may expose optional details. Restricted data
          // comes from the separate server-authorized document, never cache.
          const mode=profileVisibility(data)
          let details=emptyProfileDetails
          if(snapshot.metadata?.fromCache===false&&snapshot.metadata.hasPendingWrites===false){
            if(mode==='everyone')details=readProfileDetails(data,mode)
            else if(mode==='contacts')try{details=await readRestrictedProfile(firestoreDb,result.uid,mode)}catch{/* No authorized access. */}
          }
          if(observedUser.current?.uid!==authUser.uid||request!==profileViewRequest.current)return
          setPublicProfile(previous=>previous?.uid===result.uid?{
            uid: result.uid,
            username: result.username,
            displayName: typeof data.displayName === 'string' && data.displayName.trim() ? data.displayName.trim() : result.displayName,
            photoURL: typeof data.photoURL === 'string' ? data.photoURL : result.photoURL,
            about: details.about.trim(), location: details.location.trim(), occupation: details.occupation.trim()
          }:previous)
        }
      }
    } catch {
      if(request===profileViewRequest.current&&observedUser.current?.uid===authUser.uid)setPublicProfileNotice('Some profile details could not be loaded. Showing available public information.')
    } finally {
      if(request===profileViewRequest.current&&observedUser.current?.uid===authUser.uid)setPublicProfileBusy(false)
    }
  }, [authUser])
  const openPublicProfileByUsername = useCallback(async (rawUsername: string, stillCurrent:()=>boolean=()=>true): Promise<boolean> => {
    const normalized = rawUsername.trim().replace(/^@/, '').toLowerCase()
    if (!authUser || !firestoreDb || !/^[a-z0-9_]{3,20}$/.test(normalized)) return false
    try {
      const usernameSnapshot = await getDoc(doc(firestoreDb, 'usernames', normalized))
      if (!stillCurrent() || !usernameSnapshot.exists()) return false
      const uid = usernameSnapshot.data()?.uid
      if (typeof uid !== 'string' || !uid || uid === authUser.uid) return false
      await openPublicProfile({
        uid,
        username: normalized,
        displayName: normalized,
        photoURL: ''
      })
      return true
    } catch {
      return false
    }
  }, [authUser, openPublicProfile])
  const handleScannedQRCode = useCallback(async (rawValue: string): Promise<boolean> => {
    const session=qrSession.current, owner=authUser?.uid
    const stillCurrent=()=>qrSession.current===session&&observedUser.current?.uid===owner
    if(!stillCurrent())return false
    const invite=inviteCodeFromScannedUrl(rawValue)
    if(invite){
      const url=new URL(window.location.href);url.hash='invite='+invite
      window.history.replaceState(window.history.state,'',url.href)
      setInviteLinkCode(invite)
      closeQRScanner();setDialog(null)
      return true
    }
    if(qrInviteOnly){setQrScannerStatus('Enter a valid Chater group invite link or scan its QR code.');return false}
    const normalized = extractChaterUsernameFromQR(rawValue)
    if (!normalized) {
      setQrScannerStatus('This QR code is not a valid Chater profile or group invite code.')
      return false
    }
    setQrScannerStatus(`Finding @${normalized}…`)
    const found = await openPublicProfileByUsername(normalized,stillCurrent)
    if(!stillCurrent())return false
    if (!found) {
      setQrScannerStatus('No matching Chater account was found. Try another QR code.')
      return false
    }
    closeQRScanner()
    setDialog(null)
    return true
  }, [authUser?.uid,closeQRScanner,openPublicProfileByUsername,qrInviteOnly])
  const handleQRImage=async(file:File)=>{
    stopQRImage();const session=++qrSession.current,owner=authUser?.uid
    setQrCameraEnabled(false);setQrManualUsername('')
    const job=new AbortController();qrImageJob.current=job;setQrImageBusy(true);setQrScannerStatus('Reading QR image…')
    const current=()=>!job.signal.aborted&&qrImageJob.current===job&&qrSession.current===session&&observedUser.current?.uid===owner
    try{
      const raw=await scanQRImage(file,job.signal)
      if(!current())return
      const result=galleryQRValue(raw,qrInviteOnly,new URL(import.meta.env.BASE_URL,window.location.origin).href)
      if(!raw){setQrScannerStatus('No QR code found. Crop around the code and try again.');return}
      if(!result){setQrScannerStatus('This image does not contain a supported Chater code.');return}
      setQrManualUsername(result.value)
      setQrScannerStatus(result.kind==='invite'?'Group invitation found. Review the link, then open it.':'Profile code found. Check the username, then find the profile.')
    }catch(error){
      if(current())setQrScannerStatus(error instanceof Error&&['Choose a PNG or JPEG image up to 10 MB.','Choose a still PNG or JPEG image.','Image is too large. Crop around the QR code and try again.'].includes(error.message)?error.message:'Could not open this image.')
    }finally{if(qrImageJob.current===job){qrImageJob.current=null;setQrImageBusy(false)}}
  }
  const handleContactSync = async () => {
    setContactSyncNotice('')
    setContactMatches([])
    if (!authUser || !firestoreDb) {
      setContactSyncNotice('Sign in with a verified Chater account to sync contacts.')
      return
    }
    const contactPicker = (navigator as Navigator & { contacts?: ContactPickerManager }).contacts
    if (!window.isSecureContext || !contactPicker?.select) {
      setContactSyncNotice('This browser does not support contact selection. Use the search field above or scan a Chater QR code instead.')
      return
    }

    setContactSyncBusy(true)
    try {
      // Request names only; device phone numbers, emails and contact photos
      // are deliberately not requested.
      const selected = await contactPicker.select(['name'], { multiple: true })
      const names = selected
        .map(contact => Array.isArray(contact.name) ? contact.name.join(' ') : '')
        .map(name => name.trim().replace(/\s+/g, ' '))
        .filter(name => name.length >= 2 && name.length <= 50)
      const normalizedNames = [...new Set(names.map(normalizeContactDisplayName).filter(Boolean))]
      if (!normalizedNames.length) {
        setContactSyncNotice('No contact names were selected. Nothing was saved.')
        return
      }

      const candidateProfiles = new Map<string, UsernameSearchResult>()
      // Firestore "in" queries are bounded, so query in batches rather than
      // downloading the entire public member directory.
      for (let offset = 0; offset < normalizedNames.length; offset += 30) {
        const nameBatch = normalizedNames.slice(offset, offset + 30)
        const snapshot = await getDocs(firestoreQuery(
          collection(firestoreDb, 'users'),
          where('displayNameLower', 'in', nameBatch)
        ))
        for (const member of snapshot.docs) {
          const profile = member.data() as Record<string, unknown>
          const uid = typeof profile.uid === 'string' ? profile.uid : member.id
          const username = typeof profile.username === 'string' ? profile.username.trim().toLowerCase() : ''
          const displayName = typeof profile.displayName === 'string' && profile.displayName.trim()
            ? profile.displayName.trim()
            : username
          if (!uid || uid === authUser.uid || !/^[a-z0-9_]{3,20}$/.test(username)) continue
          candidateProfiles.set(uid, {
            uid,
            username,
            displayName,
            photoURL: typeof profile.photoURL === 'string' ? profile.photoURL : ''
          })
        }
      }

      const groups = matchChaterContactsByName(names, [...candidateProfiles.values()], authUser.uid)
      setContactMatches(groups)
      const matchCount = groups.reduce((total, group) => total + group.matches.length, 0)
      setContactSyncNotice(matchCount
        ? `Found ${matchCount} possible exact-name match${matchCount === 1 ? '' : 'es'}. Review each public profile before adding it.`
        : 'No exact display-name matches were found. Try searching by Chater username instead.')
    } catch (error) {
      const errorName = typeof error === 'object' && error !== null && 'name' in error
        ? String((error as { name?: unknown }).name || '')
        : ''
      setContactSyncNotice(errorName === 'AbortError'
        ? 'No contacts were shared. Nothing was saved.'
        : 'Chater could not read the selected contacts. Check your browser support and try again.')
    } finally {
      setContactSyncBusy(false)
    }
  }

  const savePublicProfileAsContact = async (profile: UsernameSearchResult) => {
    if (!authUser || !firestoreDb || profile.uid === authUser.uid) return
    setContactActionBusy(true)
    setContactActionNotice('')
    try {
      await setDoc(doc(firestoreDb, 'users', authUser.uid, 'contacts', profile.uid), {
        uid: profile.uid,
        addedAt: serverTimestamp()
      })
      setSavedContacts(current => current.some(item => item.uid === profile.uid) ? current : [...current, profile])
      setContactActionNotice('Contact saved to your Chater account.')
    } catch {
      setContactActionNotice('We could not save this contact. Check your connection and try again.')
    } finally {
      setContactActionBusy(false)
    }
  }

  const removePublicProfileFromContacts = async (profile: UsernameSearchResult) => {
    if (!authUser || !firestoreDb || profile.uid === authUser.uid) return
    setContactActionBusy(true)
    setContactActionNotice('')
    try {
      await deleteDoc(doc(firestoreDb, 'users', authUser.uid, 'contacts', profile.uid))
      setSavedContacts(current => current.filter(item => item.uid !== profile.uid))
      setContactActionNotice('Contact removed from your Chater contacts.')
    } catch {
      setContactActionNotice('We could not remove this contact. Check your connection and try again.')
    } finally {
      setContactActionBusy(false)
    }
  }

  const blockUser = async (targetUid: string) => {
    if (!authUser || !firestoreDb || targetUid === authUser.uid) throw new Error('Sign in to block another Chater account.')
    await setDoc(doc(firestoreDb, 'users', authUser.uid, 'blocked', targetUid), {
      uid: targetUid,
      createdAt: serverTimestamp()
    })
    setBlockedUserIds(current => current.includes(targetUid) ? current : [...current, targetUid])
  }

  const unblockUser = async (targetUid: string) => {
    if (!authUser || !firestoreDb || targetUid === authUser.uid) throw new Error('Sign in to manage your block list.')
    await deleteDoc(doc(firestoreDb, 'users', authUser.uid, 'blocked', targetUid))
    setBlockedUserIds(current => current.filter(uid => uid !== targetUid))
  }

  const handlePublicProfileBlockAction = async () => {
    if (!publicProfile || !authUser) return
    const alreadyBlocked = blockedUserIds.includes(publicProfile.uid)
    setProfileBlockBusy(true)
    setProfileBlockNotice('')
    try {
      if (alreadyBlocked) {
        await unblockUser(publicProfile.uid)
        setProfileBlockNotice('You have unblocked @' + publicProfile.username + '.')
      } else {
        await blockUser(publicProfile.uid)
        setProfileBlockNotice('@' + publicProfile.username + ' can no longer contact you on Chater.')
      }
      setProfileBlockConfirmation(false)
    } catch {
      setProfileBlockNotice('Chater could not update your block list. Check your connection and try again.')
    } finally {
      setProfileBlockBusy(false)
    }
  }

  const isSavedContact = (uid: string) => savedContacts.some(contact => contact.uid === uid)

  useEffect(() => {
    if (!contactSyncExpanded || !authUser || !firestoreDb) return
    const db = firestoreDb
    let active = true
    setSavedContactsBusy(true)
    void (async () => {
      try {
        const links = await getDocs(collection(db, 'users', authUser.uid, 'contacts'))
        const targetIds = [...new Set(links.docs
          .map(link => {
            const data = link.data() as Record<string, unknown>
            return typeof data.uid === 'string' ? data.uid : link.id
          })
          .filter(uid => uid && uid !== authUser.uid)
        )].slice(0, 100)
        const profiles = await Promise.all(targetIds.map(async uid => {
          const snapshot = await getDoc(doc(db, 'users', uid))
          if (!snapshot.exists()) return null
          const data = snapshot.data() as Record<string, unknown>
          const username = typeof data.username === 'string' ? data.username.trim().toLowerCase() : ''
          if (!/^[a-z0-9_]{3,20}$/.test(username)) return null
          return {
            uid,
            username,
            displayName: typeof data.displayName === 'string' && data.displayName.trim() ? data.displayName.trim() : username,
            photoURL: typeof data.photoURL === 'string' ? data.photoURL : ''
          } satisfies UsernameSearchResult
        }))
        if (active) setSavedContacts(profiles.filter((profile): profile is UsernameSearchResult => profile !== null))
      } catch {
        if (active) setContactSyncNotice('Your saved contacts could not be loaded. Check your connection and try again.')
      } finally {
        if (active) setSavedContactsBusy(false)
      }
    })()
    return () => { active = false }
  }, [contactSyncExpanded, authUser])

  const closePublicProfile = () => {
    setPublicProfile(null)
    setPublicProfileFromChat(false)
    setPublicProfileNotice('')
    setProfileBlockConfirmation(false)
    setProfileBlockNotice('')
  }
  const openConversationEntry = () => {
    if (!publicProfile || !authUser || publicProfile.uid === authUser.uid) return
    setConversationTarget({
      uid: publicProfile.uid,
      username: publicProfile.username,
      displayName: publicProfile.displayName,
      photoURL: publicProfile.photoURL
    })
    setPublicProfile(null)
    setPublicProfileFromChat(false)
  }
  useEffect(() => {
    if (!qrScannerOpen || !qrCameraEnabled) return
    let cancelled = false
    let animationFrame = 0
    let stream: MediaStream | null = null
    const Detector = (window as unknown as { BarcodeDetector?: QRCodeDetectorConstructor }).BarcodeDetector
    const video=qrVideoRef.current
    if (!navigator.mediaDevices?.getUserMedia) {
      setQrScannerStatus('Camera access is unavailable. You can enter a link instead.')
      setQrCameraEnabled(false)
      return
    }
    const startCamera = async () => {
      try {
        let detector:QRCodeDetectorLike|null=null
        try{if(Detector)detector=new Detector({formats:['qr_code']})}catch{/* Local decoder handles unsupported browsers. */}
        let localScanner:((video:HTMLVideoElement)=>string)|null=null
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false
        })
        if(cancelled||!video){stream.getTracks().forEach(track=>track.stop());return}
        video.srcObject = stream
        await video.play().catch(() => undefined)
        if(cancelled)return
        if(!detector)localScanner=await createLocalFrameScanner()
        if(cancelled)return
        setQrScannerStatus('Point your camera at a Chater profile or group QR code.')
        let lastScan=0
        const scanFrame = async (time:number) => {
          if (cancelled) return
          if(video.readyState>=2&&time-lastScan>=300){
            lastScan=time
            let rawValue=''
            try{
              if(detector){const detected=await detector.detect(video);rawValue=detected[0]?.rawValue||''}
              else if(localScanner)rawValue=localScanner(video)
            }catch{
              if(detector){
                detector=null
                try{localScanner=await createLocalFrameScanner()}
                catch{stream?.getTracks().forEach(track=>track.stop());video.srcObject=null;if(!cancelled){setQrScannerStatus('Camera scanning is unavailable. Enter a link instead.');setQrCameraEnabled(false)};return}
              }
            }
            if(!cancelled&&rawValue&&await handleScannedQRCode(rawValue))return
          }
          if(!cancelled)animationFrame=window.requestAnimationFrame(t=>{void scanFrame(t)})
        }
        animationFrame=window.requestAnimationFrame(t=>{void scanFrame(t)})
      }catch{
        stream?.getTracks().forEach(track=>track.stop())
        if(!cancelled){setQrScannerStatus('Camera permission was not granted or scanning is unavailable. Enter a link instead.');setQrCameraEnabled(false)}
      }
    }
    void startCamera()
    return()=>{
      cancelled=true
      if(animationFrame)window.cancelAnimationFrame(animationFrame)
      stream?.getTracks().forEach(track=>track.stop())
      if(video)video.srcObject=null
    }
  }, [qrScannerOpen,qrCameraEnabled,handleScannedQRCode])
  useEffect(()=>{closeQRScanner()},[authUser?.uid,closeQRScanner])

  useEffect(() => {
    if (!authUser || !firestoreDb) return
    const params = new URLSearchParams(window.location.search)
    const linkedUsername = params.get('chater_user')
    if (!linkedUsername) return
    params.delete('chater_user')
    const remaining = params.toString()
    window.history.replaceState({}, '', window.location.pathname + (remaining ? `?${remaining}` : '') + window.location.hash)
    void openPublicProfileByUsername(linkedUsername)
  }, [authUser, openPublicProfileByUsername])

  const invalidateDirectorySearch=useCallback(()=>{
    usernameSearchRequest.current++;directoryInFlight.current=''
    window.clearTimeout(directoryTimer.current)
  },[])
  useEffect(() => {
    invalidateDirectorySearch()
    setDirectorySearch(null);setUsernameSearchBusy(false);setSearchNotice('')
    if(dialog!=='new-chat'&&dialog!=='search')return
    if(username.trim())directoryTimer.current=window.setTimeout(()=>{void handleUsernameSearch(username)},350)
    return invalidateDirectorySearch
  },[username,dialog,authUser,handleUsernameSearch,invalidateDirectorySearch])
  const handleDisplayNameChange = async (nextName: string) => {
    if (!authUser) throw new Error('Sign in to edit your profile name.')
    const normalized = nextName.trim().replace(/\s+/g, ' ')
    if (normalized.length < 2 || normalized.length > 50) throw new Error('Your profile name must be 2–50 characters.')
    if (normalized === (authUser.displayName || '')) return
    profileEditVersion.current++
    await updateProfile(authUser, { displayName: normalized })
    const db = firestoreDb
    if (db) {
      await runTransaction(db, async transaction => {
        transaction.set(doc(db, 'users', authUser.uid), {
          uid: authUser.uid, displayName: normalized, displayNameLower: normalizeContactDisplayName(normalized), updatedAt: serverTimestamp()
        }, { merge: true })
      })
    }
    setAuthUser({ ...authUser, displayName: normalized } as User)
  }
  const handleProfileDetailsChange = async (nextDetails: ProfileDetails) => {
    if (!authUser || !firestoreDb || !profileDetailsReady) throw new Error('Connect and reload to confirm your profile details before editing.')
    const normalized: ProfileDetails = {
      about: nextDetails.about.trim().replace(/\s+/g, ' '),
      location: nextDetails.location.trim().replace(/\s+/g, ' '),
      occupation: nextDetails.occupation.trim().replace(/\s+/g, ' '), visibility: nextDetails.visibility
    }
    if (normalized.about.length > 160) throw new Error('Your About description must be 160 characters or fewer.')
    if (normalized.location.length > 60) throw new Error('Location must be 60 characters or fewer.')
    if (normalized.occupation.length > 60) throw new Error('Occupation must be 60 characters or fewer.')
    const db = firestoreDb
    profileEditVersion.current++
    try {
      if(sameProfileDetails(normalized,profileDetails))return
      await saveProfileDetails(db,authUser.uid,profileDetails,normalized,()=>observedUser.current?.uid===authUser.uid)
      if(observedUser.current?.uid===authUser.uid)setProfileDetails(normalized)
    } catch (error) {
      const code = (error as { code?: string })?.code
      if (code === 'permission-denied') {
        throw new Error("Firebase blocked this profile update. The latest Chater Firestore security rules must be published in the chater-8f834 project. Open Firebase Console → Firestore Database → Rules, publish the rules from Chater's firestore.rules file, then try again.")
      }
      throw error
    }
  }
  const finishAccountClosure=async(user:User)=>{
    if(!firebaseAuth||observedUser.current?.uid!==user.uid){setClosureNotice('Account changed. Sign in to the account you are closing.');return}
    await deactivateCallPush(user).catch(()=>undefined)
    if(observedUser.current?.uid!==user.uid){setClosureNotice('Account changed. Sign in to the account you are closing.');return}
    try { await deleteUser(user) }
    catch { setClosureNotice('Your profile records were removed. Your sign-in account still exists. Enter your current password to finish closing it.');return }
    try {
      await accountSlotStore(firebaseAuth)?.forget(user.uid).catch(()=>undefined)
      clearInboxProfileCache(user.uid);clearAccountGroupDrafts(user.uid);clearAccountGroupAttachmentRecoveries(user.uid);clearAccountDirectDrafts(user.uid);try{window.localStorage.removeItem('chater:scheduled-chater-calls:'+user.uid)}catch{/* optional device data */}clearAccountDirectAttachmentRecovery(user.uid);clearAccountTabUploadResumes(user.uid);clearSavedNoteRecovery(user.uid);clearAccountPendingWallpapers(user.uid);clearForegroundMessageMode(user.uid);void clearBackgroundStyle(user.uid).catch(()=>undefined);void clearGroupReminders(user.uid).catch(()=>undefined)
      window.localStorage.removeItem(`chater:inbox:${user.uid}`)
      for(const key of Object.keys(window.localStorage))if(key.startsWith('chater:hidden-pending:'+user.uid+':'))window.localStorage.removeItem(key)
      window.localStorage.removeItem(`chater:profile:username:${user.uid}`)
      window.localStorage.removeItem(`${ACCENT_STORAGE_KEY}:${user.uid}`)
    } catch { /* Account deletion remains complete even if local cleanup is unavailable. */ }
    setClosureUser(null);setClosureNotice('');setAccountPassword('')
    setAuthUser(null)
    const savedAccent = readSavedAccent()
    setAccent(savedAccent)
    setCustomHex(savedAccent)
    setProfilePhotoUrl('')
    setProfileUsername('')
    setProfileDetails(emptyProfileDetails);setProfileDetailsReady(false)
    setPhotoNotice('')
    setActiveTab('Chats')
  }
  const handleAccountDeletion = async (password: string) => {
    profileEditVersion.current++
    if (!authUser || !firebaseAuth || !authUser.email) throw new Error('Sign in with an email account before deleting it.')
    if (!firestoreDb) throw new Error('Chater cannot connect to the account database. Try again when connected.')
    const credential = EmailAuthProvider.credential(authUser.email, password)
    await reauthenticateWithCredential(authUser, credential)
    // A completed profile cleanup is an explicit, durable recovery stage.
    const existingClosure=await getDocFromServer(doc(firestoreDb,'accountClosures',authUser.uid))
    if(observedUser.current?.uid!==authUser.uid)throw new Error('Account changed. Reopen Account settings to continue.')
    if(!isConfirmedClosureSnapshot(existingClosure))throw new Error('Account status could not be confirmed. Try again when connected.')
    if(existingClosure.exists()){
      setClosureUser(authUser);setAuthUser(null);setAccountPassword('');setDialog(null)
      await finishAccountClosure(authUser)
      return
    }
    // Refresh auth first, then require a fresh server membership check immediately before deleting any data.
    const idToken = await authUser.getIdToken(true)
    if(observedUser.current?.uid!==authUser.uid)throw new Error('Account changed. Reopen Account settings to continue.')
    const ownGroups = await getDocsFromServer(firestoreQuery(collection(firestoreDb, 'groups'), where('memberIds','array-contains',authUser.uid)))
    if(classifyClosureGroups(ownGroups,authUser.uid).some(item=>item.kind==='transfer')){
      throw new Error('Transfer ownership of any groups you own before deleting your Chater account.')
    }
    if(observedUser.current?.uid!==authUser.uid) throw new Error('Account changed. Reopen Account settings to continue.')
    // Delete this user's stored media first. If cleanup fails, stop here so
    // the Firestore profile and Firebase sign-in account remain available for retry.
    let cleanupResponse: Response
    try {
      cleanupResponse = await fetch(CHATER_ACCOUNT_DELETION_URL + '/delete-media', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + idToken }
      })
    } catch {
      throw new Error('Chater could not reach its secure media-cleanup service. Your account has not been deleted. Check your connection and try again.')
    }
    const cleanupResult = await cleanupResponse.json().catch(() => ({})) as { error?: string; success?: boolean }
    if (!cleanupResponse.ok || cleanupResult.success !== true) {
      throw new Error(cleanupResult.error || 'Chater could not confirm deletion of your profile pictures and Moments. Your account has not been deleted. Please try again later.')
    }
    const db = firestoreDb
    if(observedUser.current?.uid!==authUser.uid) throw new Error('Account changed. Reopen Account settings to continue.')
    setAvailabilityPreference({uid:authUser.uid,enabled:false})
    await setDoc(doc(db,'users',authUser.uid,'settings','availability'),{sharePresence:false,updatedAt:serverTimestamp()})
    const availabilitySessions=await getDocs(collection(db,'users',authUser.uid,'availability'))
    await Promise.all(availabilitySessions.docs.map(item=>deleteDoc(doc(db,'users',authUser.uid,'availability',item.id))))
    await deleteDoc(doc(db,'users',authUser.uid,'settings','privacy'))
    for (const group of ownGroups.docs) {
      const data = group.data()
      const ref = doc(db,'groups',group.id)
      if(data.ownerId===authUser.uid){
        if(canPhysicallyDeleteEmptyGroup(data))await deleteDoc(ref)
        else await updateDoc(ref,{memberIds:[],adminIds:[],updatedAt:serverTimestamp()})
      }else await commitGroupDeparture(db,authUser.uid,group.id,authUser.uid,Array.isArray(data.adminIds)&&data.adminIds.includes(authUser.uid))
    }
    // Remove this account's Moment records while the user is still authenticated.
    // Firestore rules only allow an owner to delete their own Moment documents.
    const momentsSnapshot = await getDocs(firestoreQuery(collection(db, 'moments'), where('uid', '==', authUser.uid)))
    const ownedMoments = momentsSnapshot.docs
    await Promise.all(ownedMoments.map(moment => deleteDoc(doc(db, 'moments', moment.id))))
    await deleteDoc(doc(db,'users',authUser.uid,'settings','momentAudience'))
    await deleteDoc(doc(db,'users',authUser.uid,'settings','callHistory'))
    await deleteHiddenCallPreferences(db,authUser.uid)
    await deleteChatLists(db,authUser.uid)
    // Firestore does not cascade deletes into subcollections. Remove private
    // contact and block links before deleting the profile document.
    const [contactSnapshot, blockedSnapshot, chatPreferencesSnapshot, inboxPreferencesSnapshot, mutedMomentSnapshot, groupMuteSnapshot, groupReadSnapshot, hiddenMessageSnapshot, directMuteSnapshot, noteSnapshot, ticketSnapshot] = await Promise.all([
      getDocs(collection(db, 'users', authUser.uid, 'contacts')),
      getDocs(collection(db, 'users', authUser.uid, 'blocked')),
      getDocs(collection(db, 'users', authUser.uid, 'chatPreferences')),
      getDocs(collection(db, 'users', authUser.uid, 'inboxPreferences')),
      getDocs(collection(db, 'users', authUser.uid, 'mutedMoments')),
      getDocs(collection(db, 'users', authUser.uid, 'groupMutes')),
      getDocs(collection(db, 'users', authUser.uid, 'groupReadStates')),
      getDocs(collection(db, 'users', authUser.uid, 'hiddenMessageStates')),
      getDocs(collection(db, 'users', authUser.uid, 'directMutes')),
      getDocs(collection(db, 'users', authUser.uid, 'notes')),
      getDocs(collection(db, 'users', authUser.uid, 'attachmentTickets'))
    ])
    await Promise.all([
      ...contactSnapshot.docs.map(contact => deleteDoc(doc(db, 'users', authUser.uid, 'contacts', contact.id))),
      ...blockedSnapshot.docs.map(block => deleteDoc(doc(db, 'users', authUser.uid, 'blocked', block.id))),
      ...chatPreferencesSnapshot.docs.map(preference => deleteDoc(doc(db, 'users', authUser.uid, 'chatPreferences', preference.id))),
      ...inboxPreferencesSnapshot.docs.map(preference => deleteDoc(doc(db, 'users', authUser.uid, 'inboxPreferences', preference.id))),
      ...mutedMomentSnapshot.docs.map(preference => deleteDoc(doc(db, 'users', authUser.uid, 'mutedMoments', preference.id))),
      ...groupMuteSnapshot.docs.map(preference => deleteDoc(doc(db, 'users', authUser.uid, 'groupMutes', preference.id))),
      ...groupReadSnapshot.docs.map(preference => deleteDoc(doc(db, 'users', authUser.uid, 'groupReadStates', preference.id))),
      ...hiddenMessageSnapshot.docs.map(preference => deleteDoc(doc(db, 'users', authUser.uid, 'hiddenMessageStates', preference.id))),
      ...directMuteSnapshot.docs.map(preference => deleteDoc(doc(db, 'users', authUser.uid, 'directMutes', preference.id))),
      ...noteSnapshot.docs.map(note => deleteDoc(doc(db,'users',authUser.uid,'notes',note.id))),
      ...ticketSnapshot.docs.map(ticket => deleteDoc(doc(db,'users',authUser.uid,'attachmentTickets',ticket.id)))
    ])
    // Direct conversation records belong to both participants. Account
    // closure must not erase the other participant's messages or transcript.
    // Server rules disallow physical deletion by either member; normal
    // sender-authorized retraction remains a separate message action.
    const profileRef = doc(db, 'users', authUser.uid)
    // The marker and removal must commit together. It contains no profile
    // details and prevents a stale client from recreating a closed profile.
    await deleteDoc(doc(db,'users',authUser.uid,'settings','availability'))
    await runTransaction(db, async transaction => {
      const closureRef=doc(db,'accountClosures',authUser.uid)
      const closure=await transaction.get(closureRef)
      const profile=await transaction.get(profileRef)
      const storedUsername=profile.data()?.username
      const usernameRef=typeof storedUsername==='string'&&/^[a-z0-9_]{3,20}$/.test(storedUsername)?doc(db,'usernames',storedUsername):null
      if (usernameRef) {
        const usernameSnapshot = await transaction.get(usernameRef)
        if (usernameSnapshot.exists() && usernameSnapshot.data()?.uid === authUser.uid) transaction.delete(usernameRef)
      }
      if(!closure.exists())transaction.set(closureRef,{profileRemovedAt:serverTimestamp()})
      transaction.delete(doc(db,'users',authUser.uid,'settings','groupInviteRate'))
      transaction.delete(doc(db,'users',authUser.uid,'settings','groupInvitePrivacy'))
      transaction.delete(doc(db,'users',authUser.uid,'settings','accountReportRate'))
      transaction.delete(doc(db,'users',authUser.uid,'settings','groupReportRate'))
      transaction.delete(doc(db,'users',authUser.uid,'settings','momentReportRate'))
      transaction.delete(doc(db,'users',authUser.uid,'settings','profileDetails'))
      transaction.delete(doc(db,'users',authUser.uid,'settings','signInActivity'))
      transaction.delete(profileRef)
    })
    authEpoch.current++
    setClosureUser(authUser);setAuthUser(null);setAccountPassword('');setDialog(null)
    await finishAccountClosure(authUser)
  }
  const handleProfilePhotoUpload = async (file: File) => {
    if (!authUser) { setPhotoNotice('Create an account first to save your profile picture.'); return }
    profileEditVersion.current++
    setPhotoBusy(true)
    setPhotoNotice('')
    try {
      await uploadPhotoForUser(authUser, file)
    } catch (error) {
      setPhotoNotice(error instanceof Error ? error.message : 'The picture could not be uploaded. Please try again.')
    } finally { setPhotoBusy(false) }
  }
  const tabHistoryRef = useRef<Tab[]>(['Chats'])
  const appBackStateRef = useRef({
    qrScannerOpen, qrDisplayOpen, momentViewerIndex, publicProfile,
    conversationTarget, savedMessagesOpen, accountPanel, accountBusy, securityPanel, dialog, activeTab
  })
  appBackStateRef.current = {
    qrScannerOpen, qrDisplayOpen, momentViewerIndex, publicProfile,
    conversationTarget, savedMessagesOpen, accountPanel, accountBusy, securityPanel, dialog, activeTab
  }
  useEffect(() => {
    const lastTab = tabHistoryRef.current[tabHistoryRef.current.length - 1]
    if (lastTab !== activeTab) tabHistoryRef.current.push(activeTab)
  }, [activeTab])

  const pageCopy = useMemo(() => ({
    Moments: { eyebrow: 'LIFE IN MOMENTS', title: 'Moments', description: 'Share a little piece of your day. Moments disappear after 24 hours.', action: 'Share a Moment', icon: CirclePlay },
    Groups: { eyebrow: 'YOUR PEOPLE, TOGETHER', title: 'Groups', description: 'Create group chats, bring people together, and share with everyone in the group.', action: 'Create a group', icon: Users },
    Calls: { eyebrow: 'CLOSER, WHEREVER YOU ARE', title: 'Calls', description: 'Your voice and video call history will appear here.', action: 'Start a call', icon: Phone }
  }), [])
  const momentGroups = useMemo<MomentGroup[]>(() => {
    const byOwner = new Map<string, MomentEntry[]>()
    moments.forEach(moment => {
      const ownerMoments = byOwner.get(moment.uid) || []
      ownerMoments.push(moment)
      byOwner.set(moment.uid, ownerMoments)
    })
    const groups = Array.from(byOwner.entries()).map(([uid, entries]) => {
      const ordered = [...entries].sort((left, right) => left.createdAt - right.createdAt)
      const latest = ordered[ordered.length - 1]
      const imagePreview = [...ordered].reverse().find(item => item.mediaType === 'image'&&!privateMomentParts(item.mediaUrl))
      return {
        uid,
        displayName: latest?.displayName || 'Chater member',
        photoURL: uid === authUser?.uid ? profilePhotoUrl : '',
        previewURL: imagePreview?.mediaUrl || '',
        moments: ordered
      }
    }).sort((left, right) => {
      const leftLatest = left.moments[left.moments.length - 1]?.createdAt || 0
      const rightLatest = right.moments[right.moments.length - 1]?.createdAt || 0
      return rightLatest - leftLatest
    })
    const ownGroup = groups.find(group => group.uid === authUser?.uid) || {
      uid: authUser?.uid || 'my-moments',
      displayName: authUser?.displayName || 'My Moments',
      photoURL: profilePhotoUrl,
      previewURL: '',
      moments: []
    }
    return [ownGroup, ...groups.filter(group => group.uid !== authUser?.uid)]
  }, [moments, authUser?.uid, authUser?.displayName, profilePhotoUrl])
  const visibleMomentGroups=useMemo(()=>momentGroups.filter(group=>showMutedMoments||!mutedMoments.includes(group.uid)),[momentGroups,mutedMoments,showMutedMoments])
  const activeMutedCount=momentGroups.filter(group=>mutedMoments.includes(group.uid)).length
  const closeMomentViewer = useCallback(() => setMomentViewerIndex(null), [])
  useEffect(()=>{closeMomentViewer()},[authUser?.uid,closeMomentViewer])
  useEffect(() => {
    if (showSplash) return

    const addAppBackEntry = () => {
      window.history.pushState({ chaterAppBackEntry: true }, '', window.location.href)
    }
    addAppBackEntry()

    const handleAndroidBack = () => {
      const nestedBack = new Event('chater:android-back', { cancelable: true })
      window.dispatchEvent(nestedBack)
      if (nestedBack.defaultPrevented) {
        addAppBackEntry()
        return
      }

      const current = appBackStateRef.current
      let handled = true
      if (current.accountBusy || (current.dialog==='moment'&&momentOperation.current)) {
        // A destructive account operation cannot be cancelled by hiding its dialog.
        addAppBackEntry()
        return
      }
      if (current.qrScannerOpen) {
        closeQRScanner()
      } else if (current.qrDisplayOpen) {
        setQrDisplayOpen(false)
      } else if (current.momentViewerIndex !== null) {
        setMomentViewerIndex(null)
      } else if (current.publicProfile) {
        setPublicProfile(null)
        setPublicProfileFromChat(false)
        setPublicProfileNotice('')
        setProfileBlockConfirmation(false)
        setProfileBlockNotice('')
      } else if (current.conversationTarget) {
        setConversationTarget(null)
      } else if (current.savedMessagesOpen) {
        setSavedMessagesOpen(false)
      } else if (current.accountPanel !== 'closed') {
        setAccountPanel(current.accountPanel === 'choices' ? 'closed' : 'choices')
        setAccountNotice('')
        setAccountPassword('')
      } else if (current.securityPanel) {
        setSecurityPanel(false)
        setSecurityNotice('')
      } else if (current.dialog) {
        if(current.dialog==='moment'){momentSession.current=null;setMomentNotice('');setMomentStage(null)}
        setDialog(null)
      } else if (tabHistoryRef.current.length > 1) {
        tabHistoryRef.current.pop()
        const previousTab = tabHistoryRef.current[tabHistoryRef.current.length - 1] || 'Chats'
        const currentIndex = tabs.findIndex(item => item.label === current.activeTab)
        const previousIndex = tabs.findIndex(item => item.label === previousTab)
        if (previousIndex !== currentIndex) setSlideDirection(previousIndex > currentIndex ? 'forward' : 'backward')
        setActiveTab(previousTab)
      } else {
        handled = false
      }

      if (handled) addAppBackEntry()
    }

    window.addEventListener('popstate', handleAndroidBack)
    return () => window.removeEventListener('popstate', handleAndroidBack)
  }, [showSplash,closeQRScanner])

  if (showSplash) return <SplashScreen />
  if (!authReady) return <main className="startup-connection-screen" aria-label="Chater account connection">
    <header><BrandLogo className="brand-logo"/><strong>Chater</strong></header>
    <section aria-live="polite" role="status">{networkOnline?<MessageCircle size={34} aria-hidden="true"/>:<WifiOff size={34} aria-hidden="true"/>}<h1>{!networkOnline?'You’re offline':startupFailed?'Connection interrupted':'Connecting to your account'}</h1><p>{!networkOnline?'Your device reports no network. Chater will try restoring your account when connectivity returns. You do not need to sign out.':startupFailed?'An account connection could not be confirmed. Check your internet connection and retry. You do not need to sign out.':'Your chats will appear as soon as your account is restored. You do not need to sign out.'}</p><button type="button" className="primary-button" onClick={()=>{automaticStartupRetries.current=0;setStartupFailed(false);setStartupDelay(true);setStartupAttempt(n=>n+1)}}>Retry connection</button></section>
    <p className="startup-footer">from <strong>GOZIE</strong></p>
  </main>
  if(closureUser) return <main className="startup-connection-screen" lang={language} aria-label={t("Finish account deletion")}>
    <header><BrandLogo className="brand-logo"/><strong>Chater</strong></header>
    <section><ShieldCheck size={34} aria-hidden="true"/><h1>{t("Finish deleting your account")}</h1><p>{t("Your profile has been removed. The sign-in account still needs to be deleted. Enter your current password to finish. Shared chat records are retained.")}</p>
      <form className="registration-form closure-recovery-form" onSubmit={async event=>{event.preventDefault();if(accountBusy||!closureUser.email)return;setAccountBusy(true);setClosureNotice('');try{await reauthenticateWithCredential(closureUser,EmailAuthProvider.credential(closureUser.email,accountPassword));await finishAccountClosure(closureUser)}catch{setClosureNotice('Could not confirm your password or connection. Please try again.')}finally{setAccountBusy(false);setAccountPassword('')}}}>
        <label htmlFor="closure-password">{t("Current password")}<input id="closure-password" type="password" autoComplete="current-password" required value={accountPassword} disabled={accountBusy} onChange={event=>setAccountPassword(event.target.value)}/></label>
        <button className="primary-button" disabled={accountBusy||!accountPassword} type="submit">{t(accountBusy?'Finishing…':'Finish deletion')}</button>
        <button className="secondary-button" disabled={accountBusy} type="button" onClick={async()=>{if(!firebaseAuth)return;setAccountBusy(true);try{await signOut(firebaseAuth);setClosureUser(null);setAuthUser(null);setAccountPassword('');setClosureNotice('')}catch{setClosureNotice('Unable to sign out. Try again when connected.')}finally{setAccountBusy(false)}}}>{t("Sign out and finish later")}</button>
      </form>{closureNotice&&<p role="alert">{systemNotice(closureNotice)}</p>}
    </section><p className="startup-footer">from <strong>GOZIE</strong></p>
  </main>
  const openTab = (tab: Tab) => {
    if(accountBusy)return
    const currentIndex = tabs.findIndex(item => item.label === activeTab)
    const nextIndex = tabs.findIndex(item => item.label === tab)
    if (nextIndex !== currentIndex) setSlideDirection(nextIndex > currentIndex ? 'forward' : 'backward')
    setActiveTab(tab)
    setDialog(null)
    setMomentViewerIndex(null)
  }
  return <MediaDataSaverContext.Provider value={dataSaver}><main className="app-shell" inert={accountSwitching}>
    <a className="skip-link" href="#main-content"><span lang={language}>{t('Skip to main content')}</span></a>
    <aside className="desktop-rail">
      <div className="rail-brand"><BrandLogo className="brand-logo" /><span>Chater</span></div>
      <nav lang={language} aria-label={t('Main navigation')} className="rail-nav">{tabs.map(({label,icon:Icon}) => <button key={label} aria-current={activeTab===label ? 'page' : undefined} className={activeTab===label?'rail-link active':'rail-link'} onClick={()=>openTab(label)}><Icon size={19}/><span lang={language}>{t(label)}</span></button>)}</nav>
      <div className="rail-bottom"><button className="rail-link" onClick={()=>{setSecurityPanel(false);setDialog('settings')}}><Settings size={19}/><span lang={language}>{t('Settings')}</span></button><div className="rail-profile"><ProfileAvatar photoURL={profilePhotoUrl} displayName={authUser?.displayName}/><div><strong>{authUser?.displayName || 'Your profile'}</strong><small>{authUser ? 'Chater account' : 'Set up your account'}</small></div><MoreHorizontal size={18}/></div></div>
    </aside>
    <section className="main-column" id="main-content" tabIndex={-1}
      onTouchStart={event=>{
        const touch=event.touches[0]
        const target=event.target as HTMLElement
        touchStartRef.current=target && !target.closest('.group-thread') ? {x:touch.clientX,y:touch.clientY,target} : null
      }}
      onTouchEnd={event=>{
        const start=touchStartRef.current
        touchStartRef.current=null
        if(!start)return
        if(start.target.closest('button,a,input,textarea,select,label,[contenteditable="true"],.status-strip,.moment-story-overlay'))return
        const touch=event.changedTouches[0]
        const dx=touch.clientX-start.x
        const dy=touch.clientY-start.y
        if(Math.abs(dx)<65 || Math.abs(dx)<Math.abs(dy)*1.25)return
        const current=tabs.findIndex(item=>item.label===activeTab)
        const next=current+(dx<0?1:-1)
        if(next>=0 && next<tabs.length)openTab(tabs[next].label)
      }}>
      <header className={activeTab==='Moments' ? 'topbar moments-topbar' : 'topbar'}>
        {activeTab==='Moments'
          ? <div className="moments-top-title">Moments</div>
          : <div className="mobile-brand"><BrandLogo className="brand-logo" /><span>Chater</span></div>}
        <div className="topbar-title"><span className="eyebrow">CONNECT. CONVERSE. SHARE.</span><strong lang={language}>{t(activeTab)}</strong></div>
        <div className="top-actions"><button className="icon-button" lang={language} aria-label={t('Search')} onClick={()=>setDialog('search')}><Search size={20}/></button><button className="icon-button" lang={language} aria-label={t('More options')} onClick={()=>{setSecurityPanel(false);setDialog('settings')}}><MoreHorizontal size={21}/></button><button className="avatar-button" lang={language} aria-label={t('Your profile')} onClick={()=>openTab('You')}><ProfileAvatar className="top-avatar" photoURL={profilePhotoUrl} displayName={authUser?.displayName}/></button></div>
      </header>
      <OfflineNotice/>
      <SignInAlert activity={signInActivity} onReview={()=>{setSecurityPanel(true);setSecurityNotice('');setSecurityCurrentPassword('');setSecurityNewPassword('');setSecurityConfirmPassword('');setDialog('settings')}}/>
      {activeTab !== 'Groups' && activeTab !== 'You' && activeTab !== 'Moments' && <div className="section-search-wrap">
        <div className="chat-toolbar"><label className="search-box"><Search size={18}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder={t('Search conversations or @username')}/>{query&&<button lang={language} aria-label={t('Clear search')} onClick={()=>setQuery('')}><X size={15}/></button>}</label></div>
      </div>}
      <div key={activeTab} className={`content-wrap tab-slide tab-slide-${slideDirection}`}>
        {activeTab==='Chats' && <>
          <div className="filter-row unified-chat-filters" role="group" lang={language} aria-label={t('Chat filters')}>{filters.filter(item=>item!=='Drafts'||authUser?.emailVerified&&!accountSwitching).map(item=><button key={item} aria-pressed={!activeCustomList&&filter===item} className={!activeCustomList&&filter===item?'filter-chip selected':'filter-chip'} onClick={()=>{setListManagerOpen(false);setCustomList(null);setFilter(item)}} lang={language}>{t(item)}</button>)}{authUser&&<>{sharedLists.ready&&sharedLists.lists.map(list=><button type="button" key={'custom:'+list.key} className={activeCustomList===list.key?'filter-chip selected':'filter-chip'} aria-pressed={activeCustomList===list.key} onClick={()=>{setListManagerOpen(false);chooseCustomList(activeCustomList===list.key?null:list.key)}}>{list.name}</button>)}<button type="button" className="filter-chip chat-list-manage" aria-expanded={listManagerOpen} onClick={()=>{if(filter==='Groups'||filter==='Drafts'){setFilter('All');setCustomList(null)}setListManagerOpen(!listManagerOpen)}}><ListPlus size={15}/> <span lang={language}>{t('My lists')}</span></button></>}</div>
          {authUser&&filter==='All'&&!activeCustomList&&<button type="button" className="secondary-button saved-messages-entry" onClick={()=>setSavedMessagesOpen(true)}><span lang={language}>{t('Saved messages · Just for you')}</span></button>}
          {filter==='Groups'&&authUser?<DeferredSection key={'groups-filter:'+authUser.uid} label="Groups"><GroupsScreen key={'filter:'+authUser.uid} uid={authUser.uid} readReceiptsEnabled={readReceiptsEnabled} onOpenInvite={()=>openQRScanner(true)} groupMutes={groupAlerts} groupReads={groupReads} reminders={eventReminders} onActiveGroup={setActiveGroupId} requestedGroup={groupRequest?.uid===authUser.uid?groupRequest.id:undefined} onRequestConsumed={consumeGroupRequest}/></DeferredSection>:<ConversationList
            key={authUser?.uid||'guest'}
            filter={filter}
            customListId={activeCustomList}
            onCustomListChange={authUser?chooseCustomList:undefined}
            sharedLists={sharedLists}
            onSharedListRetry={()=>setListRetry(i=>i+1)}
            listManagerOpen={listManagerOpen}
            onListManagerOpenChange={setListManagerOpen}
            memberGroups={groupAlerts.memberGroups}
            groupsReady={groupAlerts.membershipReady}
            groupReads={groupReads}
            onOpenGroup={authUser?id=>{if(groupAlerts.membershipReady&&groupAlerts.memberGroups.some(g=>g.id===id)){setGroupRequest({uid:authUser.uid,id});openTab('Groups')}}:undefined}
            directMutes={directAlerts}
            verifiedDrafts={!!authUser?.emailVerified&&!accountSwitching}
            draftsVisible={!conversationTarget&&!savedMessagesOpen&&!dialog}
            onOpenSaved={authUser?()=>setSavedMessagesOpen(true):undefined}
            userId={authUser?.uid || null}
            search={query}
            onOpen={user=>setConversationTarget(user)}
            onStartConversation={()=>setDialog('new-chat')}
            onFindPeople={()=>setDialog('search')}
          />}
        </>}
        {activeTab==='Moments'&&<><h1 className="a11y-heading">{t("Moments")}</h1><p className="a11y-heading">{t("Share photos and videos that disappear after 24 hours.")}</p><MomentsScreen onPrivacy={authUser?()=>setDialog('moment-audience'):undefined} dataSaver={dataSaver} groups={visibleMomentGroups} seenIds={seenMomentIds} mutedCount={activeMutedCount} showingMuted={showMutedMoments} onShowMuted={()=>setShowMutedMoments(value=>!value)} userId={authUser?.uid || ''} photoURL={profilePhotoUrl} displayName={authUser?.displayName || 'My Moments'} onAdd={()=>{setMomentNotice('');setDialog(authUser ? 'moment' : 'login')}} onView={groupIndex=>{setMomentViewerUid(authUser?.uid||'');setMomentViewerIndex(groupIndex)}}/></>}
        {activeTab==='Groups'&&(authUser?<DeferredSection key={'groups-tab:'+authUser.uid} label="Groups"><GroupsScreen key={authUser.uid} uid={authUser.uid} readReceiptsEnabled={readReceiptsEnabled} onOpenInvite={()=>openQRScanner(true)} groupMutes={groupAlerts} groupReads={groupReads} reminders={eventReminders} onActiveGroup={setActiveGroupId} requestedGroup={groupRequest?.uid===authUser.uid?groupRequest.id:undefined} onRequestConsumed={consumeGroupRequest}/></DeferredSection>:<FeatureEmpty data={pageCopy.Groups} onAction={()=>setDialog('login')}/>)}
        {activeTab==='Calls'&&<CallsScreen key={(authUser?.uid||'guest')+':'+callRecentEpoch} uid={authUser?.uid} blocked={blockedUserIds} onCall={(target,kind)=>setCallRequest({target,kind,requestId:Date.now()})} scheduledCalls={scheduledCalls} scheduledOwner={scheduledCallUid} onRemoveScheduled={removeScheduledCall} onStartCall={()=>setDialog('call')} onScheduleCall={()=>setDialog('schedule')} favoritesBlocksReady={directAlerts.blockReady} favoritesBlocked={[...new Set([...blockedUserIds,...directAlerts.blocked])]} onManageFavorites={()=>{setCustomList(null);setFilter('All');openTab('Chats')}}/>}
        {activeTab==='You'&&<ProfileScreen detailsReady={profileDetailsReady} profileSyncPending={profileSyncPending} user={authUser} photoURL={profilePhotoUrl} username={profileUsername} details={profileDetails} onShowQr={()=>{setQrCopied(false);setQrDisplayOpen(true)}} onUsernameChange={handleUsernameChange} onDisplayNameChange={handleDisplayNameChange} onDetailsChange={handleProfileDetailsChange} onPhotoUpload={handleProfilePhotoUpload} photoBusy={photoBusy} photoNotice={photoNotice} onSettings={()=>{setSecurityPanel(false);setDialog('settings')}} onSecurity={()=>{setSecurityPanel(true);setSecurityNotice('');setSecurityCurrentPassword('');setSecurityNewPassword('');setSecurityConfirmPassword('');setDialog('settings')}} onRegister={()=>{setRegistrationNotice('');setDialog('register')}} onLogin={()=>{setLoginNotice('');setDialog('login')}}/>}
      </div>
    </section>
    {activeTab==='Chats'&&<button className="compose-button" lang={language} aria-label={t('Start a new chat')} onClick={()=>setDialog('new-chat')}><Plus size={25}/></button>}
    {activeTab==='Moments'&&<button className="compose-button compose-moment" lang={language} aria-label={t('Add a moment')} onClick={()=>{setMomentNotice('');setDialog(authUser?'moment':'login')}}><Camera size={24}/><span className="compose-plus"><Plus size={15}/></span></button>}
    {callLinkCode&&!dialog&&<ReceivedCallInvitation key={callLinkCode+':'+(authUser?.uid||'guest')} code={callLinkCode} uid={authUser?.emailVerified?authUser.uid:null} blocked={blockedUserIds} onClose={dismissCallLink} onSignIn={()=>setDialog('login')} onCall={(target,kind,code)=>{dismissCallLink();openTab('Calls');setCallRequest({target,kind,requestId:Date.now(),inviteCode:code})}}/>}
    {inviteLinkCode&&!dialog&&<GroupJoinLink key={inviteLinkCode+':'+(authUser?.uid||'guest')} code={inviteLinkCode} uid={authUser?.uid||null} onClose={dismissInviteLink} onSignIn={()=>setDialog('login')} onOpen={()=>{dismissInviteLink();openTab('Groups')}}/>}
    {dialog==='moment-audience' && authUser && <MomentAudienceSettings key={'moment-audience:'+authUser.uid} uid={authUser.uid} onClose={()=>setDialog(null)}/>}
    {dialog==='moment' && authUser && <MomentComposer key={authUser.uid} busy={momentBusy} stage={momentStage} online={networkOnline} allowStop={momentBusy&&!!momentStage&&!momentSession.current?.hasCommitAttempted()} onStop={cancelMomentUpload} notice={momentNotice} onClose={closeMomentComposer} onShare={handleShareMoment}/>}

    {activeTab==='Calls'&&<button className="compose-button compose-call" lang={language} aria-label={t('Make a call')} onClick={()=>setDialog('call')}><Phone size={24}/><span className="compose-plus"><Plus size={15}/></span></button>}
    <div id="chater-group-overlay-root"/>
    <nav className="bottom-nav" lang={language} aria-label={t('Main navigation')}>{tabs.map(({label,icon:Icon})=><button key={label} aria-current={activeTab===label ? 'page' : undefined} className={activeTab===label?'nav-item active':'nav-item'} onClick={()=>openTab(label)}><Icon size={21} strokeWidth={activeTab===label?2.3:1.8}/><span lang={language}>{t(label)}</span></button>)}</nav>
    {dialog && dialog !== 'moment' && dialog !== 'moment-audience' && <div className="dialog-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget&&!accountBusy)setDialog(null)}}><section className={dialog==='search'?'dialog-card people-search-screen full-screen-dialog':dialog==='new-chat'?'dialog-card new-chat-screen full-screen-dialog':'dialog-card'} role="dialog" aria-modal="true" aria-labelledby="dialog-title">{dialog==='new-chat'||dialog==='search'?<><h2 id="dialog-title" className="a11y-heading">{dialog==='new-chat'?t('Start a conversation'):t('Find people')}</h2><div className="people-search-toolbar"><button className="icon-button people-search-back" type="button" lang={language} aria-label={t('Back')} onClick={()=>setDialog(null)}><ArrowLeft size={21}/></button><label className="search-box dialog-search people-search-input"><input autoFocus lang={language} aria-label={t('Search names or username')} maxLength={51} value={username} onChange={e=>{setUsername(e.target.value.replace(/^@/,''));setSearchNotice('');setShowAllPeopleResults(false)}} placeholder={t('Search')}/>{username&&<button className="people-search-clear" lang={language} aria-label={t('Clear search')} type="button" onClick={()=>{setUsername('');setSearchNotice('');setShowAllPeopleResults(false)}}><X size={17}/></button>}<button className="people-search-icon" type="button" aria-label="Search people" disabled={!username.trim()||usernameSearchBusy} onClick={()=>{setShowAllPeopleResults(true);if(directorySearch?.term!==peopleSearchTerm(username)||searchNotice)void handleUsernameSearch(username)}}><Search size={20}/></button></label><button className="icon-button people-qr-scan" type="button" aria-label="Scan Chater QR code" title="Scan Chater QR code" onClick={()=>openQRScanner(false)}><QrCode size={20}/></button></div>{authUser&&<button className="contact-sync-trigger" type="button" aria-expanded={contactSyncExpanded} onClick={()=>{setContactSyncExpanded(open=>!open);setContactSyncNotice('')}}><Users size={17}/>{contactSyncExpanded?'Hide contact sync':'Sync contacts'}</button>}{contactSyncExpanded&&<section className="contact-sync-panel" aria-label="Contact synchronization"><div className="contact-sync-intro"><strong>Find people from your contacts</strong><p>The names you select are sent to Chater only as exact-match search terms against public profile names. Phone numbers, email addresses and contact photos are not requested or stored.</p><p>Names are not unique, so results are only possible matches. Open a profile and confirm it is the right person before adding them.</p></div><button className="primary-button contact-sync-action" type="button" disabled={contactSyncBusy} onClick={()=>void handleContactSync()}>{contactSyncBusy?'Checking selected names…':'Choose contacts'}</button>{contactSyncNotice&&<p className="contact-sync-notice" role="status">{contactSyncNotice}</p>}{savedContactsBusy&&<p className="search-progress" role="status">Loading your Chater contacts…</p>}{savedContacts.length>0&&<div className="contact-sync-list"><strong>Your Chater contacts</strong><div className="username-search-results">{savedContacts.map(contact=><button type="button" className="username-search-result" key={contact.uid} onClick={()=>void openPublicProfile(contact)} aria-label={`View ${contact.displayName} profile`}><ProfileAvatar photoURL={contact.photoURL} displayName={contact.displayName} className="username-search-avatar"/><div><strong>{contact.displayName}</strong><span>@{contact.username}</span></div><ChevronRight size={18} aria-hidden="true"/></button>)}</div></div>}{contactMatches.length>0&&<div className="contact-sync-list"><strong>Possible matches</strong>{contactMatches.map(group=><div className="contact-match-group" key={normalizeContactDisplayName(group.contactName)}><span>{group.contactName}</span>{group.matches.length>0?<div className="username-search-results">{group.matches.map(match=><button type="button" className="username-search-result" key={match.uid} onClick={()=>void openPublicProfile(match)} aria-label={`Review possible match ${match.displayName}`}><ProfileAvatar photoURL={match.photoURL} displayName={match.displayName} className="username-search-avatar"/><div><strong>{match.displayName}</strong><span>@{match.username}</span></div><ChevronRight size={18} aria-hidden="true"/></button>)}</div>:<p>No exact public display-name match. Search by username instead.</p>}</div>)}</div>}</section>}</>:<div className="dialog-head"><div><p className="eyebrow">CHATER</p><h2 id="dialog-title" lang={dialog==='call'||dialog==='schedule'?language:undefined}>{dialog==='register'?'Create your account':dialog==='login'?'Sign in':dialog==='recover'?'Reset your password':dialog==='call'?t('Make a call'):dialog==='schedule'?t('Schedule a call'):dialog==='notifications'?t('Notifications'):dialog==='help'?t('Help'):t('Settings')}</h2></div><button className="icon-button" lang={language} aria-label={t('Close')} disabled={accountBusy} onClick={()=>setDialog(null)}><X size={20}/></button></div>}{dialog==='call'?<CallComposer uid={authUser?.uid} blocked={blockedUserIds} onCall={(target,kind)=>{setDialog(null);setCallRequest({target,kind,requestId:Date.now()})}}/>:dialog==='schedule'?<ScheduleComposer key={scheduledCallUid||'guest'} uid={scheduledCallUid||undefined} blocked={blockedUserIds} onSave={handleScheduleCall}/>:dialog==='notifications'?<><CallNotificationSettings user={authUser}/><MessageNotificationSettings user={authUser}/><MomentNotificationSettings uid={authUser?.emailVerified?authUser.uid:''}/></>:dialog==='help'?<ChaterHelp db={firestoreDb} uid={authUser?.emailVerified?authUser.uid:''} onNotifications={()=>setDialog('notifications')} onBack={()=>{setSecurityPanel(false);setDialog('settings')}}/>:dialog==='settings'?<>{!securityPanel&&<><InterfaceLanguageSettings onChange={changeLanguage} saveFailed={languageSaveFailed}/><section className="theme-settings" aria-labelledby="theme-title"><div className="accent-settings-heading"><h3 id="theme-title"><span lang={language}>{t('Appearance')}</span></h3><span>{theme === 'system' ? t('Follows device') : theme === 'light' ? t('Light mode') : t('Dark mode')}</span></div><label className="theme-select-label" htmlFor="theme-preference" lang={language}>{t('General theme')}</label><select lang={language} id="theme-preference" className="theme-select" value={theme} onChange={e=>setTheme(e.target.value as ThemePreference)}><option value="dark">{t('Dark')}</option><option value="light">{t('Light')}</option><option value="system">{t('System')}</option></select><p className="accent-help"><span lang={language}>{t('Your general theme is saved to this Chater account and follows the account when you sign in on another phone.')}</span></p>{appearanceNotice&&<p className="appearance-notice" role="status">{appearanceNotice}</p>}</section><section className="wallpaper-settings" aria-labelledby="wallpaper-title"><div className="accent-settings-heading"><h3 id="wallpaper-title"><span lang={language}>{t('General chat theme')}</span></h3><span>{visibleWallpaperImage ? 'Photo wallpaper' : wallpapers.find(item => item.id === wallpaper)?.name}</span></div><p className="accent-help">Choose a wallpaper for all your personal conversations. A wallpaper set inside an individual chat takes priority for that chat.</p><div className="wallpaper-options" role="group" aria-label="Choose a general chat wallpaper">{wallpapers.map(item=><button key={item.id} type="button" className={!visibleWallpaperImage && wallpaper === item.id ? 'wallpaper-option selected' : 'wallpaper-option'} data-wallpaper={item.id} aria-label={item.name} aria-pressed={!visibleWallpaperImage && wallpaper === item.id} onClick={()=>{setWallpaper(item.id);clearGeneralWallpaper()}}><span className="wallpaper-swatch"/><small>{item.name}</small></button>)}</div><div className="chat-wallpaper-preview" data-wallpaper={wallpaper} aria-label="General chat theme preview" style={visibleWallpaperImage ? {backgroundImage:`linear-gradient(#0003,#0003), url("${visibleWallpaperImage}")`,backgroundSize:'cover',backgroundPosition:'center'} : undefined}><span className="preview-day">TODAY</span><div className="preview-message received">Your conversations, your style.</div><div className="preview-message sent">Choose a wallpaper you like.</div></div><div className="wallpaper-image-controls"><input ref={wallpaperInputRef} className="wallpaper-hidden-input" type="file" accept="image/*" aria-label="Choose general wallpaper image" disabled={!authUser||wallpaperUploadBusy} onChange={event=>{const file=event.target.files?.[0];if(file)void handleGeneralWallpaperUpload(file);event.currentTarget.value=''}}/><button type="button" className="secondary-button" disabled={!authUser||wallpaperUploadBusy} onClick={()=>wallpaperInputRef.current?.click()}><ImagePlus size={17}/>{wallpaperUploadBusy?'Uploading image…':visibleWallpaperImage?'Change wallpaper image':'Add image as general theme'}</button>{visibleWallpaperImage&&<button type="button" className="text-button" onClick={clearGeneralWallpaper}>Remove image</button>}{generalPendingWallpaper&&!wallpaperUploadBusy&&<button type="button" className="secondary-button" onClick={()=>void retryGeneralWallpaper()}>Retry sync</button>}</div><p className="accent-help">Photos are resized on your device, applied immediately, and then synced to your account. If syncing fails, retry using the saved local preview. Choose an image up to 30 MB.</p></section><section className="bubble-settings" aria-labelledby="bubble-title"><div className="accent-settings-heading"><h3 id="bubble-title"><span lang={language}>{t('Message bubbles')}</span></h3><span>{bubbleStyles.find(item => item.id === bubbleStyle)?.name}</span></div><p className="accent-help">This changes the shape of your actual sent and received message bubbles, not only this preview.</p><div className="bubble-style-options" role="group" aria-label="Choose a message bubble style">{bubbleStyles.map(item=><button key={item.id} type="button" className={bubbleStyle === item.id ? 'bubble-style-option selected' : 'bubble-style-option'} aria-label={item.name} aria-pressed={bubbleStyle === item.id} onClick={()=>setBubbleStyle(item.id)}><span className="bubble-style-sample" data-bubble-style={item.id}><i/><b/></span><small>{item.name}</small></button>)}</div><div className="bubble-preview" data-bubble-style={bubbleStyle} aria-label="Message bubble preview"><span className="bubble-preview-incoming">Hey! How's your day?</span><span className="bubble-preview-outgoing">Going well, thanks!</span></div></section><section className="accent-settings" aria-labelledby="accent-title"><div className="accent-settings-heading"><h3 id="accent-title"><span lang={language}>{t('Accent colour')}</span></h3><span>{accentPresets.find(item=>item.value===accent)?.name ?? 'Custom'}</span></div><div className="accent-palette" role="group" aria-label="Choose an accent colour">{accentPresets.map(item=><button key={item.value} type="button" className="accent-swatch" style={{'--swatch':item.value} as React.CSSProperties} aria-label={item.name} aria-pressed={accent===item.value} onClick={()=>{setAccent(item.value);setCustomHex(item.value);setCustomHexNotice('')}}><span/></button>)}</div><p className="accent-help"><span lang={language}>{t('Choose a colour to personalize buttons, highlights and active navigation.')}</span></p><div className="custom-accent"><label htmlFor="custom-accent-hex"><span lang={language}>{t('Custom HEX colour')}</span></label><div className="custom-accent-controls"><input id="custom-accent-hex" type="text" inputMode="text" autoCapitalize="characters" maxLength={9} value={customHex} onChange={e=>{setCustomHex(e.target.value);setCustomHexNotice('')}} placeholder="#RRGGBB or #RRGGBBAA" aria-describedby="custom-accent-help"/><button type="button" className="secondary-button" disabled={!normalizedCustomHex} onClick={()=>{setAccent(normalizedCustomHex.toLowerCase());setCustomHex(normalizedCustomHex.toLowerCase());setCustomHexNotice('Custom accent colour applied.')}}><span lang={language}>{t('Apply')}</span></button></div><p id="custom-accent-help" className="accent-help">Enter a six- or eight-digit HEX value, with or without #.</p>{customHexNotice&&<p className="custom-accent-notice" role="status">{customHexNotice}</p>}</div></section><section className="theme-settings" aria-labelledby="data-usage-title"><div className="accent-settings-heading"><h3 id="data-usage-title"><span lang={language}>{t('Data usage')}</span></h3><span>{dataSaver?t('Data saver on'):t('Standard')}</span></div><label className="group-check"><input type="checkbox" checked={dataSaver} onChange={e=>changeDataSaver(e.target.checked)}/><span lang={language}>{t('Data saver for chat media and Moments')}</span></label><p className="accent-help"><span lang={language}>{t('When enabled, chat photos, video, voice messages and Moments wait until you tap to load them. Standard mode automatically previews only nearby chat files up to 1 MB; larger chat files wait for a tap. This choice stays on this device.')}</span></p></section><div className="settings-list"><button onClick={()=>{setDialog(null);openTab('You')}}><UserRound/> <span lang={language}>{t('Profile')}</span> <ChevronRight/></button><button onClick={()=>setDialog('notifications')}><Bell/> <span lang={language}>{t('Notifications')}</span> <ChevronRight/></button><button onClick={()=>{setSecurityPanel(true);setSecurityNotice('');setSecurityCurrentPassword('');setSecurityNewPassword('');setSecurityConfirmPassword('')}}><ShieldCheck/> <span lang={language}>{t('Privacy and security')}</span> <ChevronRight/></button><button onClick={()=>setDialog('help')}><HelpCircle/> <span lang={language}>{t('Help')}</span> <ChevronRight/></button><button onClick={()=>{setAccountPanel('choices');setAccountNotice('');setAccountPassword('')}}><Settings/> <span lang={language}>{t('Account')}</span> <ChevronRight/></button></div></>}{securityPanel&&<section className="account-settings-panel security-settings-panel" lang={language} aria-label={t("Privacy and security settings")}>
  <div className="dialog-head"><div><p className="eyebrow">{t("ACCOUNT PROTECTION")}</p><h3>{t("Privacy and security")}</h3></div><button className="icon-button" aria-label={t("Close security settings")} onClick={()=>{setSecurityPanel(false);setSecurityNotice('')}}><X size={18}/></button></div>
  <div className="security-status-card"><div><strong>{t("Email address")}</strong><span>{authUser?.email || t('No email address available')}</span></div><span className={authUser?.emailVerified?'security-status verified':'security-status pending'}>{t(authUser?.emailVerified?'Verified':'Not verified')}</span></div>
  <div className="security-divider"/>
  {!authUser?.emailVerified&&<div className="security-action-row"><p className="accent-help">{t("Verify your email to help protect your account and confirm that you control this address.")}</p><button className="secondary-button" type="button" disabled={securityVerificationBusy||!authUser} onClick={async()=>{if(!authUser)return;setSecurityVerificationBusy(true);setSecurityNotice('');try{await sendEmailVerification(authUser);setSecurityNoticeType('success');setSecurityNotice('A verification email has been sent. Check your inbox and Spam or Junk folder.')}catch(error){const code=(error as {code?:string})?.code;setSecurityNoticeType('error');setSecurityNotice(code==='auth/too-many-requests'?'Too many requests. Wait before trying again.':'We could not send the verification email. Check your connection and try again.')}finally{setSecurityVerificationBusy(false)}}}>{t(securityVerificationBusy?'Sending…':'Resend verification email')}</button></div>}
  <div className="security-divider"/>
  <SignInActivity activity={signInActivity}/>
  <div className="security-divider"/>
  <h4>{t("Online and last seen")}</h4>
  <label className="group-check"><input type="checkbox" checked={availabilityEnabled} disabled={!authUser||!availabilityPreference||availabilitySaving} onChange={e=>void changeAvailability(e.target.checked)}/> {t("Share my online and last-seen status")}</label>
  <p className="accent-help">{t("Only people you have an established chat with can see your availability. Blocked members and strangers cannot see it. Disable this to hide both statuses. Both people need a current version of Chater; the status appears under the contact name when available.")}</p>
  <div className="security-divider"/>
  <h4>{t("Read receipts")}</h4>
  <label className="group-check"><input type="checkbox" checked={readReceiptsEnabled} disabled={!authUser||!readReceiptPreference||receiptSaving} onChange={event=>{
    if(!authUser||!firestoreDb)return
    const enabled=event.target.checked, uid=authUser.uid
    setReceiptSaving(true);setReadReceiptPreference({uid,enabled})
    void setDoc(doc(firestoreDb,'users',uid,'settings','privacy'),{readReceipts:enabled,updatedAt:serverTimestamp()}).catch(()=>{
      setReadReceiptPreference({uid,enabled:!enabled});setSecurityNoticeType('error');setSecurityNotice('Read receipt setting could not be saved.')
    }).finally(()=>setReceiptSaving(false))
  }}/> {t("Send and show private-chat read receipts")}</label>
  <p className="accent-help">{t("If disabled, new private-chat read receipts are not shared and you cannot see others' read indicators.")}</p>
  <div className="security-divider"/>
  {authUser?.emailVerified&&firestoreDb&&<><GroupInvitePrivacy key={authUser.uid} db={firestoreDb} uid={authUser.uid} online={networkOnline}/><div className="security-divider"/></>}
  <h4>{t("Change password")}</h4>
  <p className="accent-help">{t("Confirm your current password, then choose a new password with at least 8 characters.")}</p>
  <form className="registration-form security-password-form" onSubmit={async event=>{event.preventDefault();setSecurityNotice('');if(!authUser||!authUser.email){setSecurityNoticeType('error');setSecurityNotice('Sign in with an email account before changing your password.');return}if(securityNewPassword.length<8){setSecurityNoticeType('error');setSecurityNotice('Your new password must contain at least 8 characters.');return}if(securityNewPassword!==securityConfirmPassword){setSecurityNoticeType('error');setSecurityNotice('The new passwords do not match.');return}if(securityCurrentPassword===securityNewPassword){setSecurityNoticeType('error');setSecurityNotice('Choose a new password different from your current password.');return}setSecurityBusy(true);try{const credential=EmailAuthProvider.credential(authUser.email,securityCurrentPassword);await reauthenticateWithCredential(authUser,credential);await updatePassword(authUser,securityNewPassword);signInActivity.retry();setSecurityCurrentPassword('');setSecurityNewPassword('');setSecurityConfirmPassword('');setSecurityNoticeType('success');setSecurityNotice('Your password has been changed successfully.')}catch(error){const code=(error as {code?:string})?.code;setSecurityNoticeType('error');const messages:Record<string,string>={'auth/invalid-credential':'Your current password is incorrect. Check it and try again.','auth/wrong-password':'Your current password is incorrect. Check it and try again.','auth/weak-password':'Choose a stronger password with at least 8 characters.','auth/too-many-requests':'Too many attempts. Wait a little before trying again.','auth/requires-recent-login':'Please sign out and sign in again, then retry the password change.','auth/network-request-failed':'Network connection failed. Check your connection and try again.'};setSecurityNotice(messages[code||'']||'We could not change your password. Please check your details and try again.')}finally{setSecurityBusy(false)}}}>
    <label htmlFor="security-current-password">{t("Current password")}<input id="security-current-password" type="password" autoComplete="current-password" required value={securityCurrentPassword} onChange={event=>{setSecurityCurrentPassword(event.target.value);setSecurityNotice('')}}/></label>
    <label htmlFor="security-new-password">{t("New password")}<input id="security-new-password" type="password" autoComplete="new-password" minLength={8} required value={securityNewPassword} onChange={event=>{setSecurityNewPassword(event.target.value);setSecurityNotice('')}}/></label>
    <label htmlFor="security-confirm-password">{t("Confirm new password")}<input id="security-confirm-password" type="password" autoComplete="new-password" minLength={8} required value={securityConfirmPassword} onChange={event=>{setSecurityConfirmPassword(event.target.value);setSecurityNotice('')}}/></label>
    <button className="primary-button" type="submit" disabled={securityBusy||!authUser}>{t(securityBusy?'Updating password…':'Change password')}</button>
  </form>
  {securityNotice&&<p className={securityNoticeType==='success'?'dialog-notice security-success':'dialog-notice'} role="status">{systemNotice(securityNotice)}</p>}
</section>}{accountPanel!=='closed'&&<section className="account-settings-panel" lang={language} aria-label={t("Account actions")}><div className="dialog-head"><div><p className="eyebrow">{t("ACCOUNT CONTROL")}</p><h3>{t(accountPanel==='choices'?'Account actions':accountPanel==='signout'?'Sign out?':'Delete your account?')}</h3></div><button className="icon-button" aria-label={t("Back to settings")} disabled={accountBusy} onClick={()=>{setAccountPanel('closed');setAccountNotice('');setAccountPassword('')}}><X size={18}/></button></div>{accountPanel==='choices'?<><AccountSwitcher user={authUser} store={accountSlotStore(firebaseAuth)} onChange={handleAccountSwitch}/><div className="settings-list"><button onClick={()=>setAccountPanel('signout')}>{t("Sign out")} <ChevronRight/></button><button onClick={()=>setAccountPanel('delete')}>{t("Delete account")} <ChevronRight/></button></div></>:accountPanel==='signout'?<><p className="dialog-copy">{t("Are you sure you want to sign out of your account?")}</p><p className="accent-help">{t("Other saved accounts remain available on this device.")}</p><div className="dialog-actions"><button className="secondary-button" onClick={()=>setAccountPanel('choices')}>{t("Cancel")}</button><button className="primary-button" disabled={accountBusy} onClick={async()=>{if(!firebaseAuth)return;setAccountBusy(true);setAccountNotice('');try{authEpoch.current++;void deactivateCallPush(authUser).catch(()=>undefined);if(authUser){clearInboxProfileCache(authUser.uid);clearAccountGroupAttachmentRecoveries(authUser.uid);clearAccountDirectAttachmentRecovery(authUser.uid);clearAccountTabUploadResumes(authUser.uid);clearAccountDirectCaptions(authUser.uid);clearSavedNoteRecovery(authUser.uid)}if(authUser)await accountSlotStore(firebaseAuth)?.forget(authUser.uid);await signOut(firebaseAuth);setAuthUser(null);setProfilePhotoUrl('');setProfileUsername('');setProfileDetails(emptyProfileDetails);setProfileDetailsReady(false);setPhotoNotice('');setLoginPassword('');setLoginNotice('');setAccountPanel('closed');setDialog(null);const savedAccent=readSavedAccent();setAccent(savedAccent);setCustomHex(savedAccent);}catch{setAccountNotice('We could not sign you out. Check your connection and try again.')}finally{setAccountBusy(false)}}}>{t(accountBusy?'Signing out…':'Yes, sign out')}</button></div></>:<><p className="dialog-copy">{t("This action is permanent. Chater will remove your profile, username reservation, private account data and owned media, then delete your sign-in account. A minimal account-closure record prevents old app versions from restoring the profile. Other participants retain shared message records; files you uploaded may no longer be available. Enter your current password to confirm.")}</p>{firestoreDb&&authUser?.emailVerified&&<AccountClosureReadiness key={authUser.uid} db={firestoreDb} uid={authUser.uid} online={networkOnline} disabled={accountBusy} isCurrent={()=>observedUser.current?.uid===authUser.uid&&firebaseAuth?.currentUser?.uid===authUser.uid&&!accountSwitchingRef.current}/>}<form className="registration-form" onSubmit={async event=>{event.preventDefault();setAccountNotice('');if(!accountPassword){setAccountNotice('Enter your current password to continue.');return}setAccountBusy(true);try{await handleAccountDeletion(accountPassword);setAccountPanel('closed');setDialog(null);setAccountPassword('')}catch(error){setAccountNotice(error instanceof Error?error.message:'We could not delete your account. Please try again.')}finally{setAccountBusy(false)}}}><label htmlFor="settings-delete-password">{t("Current password")}<input id="settings-delete-password" type="password" autoComplete="current-password" required value={accountPassword} onChange={event=>{setAccountPassword(event.target.value);setAccountNotice('')}}/></label><div className="dialog-actions"><button className="secondary-button" type="button" disabled={accountBusy} onClick={()=>setAccountPanel('choices')}>{t("Cancel")}</button><button className="primary-button" type="submit" disabled={accountBusy}>{t(accountBusy?'Deleting…':'Permanently delete')}</button></div></form></>}{accountNotice&&<p className="dialog-notice" role="alert">{systemNotice(accountNotice)}</p>}</section>}</>:dialog==='register'?<form className="registration-form" onSubmit={async e=>{
      e.preventDefault()
      setRegistrationNotice('')
      const validUsername=/^[a-z0-9_]{3,20}$/.test(registrationUsername)
      if(!validUsername){setRegistrationNotice('Username must be 3–20 characters using lowercase letters, numbers or underscores.');return}
      if(registrationPassword.length<8){setRegistrationNotice('Choose a password with at least 8 characters.');return}
      if(registrationPassword!==registrationConfirm){setRegistrationNotice('Your passwords do not match.');return}
      if(!firebaseAuth){setRegistrationNotice('Firebase is not configured correctly. Please try again later.');return}
      setRegistrationBusy(true)
      registrationInProgress.current = true
      try {
        const credential = await createUserWithEmailAndPassword(firebaseAuth, registrationEmail.trim(), registrationPassword)
        if (!firestoreDb) throw new Error('Chater could not connect to the username service. Please try again later.')
        const usernameRef = doc(firestoreDb, 'usernames', registrationUsername)
        const userProfileRef = doc(firestoreDb, 'users', credential.user.uid)
        try {
          await runTransaction(firestoreDb, async transaction => {
            const usernameSnapshot = await transaction.get(usernameRef)
            if (usernameSnapshot.exists()) {
              throw Object.assign(new Error('That username is already taken. Choose another username.'), { code: 'chater/username-taken' })
            }
            transaction.set(usernameRef, { uid: credential.user.uid, username: registrationUsername, createdAt: serverTimestamp() })
            transaction.set(userProfileRef, { uid: credential.user.uid, username: registrationUsername, usernameLower: registrationUsername.toLowerCase(), displayName: registrationName.trim(), displayNameLower: normalizeContactDisplayName(registrationName), createdAt: serverTimestamp() }, { merge: true })
          })
        } catch (reservationError) {
          await deleteDoc(userProfileRef).catch(() => undefined)
          await deleteUser(credential.user).catch(() => undefined)
          throw reservationError
        }
        await updateProfile(credential.user, { displayName: registrationName.trim() })
        try { window.localStorage.setItem(`chater:profile:username:${credential.user.uid}`, registrationUsername) } catch { /* Username can be entered again after sign-in. */ }
        await sendEmailVerification(credential.user)
        await signOut(firebaseAuth)
        setAuthUser(null)
        setProfilePhotoUrl('')
        setProfileUsername('')
        setRegistrationPassword('')
        setRegistrationConfirm('')
        setLoginEmail(registrationEmail.trim())
        setLoginPassword('')
        setLoginNotice(`Your account has been created. We sent a verification link to ${registrationEmail.trim()}. Check your inbox and, if you cannot find it, check your Spam or Junk folder. Open the link to verify your email, then return here and sign in.`)
        setDialog('login')
      } catch(error) {
        const code = (error as {code?: string})?.code
        const messages: Record<string,string> = {
          'auth/email-already-in-use':'An account already exists with this email address. Try signing in instead.',
          'chater/username-taken':'That username is already taken. Choose another username.',
          'auth/invalid-email':'Enter a valid email address.',
          'auth/weak-password':'Choose a stronger password with at least 8 characters.',
          'auth/operation-not-allowed':'Email/Password sign-up is not enabled yet. In Firebase Console, open Authentication → Sign-in method and enable Email/Password.',
          'auth/unauthorized-domain':'This website domain is not authorized. Add henrymeraldcompany-bit.github.io under Firebase Authentication → Settings → Authorized domains.',
          'auth/network-request-failed':'Network connection failed. Check your internet connection and try again.',
          'auth/too-many-requests':'Too many attempts. Wait a little and try again.'
        }
        if (firebaseAuth.currentUser) await signOut(firebaseAuth).catch(() => undefined)
        setRegistrationNotice(messages[code || ''] || (error instanceof Error ? error.message : 'Account creation failed. Please try again.'))
      } finally {
        registrationInProgress.current = false
        setRegistrationBusy(false)
      }
    }}>
      <p className="dialog-copy">Create a Chater identity. Your email stays private; your username is how people can find you.</p>
      <label>Full name<input required autoComplete="name" value={registrationName} onChange={e=>setRegistrationName(e.target.value)} placeholder="Your name" maxLength={60}/></label>
      <label>Email address<input required type="email" autoComplete="email" value={registrationEmail} onChange={e=>setRegistrationEmail(e.target.value)} placeholder="you@example.com"/></label>
      <label>Username<input required autoComplete="username" value={registrationUsername} onChange={e=>{setRegistrationUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g,''));setRegistrationNotice('')}} placeholder="yourusername" maxLength={20}/><small>3–20 characters: lowercase letters, numbers and underscores.</small></label>
      <label>Password<input required type="password" autoComplete="new-password" value={registrationPassword} onChange={e=>{setRegistrationPassword(e.target.value);setRegistrationNotice('')}} minLength={8} placeholder="At least 8 characters"/></label>
      <label>Confirm password<input required type="password" autoComplete="new-password" value={registrationConfirm} onChange={e=>{setRegistrationConfirm(e.target.value);setRegistrationNotice('')}} minLength={8} placeholder="Enter your password again"/></label>
      <button className="primary-button dialog-action" type="submit" disabled={registrationBusy}>{registrationBusy ? 'Creating account…' : 'Continue'}</button>
      {registrationNotice&&<p className="dialog-notice" role="status">{registrationNotice}</p>}
      <p className="registration-footnote">After creating your account, check your inbox for the verification email. If it is missing, check your Spam or Junk folder. Verify your email, then return to Chater and sign in. Add your profile picture after signing in.</p>
    </form>:dialog==='login'?<form className="registration-form" onSubmit={async e=>{
      e.preventDefault()
      setLoginNotice('')
      if(!firebaseAuth){setLoginNotice('Firebase is not configured correctly. Please try again later.');return}
      setLoginBusy(true)
      loginInProgress.current = true
      try {
        const credential = await signInWithEmailAndPassword(firebaseAuth, loginEmail.trim(), loginPassword)
        if(!credential.user.emailVerified)await reload(credential.user)
        if (!credential.user.emailVerified) {
          await sendEmailVerification(credential.user).catch(() => undefined)
          await signOut(firebaseAuth)
          setLoginNotice('Your email is not verified yet. We have sent another verification email if possible. Check your inbox and Spam or Junk folder, open the verification link, then return here and sign in again.')
          return
        }
        openVerifiedSession(credential.user,++authEpoch.current)
        setLoginPassword('')
        setDialog(null)
      } catch(error) {
        const code = (error as {code?: string})?.code
        const messages: Record<string,string> = {
          'auth/invalid-credential':'Email or password is incorrect.',
          'auth/user-not-found':'No account was found for this email address.',
          'auth/wrong-password':'Email or password is incorrect.',
          'auth/too-many-requests':'Too many attempts. Wait a little and try again.',
          'auth/network-request-failed':'Network connection failed. Check your internet connection and try again.'
        }
        setLoginNotice(messages[code || ''] || (error instanceof Error ? error.message : 'Sign-in failed. Please try again.'))
      } finally {
        loginInProgress.current = false
        setLoginBusy(false)
      }
    }}>
      <p className="dialog-copy">Sign in only after confirming your email address. If you are waiting for a verification email, check your inbox and Spam or Junk folder. Chater checks verification before opening your account.</p>
      <label>Email address<input required type="email" autoComplete="email" value={loginEmail} onChange={e=>setLoginEmail(e.target.value)} placeholder="you@example.com"/></label>
      <label>Password<input required type="password" autoComplete="current-password" value={loginPassword} onChange={e=>setLoginPassword(e.target.value)} placeholder="Your password"/></label>
      <button className="primary-button dialog-action" type="submit" disabled={loginBusy}>{loginBusy ? 'Checking account…' : 'Sign in'}</button>
      {loginNotice&&<p className="dialog-notice" role="status">{loginNotice}</p>}
      {loginNotice.includes('not verified yet')&&<button className="secondary-button dialog-action" type="button" disabled={verificationResendBusy||loginBusy} onClick={async()=>{
        if(!firebaseAuth){setLoginNotice('Firebase is not configured correctly. Please try again later.');return}
        if(!loginEmail.trim()||!loginPassword){setLoginNotice('Enter your email address and password first so we can safely resend your verification email.');return}
        setVerificationResendBusy(true)
        loginInProgress.current=true
        let pendingUser: User | null=null
        try {
          const credential=await signInWithEmailAndPassword(firebaseAuth,loginEmail.trim(),loginPassword)
          pendingUser=credential.user
          await reload(pendingUser)
          if(pendingUser.emailVerified){
            await signOut(firebaseAuth)
            setLoginNotice('Your email is now verified. You can sign in normally.')
          } else {
            await sendEmailVerification(pendingUser)
            await signOut(firebaseAuth)
            setLoginNotice('A new verification email has been sent. Check your inbox and Spam or Junk folder, open the link, then return here to sign in.')
          }
        } catch(error) {
          if(pendingUser&&firebaseAuth.currentUser) await signOut(firebaseAuth).catch(()=>undefined)
          const code=(error as {code?:string})?.code
          setLoginNotice(code==='auth/too-many-requests'?'Too many attempts. Wait a little before requesting another email.':code==='auth/network-request-failed'?'Network connection failed. Check your internet connection and try again.':error instanceof Error?error.message:'We could not resend the verification email. Please try again.')
        } finally {
          loginInProgress.current=false
          setVerificationResendBusy(false)
        }
      }}>{verificationResendBusy?'Sending verification email…':'Resend verification email'}</button>}
      <button className="text-button" type="button" onClick={()=>{setPasswordRecoveryNotice('');setDialog('recover')}}>Forgot password?</button>
      <button className="text-button" type="button" onClick={()=>{setRegistrationNotice('');setDialog('register')}}>Create a new account</button>
    </form>:dialog==='recover'?<form className="registration-form" onSubmit={async e=>{
      e.preventDefault()
      setPasswordRecoveryNotice('')
      const email=loginEmail.trim()
      if(!email){setPasswordRecoveryNotice('Enter the email address for your Chater account.');return}
      if(!firebaseAuth){setPasswordRecoveryNotice('Firebase is not configured correctly. Please try again later.');return}
      setPasswordRecoveryBusy(true)
      try {
        await sendPasswordResetEmail(firebaseAuth,email)
        setPasswordRecoveryNotice('If an account exists for this email address, a password reset link has been sent. Check your inbox and Spam or Junk folder.')
      } catch(error) {
        const code=(error as {code?:string})?.code
        const messages:Record<string,string>={
          'auth/invalid-email':'Enter a valid email address.',
          'auth/too-many-requests':'Too many attempts. Wait a little before requesting another reset email.',
          'auth/network-request-failed':'Network connection failed. Check your internet connection and try again.',
          'auth/unauthorized-continue-uri':'Password reset is not configured for this website. Please contact support.'
        }
        setPasswordRecoveryNotice(messages[code||'']||'We could not send the reset email right now. Check the address and try again.')
      } finally { setPasswordRecoveryBusy(false) }
    }}>
      <p className="dialog-copy">Enter the email address linked to your Chater account. We will send a secure password-reset link if an account is registered with it.</p>
      <label>Email address<input required type="email" autoComplete="email" value={loginEmail} onChange={e=>{setLoginEmail(e.target.value);setPasswordRecoveryNotice('')}} placeholder="you@example.com"/></label>
      <button className="primary-button dialog-action" type="submit" disabled={passwordRecoveryBusy}>{passwordRecoveryBusy?'Sending reset email…':'Send reset link'}</button>
      {passwordRecoveryNotice&&<p className="dialog-notice" role="status">{passwordRecoveryNotice}</p>}
      <button className="text-button" type="button" onClick={()=>{setLoginNotice('');setDialog('login')}}>Back to sign in</button>
    </form>:<>{usernameSearchBusy&&<p className="search-progress" role="status">Finding members…</p>}{usernameSearchResults.length>0&&<div className="username-search-results" aria-label="Matching Chater members">{usernameSearchResults.slice(0,showAllPeopleResults?100:10).map(result=><button type="button" className="username-search-result" key={result.uid} onClick={()=>void openPublicProfile(result)} aria-label={`View ${result.displayName} profile`}><ProfileAvatar photoURL={result.photoURL} displayName={result.displayName} className="username-search-avatar"/><div><strong>{result.displayName}</strong><span>@{result.username}</span></div><ChevronRight size={18} aria-hidden="true"/></button>)}</div>}{usernameSearchResults.length>10&&!showAllPeopleResults&&<button className="secondary-button people-search-more" type="button" onClick={()=>setShowAllPeopleResults(true)}>See more results ({usernameSearchResults.length-10} more)</button>}{directorySearch&&!usernameSearchBusy&&<section className="people-directory-progress" aria-label={t('People search coverage')} lang={language}>
      {!usernameSearchResults.length&&<p role="status">{t('No matches in the checked profiles.')}</p>}
      <p>{t('Matches starting with your search appear first. Other partial names and older profiles can be checked in small batches.')}</p>
      {directorySearch.prefixLimited&&!directorySearch.exhausted&&<p>{t('More starting-name matches may exist. Refine the search or check more profiles.')}</p>}
      {directorySearch.pages>0&&<p>{t('Directory batches checked:')} {directorySearch.pages} / 5</p>}
      {canScanMorePeople(directorySearch)?<button className="secondary-button people-search-more" type="button" onClick={()=>{setShowAllPeopleResults(true);void handleUsernameSearch(username,directorySearch)}}>{t('Search more profiles')}</button>:<p>{directorySearch.exhausted&&directorySearch.results.length<100?t('Reached the end of this directory check.'):t('Search limit reached. Try a more specific name or exact username.')}</p>}
      </section>}{searchNotice&&<p className="dialog-notice" role="status">{searchNotice}</p>}</>}</section></div>}
    {publicProfile && <section className={publicProfileFromChat ? 'public-profile-screen conversation-contact-profile' : 'public-profile-screen'} role="dialog" aria-modal="true" aria-label={`${publicProfile.displayName} profile`}>
      <header className="public-profile-toolbar"><button type="button" className="icon-button" aria-label={publicProfileFromChat ? 'Back to chat' : 'Back to people search'} onClick={closePublicProfile}><ArrowLeft size={21}/></button><strong>Profile</strong></header>
      <div className="public-profile-content">
        <div className="public-profile-hero"><ProfileAvatar photoURL={publicProfile.photoURL} displayName={publicProfile.displayName} className="public-profile-avatar"/><h1>{publicProfile.displayName}</h1><p>@{publicProfile.username}</p></div>
        {publicProfileBusy && <p className="search-progress" role="status">Loading profile…</p>}
        {publicProfileNotice && <p className="dialog-notice" role="status">{publicProfileNotice}</p>}
        {(publicProfile.about || publicProfile.location || publicProfile.occupation) ? <section className="public-profile-details" aria-label="Public profile details">
          {publicProfile.about && <div className="public-profile-detail"><span>About</span><p>{publicProfile.about}</p></div>}
          {publicProfile.location && <div className="public-profile-detail"><span>Location</span><p>{publicProfile.location}</p></div>}
          {publicProfile.occupation && <div className="public-profile-detail"><span>Occupation</span><p>{publicProfile.occupation}</p></div>}
        </section> : !publicProfileBusy && <p className="public-profile-empty">No additional profile information has been shared.</p>}
        {authUser&&publicProfile.uid!==authUser.uid&&<button type="button" className="secondary-button public-profile-contact" disabled={contactActionBusy} onClick={()=>void (isSavedContact(publicProfile.uid)?removePublicProfileFromContacts(publicProfile):savePublicProfileAsContact(publicProfile))}><Users size={17}/>{contactActionBusy?'Saving…':isSavedContact(publicProfile.uid)?'Remove from contacts':'Add to contacts'}</button>}{contactActionNotice&&<p className="contact-action-notice" role="status">{contactActionNotice}</p>}
        {authUser&&publicProfile.uid!==authUser.uid&&<><button type="button" className="secondary-button public-profile-block" disabled={profileBlockBusy} onClick={()=>{setProfileBlockNotice('');if(blockedUserIds.includes(publicProfile.uid)){void handlePublicProfileBlockAction()}else setProfileBlockConfirmation(true)}}><ShieldBan size={17}/>{profileBlockBusy?'Saving…':blockedUserIds.includes(publicProfile.uid)?'Unblock account':'Block account'}</button>{profileBlockConfirmation&&<div className="profile-block-confirm" role="group" aria-label="Confirm block account"><p>Block @{publicProfile.username}? They will no longer be able to send you messages. You can unblock them later.</p><div><button type="button" className="secondary-button" disabled={profileBlockBusy} onClick={()=>setProfileBlockConfirmation(false)}>Cancel</button><button type="button" className="primary-button" disabled={profileBlockBusy} onClick={()=>void handlePublicProfileBlockAction()}>{profileBlockBusy?'Blocking…':'Confirm block'}</button></div></div>}{profileBlockNotice&&<p className="contact-action-notice" role="status">{profileBlockNotice}</p>}</>}
        <button type="button" className="primary-button public-profile-message" onClick={openConversationEntry} disabled={!authUser || publicProfile.uid === authUser.uid}><MessageCircle size={18}/>Message</button>
      </div>
    </section>}
    {savedMessagesOpen&&authUser&&<DeferredSection key={'saved:'+authUser.uid} label="Saved messages" onClose={()=>setSavedMessagesOpen(false)}><SavedMessagesScreen uid={authUser.uid} onClose={()=>setSavedMessagesOpen(false)}/></DeferredSection>}
    {conversationTarget && authUser && <DeferredSection key={'conversation:'+authUser.uid+':'+conversationTarget.uid} label="Conversation" onClose={()=>setConversationTarget(null)}><ConversationScreen
      currentUserId={authUser.uid}
      currentUserPhoto={profilePhotoUrl}
      readReceiptsEnabled={readReceiptsEnabled}
      target={conversationTarget as ChatUser}
      directMutes={directAlerts}
      isBlocked={blockedUserIds.includes(conversationTarget.uid)}
      generalWallpaper={wallpaper}
      generalWallpaperImageUrl={visibleWallpaperImage}
      onWallpaperUpload={handlePersonalChatWallpaperUpload}
      onClose={()=>setConversationTarget(null)}
      onBlock={blockUser}
      onUnblock={unblockUser}
      onViewContact={()=>void openPublicProfile(conversationTarget, true)}
      onCall={kind=>setCallRequest({target:conversationTarget as ChatUser,kind,requestId:Date.now()})}
    /></DeferredSection>}
    {authUser&&<ChaterCalls key={'calls:'+authUser.uid} uid={authUser.uid} selfPhoto={profilePhotoUrl||authUser.photoURL||''} selfName={authUser.displayName||profileUsername||'You'} notifyCall={id=>void notifyIncomingCall(authUser,id)} notifyMissed={id=>void notifyMissedCall(authUser,id)} request={callRequest} consume={()=>setCallRequest(null)} blocked={blockedUserIds}/>}
    {qrDisplayOpen && authUser && profileUsername && <section className="chater-qr-overlay" role="dialog" aria-modal="true" aria-label="Your Chater QR code">
      <div className="chater-qr-card">
        <header><strong>My Chater QR code</strong><button type="button" className="icon-button" aria-label="Close QR code" onClick={()=>setQrDisplayOpen(false)}><X size={20}/></button></header>
        <LocalQRCode value={createChaterProfileLink(profileUsername)} alt={`QR code for Chater user @${profileUsername}`}/>
        <h2>@{profileUsername}</h2>
        <p>Let someone scan this code to find your public Chater profile.</p>
        <button type="button" className="secondary-button" onClick={async()=>{
          try {
            await navigator.clipboard.writeText(createChaterProfileLink(profileUsername))
            setQrCopied(true)
          } catch {
            setQrCopied(false)
          }
        }}>{qrCopied ? 'Profile link copied' : 'Copy profile link'}</button>
      </div>
    </section>}
    {qrScannerOpen && <section className="chater-qr-overlay" role="dialog" aria-modal="true" aria-label={qrInviteOnly?'Open group invitation':'Scan a Chater QR code'}>
      <div className="chater-qr-card chater-qr-scanner-card">
        <header><strong>{qrInviteOnly?'Open group invitation':'Scan a Chater QR code'}</strong><button type="button" className="icon-button" aria-label="Close QR scanner" onClick={closeQRScanner}><X size={20}/></button></header>
        <form className="chater-qr-manual" onSubmit={event=>{event.preventDefault();qrSession.current++;stopQRImage();setQrCameraEnabled(false);void handleScannedQRCode(qrManualUsername)}}>
          <label htmlFor="chater-qr-manual-username">{qrInviteOnly?'Paste a group invite link':'Enter a Chater username or invite link'}</label>
          <div><input id="chater-qr-manual-username" value={qrManualUsername} onChange={event=>{if(qrImageJob.current){qrSession.current++;stopQRImage();setQrScannerStatus('')}setQrManualUsername(event.target.value)}} placeholder={qrInviteOnly?'Group invite link':'@username or invite link'} autoCapitalize="none" autoCorrect="off"/><button type="submit" className="primary-button" disabled={qrImageBusy||!qrManualUsername.trim()}>{qrInviteOnly?'Open':'Find'}</button></div>
        </form>
        <button type="button" className="secondary-button chater-qr-camera-toggle" aria-expanded={qrCameraEnabled} onClick={()=>{qrSession.current++;stopQRImage();setQrScannerStatus(qrCameraEnabled?'':'Starting camera…');setQrCameraEnabled(!qrCameraEnabled)}}><QrCode size={18}/>{qrCameraEnabled?'Stop camera':'Scan QR with camera'}</button>
        <input ref={qrImageInput} type="file" accept="image/png,image/jpeg,.png,.jpg,.jpeg" hidden aria-label={t('Choose QR image')} onChange={event=>{const file=event.target.files?.[0];event.currentTarget.value='';if(file)void handleQRImage(file)}}/>
        <button type="button" className="secondary-button chater-qr-image-toggle" disabled={qrImageBusy||qrCameraEnabled} onClick={()=>qrImageInput.current?.click()}><ImagePlus size={18}/>{t('Scan QR from image')}</button>
        {qrImageBusy&&<button type="button" className="text-button" onClick={()=>{qrSession.current++;stopQRImage();setQrScannerStatus('QR image scan cancelled.')}}>{t('Cancel scan')}</button>}
        <p className="chater-qr-image-help" lang={language}>{t('Choose a PNG or JPEG screenshot or photo up to 10 MB. Scanned on this device, never uploaded. Review the code before opening.')}</p>
        {qrCameraEnabled&&<div className="chater-qr-camera">
          <video ref={qrVideoRef} playsInline muted aria-label="Camera preview for QR scanning"/>
          <span className="chater-qr-scan-frame" aria-hidden="true"/>
        </div>}
        {qrScannerStatus&&<p className="chater-qr-status" role="status">{systemNotice(qrScannerStatus)}</p>}
      </div>
    </section>}
    {activeTab==='Moments' && momentViewerIndex !== null && momentViewerUid===(authUser?.uid||'') && <MomentViewer key={'moment-viewer:'+(authUser?.uid||'guest')} dataSaver={dataSaver} groups={visibleMomentGroups} initialGroupIndex={momentViewerIndex} viewerUid={authUser?.uid||''} viewerUser={authUser} mutedOwners={mutedMoments} onSeen={markMomentSeen} onToggleMute={toggleMomentMute} onClose={closeMomentViewer}/>}
    {missedAlerts.alert&&authUser&&<MissedCallToast alert={missedAlerts.alert} onDismiss={missedAlerts.dismiss} onOpen={!conversationTarget&&!publicProfile&&!savedMessagesOpen&&!dialog&&momentViewerIndex===null&&!qrScannerOpen&&!activeGroupId?()=>{setCallRecentEpoch(n=>n+1);openTab('Calls');missedAlerts.dismiss()}:undefined}/>}
    {!missedAlerts.alert&&directAlerts.alert&&authUser&&<MessageAlertToast scope="direct" name={directAlerts.alert.user.displayName} mode={foregroundMessageMode} onDismiss={directAlerts.dismiss} onOpen={!conversationTarget&&!publicProfile&&!savedMessagesOpen&&!dialog&&momentViewerIndex===null&&!qrScannerOpen&&!activeGroupId?()=>{const target=directAlerts.alert;if(target){openTab('Chats');setConversationTarget(target.user);directAlerts.dismiss()}}:undefined}/>}
    {!missedAlerts.alert&&!directAlerts.alert&&groupAlerts.alert&&authUser&&<MessageAlertToast scope="group" name={groupAlerts.alert.name} mode={foregroundMessageMode} onDismiss={groupAlerts.dismiss} onOpen={!conversationTarget&&!publicProfile&&!savedMessagesOpen&&!dialog&&momentViewerIndex===null&&!qrScannerOpen&&!activeGroupId?()=>{const target=groupAlerts.alert;if(target){setGroupRequest({uid:authUser.uid,id:target.id});openTab('Groups');groupAlerts.dismiss()}}:undefined}/>}
    {!missedAlerts.alert&&!directAlerts.alert&&!groupAlerts.alert&&momentAlerts.alert&&authUser&&<MomentAlertToast onDismiss={momentAlerts.dismiss} onOpen={!conversationTarget&&!publicProfile&&!savedMessagesOpen&&!dialog&&momentViewerIndex===null&&!qrScannerOpen&&!activeGroupId?()=>{openTab('Moments');momentAlerts.dismiss()}:undefined}/>}
    {eventReminders.alert&&authUser&&<aside className="group-alert-toast" role="status" aria-live="polite"><Bell size={21}/><div><strong>Group event reminder</strong><small>An event you selected starts soon.</small></div>{!conversationTarget&&!activeGroupId&&<button type="button" className="secondary-button" onClick={()=>{openTab('Groups');eventReminders.dismiss()}}>Open Groups</button>}<button type="button" className="icon-button" aria-label="Dismiss event reminder" onClick={eventReminders.dismiss}><X size={18}/></button></aside>}
  </main>{accountSwitching&&<div className="account-switching-overlay" role="status" aria-live="polite"><span>Switching account…</span></div>}</MediaDataSaverContext.Provider>
}

function FeatureEmpty({data,onAction}:{data:{eyebrow:string;title:string;description:string;action:string;icon:LucideIcon};onAction:()=>void}) {
  const Icon=data.icon
  return <div className="empty-state feature-empty"><EmptyIllustration icon={Icon}/><p className="eyebrow">{data.eyebrow}</p><h1>{data.title}</h1><p className="empty-description">{data.description}</p><button className="primary-button" onClick={onAction}><Plus size={17}/>{data.action}</button></div>
}
function formatMomentTime(timestamp: number,language:InterfaceLanguage,t:(label:"Recently"|"Yesterday")=>string) {
  if (!timestamp) return t("Recently")
  const date = new Date(timestamp)
  const now = new Date()
  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString(language==='fr'?'fr-FR':[], { hour: 'numeric', minute: '2-digit' })
  }
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (date.toDateString() === yesterday.toDateString()) return t('Yesterday')
  return date.toLocaleDateString(language==='fr'?'fr-FR':[], { month: 'short', day: 'numeric' })
}

export function MomentsScreen({groups,userId,photoURL,displayName,onAdd,onView,seenIds,mutedCount,showingMuted,onShowMuted,onPrivacy,dataSaver=false}:{onPrivacy?:()=>void;dataSaver?:boolean;groups:MomentGroup[];userId:string;photoURL:string;displayName:string;onAdd:()=>void;onView:(groupIndex:number)=>void;seenIds:string[];mutedCount:number;showingMuted:boolean;onShowMuted:()=>void}) {
  const {t}=useInterfaceLanguage()
  const myGroup = groups.find(group => group.uid === userId)
  const people = groups.filter(group => group.uid !== userId)
  const ownCount = myGroup?.moments.length || 0
  const previewOf = (group:MomentGroup) => group.moments[group.moments.length - 1]
  return <div className="moments-screen">
    <section className="moments-rail-section" aria-labelledby="moments-rail-title">
      <div className="moments-section-heading">
        <h2 id="moments-rail-title">{t("Moments")}</h2>{onPrivacy&&<button type="button" className="text-button moment-privacy-entry" onClick={onPrivacy}><ShieldCheck size={16}/> {t("Privacy")}</button>}
        <span className="moments-expiry-note">{dataSaver?t('Data saver · 24 hours'):t('Visible for 24 hours')}</span>{mutedCount>0&&<button type="button" className="text-button" onClick={onShowMuted}>{showingMuted?t('Hide muted'):t('Muted')+' ('+mutedCount+')'}</button>}
      </div>
      <div className="moment-card-rail">
        <button type="button" className="moment-person-card my-moment-person-card" onClick={()=>ownCount ? onView(0) : onAdd()}>
          <span className="moment-person-image">
            {myGroup&&ownCount>0&&(dataSaver||!!privateMomentParts(previewOf(myGroup).mediaUrl)) ? <MomentDataPlaceholder type={previewOf(myGroup).mediaType}/> : myGroup?.previewURL ? <img src={myGroup.previewURL} alt=""/> : photoURL ? <img src={resolveChaterMedia(photoURL)} alt=""/> : <ProfileAvatar displayName={displayName}/>}
          </span>
          <span className="moment-card-shade"/>
          <span className="moment-person-name">{t("My Moments")}</span>
          <span className="moment-card-add" onClick={event=>{event.stopPropagation();onAdd()}} aria-label={t("Add a Moment")}><Plus size={19}/></span>
          <span className="moment-card-count">{ownCount ? ownCount+' '+t(ownCount===1?'Moment':'Moments') : t('Share a Moment')}</span>
        </button>
        {people.map(group=>{
          const latest=previewOf(group)
          const groupIndex=groups.indexOf(group)
          return <button type="button" className="moment-person-card" key={group.uid} onClick={()=>onView(groupIndex)}>
            <span className="moment-person-image">
              {latest&&(dataSaver||!!privateMomentParts(latest.mediaUrl)) ? <MomentDataPlaceholder type={latest.mediaType}/> : latest?.mediaType==='video'
                ? <video src={latest.mediaUrl} muted playsInline preload="metadata"/>
                : latest?.mediaType==='audio'
                  ? <span className="moment-audio-card-icon"><Mic size={30}/></span>
                  : latest?.mediaUrl ? <img src={latest.mediaUrl} alt=""/> : <ProfileAvatar displayName={group.displayName}/>}
            </span>
            <span className="moment-card-shade"/>
            <span className={'moment-person-ring '+(group.moments.every(item=>seenIds.includes(item.id))?'moment-seen':'')}><span>{group.displayName.slice(0,1).toUpperCase()}</span></span>
            <span className="moment-person-name">{group.displayName}</span>
            <span className="moment-card-count">{group.moments.length} {t(group.moments.length===1?'Moment':'Moments')}</span>
          </button>
        })}
      </div>
    </section>

  </div>
}

function MomentDataPlaceholder({type}:{type:MomentEntry['mediaType']}){
  const {t}=useInterfaceLanguage()
  const Icon=type==='video'?Video:type==='audio'?Mic:ImagePlus
  return <span className="moment-data-placeholder" aria-hidden="true"><Icon size={30}/><small>{t(type==='image'?'Photo':type==='video'?'Video':'Audio')}</small></span>
}

export function MomentViewer({groups,initialGroupIndex,viewerUid,viewerUser=null,onClose,onSeen,onToggleMute,mutedOwners,dataSaver=false}:{dataSaver?:boolean;groups:MomentGroup[];initialGroupIndex:number;viewerUid:string;viewerUser?:Pick<User,'uid'|'getIdToken'>|null;onClose:()=>void;onSeen:(id:string)=>void;onToggleMute:(owner:string)=>Promise<void>;mutedOwners:string[]}) {
  const {language,t,systemNotice}=useInterfaceLanguage()
  const [groupUid,setGroupUid] = useState(groups[initialGroupIndex]?.uid||'')
  const [momentId,setMomentId] = useState(groups[initialGroupIndex]?.moments[0]?.id||'')
  const groupIndex=groups.findIndex(item=>item.uid===groupUid)
  const momentIndex=Math.max(0,groups[groupIndex]?.moments.findIndex(item=>item.id===momentId)??0)
  const [liked,setLiked]=useState(false)
  const [viewerRows,setViewerRows]=useState<{id:string;name:string;liked:boolean}[]>([])
  const [showViewers,setShowViewers]=useState(false)
  const [replyOpen,setReplyOpen]=useState(false)
  const [replyText,setReplyText]=useState('')
  const [removeConfirm,setRemoveConfirm]=useState(false)
  const [reportKey,setReportKey]=useState('')
  const [readTextKey,setReadTextKey]=useState('')
  const [captionEditor,setCaptionEditor]=useState<{key:string;original:MomentEntry;draft:string}|null>(null)
  const [captionClosedKey,setCaptionClosedKey]=useState('')
  const [captionSaving,setCaptionSaving]=useState(false)
  const [captionError,setCaptionError]=useState(false)
  const captionInputRef=useRef<HTMLTextAreaElement|null>(null)
  const captionTriggerRef=useRef<HTMLButtonElement|null>(null)
  const captionMediaResumeRef=useRef<{key:string;wasPlaying:boolean}|null>(null)
  const textTriggerRef=useRef<HTMLButtonElement|null>(null)
  const textHeadingRef=useRef<HTMLHeadingElement|null>(null)
  const [storyBusy,setStoryBusy]=useState(false)
  const [storyNotice,setStoryNotice]=useState('')

  const [progress,setProgress] = useState(0)
  const [isPaused,setIsPaused] = useState(false)
  const [manualPauseKey,setManualPauseKey]=useState('')
  const touchStart = useRef<{x:number;y:number}|null>(null)
  const imageElapsedRef = useRef(0)
  const imageStartedAtRef = useRef<number|null>(null)
  const holdTimerRef = useRef<number|null>(null)
  const holdActiveRef = useRef(false)
  const suppressClickRef = useRef(false)
  const videoRef = useRef<HTMLVideoElement|null>(null)
  const audioRef = useRef<HTMLAudioElement|null>(null)
  const group = groups[groupIndex]
  const moment = group?.moments[momentIndex]
  // A preview URL is itself a Moment file, never a profile avatar in Data Saver.
  const avatarURL = group?.photoURL || (!dataSaver&&!privateMomentParts(group?.previewURL)?group?.previewURL:'') || ''
  const mediaKey=moment?JSON.stringify([viewerUid,moment.id,moment.mediaUrl]):''
  const reporting=!!reportKey&&reportKey===mediaKey
  const editingCaption=captionEditor?.key===mediaKey
  const liveMediaKey=useRef(mediaKey);liveMediaKey.current=mediaKey
  const requestedMediaKey=useRef('')
  const [mediaState,setMediaState]=useState<{key:string;requested:boolean;ready:boolean;error:boolean}|null>(null)
  const currentMedia=mediaState?.key===mediaKey?mediaState:null
  const mediaRequested=!!moment&&(!dataSaver||!!currentMedia?.requested)&&!currentMedia?.error
  const privateMedia=usePrivateMoment(viewerUser,viewerUid,moment,mediaRequested)
  const mediaSource=privateMedia.isPrivate?privateMedia.url:moment?.mediaUrl||''
  const mediaAttached=mediaRequested&&!!mediaSource
  const mediaReady=mediaAttached&&!!currentMedia?.ready
  const accessibleText=moment?.mediaType==='image'&&mediaAttached?privateMedia.text:''
  const reading=!!accessibleText&&mediaReady&&readTextKey===mediaKey
  // Image playback has an explicit, story-scoped pause independent of holds and sheets.
  const manuallyPaused=moment?.mediaType==='image'&&!!mediaKey&&manualPauseKey===mediaKey
  const paused=isPaused||reporting||reading||manuallyPaused||editingCaption
  // Let a long text Moment remain visible for a reasonable reading pace.
  // Read text also pauses the story until the viewer explicitly closes it.
  const imageDuration=accessibleText?Math.max(12000,Math.min(45000,accessibleText.length*90)):6000
  const closeReadText=useCallback(()=>{setReadTextKey('');textTriggerRef.current?.focus()},[])
  useEffect(()=>{if(reading)textHeadingRef.current?.focus()},[reading])
  useEffect(()=>{if(!mediaAttached||!accessibleText)setReadTextKey('')},[mediaAttached,accessibleText,mediaKey])
  useEffect(()=>{if(privateMedia.error&&mediaRequested)setMediaState({key:mediaKey,requested:requestedMediaKey.current===mediaKey,ready:false,error:true})},[privateMedia.error,mediaRequested,mediaKey])
  const loadMedia=()=>{requestedMediaKey.current=mediaKey;setMediaState({key:mediaKey,requested:true,ready:false,error:false})}
  const cancelMedia=()=>{requestedMediaKey.current='';videoRef.current?.pause();audioRef.current?.pause();setMediaState(null)}
  const confirmMediaReady=()=>{
    if(liveMediaKey.current!==mediaKey||(dataSaver&&requestedMediaKey.current!==mediaKey))return
    setMediaState(previous=>previous?.key===mediaKey&&previous.ready&&!previous.error?previous:{key:mediaKey,requested:requestedMediaKey.current===mediaKey,ready:true,error:false})
  }
  const failMedia=()=>{
    if(liveMediaKey.current!==mediaKey||(dataSaver&&requestedMediaKey.current!==mediaKey))return
    setMediaState({key:mediaKey,requested:requestedMediaKey.current===mediaKey,ready:false,error:true})
  }
  const playMedia=()=>{
    if(editingCaption)return
    const media=moment?.mediaType==='video'?videoRef.current:audioRef.current
    if(media)void media.play().catch(()=>{if(liveMediaKey.current===mediaKey)setStoryNotice('Playback did not start. Tap Play to retry.')})
  }

  const nextStory = useCallback(() => {
    if(reporting||reading||editingCaption)return
    if (group && momentIndex < group.moments.length - 1) {
      requestedMediaKey.current='';setMediaState(null);setMomentId(group.moments[momentIndex+1].id)
      return
    }
    for (let index = groupIndex + 1; index < groups.length; index += 1) {
      if (groups[index].moments.length > 0) {
        requestedMediaKey.current='';setMediaState(null);setGroupUid(groups[index].uid)
        setMomentId(groups[index].moments[0].id)
        return
      }
    }
    onClose()
  }, [group, momentIndex, groupIndex, groups, onClose,reporting,reading,editingCaption])

  const previousStory = useCallback(() => {
    if(reporting||reading||editingCaption)return
    if (momentIndex > 0) {
      if(group){requestedMediaKey.current='';setMediaState(null);setMomentId(group.moments[momentIndex-1].id)}
      return
    }
    for (let index = groupIndex - 1; index >= 0; index -= 1) {
      if (groups[index].moments.length > 0) {
        requestedMediaKey.current='';setMediaState(null);setGroupUid(groups[index].uid)
        setMomentId(groups[index].moments[groups[index].moments.length-1].id)
        return
      }
    }
  }, [momentIndex, groupIndex, groups, group, reporting,reading,editingCaption])

  const beginPress = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    suppressClickRef.current = false
    if (holdTimerRef.current !== null) window.clearTimeout(holdTimerRef.current)
    try { event.currentTarget.setPointerCapture(event.pointerId) } catch { /* Pointer capture is not available in every test/browser environment. */ }
    holdTimerRef.current = window.setTimeout(() => {
      holdTimerRef.current = null
      holdActiveRef.current = true
      setIsPaused(true)
    }, 180)
  }
  const endPress = (cancelled = false) => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current)
      holdTimerRef.current = null
    }
    if (holdActiveRef.current) {
      holdActiveRef.current = false
      suppressClickRef.current = !cancelled
      setIsPaused(false)
    }
  }
  const zoneClick = (action: () => void) => (event: ReactMouseEvent<HTMLButtonElement>) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false
      event.preventDefault()
      return
    }
    action()
  }

  const closeCaptionEditor=useCallback(()=>{
    if(captionSaving)return
    setCaptionEditor(null);setCaptionError(false);requestAnimationFrame(()=>captionTriggerRef.current?.focus())
  },[captionSaving])
  useEffect(()=>{if(editingCaption)captionInputRef.current?.focus()},[editingCaption])
  useEffect(()=>{
    if(!moment||!canEditMomentCaption(moment,viewerUid))return
    const remaining=momentCaptionDeadline(moment)-Date.now()
    const timer=window.setTimeout(()=>setCaptionClosedKey(mediaKey),Math.max(0,remaining))
    return()=>window.clearTimeout(timer)
  },[mediaKey,moment,viewerUid])
  const captionEligible=!!moment&&captionClosedKey!==mediaKey&&canEditMomentCaption(moment,viewerUid)
  const openCaptionEditor=()=>{
    if(!moment||!captionEligible||!canEditMomentCaption(moment,viewerUid))return
    const playback=videoRef.current||audioRef.current
    captionMediaResumeRef.current=playback?{key:mediaKey,wasPlaying:!playback.paused&&!playback.ended}:null
    setCaptionError(false);setCaptionEditor({key:mediaKey,original:moment,draft:moment.caption})
  }
  const saveCaption=async(event:React.FormEvent)=>{
    event.preventDefault()
    if(!firestoreDb||!captionEditor||captionEditor.key!==mediaKey||!captionEligible||captionSaving||captionEditor.draft===captionEditor.original.caption||captionEditor.draft.length>MOMENT_CAPTION_LIMIT)return
    setCaptionSaving(true);setCaptionError(false)
    try{
      await editMomentCaption(firestoreDb,viewerUid,captionEditor.original,captionEditor.draft,()=>liveMediaKey.current===mediaKey)
      if(liveMediaKey.current===mediaKey){setCaptionEditor(null);setStoryNotice('Caption saved.');requestAnimationFrame(()=>captionTriggerRef.current?.focus())}
    }catch{if(liveMediaKey.current===mediaKey)setCaptionError(true)}
    finally{if(liveMediaKey.current===mediaKey)setCaptionSaving(false)}
  }
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if(editingCaption){if(event.key==='Escape'){event.preventDefault();closeCaptionEditor()}return}
      if(reporting){if(event.key==='Escape'){event.preventDefault();setReportKey('')}return}
      if(reading){if(event.key==='Escape'){event.preventDefault();closeReadText()}return}
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement) return
      if (event.key === 'Escape') onClose()
      if (event.key === 'ArrowRight') nextStory()
      if (event.key === 'ArrowLeft') previousStory()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose, nextStory, previousStory,reporting,reading,closeReadText,editingCaption,closeCaptionEditor])

  useEffect(()=>{
    if(!reporting&&!reading&&!editingCaption)return
    const back=(event:Event)=>{event.preventDefault();event.stopImmediatePropagation();if(editingCaption)closeCaptionEditor();else if(reading)closeReadText();else setReportKey('')}
    window.addEventListener('chater:android-back',back,true)
    return()=>window.removeEventListener('chater:android-back',back,true)
  },[reporting,reading,closeReadText,editingCaption,closeCaptionEditor])
  const currentMomentId = moment?.id
  const currentMomentType = moment?.mediaType
  const isOwn=!!moment&&moment.uid===viewerUid
  useEffect(()=>{
    if(!currentMomentId||!viewerUid||!firestoreDb||isOwn||!mediaReady)return
    const ref=doc(firestoreDb,'moments',currentMomentId,'views',viewerUid)
    void setDoc(ref,{viewerUid,seenAt:serverTimestamp()},{merge:true}).then(()=>onSeen(currentMomentId)).catch(()=>undefined)
    return onSnapshot(ref,snapshot=>{if(typeof snapshot.data==='function')setLiked(snapshot.data()?.liked===true)})
  },[currentMomentId,viewerUid,isOwn,onSeen,mediaReady])
  useEffect(()=>{
    if(!isOwn||!firestoreDb||!currentMomentId)return
    const db=firestoreDb
    let active=true
    const unsubscribe=onSnapshot(collection(db,'moments',currentMomentId,'views'),snapshot=>{
      void Promise.all(snapshot.docs.map(async item=>{
        const data=item.data()
        try{
          const profile=await getDoc(doc(db,'users',item.id))
          return {id:item.id,name:String(profile.data()?.displayName||profile.data()?.username||'Chater member'),liked:data.liked===true}
        }catch{return {id:item.id,name:'Chater member',liked:data.liked===true}}
      })).then(rows=>{if(active)setViewerRows(rows)})
    },()=>setStoryNotice('Could not load viewers.'))
    return()=>{active=false;unsubscribe()}
  },[currentMomentId,isOwn])
  const toggleLike=async()=>{
    if(!firestoreDb||!moment||isOwn||storyBusy||!mediaReady)return
    setStoryBusy(true)
    try{await setDoc(doc(firestoreDb,'moments',moment.id,'views',viewerUid),{viewerUid,seenAt:serverTimestamp(),liked:!liked},{merge:true});setLiked(!liked)}
    catch{setStoryNotice('Your reaction could not be saved.')}
    finally{setStoryBusy(false)}
  }
  const sendReply=async(event:React.FormEvent)=>{
    event.preventDefault()
    if(!firestoreDb||!moment||isOwn||storyBusy||!mediaReady||!isValidChatMessage(replyText))return
    const db=firestoreDb,text=normalizeChatMessage(replyText),recipient=moment.uid
    setStoryBusy(true)
    try {
      const id=createConversationId(viewerUid,recipient)
      const conversationRef=doc(db,'conversations',id)
      const messageRef=doc(collection(db,'conversations',id,'messages'))
      await runTransaction(db,async tx=>{
        const existing=await tx.get(conversationRef)
        const summary={lastMessageText:text.replace(/\s+/g,' ').slice(0,180),lastMessageId:messageRef.id,lastMessageSenderId:viewerUid,lastMessageAt:serverTimestamp(),updatedAt:serverTimestamp()}
        if(existing.exists())tx.update(conversationRef,summary)
        else tx.set(conversationRef,{participants:[viewerUid,recipient].sort(),createdAt:serverTimestamp(),...summary})
        tx.set(messageRef,{senderId:viewerUid,recipientId:recipient,createdAt:serverTimestamp(),text,momentReplyId:moment.id})
      })
      notifyMessageForAccount(viewerUid,'direct',id,messageRef.id)
      setReplyText('');setReplyOpen(false);setStoryNotice('Private reply sent.');setIsPaused(false)
    }catch{setStoryNotice('The reply could not be sent. This Moment may have expired or the account may be blocked.')}
    finally{setStoryBusy(false)}
  }
  const removeOwn=async()=>{
    if(!firestoreDb||!moment||!isOwn||storyBusy)return
    setStoryBusy(true)
    try{
      const db=firestoreDb
      const snapshot=await getDocs(collection(db,'moments',moment.id,'views'))
      await Promise.all(snapshot.docs.map(item=>deleteDoc(doc(db,'moments',moment.id,'views',item.id))))
      await deleteDoc(doc(db,'moments',moment.id))
      if(viewerUser?.uid===moment.uid&&privateMomentParts(moment.mediaUrl))void deleteChaterMedia(viewerUser,moment.mediaUrl).catch(()=>undefined)
      onClose()
    }catch{setStoryNotice('Could not remove this Moment. Try again.')}
    finally{setStoryBusy(false)}
  }
  useEffect(() => {
    if(!group||(!moment&&group.moments.length===0))onClose()
  },[group,moment,onClose])
  useEffect(() => {
    setProgress(0)
    setLiked(false);setViewerRows([]);setShowViewers(false);setReplyOpen(false);setReplyText('');setRemoveConfirm(false);setReportKey('');setReadTextKey('');setStoryNotice('');setCaptionEditor(null);setCaptionSaving(false);setCaptionError(false);setCaptionClosedKey('');captionMediaResumeRef.current=null
    imageElapsedRef.current = 0
    imageStartedAtRef.current = null
    holdActiveRef.current = false
    suppressClickRef.current = false
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current)
      holdTimerRef.current = null
    }
    setIsPaused(false);setManualPauseKey('')
  }, [mediaKey])

  useEffect(() => {
    if (!currentMomentId || currentMomentType !== 'image' || paused || !mediaReady) return
    const startedAt = Date.now()
    imageStartedAtRef.current = startedAt
    const duration = imageDuration
    const timer = window.setInterval(() => {
      const elapsed = imageElapsedRef.current + (Date.now() - startedAt)
      const nextProgress = Math.min((elapsed / duration) * 100, 100)
      setProgress(nextProgress)
      if (nextProgress >= 100) {
        window.clearInterval(timer)
        nextStory()
      }
    }, 80)
    return () => {
      window.clearInterval(timer)
      if (imageStartedAtRef.current === startedAt) {
        imageElapsedRef.current += Date.now() - startedAt
        imageStartedAtRef.current = null
      }
    }
  }, [currentMomentId, currentMomentType, paused, nextStory,mediaReady,imageDuration])

  useEffect(() => {
    if (!currentMomentId || !mediaAttached || (currentMomentType !== 'video' && currentMomentType !== 'audio')) return
    const media = currentMomentType === 'video' ? videoRef.current : audioRef.current
    if (!media) return
    if (paused) media.pause()
    else {
      const captionResume=captionMediaResumeRef.current
      captionMediaResumeRef.current=null
      if(captionResume?.key===mediaKey&&!captionResume.wasPlaying)return
      if(media.paused)void media.play().catch(() => undefined)
    }
  }, [currentMomentId, currentMomentType, paused,mediaAttached,mediaKey])

  useEffect(()=>{
    if(!mediaAttached)return
    const media=videoRef.current||audioRef.current
    return()=>{if(media)queueMicrotask(()=>{if(!media.isConnected){media.pause();media.removeAttribute('src');media.load()}})}
  },[mediaKey,mediaAttached])
  useEffect(() => () => {
    if (holdTimerRef.current !== null) window.clearTimeout(holdTimerRef.current)
  }, [])

  if (!group || !moment) return null
  return <div className="moment-story-overlay" role="dialog" aria-modal="true" aria-label={t('Moment from ')+group.displayName} data-paused={paused ? 'true' : 'false'}
    onTouchStart={event=>{if(reporting||reading||editingCaption)return;if(event.target instanceof Element&&event.target.closest('.moment-controls,.moment-audio-playback,.moment-story-header')){touchStart.current=null;return}const touch=event.touches[0];touchStart.current={x:touch.clientX,y:touch.clientY}}}
    onTouchEnd={event=>{
      const start=touchStart.current
      touchStart.current=null
      if(!start||reporting||reading||editingCaption)return
      const touch=event.changedTouches[0]
      const dx=touch.clientX-start.x
      const dy=touch.clientY-start.y
      if(Math.abs(dx)>65 && Math.abs(dx)>Math.abs(dy)*1.2){if(dx<0)nextStory();else previousStory()}
      else if(dy>90 && Math.abs(dy)>Math.abs(dx))onClose()
    }}>
    <div className="moment-story-progress" aria-label={t('Moment')+' '+(momentIndex+1)+' '+t('of')+' '+group.moments.length}>
      {group.moments.map((item,index)=><span className="moment-story-track" key={item.id}><i style={{width:index<momentIndex?'100%':index===momentIndex?`${progress}%`:'0%'}}/></span>)}
    </div>
    <header className="moment-story-header">
      <span className="moment-story-avatar">{avatarURL ? <img src={avatarURL} alt=""/> : <ProfileAvatar displayName={group.displayName}/>}</span>
      <span className="moment-story-identity"><strong>{group.displayName}</strong><small>{formatMomentTime(moment.createdAt,language,t)}</small></span>
      {moment.mediaType==='image'&&<button type="button" className="moment-story-pause" aria-label={t(manuallyPaused?'Resume Moment':'Pause Moment')} disabled={reporting||reading||editingCaption||replyOpen||showViewers||removeConfirm} onClick={()=>setManualPauseKey(manuallyPaused?'':mediaKey)}>{manuallyPaused?<Play size={19} aria-hidden="true"/>:<Pause size={19} aria-hidden="true"/>}<span>{t(manuallyPaused?'Resume':'Pause')}</span></button>}
      <button type="button" className="moment-story-close" onClick={onClose} aria-label={t("Close Moments viewer")}><X size={25}/></button>
    </header>
    <div className="moment-story-media">
      {mediaAttached&&(moment.mediaType==='video'
        ? <video ref={videoRef} key={mediaKey} src={mediaSource} autoPlay controls playsInline onPlaying={event=>{if(reporting||editingCaption){event.currentTarget.pause();return}confirmMediaReady()}} onError={failMedia} onTimeUpdate={event=>{
            const video=event.currentTarget
            if(video.duration>0)setProgress((video.currentTime/video.duration)*100)
          }} onEnded={nextStory}/>
        : moment.mediaType==='audio'
          ? <div className="moment-audio-playback"><audio ref={audioRef} key={mediaKey} src={mediaSource} autoPlay controls onPlaying={event=>{if(reporting||editingCaption){event.currentTarget.pause();return}confirmMediaReady()}} onError={failMedia} onTimeUpdate={event=>{
              const audio=event.currentTarget
              if(audio.duration>0)setProgress((audio.currentTime/audio.duration)*100)
            }} onEnded={nextStory}/><span>{t("Audio Moment")}</span></div>
          : <img key={mediaKey} src={mediaSource} alt={reading?'':accessibleText || moment.caption || t('Moment from ')+group.displayName} onLoad={confirmMediaReady} onError={failMedia}/>)}
      {(!mediaAttached||!mediaReady)&&<div className="moment-load-card">
        <MomentDataPlaceholder type={moment.mediaType}/>
        <strong>{t(currentMedia?.error?'Could not load this Moment':mediaRequested?'Loading Moment…':'Data saver is on')}</strong>
        <p>{t(currentMedia?.error?'Check your connection and try again.':mediaRequested?'You can skip this Moment at any time.':'Media is not downloaded until you choose to load it.')}</p>
        {!mediaRequested?<button type="button" className="primary-button" disabled={editingCaption} onClick={loadMedia}>{t(currentMedia?.error?'Retry':moment.mediaType==='image'?'Load photo':moment.mediaType==='video'?'Load and play video':'Load and play audio')}</button>:<>
          {mediaAttached&&moment.mediaType!=='image'&&<button type="button" className="primary-button" disabled={editingCaption} onClick={playMedia}>{t("Play")}</button>}
          {dataSaver&&<button type="button" className="secondary-button" disabled={editingCaption} onClick={cancelMedia}>{t("Cancel load")}</button>}
        </>}
      </div>}
    </div>
    <button type="button" className="moment-story-tap moment-story-tap-left" aria-label={t("Previous Moment")} disabled={reporting||reading||editingCaption} onPointerDown={beginPress} onPointerUp={()=>endPress()} onPointerCancel={()=>endPress(true)} onContextMenu={event=>event.preventDefault()} onClick={zoneClick(previousStory)}/>
    <button type="button" className="moment-story-tap moment-story-tap-right" aria-label={t("Next Moment")} disabled={reporting||reading||editingCaption} onPointerDown={beginPress} onPointerUp={()=>endPress()} onPointerCancel={()=>endPress(true)} onContextMenu={event=>event.preventDefault()} onClick={zoneClick(nextStory)}/>
    {moment.caption && <div className="moment-story-caption">{moment.caption}</div>}
    <div className="moment-controls">
      {storyNotice&&<p role="status">{systemNotice(storyNotice)}</p>}
      {accessibleText&&mediaReady&&!reporting&&!editingCaption&&!replyOpen&&!showViewers&&!removeConfirm&&<div className="moment-action-row"><button type="button" ref={textTriggerRef} aria-expanded={reading} onClick={()=>reading?closeReadText():setReadTextKey(mediaKey)}>{t(reading?'Close text':'Read text')}</button></div>}
      {editingCaption&&captionEditor?<form className="moment-viewer-sheet moment-caption-editor" aria-label={t("Edit caption")} onSubmit={saveCaption}><h3>{t("Edit caption")}</h3><label>{t("Caption (optional)")}<textarea ref={captionInputRef} value={captionEditor.draft} maxLength={MOMENT_CAPTION_LIMIT} disabled={captionSaving} onChange={event=>{setCaptionEditor({...captionEditor,draft:event.target.value});setCaptionError(false)}}/></label><small>{captionEditor.draft.length} / {MOMENT_CAPTION_LIMIT}</small>{(!captionEligible||captionError)&&<p role="alert">{t(captionEligible?'Caption could not be edited. Close and reopen to check the latest version.':'The caption editing window has ended.')}</p>}<div className="moment-action-row"><button type="button" disabled={captionSaving} onClick={closeCaptionEditor}>{t("Cancel")}</button><button type="submit" disabled={!captionEligible||captionSaving||captionEditor.draft===captionEditor.original.caption||captionEditor.draft.length>MOMENT_CAPTION_LIMIT}>{t(captionSaving?'Saving…':'Save edit')}</button></div></form>:reading?<section className="moment-viewer-sheet moment-readable-text" aria-label={t("Moment text")}><h3 ref={textHeadingRef} tabIndex={-1}>{t("Moment text")}</h3><p>{accessibleText}</p><button type="button" onClick={closeReadText}>{t(manuallyPaused?"Done reading":"Resume Moment")}</button></section>:reporting?<MomentReport key={mediaKey} momentId={moment.id} ownerUid={moment.uid} viewerUid={viewerUid} onClose={()=>setReportKey('')} onReported={notice=>{setReportKey('');setStoryNotice(notice)}}/>:isOwn? <div className="moment-action-row"><button type="button" onClick={()=>{setShowViewers(true);setIsPaused(true)}}>{t('Viewers')} ({viewerRows.length})</button>{captionEligible&&<button type="button" ref={captionTriggerRef} disabled={showViewers||removeConfirm} onClick={openCaptionEditor}>{t("Edit caption")}</button>}<button type="button" onClick={()=>{setRemoveConfirm(true);setIsPaused(true)}}>{t("Remove Moment")}</button></div>:
       <div className="moment-action-row"><button type="button" aria-label={t(liked?'Unlike Moment':'Like Moment')} aria-pressed={liked} disabled={storyBusy||!mediaReady} onClick={()=>void toggleLike()}><Heart size={21} fill={liked?'currentColor':'none'}/> {t(liked?'Liked':'Like')}</button><button type="button" disabled={!mediaReady} onClick={()=>{setReplyOpen(true);setIsPaused(true)}}>{t("Reply privately")}</button><button type="button" disabled={storyBusy} onClick={()=>{setStoryBusy(true);void onToggleMute(moment.uid).then(onClose).catch(()=>setStoryNotice('Could not change the muted setting.')).finally(()=>setStoryBusy(false))}}>{language==='fr'?t(mutedOwners.includes(moment.uid)?'Unmute Moments':'Mute Moments'):t(mutedOwners.includes(moment.uid)?'Unmute':'Mute')}</button>{viewerUid&&<button type="button" disabled={storyBusy||!(mediaReady||moment.caption.trim())} aria-label={t("Report Moment")} onClick={()=>{setReplyOpen(false);setReplyText('');setIsPaused(false);setStoryNotice('');setReportKey(mediaKey)}}><Flag size={17}/> {t("Report")}</button>}</div>}
      {replyOpen&&<form className="moment-reply-form" onSubmit={sendReply}><textarea autoFocus aria-label={t("Private Moment reply")} maxLength={4000} placeholder={t("Write a private reply…")} value={replyText} onChange={event=>setReplyText(event.target.value)}/><button type="submit" disabled={storyBusy||!isValidChatMessage(replyText)}>{t("Send")}</button><button type="button" onClick={()=>{setReplyOpen(false);setReplyText('');setIsPaused(false)}}>{t("Cancel")}</button></form>}
      {showViewers&&<section className="moment-viewer-sheet" aria-label={t("Moment viewers")}><h3>{viewerRows.length} {t(viewerRows.length===1?'viewer':'viewers')}</h3>{viewerRows.map(item=><div key={item.id}><span>{item.name}</span>{item.liked&&<Heart size={17} fill="currentColor"/>}</div>)}<button type="button" onClick={()=>{setShowViewers(false);setIsPaused(false)}}>{t("Close viewers")}</button></section>}
      {removeConfirm&&<div className="moment-viewer-sheet" role="group" aria-label={t("Confirm remove Moment")}><h3>{t("Remove this Moment?")}</h3><p>{t("It will no longer appear in Chater.")}</p><div className="moment-action-row"><button type="button" disabled={storyBusy} onClick={()=>void removeOwn()}>{t("Remove")}</button><button type="button" onClick={()=>{setRemoveConfirm(false);setIsPaused(false)}}>{t("Cancel")}</button></div></div>}
      <div className="moment-story-footer"><span>{momentIndex+1} {t('of')} {group.moments.length}</span><span>{t("Available for 24 hours after sharing")}</span></div>
    </div>
  </div>
}
function CallsScreen({uid,blocked,onCall,scheduledCalls,scheduledOwner,onRemoveScheduled,onStartCall,onScheduleCall,favoritesBlocksReady,favoritesBlocked,onManageFavorites}:{uid?:string;blocked:string[];onCall:(target:ChatUser,kind:CallKind)=>void;scheduledCalls:ScheduledCall[];scheduledOwner:string|null;onRemoveScheduled:(id:string)=>void;onStartCall:()=>void;onScheduleCall:()=>void;favoritesBlocksReady:boolean;favoritesBlocked:string[];onManageFavorites:()=>void}) {
 const {language,t}=useInterfaceLanguage()
  const [showFavorites,setShowFavorites]=useState(false)
  const [showLinks,setShowLinks]=useState(false)
  const actions: {label:'Call'|'Schedule'|'Favorites';icon:typeof PhoneCall;action:()=>void}[] = [
    {label:'Call',icon:PhoneCall,action:onStartCall},
    {label:'Schedule',icon:CalendarDays,action:onScheduleCall},
    {label:'Favorites',icon:Heart,action:()=>{setShowFavorites(true);setShowLinks(false)}}
  ]
  return <div className="calls-screen" lang={language}>
    <section className="call-shortcuts" aria-label={t("Call shortcuts")}>
      {actions.map(({label,icon:Icon,action})=><button type="button" className="call-shortcut" key={label} onClick={action}>
        <span><Icon size={28} strokeWidth={2}/></span><strong>{t(label)}</strong>
      </button>)}
    </section>
    {uid&&<button type="button" className="secondary-button" onClick={()=>{setShowLinks(v=>!v);setShowFavorites(false)}}>{showLinks?t("Back to calls"):t("Private call links")}</button>}
    {showLinks&&uid?<CallInvitations key={uid} uid={uid} blocked={blocked}/>:<section className="recent-calls" aria-labelledby="recent-calls-heading">
      <div className="recent-calls-heading"><h2 id="recent-calls-heading">{showFavorites?t("Favorites"):t("Recent")}</h2>{showFavorites&&<button type="button" className="text-button" onClick={()=>setShowFavorites(false)}>{t("Back to recent")}</button>}</div>
      {showFavorites
        ? (uid?<CallFavorites uid={uid} blocked={favoritesBlocked} blocksReady={favoritesBlocksReady} onCall={onCall} onManage={onManageFavorites}/>:<p className="accent-help">{t("Sign in to see your favorites.")}</p>)
        : <>{uid?<ChaterCallHistory key={uid} uid={uid} blocked={blocked} onCall={onCall} onStartCall={onStartCall}/>:<p className="accent-help">{t("Sign in to see your call history.")}</p>}
          {scheduledOwner&&<ScheduledCallPlans key={'plans:'+scheduledOwner} uid={scheduledOwner} rows={scheduledCalls} blocked={blocked} onCall={onCall} onRemove={onRemoveScheduled}/>}
        </>}
    </section>}
  </div>
}
export function MomentComposer({busy,stage,online=true,allowStop,onStop,notice,onClose,onShare}:{busy:boolean;stage:MomentStage|null;online?:boolean;allowStop:boolean;onStop:()=>void;notice:string;onClose:()=>void;onShare:(file:File,caption:string)=>void}) {
  const {t,systemNotice}=useInterfaceLanguage()
  const uploadPercent=stage?.match(/^Uploading to storage… (\d+)%$/)?.[1]
  const confirming=stage==='Confirming Moment…'||stage==='Waiting for confirmation…'
  const sharingLabel=confirming&&!online?t('Sharing… waiting for connection'):stage==='Waiting for confirmation…'?t('Sharing… waiting for confirmation'):uploadPercent===undefined?t('Sharing…'):t('Sharing…')+' '+uploadPercent+'%'
  const [mode,setMode]=useState<'gallery'|'text'|'layout'|'music'|'voice'|'trim'|'photoMusic'>('gallery')
  const [file,setFile]=useState<File|null>(null)
  const [originalPhoto,setOriginalPhoto]=useState<File|null>(null)
  const [photoEdit,setPhotoEdit]=useState<MomentPhotoEdit>(ORIGINAL_MOMENT_PHOTO)
  const [framingDraft,setFramingDraft]=useState<MomentPhotoFraming>(CENTER_MOMENT_FRAMING)
  const committedFraming=photoEdit.framing??CENTER_MOMENT_FRAMING
  const framingDirty=!sameMomentFraming(framingDraft,committedFraming)
  const [toneDraft,setToneDraft]=useState<MomentPhotoTone>(NEUTRAL_MOMENT_TONE)
  const committedTone=photoEdit.tone??NEUTRAL_MOMENT_TONE
  const toneDirty=!sameMomentTone(toneDraft,committedTone)
  const [photoTextDraft,setPhotoTextDraft]=useState<MomentPhotoText>(EMPTY_MOMENT_PHOTO_TEXT)
  const committedPhotoText=photoEdit.text??EMPTY_MOMENT_PHOTO_TEXT
  const photoTextDirty=!sameMomentPhotoText(photoTextDraft,committedPhotoText)
  const photoDirty=framingDirty||toneDirty||photoTextDirty
  const fitPhoto=isMomentPhotoFit(photoEdit.crop)
  const [editingPhoto,setEditingPhoto]=useState(false)
  const photoController=useRef<AbortController|null>(null)
  const [voiceFile,setVoiceFile]=useState<File|null>(null)
  const [musicFile,setMusicFile]=useState<File|null>(null)
  const [voiceCaption,setVoiceCaption]=useState('')
  const [musicCaption,setMusicCaption]=useState('')
  const [caption,setCaption]=useState('')
  const [textDraft,setTextDraft]=useState('')
  const [background,setBackground]=useState('#9dba3d')
  const [fontStyle,setFontStyle]=useState<MomentTextFont>('clean')
  const [textAlign,setTextAlign]=useState<MomentTextAlign>('center')
  const [textPreparing,setTextPreparing]=useState(false)
  const [textPreview,setTextPreview]=useState<{key:string;file:File}|null>(null)
  const [textPreviewState,setTextPreviewState]=useState<{file:File;url:string}|null>(null)
  const textKey=JSON.stringify([textDraft,background,fontStyle,textAlign])
  const foreground=momentTextForeground(background)
  const previewMatches=textPreview?.key===textKey
  const textPreviewUrl=previewMatches&&textPreviewState?.file===textPreview?.file?textPreviewState?.url||'':''
  useEffect(()=>{
    if(!previewMatches||!textPreview){setTextPreviewState(null);return}
    const url=URL.createObjectURL(textPreview.file)
    setTextPreviewState({file:textPreview.file,url})
    return ()=>URL.revokeObjectURL(url)
  },[textPreview,previewMatches])
  const [localNotice,setLocalNotice]=useState('')
  const [previewState,setPreviewState]=useState<{file:File;url:string}|null>(null)
  const galleryInput=useRef<HTMLInputElement|null>(null)
  const musicInput=useRef<HTMLInputElement|null>(null)
  const generatedDraft=useRef<{key:string;file:File}|null>(null)
  const compiling=useRef(false)
  const composerMounted=useRef(true)
  useEffect(()=>{composerMounted.current=true;return()=>{composerMounted.current=false;photoController.current?.abort();photoController.current=null}},[])

  const previewFile=mode==='voice'?voiceFile:mode==='music'?musicFile:mode==='gallery'?file:null
  const previewURL=previewState?.file===previewFile?previewState.url:''
  useEffect(()=>{
    if(!previewFile){setPreviewState(null);return}
    const url=URL.createObjectURL(previewFile)
    setPreviewState({file:previewFile,url})
    return ()=>URL.revokeObjectURL(url)
  },[previewFile])


  const selectMedia=(nextFile:File|undefined,update:(value:File)=>void,audioOnly=false)=>{
    if(!nextFile||busy||!composerMounted.current)return
    try{
      validateMomentFile(nextFile)
      if(audioOnly&&!nextFile.type.startsWith('audio/'))throw Error('Choose a supported audio file.')
      update(nextFile);setLocalNotice('')
    }catch(error){setLocalNotice(error instanceof Error?error.message:'Could not select this file.')}
  }
  const selectGallery=(nextFile:File|undefined)=>{
    if(editingPhoto||photoController.current)return
    selectMedia(nextFile,selected=>{
      setOriginalPhoto(canEditMomentPhoto(selected)?selected:null)
      setPhotoEdit(ORIGINAL_MOMENT_PHOTO);setFramingDraft(CENTER_MOMENT_FRAMING);setToneDraft(NEUTRAL_MOMENT_TONE);setPhotoTextDraft(EMPTY_MOMENT_PHOTO_TEXT);setFile(selected)
    })
  }
  const applyPhotoEdit=async(nextEdit:MomentPhotoEdit)=>{
    if(busy||photoController.current||!originalPhoto||!composerMounted.current)return
    const controller=new AbortController()
    photoController.current=controller;setEditingPhoto(true);setLocalNotice('')
    try{
      const edited=await editMomentPhoto(originalPhoto,nextEdit,controller.signal)
      if(!composerMounted.current||controller.signal.aborted||photoController.current!==controller)return
      setFile(edited);setPhotoEdit(nextEdit);setFramingDraft(nextEdit.framing??CENTER_MOMENT_FRAMING);setToneDraft(nextEdit.tone??NEUTRAL_MOMENT_TONE);setPhotoTextDraft(nextEdit.text??EMPTY_MOMENT_PHOTO_TEXT)
    }catch(error){
      if(composerMounted.current&&!controller.signal.aborted)setLocalNotice(error instanceof Error?error.message:'Could not edit this photo. Previous preview retained.')
    }finally{
      if(photoController.current===controller){photoController.current=null;if(composerMounted.current)setEditingPhoto(false)}
    }
  }
  const cancelPhotoEdit=()=>{
    photoController.current?.abort();photoController.current=null
    setEditingPhoto(false);setLocalNotice('')
  }
  const renderAudioPreview=(item:File)=><div className="moment-local-audio">
    <span className="moment-local-audio-icon"><Mic size={30}/></span>
    <strong>{item.name}</strong>
    <audio key={previewURL} src={previewURL||undefined} controls preload="metadata" aria-label={t("Preview audio Moment")} onError={()=>setLocalNotice('This browser could not play the selected audio. Try another supported file or recording.')}/>
  </div>
  const shareFile=(nextFile:File,nextCaption=caption)=>{
    if(!composerMounted.current||busy||photoController.current||(mode==='gallery'&&photoDirty))return
    setLocalNotice('')
    onShare(nextFile,nextCaption)
  }
  const prepareTextMoment=async(previewOnly:boolean)=>{
    if(compiling.current||busy||!composerMounted.current)return
    if(!textDraft.trim()){setLocalNotice('Write something before sharing your text Moment.');return}
    const key=textKey
    if(generatedDraft.current?.key===key){
      if(previewOnly)setTextPreview(generatedDraft.current)
      else shareFile(generatedDraft.current.file,'')
      return
    }
    compiling.current=true;setTextPreparing(true);setLocalNotice('')
    try{
      const generated=await renderMomentText({text:textDraft,background,font:fontStyle,align:textAlign})
      if(!composerMounted.current)return
      generatedDraft.current={key,file:generated}
      if(previewOnly)setTextPreview(generatedDraft.current)
      else shareFile(generated,'')
    }catch(error){if(composerMounted.current)setLocalNotice(error instanceof Error?error.message:'Could not prepare your text Moment. Try again.')}
    finally{compiling.current=false;if(composerMounted.current)setTextPreparing(false)}
  }
  const actions=[
    {id:'text' as const,label:'Text' as const,icon:Type},
    {id:'music' as const,label:'Music' as const,icon:Music2},
    {id:'layout' as const,label:'Layout' as const,icon:LayoutGrid},
    {id:'voice' as const,label:'Voice' as const,icon:Mic}
  ]
  return <div className="moment-create-overlay" role="dialog" aria-modal="true" aria-label={t("Add Moments")}>
    <header className="moment-create-header">
      <button type="button" className="moment-create-close" disabled={busy} onClick={onClose} aria-label={t("Close")}><X size={23}/></button>
      <div><strong>{t(mode==='text'?'Text Moment':mode==='layout'?'Moments layout':mode==='music'?'Music Moment':mode==='voice'?'Voice Moment':mode==='trim'?'Trim video':mode==='photoMusic'?'Photo with audio':'Add Moments')}</strong><small>{t("Share something from your day")}</small></div>
      {mode!=='gallery' && <button type="button" className="moment-create-back" disabled={busy||editingPhoto||textPreparing} onClick={()=>setMode(mode==='photoMusic'?'music':'gallery')} aria-label={t("Back")}><ArrowLeft size={20}/></button>}
    </header>
    {mode==='gallery' && <>
      <div className="moment-create-actions">
        {actions.map(({id,label,icon:Icon})=><button type="button" key={id} className="moment-create-action" disabled={busy||editingPhoto} onClick={()=>{setMode(id);setLocalNotice('')}}><span><Icon size={21}/></span><strong>{t(label)}</strong></button>)}
      </div>
      <div className="moment-gallery-heading"><strong>{t("Recent")}</strong><button type="button" disabled={busy||editingPhoto} onClick={()=>galleryInput.current?.click()}>{t("Choose from gallery")}<ChevronRight size={15}/></button></div>
      <input ref={galleryInput} className="moment-hidden-input" disabled={busy||editingPhoto} type="file" accept="image/*,video/*,audio/*" onChange={event=>{selectGallery(event.target.files?.[0]);event.currentTarget.value=''}}/>
      <div className="moment-gallery-grid">
        <button type="button" className="moment-gallery-tile moment-camera-tile" disabled={busy||editingPhoto} onClick={()=>galleryInput.current?.click()}><ImagePlus size={28}/><strong>{t("Gallery")}</strong><small>{t("Select a photo or video")}</small></button>
        <button type="button" className="moment-gallery-tile moment-camera-tile" disabled={busy||editingPhoto} onClick={()=>{const input=document.getElementById('moment-camera-capture') as HTMLInputElement|null;input?.click()}}><Camera size={28}/><strong>{t("Camera")}</strong><small>{t("Take a new photo")}</small></button>
        {file && <button type="button" className="moment-gallery-tile moment-selected-tile" disabled={busy||editingPhoto} onClick={()=>setMode('gallery')}>{file.type.startsWith('video/')?<Video size={30}/>:file.type.startsWith('audio/')?<Mic size={30}/>:<img src={previewURL||undefined} alt={t("Selected Moment")}/>}<strong>{t("Selected")}</strong></button>}
      </div>
      <input id="moment-camera-capture" className="moment-hidden-input" disabled={busy||editingPhoto} type="file" accept="image/*" capture="environment" onChange={event=>{selectGallery(event.target.files?.[0]);event.currentTarget.value=''}}/>
      {file && <div className="moment-selected-preview">
        {file.type.startsWith('video/')?<video src={previewURL||undefined} controls playsInline/>:file.type.startsWith('audio/')?renderAudioPreview(file):<img src={previewURL||undefined} alt={t("Selected Moment")}/>}
        {file.type.startsWith('video/')&&<button type="button" className="secondary-button" disabled={busy} onClick={()=>{setMode('trim');setLocalNotice('')}}>{t("Trim video")}</button>}
        {originalPhoto&&<div className="moment-photo-edit" aria-label={t("Edit photo")}>
          <div className="moment-photo-toolbar">
            <button type="button" disabled={busy||editingPhoto||photoDirty} onClick={()=>void applyPhotoEdit({...photoEdit,framing:CENTER_MOMENT_FRAMING,turns:((photoEdit.turns+3)%4) as MomentPhotoEdit['turns']})}><RotateCcw size={16}/> {t("Rotate left")}</button>
            <button type="button" disabled={busy||editingPhoto||photoDirty} onClick={()=>void applyPhotoEdit({...photoEdit,framing:CENTER_MOMENT_FRAMING,turns:((photoEdit.turns+1)%4) as MomentPhotoEdit['turns']})}><RotateCw size={16}/> {t("Rotate right")}</button>
            <button type="button" disabled={busy||editingPhoto||(!photoDirty&&isOriginalMomentPhoto(photoEdit)&&sameMomentFraming(committedFraming,CENTER_MOMENT_FRAMING))} onClick={()=>void applyPhotoEdit(ORIGINAL_MOMENT_PHOTO)}>{t("Reset")}</button>
          </div>
          <div className="moment-photo-toolbar moment-photo-crops" role="group" aria-label={t("Photo crop")}>
            {(['original','square','portrait','landscape','story'] as const).map(crop=><button key={crop} type="button" aria-pressed={photoEdit.crop===crop} disabled={busy||editingPhoto||photoDirty} onClick={()=>{if(photoEdit.crop!==crop)void applyPhotoEdit({...photoEdit,crop,framing:CENTER_MOMENT_FRAMING})}}>{t(crop==='original'?'Full photo':crop==='square'?'Square':crop==='portrait'?'Portrait 4:5':crop==='landscape'?'Wide 16:9':'Story crop 9:16')}</button>)}
          </div>
          <div className="moment-photo-toolbar moment-photo-fit" role="group" aria-label={t('Fit whole photo to story')}>
            {(['story-fit-dark','story-fit-light'] as const).map(crop=><button key={crop} type="button" aria-pressed={photoEdit.crop===crop} disabled={busy||editingPhoto||photoDirty} onClick={()=>{if(photoEdit.crop!==crop)void applyPhotoEdit({...photoEdit,crop,framing:CENTER_MOMENT_FRAMING})}}>{t(crop==='story-fit-dark'?'Fit · Dark border':'Fit · Light border')}</button>)}
          </div>
          {fitPhoto&&<small>{t('The whole photo fits in a 9:16 story. Rotate the photo or choose a crop to adjust framing.')}</small>}
          <details className="moment-framing">
            <summary>{t('Adjust framing')}{framingDirty?t(' · unapplied'):''}</summary>
            <div className="moment-framing-controls">
              <label>{t("Zoom")} <span>{framingDraft.zoom}%</span><input aria-label={t("Zoom")} type="range" min={100} max={300} step={5} value={framingDraft.zoom} disabled={busy||editingPhoto||toneDirty||photoTextDirty||fitPhoto} onChange={event=>setFramingDraft(value=>({...value,zoom:Number(event.target.value)}))}/></label>
              <label>{t("Horizontal position")} <span>{framingDraft.x}%</span><input aria-label={t("Horizontal position")} type="range" min={0} max={100} step={5} value={framingDraft.x} disabled={busy||editingPhoto||toneDirty||photoTextDirty||fitPhoto||(photoEdit.crop==='original'&&framingDraft.zoom===100)} onChange={event=>setFramingDraft(value=>({...value,x:Number(event.target.value)}))}/></label>
              <label>{t("Vertical position")} <span>{framingDraft.y}%</span><input aria-label={t("Vertical position")} type="range" min={0} max={100} step={5} value={framingDraft.y} disabled={busy||editingPhoto||toneDirty||photoTextDirty||fitPhoto||(photoEdit.crop==='original'&&framingDraft.zoom===100)} onChange={event=>setFramingDraft(value=>({...value,y:Number(event.target.value)}))}/></label>
              <div className="moment-photo-toolbar">
                <button type="button" disabled={busy||editingPhoto||toneDirty||photoTextDirty||fitPhoto||!framingDirty} onClick={()=>void applyPhotoEdit({...photoEdit,framing:framingDraft})}>{t("Apply framing")}</button>
                <button type="button" disabled={busy||editingPhoto||!framingDirty} onClick={()=>{setFramingDraft(committedFraming);setLocalNotice('')}}>{t("Discard changes")}</button>
              </div>
              <small>{t(fitPhoto?"Choose a crop to enable zoom and position.":"Apply to preview your crop. Position controls move within the available photo; rotate or change aspect ratio to start centered again.")}</small>
            </div>
          </details>
          <details className="moment-framing">
            <summary>{t('Adjust colour')}{toneDirty?t(' · unapplied'):''}</summary>
            <div className="moment-framing-controls">
              {MOMENT_TONE_CONTROLS.map(key=>{
                const label=t(key==='brightness'?'Brightness':key==='contrast'?'Contrast':'Saturation')
                return <label key={key}>{label} <span>{toneDraft[key]>0?'+':''}{toneDraft[key]}%</span><input aria-label={label} type="range" min={-100} max={100} step={5} value={toneDraft[key]} disabled={busy||editingPhoto||framingDirty||photoTextDirty} onChange={event=>setToneDraft(value=>({...value,[key]:Number(event.target.value)}))}/></label>
              })}
              <div className="moment-photo-toolbar" aria-label={t('Colour presets')}>
                <button type="button" disabled={busy||editingPhoto||framingDirty||photoTextDirty} onClick={()=>setToneDraft(NEUTRAL_MOMENT_TONE)}>{t('Natural')}</button>
                <button type="button" disabled={busy||editingPhoto||framingDirty||photoTextDirty} onClick={()=>setToneDraft({brightness:5,contrast:10,saturation:25})}>{t('Vivid')}</button>
                <button type="button" disabled={busy||editingPhoto||framingDirty||photoTextDirty} onClick={()=>setToneDraft({brightness:0,contrast:10,saturation:-100})}>{t('Black and white')}</button>
              </div>
              <div className="moment-photo-toolbar">
                <button type="button" disabled={busy||editingPhoto||framingDirty||photoTextDirty||!toneDirty} onClick={()=>void applyPhotoEdit({...photoEdit,tone:toneDraft})}>{t('Apply colour')}</button>
                <button type="button" disabled={busy||editingPhoto||!toneDirty} onClick={()=>{setToneDraft(committedTone);setLocalNotice('')}}>{t('Discard colour changes')}</button>
              </div>
              <small>{t('Apply to prepare the exact shared photo. Your original is retained.')}</small>
            </div>
          </details>
          <details className="moment-framing">
            <summary>{t('Add text to photo')}{photoTextDirty?t(' · unapplied'):''}</summary>
            <div className="moment-framing-controls moment-photo-text-controls">
              <label>{t('Photo text')}<span>{photoTextDraft.text.length} / {PHOTO_TEXT_MAX}</span>
                <textarea aria-label={t('Photo text')} disabled={busy||editingPhoto||framingDirty||toneDirty} value={photoTextDraft.text} maxLength={PHOTO_TEXT_MAX} onChange={event=>setPhotoTextDraft(value=>({...value,text:event.target.value}))}/>
              </label>
              <div className="moment-photo-toolbar" role="group" aria-label={t('Text position')}>
                {(['top','center','bottom'] as const).map(position=><button key={position} type="button" aria-pressed={photoTextDraft.position===position} disabled={busy||editingPhoto||framingDirty||toneDirty} onClick={()=>setPhotoTextDraft(value=>({...value,position}))}>{t(position==='top'?'Top':position==='center'?'Centre':'Bottom')}</button>)}
              </div>
              <div className="moment-photo-toolbar" role="group" aria-label={t('Text panel style')}>
                <button type="button" aria-pressed={photoTextDraft.style==='dark'} disabled={busy||editingPhoto||framingDirty||toneDirty} onClick={()=>setPhotoTextDraft(value=>({...value,style:'dark'}))}>{t('Dark panel')}</button>
                <button type="button" aria-pressed={photoTextDraft.style==='light'} disabled={busy||editingPhoto||framingDirty||toneDirty} onClick={()=>setPhotoTextDraft(value=>({...value,style:'light'}))}>{t('Light panel')}</button>
              </div>
              <div className="moment-photo-toolbar">
                <button type="button" disabled={busy||editingPhoto||framingDirty||toneDirty||!photoTextDirty} onClick={()=>void applyPhotoEdit({...photoEdit,text:photoTextDraft})}>{t('Apply text')}</button>
                <button type="button" disabled={busy||editingPhoto||!photoTextDirty} onClick={()=>{setPhotoTextDraft(committedPhotoText);setLocalNotice('')}}>{t('Discard text changes')}</button>
              </div>
              <small>{t('Apply to preview the text on your photo. Erase the text and apply to remove it. Use the caption for accessible text.')}</small>
            </div>
          </details>
          {photoTextDirty&&!editingPhoto&&<small role="status">{t('Apply or discard photo text before sharing.')}</small>}
          {toneDirty&&!editingPhoto&&<small role="status">{t('Apply or discard colour changes before sharing.')}</small>}
          {framingDirty&&!editingPhoto&&<small role="status">{t("Apply or discard framing changes before sharing.")}</small>}
          {editingPhoto?<div className="moment-edit-progress"><small role="status">{t("Preparing photo…")}</small><button type="button" onClick={cancelPhotoEdit}>{t("Cancel edit")}</button></div>:<small>{t("Edits stay on this device until you share.")}</small>}
        </div>}
        <label>{t('Caption (optional)')}<textarea disabled={busy||editingPhoto} value={caption} onChange={event=>setCaption(event.target.value)} maxLength={180} placeholder={t("Add a caption…")}/></label>
        <button type="button" className="moment-publish-button" disabled={busy||editingPhoto||photoDirty} onClick={()=>shareFile(file)}><span aria-live="polite" aria-atomic="true">{busy?sharingLabel:t('Share Moment')}</span> {!busy&&<Check size={17}/>}</button>
      </div>}
    </>}
    {mode==='text' && <div className="moment-text-editor">
      <div className="moment-text-canvas" style={{background,color:foreground}}><textarea aria-label={t("Text Moment")} disabled={busy||textPreparing} value={textDraft} onChange={event=>setTextDraft(event.target.value)} maxLength={500} placeholder={t("Type a Moment")} style={{fontFamily:fontStyle==='serif'?'Georgia,serif':'Arial,sans-serif',fontWeight:fontStyle==='bold'?700:500,textAlign,color:foreground}}/></div>
      <small className="accent-help">{textDraft.length} / 500 {t('characters · Preview to check final layout and text size. Viewers can read the text using a screen reader or Read text.')}</small>
      <div className="moment-editor-toolbar">
        <div className="moment-color-palette" aria-label={t("Moment background colours")}>{MOMENT_TEXT_COLORS.map(color=><button type="button" key={color} disabled={busy||textPreparing} style={{background:color}} aria-label={t('Background ')+color} aria-pressed={background===color} onClick={()=>setBackground(color)}/>)}</div>
        <label className="moment-custom-color">{t("Custom background")} <input type="color" aria-label={t("Custom background")} disabled={busy||textPreparing} value={background} onChange={e=>{if(/^#[\da-f]{6}$/i.test(e.target.value))setBackground(e.target.value)}}/></label>
        <div className="moment-editor-tools" aria-label={t("Text font")}><button type="button" disabled={busy||textPreparing} aria-pressed={fontStyle==='clean'} className={fontStyle==='clean'?'selected':''} onClick={()=>setFontStyle('clean')}>Aa</button><button type="button" disabled={busy||textPreparing} aria-pressed={fontStyle==='serif'} className={fontStyle==='serif'?'selected':''} onClick={()=>setFontStyle('serif')}>{t("Serif")}</button><button type="button" disabled={busy||textPreparing} aria-pressed={fontStyle==='bold'} className={fontStyle==='bold'?'selected':''} onClick={()=>setFontStyle('bold')}>{t("Bold")}</button></div>
        <div className="moment-editor-tools" aria-label={t("Text alignment")}>{(['left','center','right'] as const).map(align=><button type="button" key={align} disabled={busy||textPreparing} aria-label={t(align==='left'?'Align left':align==='center'?'Align center':'Align right')} aria-pressed={textAlign===align} className={textAlign===align?'selected':''} onClick={()=>setTextAlign(align)}>{t(align==='left'?'Left':align==='center'?'Center':'Right')}</button>)}</div>
        <div className="moment-emoji-row">{['😊','❤️','🙏','😂','✨','🔥','👍'].map(emoji=><button type="button" key={emoji} disabled={busy||textPreparing||textDraft.length+emoji.length>500} onClick={()=>setTextDraft(value=>value.length+emoji.length<=500?value+emoji:value)}>{emoji}</button>)}</div>
        {previewMatches&&textPreviewUrl&&<div className="moment-text-final-preview"><p>{t("Final design · the same PNG is shared")}</p><img src={textPreviewUrl} alt={t("Final text Moment preview")}/></div>}
        <button type="button" className="secondary-button" disabled={!textDraft.trim()||busy||textPreparing} onClick={()=>void prepareTextMoment(true)}>{t(textPreparing?'Preparing design…':previewMatches?'Refresh preview':'Preview design')}</button>
        <button type="button" className="moment-publish-button" disabled={!textDraft.trim()||busy||textPreparing} onClick={()=>void prepareTextMoment(false)}><span aria-live="polite" aria-atomic="true">{busy?sharingLabel:t('Share Moment')}</span> {!busy&&<Check size={17}/>}</button>
      </div>
    </div>}
    {mode==='trim'&&file&&<MomentVideoEditor key={file.name+file.lastModified} file={file} caption={caption} busy={busy} sharingLabel={sharingLabel} onShare={shareFile}/>}
    {mode==='layout' && <MomentLayoutEditor busy={busy} sharingLabel={sharingLabel} onShare={shareFile}/>}
    {mode==='voice' && <div className="moment-audio-editor">
      <h3>{t("Record a Voice Moment")}</h3>
      <p className="accent-help">{t("Record, pause and listen before sharing. Your microphone is used only when you start recording.")}</p>
      {!voiceFile?<DeferredSection label={t("Voice recorder")}><MomentVoiceRecorder forMoment onReady={recording=>selectMedia(recording,setVoiceFile,true)} onCancel={()=>{setMode('gallery');setLocalNotice('')}}/></DeferredSection>:<>
        {renderAudioPreview(voiceFile)}
        <button type="button" className="secondary-button" disabled={busy} onClick={()=>{setVoiceFile(null);setLocalNotice('')}}>{t("Record again")}</button>
        <label>{t('Caption (optional)')}<textarea disabled={busy} value={voiceCaption} maxLength={180} onChange={event=>setVoiceCaption(event.target.value)} placeholder={t("Add a caption…")}/></label>
        <button type="button" className="moment-publish-button" disabled={busy} onClick={()=>shareFile(voiceFile,voiceCaption)}><span aria-live="polite" aria-atomic="true">{busy?sharingLabel:t('Share Moment')}</span> {!busy&&<Check size={17}/>}</button>
      </>}
    </div>}
    {mode==='music' && <div className="moment-audio-editor">
      <h3>{t("Share an audio Moment")}</h3>
      <p className="accent-help">{t("Choose an audio file you have permission to share. Share it as standalone audio or combine it with a photo.")}</p>
      <input ref={musicInput} className="moment-hidden-input" type="file" accept="audio/*" aria-label={t("Choose audio file")} disabled={busy} onChange={event=>{selectMedia(event.target.files?.[0],setMusicFile,true);event.currentTarget.value=''}}/>
      <button type="button" className="secondary-button" disabled={busy} onClick={()=>musicInput.current?.click()}>{t(musicFile?'Choose another audio file':'Choose audio file')}</button>
      {musicFile&&<>
        {renderAudioPreview(musicFile)}
        <button type="button" className="secondary-button" disabled={busy} onClick={()=>{setMode('photoMusic');setLocalNotice('')}}><ImagePlus size={18}/> {t("Add photo to audio")}</button>
        <label>{t('Caption (optional)')}<textarea disabled={busy} value={musicCaption} maxLength={180} onChange={event=>setMusicCaption(event.target.value)} placeholder={t("Add a caption…")}/></label>
        <button type="button" className="moment-publish-button" disabled={busy} onClick={()=>shareFile(musicFile,musicCaption)}><span aria-live="polite" aria-atomic="true">{busy?sharingLabel:t('Share Moment')}</span> {!busy&&<Check size={17}/>}</button>
      </>}
    </div>}
    {mode==='photoMusic'&&musicFile&&<MomentPhotoAudioEditor key={musicFile.name+musicFile.lastModified} sound={musicFile} caption={musicCaption} busy={busy} sharingLabel={sharingLabel} onShare={shareFile}/>}
    {allowStop&&<button type="button" className="secondary-button moment-stop-upload" onClick={onStop}>{t("Stop upload")}</button>}
    {(notice||localNotice) && <p className="moment-create-notice" role="alert">{systemNotice(localNotice||notice)}</p>}
  </div>
}
function CallComposer({uid,blocked,onCall}:{uid?:string;blocked:string[];onCall:(target:ChatUser,kind:CallKind)=>void}) {
 const {language,t}=useInterfaceLanguage()
  return <div className="registration-form" lang={language}>{uid?<ChaterCallPicker uid={uid} blocked={blocked} onCall={onCall}/>:<p className="dialog-copy">{t("Sign in to make voice or video calls with Chater contacts.")}</p>}</div>
}
function ScheduleComposer({uid,blocked,onSave}:{uid?:string;blocked:string[];onSave:(target:ChatUser,kind:CallKind,at:string)=>void}) {
 const {language,t}=useInterfaceLanguage()
  const [selection,setSelection]=useState<{target:ChatUser;kind:CallKind}|null>(null)
  const [date,setDate]=useState('')
  const [time,setTime]=useState('')
  const at=date&&time?new Date(date+'T'+time):null
  const validTime=!!at && !Number.isNaN(at.getTime()) && at.getTime()>Date.now()
  if(!uid)return <p className="dialog-copy">{t("Sign in to schedule a Chater call.")}</p>
  return <form className="registration-form" lang={language} onSubmit={event=>{event.preventDefault();if(selection&&validTime&&!blocked.includes(selection.target.uid))onSave(selection.target,selection.kind,at!.toISOString())}}>
    <p className="dialog-copy">{t("Save a personal Chater call plan on this device. It will not ring, call automatically or notify the other person. For an alert, export a calendar reminder after saving.")}</p>
    {selection?<div className="scheduled-call-item"><span><strong>{selection.target.displayName}</strong><small>{selection.kind==='video'?t("Video call"):t("Voice call")}</small></span><button className="text-button" type="button" onClick={()=>setSelection(null)}>{t("Change")}</button></div>:<ChaterCallPicker uid={uid} blocked={blocked} mode="schedule" onCall={(target,kind)=>setSelection({target,kind})}/>}
    <label>{t("Date")}<input type="date" value={date} onChange={event=>setDate(event.target.value)}/></label>
    <label>{t("Time")}<input type="time" value={time} onChange={event=>setTime(event.target.value)}/></label>
    <button className="primary-button dialog-action" type="submit" disabled={!selection||!validTime||blocked.includes(selection.target.uid)}>{t("Save call reminder")}</button>
  </form>
}
function ProfileScreen({detailsReady,profileSyncPending,user,photoURL,username,details,onShowQr,onUsernameChange,onDisplayNameChange,onDetailsChange,onPhotoUpload,photoBusy,photoNotice,onSettings,onSecurity,onRegister,onLogin}:{detailsReady:boolean;profileSyncPending:boolean;user:User|null;photoURL:string;username:string;details:ProfileDetails;onShowQr:()=>void;onUsernameChange:(username:string)=>Promise<void>;onDisplayNameChange:(name:string)=>Promise<void>;onDetailsChange:(details:ProfileDetails)=>Promise<void>;onPhotoUpload:(file:File)=>void;photoBusy:boolean;photoNotice:string;onSettings:()=>void;onSecurity:()=>void;onRegister:()=>void;onLogin:()=>void;}) {
  const {language,t,systemNotice}=useInterfaceLanguage()
  const [editingProfile,setEditingProfile] = useState(false)
  const [nameDraft,setNameDraft] = useState(user?.displayName || '')
  const [usernameDraft,setUsernameDraft] = useState(username)
  const [detailsDraft,setDetailsDraft] = useState(details)
  const [profileSaveBusy,setProfileSaveBusy] = useState(false)
  const [profileEditNotice,setProfileEditNotice] = useState('')
  useEffect(() => { setNameDraft(user?.displayName || '') }, [user?.displayName])
  useEffect(() => { setUsernameDraft(username) }, [username])
  useEffect(() => { setDetailsDraft(details) }, [details])
  return <div className="profile-page" lang={language}>
    <style>{`.profile-card{position:relative}.profile-card-heading{position:static;display:flex;align-items:flex-start;justify-content:center}.profile-edit-trigger{position:absolute;right:1rem;top:1rem;width:40px;height:40px;border-radius:50%;display:grid;place-items:center;border:1px solid var(--border, #ffffff22);background:var(--surface-raised, #ffffff0a);color:var(--text, inherit);cursor:pointer}.profile-edit-trigger:hover{border-color:var(--accent);color:var(--accent)}.profile-avatar-wrap{position:relative;width:max-content;margin:0 auto 1rem}.profile-avatar-add{position:absolute;right:2px;bottom:2px;width:34px;height:34px;border-radius:50%;display:grid;place-items:center;background:var(--accent);color:#111;border:3px solid var(--surface, #111);box-shadow:0 2px 10px #0005;cursor:pointer;z-index:2}.profile-avatar-add input{display:none}.profile-avatar-add:has(input:disabled){opacity:.75;cursor:wait}.profile-avatar-spinner{width:15px;height:15px;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;animation:profile-avatar-spin .7s linear infinite}@keyframes profile-avatar-spin{to{transform:rotate(360deg)}}`}</style><p className="eyebrow">{t("YOUR CHATER IDENTITY")}</p><h1>{t("You")}<span className="heading-dot">.</span></h1><div className="profile-card">
    <div className="profile-card-heading">
      <div className="profile-avatar-wrap">
        <ProfileAvatar className="large" photoURL={photoURL} displayName={user?.displayName}/>
        {user && <label className="profile-avatar-add" aria-label={photoBusy ? 'Uploading profile picture' : 'Add or change profile picture'} title={photoBusy ? 'Uploading picture…' : 'Add or change profile picture'}>
          {photoBusy ? <span className="profile-avatar-spinner" aria-hidden="true"/> : <Plus size={17} strokeWidth={2.5}/>}
          <input type="file" accept="image/*" disabled={photoBusy} onChange={e=>{const file=e.target.files?.[0];if(file)onPhotoUpload(file);e.currentTarget.value=''}}/>
        </label>}
      </div>
      {user && <button disabled={profileSyncPending||!detailsReady} className="profile-edit-trigger" type="button" aria-label={t("Edit your profile")} title={t("Edit your profile")} onClick={()=>{
        setNameDraft(user.displayName || '')
        setUsernameDraft(username)
        setDetailsDraft(details)
        setProfileEditNotice('')
        setEditingProfile(true)
      }}><Pencil size={18}/></button>}
    </div>
    {!user ? <><h2>{t("Your name")}</h2><p className="profile-handle">@yourusername</p></> : <>
      <h2>{user.displayName || t('Your name')}</h2>
      <p className="profile-handle">{username ? `@${username}` : user.email}</p>
      {profileSyncPending&&<p className="accent-help" role="status">{t("Updating profile…")}</p>}
      {!profileSyncPending&&!detailsReady&&<p className="accent-help" role="status">{t("Reconnect and refresh to verify your profile details before editing.")}</p>}
      {detailsReady&&<p className="accent-help">{t('About, location and occupation: ')}{t(details.visibility==='everyone'?'Everyone on Chater':details.visibility==='contacts'?'Established contacts':'Only me')}</p>}
      {!editingProfile ? <>
        {details.about ? <p className="profile-bio">{details.about}</p> : <p className="profile-details-empty">{t("Add a short description to introduce yourself.")}</p>}
        {(details.location || details.occupation) && <dl className="profile-detail-list">
          {details.occupation && <div><dt>{t("Occupation")}</dt><dd>{details.occupation}</dd></div>}
          {details.location && <div><dt>{t("Location")}</dt><dd>{details.location}</dd></div>}
        </dl>}
      </> : <form className="registration-form profile-details-form profile-edit-form" aria-label={t("Edit your complete profile")} onSubmit={async event=>{
        event.preventDefault()
        setProfileEditNotice('')
        const normalizedName=nameDraft.trim().replace(/\s+/g,' ')
        const normalizedUsername=usernameDraft.trim().toLowerCase()
        const normalizedDetails={
          about:detailsDraft.about.trim().replace(/\s+/g,' '),
          location:detailsDraft.location.trim().replace(/\s+/g,' '),
          occupation:detailsDraft.occupation.trim().replace(/\s+/g,' '),visibility:detailsDraft.visibility
        }
        if(normalizedName.length<2||normalizedName.length>50){setProfileEditNotice('Your profile name must be 2–50 characters.');return}
        if(!/^[a-z0-9_]{3,20}$/.test(normalizedUsername)){setProfileEditNotice('Username must be 3–20 characters using lowercase letters, numbers or underscores.');return}
        if(normalizedDetails.about.length>160||normalizedDetails.location.length>60||normalizedDetails.occupation.length>60){setProfileEditNotice('Please check the character limits: About 160, Location 60, Occupation 60.');return}
        setProfileSaveBusy(true)
        try {
          await onDisplayNameChange(normalizedName)
          await onUsernameChange(normalizedUsername)
          await onDetailsChange(normalizedDetails)
          setEditingProfile(false)
          setProfileEditNotice('')
        } catch(error) {
          setProfileEditNotice(error instanceof Error?error.message:'We could not save your profile. Please try again.')
        } finally { setProfileSaveBusy(false) }
      }}>
        <label htmlFor="profile-name-edit">{t("Profile name")}<input id="profile-name-edit" autoComplete="name" maxLength={50} value={nameDraft} onChange={event=>{setNameDraft(event.target.value);setProfileEditNotice('')}} placeholder={t("Your name")}/></label>
        <label htmlFor="profile-username-edit">{t("Username")}<input id="profile-username-edit" autoComplete="username" maxLength={20} value={usernameDraft} onChange={event=>{setUsernameDraft(event.target.value.toLowerCase().replace(/[^a-z0-9_]/g,''));setProfileEditNotice('')}} placeholder="yourusername"/></label>
        <small>{t("Username: 3–20 characters, lowercase letters, numbers and underscores.")}</small>
        <label htmlFor="profile-about-edit">{t("About you")}<textarea id="profile-about-edit" rows={3} maxLength={160} value={detailsDraft.about} onChange={event=>{setDetailsDraft(current=>({...current,about:event.target.value}));setProfileEditNotice('')}} placeholder={t("A little about yourself…")}/></label>
        <small className="profile-character-count">{detailsDraft.about.length}/160 {t("characters")}</small>
        <label htmlFor="profile-occupation-edit">{t("Occupation")}<input id="profile-occupation-edit" maxLength={60} value={detailsDraft.occupation} onChange={event=>{setDetailsDraft(current=>({...current,occupation:event.target.value}));setProfileEditNotice('')}} placeholder={t("What do you do?")}/></label>
        <label htmlFor="profile-location-edit">{t("Location")}<input id="profile-location-edit" maxLength={60} value={detailsDraft.location} onChange={event=>{setDetailsDraft(current=>({...current,location:event.target.value}));setProfileEditNotice('')}} placeholder={t("City or general area")}/></label>
        <label htmlFor="profile-detail-visibility">{t("Who can see profile details?")}<select id="profile-detail-visibility" value={detailsDraft.visibility} onChange={e=>{setDetailsDraft(current=>({...current,visibility:e.target.value as ProfileVisibility}));setProfileEditNotice('')}}><option value="everyone">{t("Everyone on Chater")}</option><option value="contacts">{t("Established contacts")}</option><option value="only-me">{t("Only me")}</option></select></label>
        <small>{t("Controls About, location and occupation only. Your name, username and profile photo remain discoverable. Previously viewed details may have been saved by others.")}</small>
        <div className="dialog-actions">
          <button className="secondary-button" type="button" disabled={profileSaveBusy} onClick={()=>{setEditingProfile(false);setNameDraft(user.displayName||'');setUsernameDraft(username);setDetailsDraft(details);setProfileEditNotice('')}}>{t("Cancel")}</button>
          <button className="primary-button" type="submit" disabled={profileSaveBusy}>{t(profileSaveBusy?'Saving…':'Save profile')}</button>
        </div>
      </form>}
      {profileEditNotice&&<p className="dialog-notice" role="status">{systemNotice(profileEditNotice)}</p>}
    </>}
    {(!user || !user.emailVerified) && <p className="profile-about">{t(user ? 'Please verify your email address.' : 'Add a little about yourself.')}</p>}
    {user ? <>
      {photoNotice&&<p className="dialog-notice profile-photo-notice" role="alert">{photoNotice}</p>}
      <button className="secondary-button profile-settings-button" onClick={onShowQr} disabled={!username}><QrCode size={16}/> <span lang={language}>{t('My QR code')}</span></button><button className="secondary-button profile-settings-button" onClick={onSettings}><Settings size={16}/> <span lang={language}>{t('Chat settings')}</span></button>
    </> : <>
      <button className="primary-button profile-create-button" onClick={onRegister}><span lang={language}>{t('Create account')}</span></button>
      <button className="secondary-button profile-settings-button" onClick={onLogin}><span lang={language}>{t('Sign in')}</span></button>
      <button className="secondary-button profile-settings-button" onClick={onSettings}><Settings size={16}/> <span lang={language}>{t('Chat settings')}</span></button>
    </>}
  </div><div className="profile-options"><button onClick={onSecurity}><ShieldCheck/><span><strong><span lang={language}>{t('Privacy and security')}</span></strong><small>Choose who can reach you</small></span><ChevronRight/></button><button onClick={onSettings}><Bell/><span><strong><span lang={language}>{t('Notifications')}</span></strong><small>Make Chater yours</small></span><ChevronRight/></button><button onClick={onSettings}><HelpCircle/><span><strong>Help and support</strong><small>We're here to help</small></span><ChevronRight/></button></div></div>
}