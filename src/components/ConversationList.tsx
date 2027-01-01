import UnfinishedChatsPanel from './UnfinishedChatsPanel'
import type {DraftTarget} from '../lib/unfinishedChats'
import {useOnlineStatus} from '../lib/networkStatus'
import {translateInterface,useInterfaceLanguage,type InterfaceLanguage} from '../lib/interfaceLanguage'
import {useHiddenMessageRows,hiddenStateKey,locallyHiddenMessage} from '../lib/hiddenMessageSync'
import {readChatClearBefore,rememberChatClear,clearStamp} from '../lib/chatClearState'
import {groupIsUnread,type GroupReadControls,type GroupReadSummary} from '../lib/groupReadState'
import type {DirectNotificationControls} from '../lib/directNotifications'
import {resolveChaterMedia} from '../lib/media'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Archive, BellOff, MessageCircle, ListPlus, MoreVertical, Pin, Plus, Star, X } from 'lucide-react'
import { collection, doc, getDoc, onSnapshot, query as firestoreQuery, where, runTransaction, serverTimestamp } from 'firebase/firestore'
import { firestoreDb } from '../lib/firebase'
import {loadInbox,saveInbox,organization,mergeOrganization,commitInboxReadState,INBOX_PRESENTED_EVENT,applyInboxPresentation,type InboxPreferences,type InboxPreference,type Organization} from '../lib/inboxPreferences'
import ChatListsPanel from './ChatListsPanel'
import UnreadCountPanel from './UnreadCountPanel'
import UnreadReviewPanel from './UnreadReviewPanel'
import {orderedUnreadReviewTargets,unreadReviewKey,type UnreadReviewTarget} from '../lib/unreadReview'
import type {UnreadCount,UnreadCountTarget} from '../lib/unreadCount'
import QuickChatLists,{type ListTarget} from './QuickChatLists'
import type {GroupSummary} from '../lib/groupNotifications'
import {useChatLists,type ListState} from '../lib/chatLists'
import {createInboxProfileCache,emptyInboxProfile} from '../lib/inboxProfiles'
import { createConversationId, timestampToMillis, type ChatConversation, type ChatUser } from '../lib/chat'

type ConversationListProps = {
  userId: string | null
  search: string
  filter?: 'All' | 'Unread' | 'Favorites' | 'Archived' | 'Groups' | 'Drafts'
  customListId?: string|null
  onCustomListChange?: (id:string|null)=>void
  sharedLists?:ListState
  onSharedListRetry?:()=>void
  listManagerOpen?:boolean
  onListManagerOpenChange?:(open:boolean)=>void
  memberGroups?:GroupSummary[]
  groupsReady?:boolean
  groupReads?:GroupReadControls
  onOpenGroup?:(id:string)=>void
  verifiedDrafts?:boolean
  draftsVisible?:boolean
  onOpenSaved?:()=>void
  directMutes?: DirectNotificationControls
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
  lastMessageId?:string
}

function formatConversationTime(value: unknown,language:InterfaceLanguage): string {
  const millis = timestampToMillis(value)
  if (!millis) return ''
  const date = new Date(millis)
  const today = new Date()
  if (date.toDateString() === today.toDateString()) {
    return new Intl.DateTimeFormat(language==='fr'?'fr':undefined, { hour: 'numeric', minute: '2-digit' }).format(date)
  }
  return new Intl.DateTimeFormat(language==='fr'?'fr':undefined, { month: 'short', day: 'numeric' }).format(date)
}

function ConversationAvatar({ user }: { user: ChatUser }) {
  return <span className="profile-avatar conversation-list-avatar" aria-label={user.displayName + ' profile picture'}>
    {user.photoURL ? <img src={resolveChaterMedia(user.photoURL)} alt="" /> : user.displayName.trim().charAt(0).toUpperCase()}
  </span>
}

export default function ConversationList({ userId, search, filter='All', customListId=null, onCustomListChange, sharedLists,onSharedListRetry,listManagerOpen,onListManagerOpenChange, memberGroups=[],groupsReady=false,groupReads,onOpenGroup,verifiedDrafts=false,draftsVisible=true,onOpenSaved,directMutes, onOpen, onStartConversation, onFindPeople }: ConversationListProps) {
  const {language,t}=useInterfaceLanguage()
  const online=useOnlineStatus()
  const [listRetry,setListRetry]=useState(0)
  const [listTarget,setListTarget]=useState<ListTarget|null>(null)
  const localLists=useChatLists(firestoreDb,onCustomListChange&&!sharedLists?userId||'':'',listRetry)
  const chatLists=sharedLists??localLists
  const activeList=chatLists.ready?chatLists.lists.find(list=>list.key===customListId):undefined
  useEffect(()=>{
    if(customListId&&chatLists.ready&&!activeList)onCustomListChange?.(null)
  },[customListId,chatLists.ready,activeList,onCustomListChange])
  const [prefs,setPrefs]=useState<InboxPreferences>(()=>loadInbox(userId))
  const [menuId,setMenuId]=useState<string|null>(null)
  const [reviewOpen,setReviewOpen]=useState(false)
  const [checkedCounts,setCheckedCounts]=useState<{uid:string;revision:string;checkedAt:number;results:Record<string,UnreadCount|null>}|null>(null)
  const [conversationsConfirmedUid,setConversationsConfirmedUid]=useState<string|null>(null)
  const [unreadTarget,setUnreadTarget]=useState<(UnreadCountTarget&{uid:string})|null>(null)
  const [organizationReady,setOrganizationReady]=useState(false)
  const [organizationBusy,setOrganizationBusy]=useState(false)
  const [organizationNotice,setOrganizationNotice]=useState('')
  const owner=useRef(userId)
  const saving=useRef(false)
  const updatePreference=(id:string,patch:InboxPreference)=>{
    setPrefs(current=>{const next={...current,[id]:{...current[id],...patch,...(patch.readAt!==undefined?{readAt:Math.max(current[id]?.readAt||0,patch.readAt)}:{})}};saveInbox(userId,next);return next})
  }
  useEffect(()=>{
    owner.current=userId;setUnreadTarget(null);setReviewOpen(false);setListTarget(null);setPrefs(loadInbox(userId));setMenuId(null);setOrganizationReady(false);setOrganizationBusy(false);saving.current=false;setOrganizationNotice('')
    const db=firestoreDb
    if(!db||!userId)return
    let active=true
    const attempted=new Set<string>()
    const knownRemote=new Set<string>()
    let migrating=false
    let confirmed=false
    const migrate=async()=>{
      if(migrating||!active||!confirmed)return
      migrating=true
      setOrganizationReady(false)
      try{
        // Drain every old preference in short, bounded transactions, even
        // when all listener callbacks arrive while a batch is in flight.
        // Read every candidate before writing; remote records always win.
        while(active&&confirmed){
          const candidates=Object.entries(loadInbox(userId)).filter(([id,flags])=>!attempted.has(id)&&Object.values(organization(flags)).some(Boolean)).slice(0,20)
          if(!candidates.length)break
          const refs=candidates.map(([id])=>doc(db,'users',userId,'inboxPreferences',id))
          await runTransaction(db,async tx=>{
            const states=await Promise.all(refs.map(ref=>tx.get(ref)))
            if(!active)return
            for(let i=0;i<candidates.length;i++){
              if(!states[i].exists())tx.set(refs[i],{...organization(candidates[i][1]),updatedAt:serverTimestamp()})
            }
          })
          if(!active)return
          for(const [id] of candidates)attempted.add(id)
        }
        if(active){setOrganizationReady(confirmed);setOrganizationNotice('')}
      }catch{if(active){setOrganizationReady(false);setOrganizationNotice('Chat organization could not sync. Reopen Chats to retry.')}}
      finally{migrating=false}
    }
    const stop=onSnapshot(collection(db,'users',userId,'inboxPreferences'),{includeMetadataChanges:true},snapshot=>{
      if(!active)return
      if(snapshot.metadata?.fromCache||snapshot.metadata?.hasPendingWrites){confirmed=false;setOrganizationReady(false);return}
      confirmed=true
      const remote=Object.fromEntries(snapshot.docs.map(item=>[item.id,item.data()]))
      for(const id of Object.keys(remote)){knownRemote.add(id);attempted.add(id);const stamp=clearStamp(remote[id].clearedThrough);if(stamp)rememberChatClear(userId,id,stamp)}
      setPrefs(current=>{
        const next={...current}
        for(const id of knownRemote)next[id]=mergeOrganization(current[id],remote[id])
        saveInbox(userId,next);return next
      })
      // A remote snapshot can arrive during migration. The running drain
      // rechecks its own queue instead of relying on another listener callback.
      void migrate()
    },()=>{if(active){confirmed=false;setOrganizationReady(false);setOrganizationNotice('Chat organization is available locally until you reconnect.')}})
    return()=>{active=false;if(owner.current===userId)owner.current=null;stop()}
  },[userId])
  const changeOrganization=async(id:string,patch:Organization)=>{
    if(!firestoreDb||!userId||!organizationReady||saving.current)return
    saving.current=true;setOrganizationBusy(true);setOrganizationNotice('');setMenuId(null)
    const db=firestoreDb
    try{
      const ref=doc(db,'users',userId,'inboxPreferences',id)
      await runTransaction(db,async tx=>{
        // Merge only the chosen field, not another device's other choices.
        await tx.get(ref)
        tx.set(ref,{...patch,updatedAt:serverTimestamp()},{merge:true})
      })
    }catch{if(owner.current===userId)setOrganizationNotice('Chat option not saved. Check your connection and try again.')}
    finally{if(owner.current===userId){saving.current=false;setOrganizationBusy(false)}}
  }

  const changeReadState=(item:InboxItem,forceUnread:boolean)=>{
    const at=Math.max(prefs[item.user.uid]?.readAt||0,timestampToMillis(item.lastMessageAt))
    const state={readAt:at,forceUnread}
    updatePreference(item.user.uid,state);setMenuId(null)
    if(firestoreDb&&userId)void commitInboxReadState(firestoreDb,userId,item.user.uid,state).catch(()=>{
      if(owner.current===userId)setOrganizationNotice('Read status changed here. It could not sync to your other devices; reconnect and try again.')
    })
  }

  useEffect(()=>{if(filter!=='Unread'||customListId)setReviewOpen(false)},[filter,customListId])

  const [conversations, setConversations] = useState<ChatConversation[]>([])
  const [contacts, setContacts] = useState<ChatUser[]>([])
  const [contactsConfirmedUid,setContactsConfirmedUid]=useState<string|null>(null)
  const [busy, setBusy] = useState(false)
  const [contactsBusy, setContactsBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const profileCache=useMemo(()=>{
    const db=firestoreDb
    if(!userId||!db)return null
    return createInboxProfileCache(userId,async id=>{
      const snapshot=await getDoc(doc(db,'users',id))
      return snapshot.exists()?snapshot.data() as Record<string,unknown>:null
    })
  },[userId])
  useEffect(()=>{profileCache?.resume();return()=>profileCache?.dispose()},[profileCache])
  useEffect(()=>{
    if(!userId)return
    const presented=(event:Event)=>{
      if(owner.current!==userId)return
      const value=(event as CustomEvent).detail
      setPrefs(current=>{
        const next=applyInboxPresentation(current,userId,value)
        if(next!==current)saveInbox(userId,next)
        return next
      })
    }
    window.addEventListener(INBOX_PRESENTED_EVENT,presented)
    return()=>window.removeEventListener(INBOX_PRESENTED_EVENT,presented)
  },[userId])


  useEffect(() => {
    setConversationsConfirmedUid(null)
    if (!userId || !firestoreDb || !profileCache) {setConversations([]);setBusy(false);return}
    const db=firestoreDb
    let active=true,revision=0
    setBusy(true);setNotice('')
    const q=firestoreQuery(collection(db,'conversations'),where('participants','array-contains',userId))
    const unsubscribe=onSnapshot(q,{includeMetadataChanges:true},snapshot=>{
      if(!active)return
      setConversationsConfirmedUid(snapshot.metadata?.fromCache===false&&!snapshot.metadata.hasPendingWrites?userId:null)
      if(snapshot.metadata?.fromCache&&snapshot.empty)return
      const stamp=++revision
      const rows:ChatConversation[]=[]
      for(const item of snapshot.docs){
        const data=item.data() as Record<string,unknown>
        const participants=Array.isArray(data.participants)?data.participants.filter((value):value is string=>typeof value==='string'):[]
        const other=participants.find(id=>id!==userId)
        if(!other||participants.length!==2||!participants.includes(userId))continue
        rows.push({id:item.id,user:profileCache.peek(other)||emptyInboxProfile(other),
          lastMessageText:typeof data.lastMessageText==='string'?data.lastMessageText:'',
          lastMessageSenderId:typeof data.lastMessageSenderId==='string'?data.lastMessageSenderId:'',
          lastMessageAt:data.lastMessageAt,lastMessageId:typeof data.lastMessageId==='string'?data.lastMessageId:undefined})
      }
      // Server-authorized conversation rows render now, not after every public
      // profile network request finishes. Existing names arrive from the cache.
      setConversations(rows.sort((a,b)=>timestampToMillis(b.lastMessageAt)-timestampToMillis(a.lastMessageAt)))
      setBusy(false)
      performance.mark?.('chater:inbox-conversations-ready')
      for(const row of rows)void profileCache.load(row.user.uid).then(user=>{
        if(active&&stamp===revision&&user)setConversations(current=>current.map(item=>item.id===row.id?{...item,user}:item))
      })
    },()=>{
      if(active){setConversationsConfirmedUid(null);setBusy(false);setNotice('Your conversations could not be loaded. Check your connection and try again.')}
    })
    return()=>{active=false;unsubscribe()}
  },[userId,profileCache])

  // Saved contacts hydrate independently and share the same in-flight profile
  // requests with conversation rows, so a contact is fetched at most once.
  useEffect(()=>{
    setContactsConfirmedUid(null)
    if(!userId||!firestoreDb||!profileCache){setContacts([]);setContactsBusy(false);return}
    const db=firestoreDb
    let active=true,revision=0
    setContactsBusy(true)
    const stop=onSnapshot(collection(db,'users',userId,'contacts'),{includeMetadataChanges:true},snapshot=>{
      if(!active)return
      setContactsConfirmedUid(snapshot.metadata?.fromCache===false&&!snapshot.metadata.hasPendingWrites?userId:null)
      if(snapshot.metadata?.fromCache&&snapshot.empty)return
      const stamp=++revision
      const ids=[...new Set(snapshot.docs.map(link=>{const d=link.data();return typeof d.uid==='string'?d.uid:link.id}).filter(id=>!!id&&id!==userId))]
      const cached=ids.flatMap(id=>{const profile=profileCache.peek(id);return profile?[profile]:[]})
      setContacts(cached)
      let remaining=ids.length
      setContactsBusy(remaining>cached.length)
      performance.mark?.('chater:inbox-contacts-ready')
      for(const id of ids)void profileCache.load(id).then(profile=>{
        if(!active||stamp!==revision)return
        if(--remaining===0)setContactsBusy(false)
        setContacts(current=>{const next=current.filter(entry=>entry.uid!==id);if(profile)next.push(profile);return next})
      })
    },()=>{if(active){setContactsConfirmedUid(null);setContactsBusy(false);setNotice('Your saved contacts could not be loaded. Check your connection and try again.')}})
    return()=>{active=false;stop()}
  },[userId,profileCache])

  const hiddenRows=useHiddenMessageRows(firestoreDb,userId||'')
  const directLatestHidden=(item:ChatConversation)=>!!(userId&&item.lastMessageId&&(hiddenRows[hiddenStateKey('direct',item.id)]?.includes(item.lastMessageId)||locallyHiddenMessage(userId,'direct',item.id,item.lastMessageId)))
  const groupLatestHidden=(item:GroupReadSummary)=>!!(userId&&item.messageId&&(hiddenRows[hiddenStateKey('group',item.id)]?.includes(item.messageId)||locallyHiddenMessage(userId,'group',item.id,item.messageId)))
  const visibleConversations=conversations.map(item=>{
    const cutoff=userId?Math.max(readChatClearBefore(userId,createConversationId(userId,item.user.uid)),prefs[item.user.uid]?.clearedThrough||0):0
    return directLatestHidden(item)||cutoff>0&&timestampToMillis(item.lastMessageAt)<=cutoff?{...item,lastMessageText:'',lastMessageSenderId:'',lastMessageAt:null}:item
  })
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
  const inboxItems = [...visibleConversations, ...contactOnlyItems].sort((left, right) => {
    const pinDifference=Number(!!prefs[right.user.uid]?.pinned)-Number(!!prefs[left.user.uid]?.pinned)
    if(pinDifference)return pinDifference
    const recentDifference = timestampToMillis(right.lastMessageAt) - timestampToMillis(left.lastMessageAt)
    return recentDifference || left.user.displayName.localeCompare(right.user.displayName)
  })

  const isUnread=(item:InboxItem)=>{
    const clear=userId?Math.max(readChatClearBefore(userId,createConversationId(userId,item.user.uid)),prefs[item.user.uid]?.clearedThrough||0):0
    const stamp=timestampToMillis(item.lastMessageAt)
    return !directLatestHidden(item)&&!(clear>0&&stamp<=clear)&&(!!prefs[item.user.uid]?.forceUnread||(item.lastMessageSenderId!==userId&&stamp>(prefs[item.user.uid]?.readAt||0)))
  }
  // Review includes actual non-archived conversations even if the latest
  // summary is outgoing/hidden; no history scan happens until requested.
  const canReview=!!userId&&conversationsConfirmedUid===userId&&organizationReady&&(!onOpenGroup||groupsReady&&groupReads?.ready&&groupReads.pendingIds.length===0)
  const reviewTargets:UnreadReviewTarget[]=(reviewOpen||checkedCounts)&&canReview&&filter==='Unread'&&!customListId?orderedUnreadReviewTargets([
    ...conversations.filter(row=>!prefs[row.user.uid]?.archived).map(row=>({scope:'direct' as const,id:row.user.uid,name:row.user.displayName,stamp:timestampToMillis(row.lastMessageAt)})),
    ...(onOpenGroup?memberGroups.map(group=>({scope:'group' as const,id:group.id,name:group.name,stamp:group.stamp})):[])
  ]):[]
  // Invalidate all snapshots when confirmed membership, latest messages,
  // personal read/clear/hide state changes. Names/messages stay unmodified.
  const reviewDirectRows=(reviewOpen||checkedCounts)&&canReview&&filter==='Unread'&&!customListId?new Map(conversations.map(row=>[row.user.uid,row])):null
  const reviewGroupRows=(reviewOpen||checkedCounts)&&canReview&&filter==='Unread'&&!customListId?new Map(memberGroups.map(row=>[row.id,row])):null
  const reviewRevision=(reviewOpen||checkedCounts)&&canReview&&filter==='Unread'&&!customListId?JSON.stringify(reviewTargets.map(target=>{
    if(target.scope==='group'){
      const g=reviewGroupRows?.get(target.id),p=groupReads?.rows[target.id]
      return [target.scope,target.id,target.stamp,g?.messageId,g?.senderId,g?.retracted,p?.readAt,p?.forceUnread,hiddenRows[hiddenStateKey('group',target.id)]]
    }
    const c=reviewDirectRows?.get(target.id),p=prefs[target.id]
    return [target.scope,target.id,target.stamp,c?.lastMessageId,c?.lastMessageSenderId,c?.lastMessageText==='Message deleted',p?.readAt,p?.forceUnread,p?.clearedThrough,hiddenRows[hiddenStateKey('direct',c?.id||'')]]
  })):''
  // These are explicit bounded snapshots, not live totals. Never persist or
  // issue background reads. Invalidate on owner, confirmed state, filter,
  // visibility, disconnect or an elapsed minute from the start of the check.
  const snapshot=checkedCounts&&checkedCounts.uid===userId&&canReview&&filter==='Unread'&&!customListId&&checkedCounts.revision===reviewRevision&&Date.now()-checkedCounts.checkedAt<60000&&Date.now()>=checkedCounts.checkedAt?checkedCounts:null
  useEffect(()=>{
    if(!checkedCounts)return
    if(!snapshot){setCheckedCounts(null);return}
    const clear=()=>setCheckedCounts(null)
    const timer=window.setTimeout(clear,Math.max(0,60000-(Date.now()-snapshot.checkedAt)))
    window.addEventListener('offline',clear)
    window.addEventListener('blur',clear)
    document.addEventListener('visibilitychange',clear)
    return()=>{window.clearTimeout(timer);window.removeEventListener('offline',clear);window.removeEventListener('blur',clear);document.removeEventListener('visibilitychange',clear)}
  },[checkedCounts,snapshot])
  const checked=(scope:UnreadCountTarget['scope'],id:string)=>{
    const result=snapshot?.results[unreadReviewKey({scope,id,name:''})]
    return result&&(result.count>0||result.manualUnread)?result:null
  }
  const badge=(scope:UnreadCountTarget['scope'],id:string,unread:boolean)=>{
    const result=checked(scope,id)
    return result&&result.count>0?<span className="inbox-checked-count" aria-label={t('Checked unread count')+': '+(result.limited?t('At least')+' ':'')+result.count}>{result.count}{result.limited?'+' : ''}</span>:unread||result?.manualUnread?<span className="inbox-unread-dot" aria-label={t('Unread')}/>:null
  }
  const showCounts=(results:Record<string,UnreadCount|null>,checkedAt:number)=>{
    if(canReview&&userId&&Date.now()-checkedAt<60000&&Date.now()>=checkedAt){
      setCheckedCounts({uid:userId,revision:reviewRevision,checkedAt,results})
      setReviewOpen(false)
      return true
    }
    setCheckedCounts(null)
    return false
  }
  const filteredItems = (() => {
    const term = search.trim().replace(/^@/, '').toLowerCase()
    return inboxItems.filter(item=>{
      const preference=prefs[item.user.uid]||{}
      if(customListId&&(!organizationReady||!activeList||!activeList.peerUids.includes(item.user.uid)))return false
      if(filter==='Archived'?!preference.archived:preference.archived)return false
      if(filter==='Favorites'&&!preference.favorite)return false
      if(filter==='Unread'&&!isUnread(item)&&!checked('direct',item.user.uid))return false
      if(filter==='Groups')return false
      return !term||item.user.displayName.toLowerCase().includes(term)||item.user.username.toLowerCase().includes(term)||item.lastMessageText.toLowerCase().includes(term)
    })
  })()

  const listedGroups=groupsReady&&onOpenGroup?memberGroups.filter(g=>(customListId?!!activeList?.groupIds?.includes(g.id):filter==='Unread'&&(!groupLatestHidden(g)&&groupReads?.ready&&groupIsUnread(userId||'',g,groupReads.rows[g.id])||!!checked('group',g.id)))&&g.name.toLowerCase().includes(search.trim().toLowerCase())).sort((a,b)=>b.stamp-a.stamp):[]
  const openReviewed=(target:UnreadReviewTarget)=>{
    if(!canReview||!reviewTargets.some(row=>row.scope===target.scope&&row.id===target.id))return
    setReviewOpen(false)
    if(target.scope==='group'){onOpenGroup?.(target.id);return}
    const match=conversations.find(row=>row.user.uid===target.id)
    if(match)onOpen(match.user)
  }
  const draftDirectReady=online&&conversationsConfirmedUid===userId
  const draftContactsReady=online&&contactsConfirmedUid===userId&&!contactsBusy
  const draftGroupsReady=online&&groupsReady&&!!onOpenGroup
  const canOpenDraftSaved=!!onOpenSaved
  const draftTargets=useMemo<DraftTarget[]>(()=>{
    if(!userId||!verifiedDrafts||filter!=='Drafts'||!draftsVisible)return []
    const peers=new Map<string,ChatUser>()
    if(draftDirectReady)for(const row of conversations)peers.set(row.user.uid,row.user)
    if(draftContactsReady)for(const peer of contacts)if(!peers.has(peer.uid))peers.set(peer.uid,peer)
    return [
      ...Array.from(peers.values()).map(peer=>({scope:'direct' as const,id:peer.uid,name:peer.displayName})),
      ...(draftGroupsReady?memberGroups.map(g=>({scope:'group' as const,id:g.id,name:g.name})):[]),
      ...(canOpenDraftSaved?[{scope:'saved' as const,id:userId,name:translateInterface(language,'Saved messages · Just for you')}]:[])
    ]
  },[userId,verifiedDrafts,filter,draftsVisible,draftDirectReady,draftContactsReady,draftGroupsReady,conversations,contacts,memberGroups,canOpenDraftSaved,language])
  const openDraftTarget=(target:DraftTarget)=>{
    if(!draftTargets.some(row=>row.scope===target.scope&&row.id===target.id))return
    if(target.scope==='saved'){onOpenSaved?.();return}
    if(target.scope==='group'){if(draftGroupsReady)onOpenGroup?.(target.id);return}
    const peer=(draftDirectReady?conversations.find(r=>r.user.uid===target.id)?.user:undefined)??(draftContactsReady?contacts.find(r=>r.uid===target.id):undefined)
    if(peer)onOpen(peer)
  }
  const verifiedTarget=listTarget?.kind==='group'?(groupsReady?memberGroups.find(g=>g.id===listTarget.id):undefined):inboxItems.find(item=>item.user.uid===listTarget?.id)
  const waitingGroups=!!customListId&&!!activeList?.groupIds?.length&&!groupsReady
  useEffect(()=>{if(listTarget&&!verifiedTarget)setListTarget(null)},[listTarget,verifiedTarget])
  if (!userId) {
    return <section className="conversation-list-section" aria-label={t('Your conversations')}>
      <h1 className="a11y-heading"><span lang={language}>{t('Chats')}</span></h1>
      <div className="empty-state chat-empty">
        <div className="conversation-empty-icon"><MessageCircle size={34}/></div>
        <p className="eyebrow"><span lang={language}>{t('YOUR CHATER INBOX')}</span></p>
        <h2><span lang={language}>{t('Conversations start here.')}</span></h2>
        <p className="empty-description"><span lang={language}>{t('Find any Chater member. Sign in to send a message, reply whenever you want, or block an account from contacting you.')}</span></p>
        <button className="primary-button" onClick={onStartConversation}><Plus size={17}/> <span lang={language}>{t('Start a conversation')}</span></button>
        <button className="text-button" onClick={onFindPeople}><span lang={language}>{t('Find people by username')}</span></button>
      </div>
    </section>
  }

  if(filter==='Drafts'&&!customListId)return <section className="conversation-list-section">
    {verifiedDrafts&&draftsVisible?<UnfinishedChatsPanel key={userId} uid={userId} targets={draftTargets} confirmed={!!draftDirectReady&&!!draftContactsReady&&(!onOpenGroup||draftGroupsReady)} search={search} onOpen={openDraftTarget}/>:null}
  </section>

  return <section className="conversation-list-section" aria-label={t('Your conversations')}>
    <h1 className="a11y-heading"><span lang={language}>{t('Chats')}</span></h1>
    {onCustomListChange&&firestoreDb&&<ChatListsPanel key={userId} db={firestoreDb} uid={userId} lists={chatLists.lists} ready={chatLists.ready} notice={chatLists.notice} selected={customListId} onSelect={onCustomListChange} peers={inboxItems.map(item=>({uid:item.user.uid,name:item.user.displayName,username:item.user.username,archived:!!prefs[item.user.uid]?.archived}))} groups={memberGroups} groupsReady={groupsReady} hideStrip={!!sharedLists} managerOpen={listManagerOpen} onManagerOpenChange={onListManagerOpenChange} onRetry={onSharedListRetry??(()=>setListRetry(i=>i+1))}/>}
    {listTarget&&verifiedTarget&&firestoreDb&&<QuickChatLists key={userId+':'+listTarget.kind+':'+listTarget.id} db={firestoreDb} uid={userId} target={listTarget} available={true} lists={chatLists.lists} ready={chatLists.ready} notice={chatLists.notice} onRetry={onSharedListRetry??(()=>setListRetry(i=>i+1))} onClose={()=>setListTarget(null)}/>}
    {filter==='Unread'&&!customListId&&firestoreDb&&<div className="unread-review-entry">
      {!reviewOpen?<><button type="button" className="secondary-button" disabled={!canReview} onClick={()=>{setUnreadTarget(null);setMenuId(null);setListTarget(null);setCheckedCounts(null);setReviewOpen(true)}}>{t('Review unread counts')}</button>{!canReview&&<small className="accent-help">{t('Connect to confirm your chats before checking counts.')}</small>}</>:canReview?<UnreadReviewPanel key={userId+':'+reviewRevision} db={firestoreDb} uid={userId} targets={reviewTargets} onClose={()=>setReviewOpen(false)} onOpen={openReviewed} onShowCounts={showCounts}/>:<><p role="status" className="accent-help">{t('Connect to confirm your chats before checking counts.')}</p><button type="button" className="secondary-button" onClick={()=>setReviewOpen(false)}>{t('Close unread review')}</button></>}
      {snapshot&&<div className="unread-review-snapshot"><small>{t('Checked counts only · expire after one minute')}</small><button type="button" className="text-button" onClick={()=>setCheckedCounts(null)}>{t('Clear checked counts')}</button></div>}
    </div>}
    {unreadTarget?.uid===userId&&firestoreDb&&((unreadTarget.scope==='direct'&&conversations.some(c=>c.user.uid===unreadTarget.id))||(unreadTarget.scope==='group'&&groupsReady&&memberGroups.some(g=>g.id===unreadTarget.id)))&&<UnreadCountPanel key={userId+':'+unreadTarget.scope+':'+unreadTarget.id} db={firestoreDb} uid={userId} target={unreadTarget} onClose={()=>setUnreadTarget(null)}/>}
    {notice && <p className="conversation-list-notice" role="status">{notice}</p>}
    {customListId&&chatLists.ready&&!organizationReady&&!organizationNotice&&<p role="status" className="conversation-list-notice"><span lang={language}>{t('Syncing chat organization…')}</span></p>}
    {organizationNotice&&<p className="conversation-list-notice" role="status">{organizationNotice}</p>}
    {(busy || contactsBusy) && inboxItems.length === 0 && <p className="conversation-list-loading" role="status"><span lang={language}>{t('Loading your conversations and contacts…')}</span></p>}
    {!busy && !contactsBusy && !notice && !customListId && inboxItems.length === 0 && !listedGroups.length && <div className="empty-state chat-empty conversation-list-empty">
      <div className="conversation-empty-icon"><MessageCircle size={34}/></div>
      <p className="eyebrow"><span lang={language}>{t('YOUR CHATS')}</span></p>
      <h2>{language==='en'?<>Your conversations<br/>start here.</>:<span lang={language}>{t('Your conversations start here.')}</span>}</h2>
      <p className="empty-description"><span lang={language}>{t('People you add to your Chater contacts will appear here. You can message anyone directly, reply whenever you want, or block an account.')}</span></p>
      <button className="primary-button" onClick={onStartConversation}><Plus size={17}/> <span lang={language}>{t('Start a conversation')}</span></button>
      <button className="text-button" onClick={onFindPeople}><span lang={language}>{t('Find people by username')}</span></button>
    </div>}
    {!busy && !contactsBusy && (customListId||inboxItems.length > 0) && filteredItems.length === 0 && !listedGroups.length && !waitingGroups && (!customListId||chatLists.ready&&organizationReady) && <p className="conversation-list-loading"><span lang={language}>{t('No chats match this selection.')}</span></p>}
    {waitingGroups&&<p role="status" className="conversation-list-notice"><span lang={language}>{t('Connect to verify groups in this list.')}</span></p>}
    <div className="conversation-list">
      {listedGroups.map(group=><div className="inbox-row" key={'group:'+group.id}><button type="button" className="conversation-list-item" onClick={()=>{setCheckedCounts(null);setReviewOpen(false);setUnreadTarget(null);onOpenGroup?.(group.id)}} aria-label={t('Open group ')+group.name}><span className="profile-avatar conversation-list-avatar">{group.name.trim().charAt(0).toUpperCase()}</span><span className="conversation-list-copy"><strong>{group.name}</strong><span lang={language}>{t('Group chat')}</span></span><time>{formatConversationTime(groupLatestHidden(group)?0:group.stamp,language)}{badge('group',group.id,!!(!groupLatestHidden(group)&&groupReads?.ready&&groupIsUnread(userId||'',group,groupReads.rows[group.id])))}</time></button><button type="button" className="inbox-action-button" aria-label={t('Lists for group ')+group.name} onClick={()=>{setReviewOpen(false);setMenuId(null);setListTarget({kind:'group',id:group.id,name:group.name})}}><ListPlus size={18}/></button><button type="button" className="inbox-action-button" aria-label={t('Unread details for ')+group.name} onClick={()=>{setReviewOpen(false);setUnreadTarget({scope:'group',id:group.id,name:group.name,uid:userId})}}><MessageCircle size={18}/></button></div>)}
      {filteredItems.map(item => <div className="inbox-row" key={item.id}><button
        type="button"
        className="conversation-list-item"
        onClick={() => {setCheckedCounts(null);setReviewOpen(false);setUnreadTarget(null);onOpen(item.user)}}
        aria-label={t('Open conversation with ') + item.user.displayName}
      >
        <ConversationAvatar user={item.user}/>
        <span className="conversation-list-copy">
          <strong>{item.user.displayName}{directMutes?.isMuted(item.user.uid)&&<BellOff size={13} aria-label={t('Muted chat alerts')}/>}{prefs[item.user.uid]?.favorite&&<Star size={13}/>} {prefs[item.user.uid]?.pinned&&<Pin size={13}/>}</strong>
          <span>{item.lastMessageSenderId === userId ? language==='en'?'You: ':<span lang={language}>{t('You: ')}</span> : ''}{item.lastMessageText || <span lang={language}>{t('Start chatting')}</span>}</span>
        </span>
        <time>{formatConversationTime(item.lastMessageAt,language)}{badge('direct',item.user.uid,isUnread(item))}</time>
      </button><button type="button" className="inbox-action-button" aria-label={t('Chat options for ')+item.user.displayName} onClick={()=>(setReviewOpen(false),setMenuId(menuId===item.user.uid?null:item.user.uid))}><MoreVertical size={18}/></button>
      {menuId===item.user.uid&&<div className="inbox-actions" role="menu" aria-label={t('Inbox chat options')}><button type="button" role="menuitem" disabled={!organizationReady||organizationBusy} onClick={()=>void changeOrganization(item.user.uid,{pinned:!prefs[item.user.uid]?.pinned})}><Pin size={16}/>{prefs[item.user.uid]?.pinned?t('Unpin'):t('Pin chat')}</button><button type="button" role="menuitem" disabled={!organizationReady||organizationBusy} onClick={()=>void changeOrganization(item.user.uid,{favorite:!prefs[item.user.uid]?.favorite})}><Star size={16}/>{prefs[item.user.uid]?.favorite?t('Remove from favorites'):t('Add to favorites')}</button><button type="button" role="menuitem" disabled={!organizationReady||organizationBusy} onClick={()=>void changeOrganization(item.user.uid,{archived:!prefs[item.user.uid]?.archived})}><Archive size={16}/>{prefs[item.user.uid]?.archived?t('Unarchive'):t('Archive chat')}</button><button type="button" role="menuitem" onClick={()=>changeReadState(item,!isUnread(item))}>{isUnread(item)?t('Mark as read'):t('Mark as unread')}</button>{conversations.some(c=>c.user.uid===item.user.uid)&&<button type="button" role="menuitem" onClick={()=>{setReviewOpen(false);setMenuId(null);setUnreadTarget({scope:'direct',id:item.user.uid,name:item.user.displayName,uid:userId})}}><span lang={language}>{t('Unread details')}</span></button>}{onCustomListChange&&<button type="button" role="menuitem" onClick={()=>{setMenuId(null);setListTarget({kind:'peer',id:item.user.uid,name:item.user.displayName})}}><ListPlus size={16}/><span lang={language}>{t('Add to lists')}</span></button>}<button type="button" role="menuitem" onClick={()=>setMenuId(null)}><X size={16}/><span lang={language}>{t('Close')}</span></button>{!organizationReady&&<small><span lang={language}>{t('Connect to sync chat organization.')}</span></small>}</div>}
      </div>)}

    </div>
  </section>
}
