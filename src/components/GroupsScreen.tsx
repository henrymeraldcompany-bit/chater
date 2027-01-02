import {mixedForwardChoices} from '../lib/mixedForwardBatch'
import {commitGroupInfoChange} from '../lib/groupInfoHistory'
import {commitGroupDeparture,groupHasAuditHistory} from '../lib/groupDepartureHistory'
import {commitGroupPermissionChange} from '../lib/groupPermissionHistory'
import {commitGroupRoleChange} from '../lib/groupRoleHistory'
import {readGroupAttachmentRecovery,saveGroupAttachmentRecovery,clearGroupAttachmentRecovery,retainGroupAttachmentRecoveries,checkGroupAttachmentRecovery,type GroupAttachmentRecovery} from '../lib/groupAttachmentRecovery'
import MyReports from './MyReports'
import {useInterfaceLanguage,type InterfaceLanguage} from '../lib/interfaceLanguage'
import DateExportDialog from './DateExportDialog'
import type {DateExportRequest} from '../lib/exportDateRange'
import {readGroupDraft,saveGroupDraft,clearGroupDraft,retainGroupDrafts,validRecoveredMessageId,validRecoveredReplyId,type GroupDraftRecovery} from '../lib/groupDraftRecovery'
import {groupAdminsOnly,hasLegacyGroupMetadata,commitGroupPostingChange} from '../lib/groupPosting'
import {useHiddenMessageSync,useHiddenMessageRows,hiddenStateKey,locallyHiddenMessage} from '../lib/hiddenMessageSync'
import {fileForwardChoices} from '../lib/attachmentForwardBatch'
import {useModalKeyboardFocus,preferredChatScroll} from '../lib/modalKeyboardFocus'
import {textForwardChoices} from '../lib/textForwardBatch'
import {sendDirectGroupInvite,canDirectGroupInvite} from '../lib/groupDirectInvite'
import {groupReadSummary,groupIsUnread,type GroupReadSummary,type GroupReadControls} from '../lib/groupReadState'
import {sameAttachment} from '../lib/attachmentForward'
import ChatJumpLatest from './ChatJumpLatest'
import UnreadCountPanel from './UnreadCountPanel'
import {isThreadNearLatest,scrollThreadToLatest,NewBelowTracker} from '../lib/threadScroll'
import ChatAttachmentGallery from './ChatAttachmentGallery'
import {galleryItems,type GallerySelection} from '../lib/attachmentGallery'
import {createPortal} from 'react-dom'
import ChatDateSearch from './ChatDateSearch'
import {buildVisibleGroupExport,downloadChatText} from '../lib/chatExport'
import {fetchGroupExportPrivacy,fetchRecentGroupExport} from '../lib/recentGroupExport'
import {RECENT_EXPORT_LIMIT} from '../lib/recentChatExport'
import {getAuth} from 'firebase/auth'
import {useAttachmentPhotoPreparation} from '../lib/useAttachmentPhotoPreparation'
import AttachmentQueuePanel from './AttachmentQueuePanel'
import {assertNotCancelled,MAX_QUEUED_ATTACHMENTS,prepareAttachmentSelection,queueAttachment,sendAttachmentQueue,UPLOAD_SPACING_MS,waitForUploadSlot,type QueuedAttachment} from '../lib/attachmentQueue'
import {createGroupHistorySession,emptyGroupHistory,type GroupHistoryMessage} from '../lib/directHistorySession'
import {sendGroupMessage,createGroupTextSend} from '../lib/groupMessageSend'
import {commitReadReceipt,useReadPresentation} from '../lib/readPresentation'
import {canManageGroupPin,changeSharedPin,useSharedPin,visiblePinnedMessage} from '../lib/sharedPin'
import {createGroupProfileDirectory,emptyGroupDirectory,type GroupProfileDirectory} from '../lib/groupProfileDirectory'
import {activeMention,mentionSuggestions,selectMentionBinding,boundMentionParts,remainingMentionBindings,explicitMentionHandles,type MentionBinding} from '../lib/groupMentions'
import GroupAvatar,{GroupAvatarDisplay} from './GroupAvatar'
import {useGroupAvatar} from '../lib/useGroupAvatar'
import {changeGroupAvatar,isGroupAvatarKey} from '../lib/groupAvatar'
import GroupEvents from './GroupEvents'
import type {ReminderController} from '../lib/groupEventReminders'
import {reminderKey,type GroupReminder} from '../lib/groupReminderStore'
import {GroupQuickChatLists} from './QuickChatLists'
import GroupTasks from './GroupTasks'
import GroupAnnouncements from './GroupAnnouncements'
import {GroupReportDialog,GroupReports} from './GroupReports'
import GroupAdminActivity from './GroupAdminActivity'
import {GroupInviteLinks} from './GroupInviteLinks'
import GroupPolls from './GroupPolls'
import PinnedMessageBanner from './PinnedMessageBanner'
import {useCallback, Fragment, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowLeft, ArrowUpRight, BarChart3, CalendarDays, ListChecks, ListPlus, Megaphone, Flag, ShieldCheck, BellOff, Bell, Check, CheckCheck, Clock, Download, FolderOpen, Forward, Paperclip, Mic, MoreVertical, Reply, Pencil, Pin, Trash2, Copy, Plus, QrCode, Settings, Users, UserPlus, X } from 'lucide-react'
import { addDoc, arrayUnion, collection, deleteDoc, deleteField, doc, getDoc, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore'
import {Languages} from 'lucide-react'
import {EncryptedArchiveDialog,type ArchiveRequest} from './ChatArchiveDialogs'
import {encryptChatArchive,downloadEncryptedChatArchive} from '../lib/chatArchive'
import LocalTranslationDialog from './LocalTranslationDialog'
import {translationTarget,translationStillVisible,type TranslationTarget} from '../lib/localTranslation'
import ForwardMessageDialog from './ForwardMessageDialog'
import PrivateAttachment from './PrivateAttachment'
import ChatMediaBrowser from './ChatMediaBrowser'
import VoiceRecorder from './VoiceRecorder'
import { ATTACHMENT_EXTENSIONS, uploadPrivateAttachment } from '../lib/attachments'
import { availableGroupActions, reviseGroupMessage } from '../lib/groupMessageActions'
import { activeGroupTypers, groupReceipt, groupRecipientStatus, type GroupPresence } from '../lib/groupPresence'
import { firebaseApp, firestoreDb } from '../lib/firebase'
import { isValidChatMessage, normalizeChatMessage, timestampToMillis, REACTION_EMOJIS, chatDayLabel } from '../lib/chat'

import {GROUP_ACTIVITY_FIELDS,groupActivityAllowed,type GroupActivityField} from '../lib/groupActivityPermissions'
type Group = { id:string; name:string; description:string; ownerId:string; adminIds:string[]; memberIds:string[]; adminOnly:boolean; legacyMetadata:boolean; auditHistoryStarted:boolean; memberEditInfo:boolean; memberPinMessages:boolean; memberInvitePeople:boolean;memberCreatePolls:boolean;memberCreateEvents:boolean;memberCreateTasks:boolean; lastMessageText:string; lastMessageAt:unknown; lastMessageId:string; avatarKey:string;readSummary:GroupReadSummary }
type Invite = { id:string; groupId:string; name:string; invitedBy:string; recipientId:string; status:string }
type Message = GroupHistoryMessage
type Member = {id:string; name:string; username:string; photo?:string}
const readGroup = (id:string,data:Record<string,unknown>):Group => ({
  id,readSummary:groupReadSummary(id,data),name:typeof data.name==='string'?data.name:'Group',description:typeof data.description==='string'?data.description:'',
  ownerId:String(data.ownerId||''),adminIds:Array.isArray(data.adminIds)?data.adminIds:[],memberIds:Array.isArray(data.memberIds)?data.memberIds:[],
  adminOnly:groupAdminsOnly(data),legacyMetadata:hasLegacyGroupMetadata(data),auditHistoryStarted:groupHasAuditHistory(data),memberEditInfo:data.memberEditInfo===true,memberPinMessages:data.memberPinMessages===true,memberInvitePeople:data.memberInvitePeople===true,memberCreatePolls:groupActivityAllowed(data,'memberCreatePolls'),memberCreateEvents:groupActivityAllowed(data,'memberCreateEvents'),memberCreateTasks:groupActivityAllowed(data,'memberCreateTasks'),lastMessageText:String(data.lastMessageText||''),lastMessageAt:data.lastMessageAt,lastMessageId:String(data.lastMessageId||''),avatarKey:isGroupAvatarKey(data.avatarKey)?data.avatarKey:''
})
function timeLabel(value:unknown,language:InterfaceLanguage="en") {
 const millis=timestampToMillis(value)
 return millis?new Intl.DateTimeFormat(language==='fr'?'fr':undefined,{hour:'numeric',minute:'2-digit'}).format(new Date(millis)):''
}
type MuteProps={mutedIds:string[];ready:boolean;pendingId:string;changeMute:(id:string,mute:boolean)=>Promise<void>}
type GroupsScreenProps={uid:string;readReceiptsEnabled?:boolean;onOpenInvite?:()=>void;groupMutes?:MuteProps;groupReads?:GroupReadControls;onActiveGroup?:(id:string)=>void;requestedGroup?:string;onRequestConsumed?:()=>void;reminders?:ReminderController}
export default function GroupsScreen(props:GroupsScreenProps){return <GroupsScreenForOwner key={props.uid} {...props}/>}
function GroupsScreenForOwner({uid,readReceiptsEnabled=true,onOpenInvite,groupMutes,groupReads,onActiveGroup,requestedGroup,onRequestConsumed,reminders}:GroupsScreenProps) {
 const {language,t}=useInterfaceLanguage()
 const [groups,setGroups]=useState<Group[]>([])
 const [groupsConfirmed,setGroupsConfirmed]=useState(false)
 const [quickGroup,setQuickGroup]=useState('')
 const [readMenu,setReadMenu]=useState('')
 const [unreadTarget,setUnreadTarget]=useState('')
 const [invites,setInvites]=useState<Invite[]>([])
 const [selected,setSelected]=useState('')
 const [creating,setCreating]=useState(false)
 const [name,setName]=useState('')
 const [description,setDescription]=useState('')
 const [notice,setNotice]=useState('')
 const [busy,setBusy]=useState(false)
 const [search,setSearch]=useState('')
 const [reminderListOpen,setReminderListOpen]=useState(false)
 const [reminderRemoving,setReminderRemoving]=useState('')
 const removePersonalReminder=async(row:GroupReminder)=>{
  if(!reminders||reminderRemoving)return
  setReminderRemoving(reminderKey(row));setNotice('')
  try{await reminders.remove(row);setNotice('Reminder removed from this device.')}catch{setNotice('Could not remove the reminder. Try again.')}finally{setReminderRemoving('')}
 }
 const db=firestoreDb
 // This instance is keyed by the authenticated UID. No directory entries
 // are persisted or shared across accounts, groups, or Groups screen mounts.
 const [profileDirectory]=useState(()=>createGroupProfileDirectory(uid,async id=>{
  if(!db)return null
  const snapshot=await getDoc(doc(db,'users',id));return snapshot.data()??null
 },async handle=>{
  if(!db)return null
  const snapshot=await getDoc(doc(db,'usernames',handle));const id=snapshot.data()?.uid
  return typeof id==='string'?id:null
 }))
 useEffect(()=>()=>profileDirectory.clear(),[profileDirectory])
 useEffect(()=>{
  if(!db)return
  let active=true
  const stopGroups=onSnapshot(query(collection(db,'groups'),where('memberIds','array-contains',uid)),{includeMetadataChanges:true},snapshot=>{
   if(!active)return
   const next=snapshot.docs.map(item=>readGroup(item.id,item.data())).filter(item=>item.memberIds.includes(uid)).sort((a,b)=>timestampToMillis(b.lastMessageAt)-timestampToMillis(a.lastMessageAt))
   const confirmed=snapshot.metadata?.fromCache===false&&!snapshot.metadata.hasPendingWrites
   setGroupsConfirmed(confirmed)
   if(confirmed){profileDirectory.retain(new Map(next.map(item=>[item.id,item.memberIds])));retainGroupDrafts(uid,new Set(next.map(item=>item.id)));retainGroupAttachmentRecoveries(uid,new Set(next.map(item=>item.id)))}
   setGroups(next)
  },()=>{if(active){profileDirectory.clear();setGroupsConfirmed(false);setGroups([]);setSelected('');setNotice('Your groups could not be loaded. Check your connection.')}})
  const stopInvites=onSnapshot(query(collection(db,'groupInvites'),where('recipientId','==',uid),where('status','==','pending')),snapshot=>{
   if(!active)return
   setInvites(snapshot.docs.map(item=>({id:item.id,...item.data()} as Invite)))
  },()=>setNotice('Your invitations could not be loaded.'))
  return()=>{active=false;stopGroups();stopInvites()}
 },[uid,db,profileDirectory])
 const quickTarget=groupsConfirmed?groups.find(item=>item.id===quickGroup):undefined
 useEffect(()=>{if(quickGroup&&!quickTarget)setQuickGroup('')},[quickGroup,quickTarget])
 const group=groups.find(item=>item.id===selected&&item.memberIds.includes(uid))
 const lastOpenGroup=useRef('')
 useEffect(()=>{
  if(group){lastOpenGroup.current=group.id;return}
  if(selected&&lastOpenGroup.current===selected){setSelected('');setNotice('This group is no longer available.')}
  lastOpenGroup.current=''
 },[group,selected])
 useEffect(()=>{onActiveGroup?.(group?.id||'');return()=>onActiveGroup?.('')},[group?.id,onActiveGroup])
 useEffect(()=>{if(requestedGroup&&groupsConfirmed){if(groups.some(item=>item.id===requestedGroup))setSelected(requestedGroup);else setNotice('This group is no longer available.');onRequestConsumed?.()}},[requestedGroup,groups,groupsConfirmed,onRequestConsumed])
 const create=async(event:FormEvent)=>{
  event.preventDefault()
  if(!db||busy||!name.trim())return
  setBusy(true);setNotice('')
  try {
   const ref=await addDoc(collection(db,'groups'),{name:name.trim(),description:description.trim(),ownerId:uid,adminIds:[uid],memberIds:[uid],adminOnly:false,createdAt:serverTimestamp(),updatedAt:serverTimestamp(),lastMessageText:'',lastMessageAt:serverTimestamp(),lastMessageId:''})
   setSelected(ref.id);setCreating(false);setName('');setDescription('')
  }catch{setNotice('The group could not be created. Check your connection.')}
  finally{setBusy(false)}
 }
 const respond=async(invite:Invite,accept:boolean)=>{
  if(!db||busy)return
  setBusy(true);setNotice('')
  try{
   const invitationRef=doc(db,'groupInvites',invite.id)
   if(accept){
    const batch=writeBatch(db)
    batch.update(invitationRef,{status:'accepted',respondedAt:serverTimestamp()})
    batch.update(doc(db,'groups',invite.groupId),{memberIds:arrayUnion(uid),updatedAt:serverTimestamp()})
    await batch.commit()
    setSelected(invite.groupId)
   }else await updateDoc(invitationRef,{status:'declined',respondedAt:serverTimestamp()})
  }catch{setNotice('Could not respond to this invitation. The invitation may have changed, the inviter may no longer have permission, or the group may be full.')}
  finally{setBusy(false)}
 }
 useEffect(()=>{
  const back=(event:Event)=>{if(!event.defaultPrevented&&(creating||(selected&&!group))){setSelected('');setCreating(false);event.preventDefault()}}
  window.addEventListener('chater:android-back',back)
  return()=>window.removeEventListener('chater:android-back',back)
 },[selected,creating,group])
 const hiddenRows=useHiddenMessageRows(db,group?'':uid)
 const latestHidden=(g:Group)=>!!g.lastMessageId&&(hiddenRows[hiddenStateKey('group',g.id)]?.includes(g.lastMessageId)||locallyHiddenMessage(uid,'group',g.id,g.lastMessageId))
 if(group){const thread=<GroupThread key={uid+':'+group.id} uid={uid} group={group} profileDirectory={profileDirectory} groupMutes={groupMutes} groupReads={groupReads} groupListConfirmed={groupsConfirmed} reminders={reminders} readReceiptsEnabled={readReceiptsEnabled} onClose={()=>setSelected('')} onHistoryFailure={error=>{profileDirectory.drop(group.id);setNotice(error);setSelected('')}}/>
  // Tab animations create a transformed containing block. Keep the full-screen
  // conversation outside it, but inside the app's account-switch inert boundary.
  const overlay=document.getElementById('chater-group-overlay-root')
  return overlay?createPortal(thread,overlay):thread
 }
 return <section className="chater-groups" lang={language} aria-label={t("Your groups")}>
  <header className="groups-heading"><div><p className="eyebrow">{t("YOUR PEOPLE, TOGETHER")}</p><h1>{t("Groups")}</h1></div><div className="group-row-actions">{onOpenInvite&&<button type="button" className="secondary-button" onClick={onOpenInvite}><QrCode size={18}/>{t("Open invite")}</button>}<button type="button" className="primary-button" onClick={()=>setCreating(true)}><Plus size={18}/>{t("Create group")}</button></div></header>
  {notice&&<p role="status" className="conversation-list-notice">{notice}</p>}
  {reminders&&<section className="group-editor" aria-label="Personal event reminders"><button type="button" className="secondary-button" aria-expanded={reminderListOpen} onClick={()=>setReminderListOpen(v=>!v)}><Bell size={17}/>My event reminders{reminders.ready?' ('+reminders.rows.length+')':''}</button>{reminderListOpen&&<><p className="accent-help">Only on this device while Chater is visible and online. Reminders pause during calls and dialogs. No closed-app notification.</p>{!reminders.ready?<p role="status">Reminder storage is unavailable or loading.</p>:!reminders.rows.length?<p>No personal reminders. Open a group event to add one.</p>:reminders.rows.map(row=><article className="group-member" key={reminderKey(row)}><div><strong>{groups.find(g=>g.id===row.groupId)?.name||'Group event'}</strong><small>{new Date(row.startAt).toLocaleString()} · {Math.round((row.startAt-row.remindAt)/60000)} min before</small></div><button type="button" className="text-button" disabled={!!reminderRemoving} onClick={()=>void removePersonalReminder(row)}>Remove reminder</button></article>)}</>}</section>}
  {creating&&<form className="group-editor"  onSubmit={create}><div className="groups-heading"><h2>{t("New group")}</h2><button type="button" className="icon-button" lang={language} aria-label={t("Cancel group")} onClick={()=>setCreating(false)}><X size={18}/></button></div>
   <label>{t("Group name")}<input value={name} onChange={e=>setName(e.target.value)} maxLength={80} required autoFocus placeholder={t("Give your group a name")}/></label>
   <label>{t("Description")}<textarea value={description} onChange={e=>setDescription(e.target.value)} maxLength={500} placeholder={t("What's this group about?")}/></label>
   <button type="submit" className="primary-button" disabled={busy||!name.trim()}>{t(busy?'Creating…':'Create group')}</button>
  </form>}
  {invites.length>0&&<div className="group-invitations"><h2>{t("Invitations")}</h2>{invites.map(invite=><article className="group-invite" key={invite.id}><strong>{invite.name}</strong><small>{t("Join to take part and see the group's chat history.")}</small><div className="group-row-actions"><button type="button" className="secondary-button" disabled={busy} onClick={()=>void respond(invite,false)}>{t("Decline")}</button><button type="button" className="primary-button" disabled={busy} onClick={()=>void respond(invite,true)}>{t("Join group")}</button></div></article>)}</div>}
  {groups.length>0&&<label className="search-box group-search"><input lang={language} aria-label={t("Search groups")} value={search} onChange={e=>setSearch(e.target.value)} placeholder={t("Search groups")}/></label>}
  {quickTarget&&db&&<GroupQuickChatLists key={uid+':'+quickTarget.id} uid={uid} db={db} target={{kind:'group',id:quickTarget.id,name:quickTarget.name}} available={true} onClose={()=>setQuickGroup('')}/>}
  {db&&groupsConfirmed&&groups.some(g=>g.id===unreadTarget)&&<UnreadCountPanel key={uid+':'+unreadTarget} db={db} uid={uid} target={{scope:'group',id:unreadTarget,name:groups.find(g=>g.id===unreadTarget)?.name||'Group'}} onClose={()=>setUnreadTarget('')}/>}
  {requestedGroup&&!groupsConfirmed&&<p role="status">{t("Verifying group access…")}</p>}
  {(requestedGroup&&!groupsConfirmed?[]:groups).filter(g=>g.name.toLowerCase().includes(search.toLowerCase())).map(group=><div className="inbox-row" key={group.id}><button className="conversation-list-item" type="button" onClick={()=>{setQuickGroup('');setUnreadTarget('');setSelected(group.id)}} lang={language} aria-label={t('Open group ')+group.name}><GroupAvatar uid={uid} groupId={group.id} avatarKey={group.avatarKey}/><span className="conversation-list-copy"><strong>{group.name}{groupMutes?.mutedIds.includes(group.id)&&<BellOff size={14} aria-label={t("Muted group")}/>}</strong><span>{(!latestHidden(group)&&group.lastMessageText)||group.memberIds.length+' '+(language==='fr'?(group.memberIds.length===1?'membre':'membres'):(group.memberIds.length===1?'member':'members'))}</span></span><time>{timeLabel(latestHidden(group)?null:group.lastMessageAt,language)}{!latestHidden(group)&&groupsConfirmed&&groupReads?.ready&&groupIsUnread(uid,group.readSummary,groupReads.rows[group.id])&&<span className="inbox-unread-dot" aria-label={t("Unread")}/>}</time></button>{groupsConfirmed&&<button type="button" className="inbox-action-button" aria-label={t('Lists for group ')+group.name} onClick={()=>setQuickGroup(group.id)}><ListPlus size={18}/></button>}{groupsConfirmed&&groupReads&&<button type="button" className="inbox-action-button" lang={language} aria-label={t('Read options for ')+group.name} onClick={()=>setReadMenu(readMenu===group.id?'':group.id)}><MoreVertical size={18}/></button>}{readMenu===group.id&&groupReads&&groupsConfirmed&&<div className="inbox-actions" role="menu" lang={language} aria-label={t("Group read options")}><button type="button" role="menuitem" disabled={!groupReads.ready||groupReads.pendingIds.includes(group.id)} onClick={()=>{const unread=groupIsUnread(uid,group.readSummary,groupReads.rows[group.id]);setReadMenu('');void groupReads.change(group.id,Math.max(group.readSummary.messageId?group.readSummary.stamp:0,groupReads.rows[group.id]?.readAt??0),!unread).then(ok=>{if(!ok)setNotice('Could not sync group read status. Try again.')})}}>{t(groupIsUnread(uid,group.readSummary,groupReads.rows[group.id])?'Mark as read':'Mark as unread')}</button><button type="button" role="menuitem" onClick={()=>{setReadMenu('');setUnreadTarget(group.id)}}>{t("Unread details")}</button><button type="button" role="menuitem" onClick={()=>setReadMenu('')}><X size={16}/>{t("Close")}</button></div>}</div>)}
  {!groups.length&&!creating&&<div className="empty-state feature-empty"><div className="conversation-empty-icon"><Users size={34}/></div><h2>{t("Bring your people together")}</h2><p className="empty-description">{t("Create a group and invite other Chater members. Your groups and invitations appear here.")}</p></div>}
 </section>
}
function GroupThread({uid,group,profileDirectory,onClose,onHistoryFailure,readReceiptsEnabled,groupMutes,groupReads,groupListConfirmed,reminders}:{uid:string;group:Group;profileDirectory:GroupProfileDirectory;onClose:()=>void;onHistoryFailure:(error:string)=>void;readReceiptsEnabled:boolean;groupMutes?:MuteProps;groupReads?:GroupReadControls;groupListConfirmed:boolean;reminders?:ReminderController}){
 const {language,t,systemNotice}=useInterfaceLanguage()
 const db=firestoreDb
 const avatarUrl=useGroupAvatar(uid,group.id,group.avatarKey)
 const [history,setHistory]=useState(emptyGroupHistory)
 const [historyRetry,setHistoryRetry]=useState(0)
 const messages=history.messages
 const latestHistory=useRef(history)
 latestHistory.current=history
 const receiptReady=history.confirmed&&!messages.some(m=>m.pending)
 const historySession=useRef<ReturnType<typeof createGroupHistorySession>|null>(null)
 const prependAnchor=useRef<{id:string;offset:number}|null>(null)
 const previousIds=useRef(new Set<string>())
 const loadOlder=()=>{historySession.current?.loadOlder()}
 const cancelOlder=()=>{historySession.current?.cancelOlder()}
 const failureRef=useRef(onHistoryFailure);failureRef.current=onHistoryFailure
 const [presence,setPresence]=useState<Record<string,GroupPresence>>({})
 const [messageInfo,setMessageInfo]=useState<string|null>(null)
 const [atLatest,setAtLatest]=useState(true)
 const [newMessageCount,setNewMessageCount]=useState(0)
 const newBelow=useRef(new NewBelowTracker())
 const clearNewMessages=useCallback(()=>setNewMessageCount(newBelow.current.clear()),[])
 const [visible,setVisible]=useState(document.visibilityState==='visible')
 const [now,setNow]=useState(Date.now())
 const latestRef=useRef(true)
 const lastId=useRef('')
 const ack=useRef({delivered:0,read:0})
 const typingTime=useRef(0)
 const typingTimer=useRef<number|null>(null)
 const typingActive=useRef(false)
 const endRef=useRef<HTMLDivElement|null>(null)
 const goToEnd=()=>{latestRef.current=scrollThreadToLatest(threadRef.current);setAtLatest(latestRef.current);if(latestRef.current)clearNewMessages()}
 const signalTyping=(value:string)=>{
  if(!db)return
  const ref=doc(db,'groups',group.id,'presence',uid)
  const publish=(typing:boolean)=>{typingActive.current=typing;void setDoc(ref,{typing,typingAt:serverTimestamp()},{merge:true}).catch(()=>undefined)}
  if(typingTimer.current!==null){clearTimeout(typingTimer.current);typingTimer.current=null}
  if(!value.trim()){if(typingActive.current)publish(false);return}
  if(!typingActive.current||Date.now()-typingTime.current>3000){typingTime.current=Date.now();publish(true)}
  typingTimer.current=window.setTimeout(()=>publish(false),5000)
 }
 useEffect(()=>{
  if(!db)return
  const ref=doc(db,'groups',group.id,'presence',uid)
  return()=>{if(typingTimer.current!==null)clearTimeout(typingTimer.current);if(typingActive.current)void setDoc(ref,{typing:false,typingAt:serverTimestamp()},{merge:true}).catch(()=>undefined)}
 },[db,group.id,uid])
 useEffect(()=>{const tick=window.setInterval(()=>setNow(Date.now()),2000);const change=()=>setVisible(document.visibilityState==='visible');document.addEventListener('visibilitychange',change);return()=>{clearInterval(tick);document.removeEventListener('visibilitychange',change)}},[])
 useEffect(()=>{
  if(!db)return
  return onSnapshot(collection(db,'groups',group.id,'presence'),snapshot=>{setPresence(Object.fromEntries(snapshot.docs.map(item=>[item.id,item.data() as GroupPresence])))},()=>setPresence({}))
 },[db,group.id])
 const [directory,setDirectory]=useState(emptyGroupDirectory)
 const directorySession=useRef<ReturnType<GroupProfileDirectory['open']>>(null)
 const [directoryRequested,setDirectoryRequested]=useState(false)
 const authorizedMembers=(history.membershipIds??[]).filter(id=>group.memberIds.includes(id))
 const authorizedKey=JSON.stringify(authorizedMembers)
 const authorized=authorizedMembers.includes(uid)&&!history.fatal
 const members=authorized?directory.profiles.filter(member=>authorizedMembers.includes(member.id)):[]
 const retryDirectory=()=>directorySession.current?.retry()
 const [settings,setSettings]=useState(false)
 const [exportBusy,setExportBusy]=useState<'visible'|'recent'|null>(null)
 const [archiveOpen,setArchiveOpen]=useState(false)
 const [dateExportOpen,setDateExportOpen]=useState(false)
 useEffect(()=>{if(archiveOpen&&(!settings||!authorized||!groupListConfirmed||!history.confirmed||history.fatal))setArchiveOpen(false);if(dateExportOpen&&(!settings||!authorized||!groupListConfirmed||!history.confirmed||history.fatal))setDateExportOpen(false)},[archiveOpen,dateExportOpen,settings,authorized,groupListConfirmed,history.confirmed,history.fatal])
 const exportRequest=useRef<object|null>(null)
 useLayoutEffect(()=>{if(!settings)setExportBusy(null);return()=>{exportRequest.current=null}},[settings,uid,group.id])
 const [mediaOpen,setMediaOpen]=useState(false)
 const [gallery,setGallery]=useState<GallerySelection|null>(null)
 const [pollsOpen,setPollsOpen]=useState(false)
 const [eventsOpen,setEventsOpen]=useState(false)
 const [tasksOpen,setTasksOpen]=useState(false)
 const [announcementsOpen,setAnnouncementsOpen]=useState(false)
 const [reportsOpen,setReportsOpen]=useState(false)
 const [reportTarget,setReportTarget]=useState<Message|null>(null)
 const [fileRecovery,setFileRecovery]=useState(()=>readGroupAttachmentRecovery(uid,group.id))
 const [fileRecoveryNotice,setFileRecoveryNotice]=useState('')
 const [fileChecking,setFileChecking]=useState(false)
 const fileCheckBusy=useRef(false)
 const fileAccessConfirmed=groupListConfirmed&&authorized&&history.confirmed&&!history.fatal
 const fileAccessRef=useRef(fileAccessConfirmed)
 fileAccessRef.current=fileAccessConfirmed
 const [needsAttachment,setNeedsAttachment]=useState(false)
 const draftAttachment=useRef(false)
 const [draft,setDraft]=useState('')
 const [mentionBindings,setMentionBindings]=useState<MentionBinding[]>([])
 const [recovery,setRecovery]=useState<Extract<GroupDraftRecovery,{kind:'pending'}>|null>(null)
 const [draftStatus,setDraftStatus]=useState('')
 const [checkingSavedDraft,setCheckingSavedDraft]=useState(()=>!!readGroupDraft(uid,group.id))
 const draftInitialized=useRef(false)
 const draftTouched=useRef(false)
 // Do not expose same-tab data until current membership/history is confirmed.
 useEffect(()=>{
  if(draftInitialized.current||fileRecovery||!groupListConfirmed||!authorized||!history.confirmed||history.fatal)return
  draftInitialized.current=true;setCheckingSavedDraft(false)
  if(draftTouched.current){if(draft.trim())setDraftStatus(saveGroupDraft(uid,group.id,{kind:'draft',text:draft,at:Date.now(),...(mentionBindings.length?{mentions:mentionBindings}:{}),...(draftAttachment.current?{attachmentRequired:true}:{})})?'Draft saved in this tab.':'Draft could not be saved. Keep this chat open.');return}
  const saved=readGroupDraft(uid,group.id)
  if(!saved)return
  setDraft(saved.text);setMentionBindings(saved.mentions??[])
  if(saved.kind==='pending'){setRecovery(saved);setDraftStatus('A previous send may have succeeded. Check or retry the same message; it will not be sent automatically.')}
  else {
   draftAttachment.current=saved.attachmentRequired===true;setNeedsAttachment(draftAttachment.current)
   setDraftStatus(saved.attachmentRequired?'Attachment caption restored. Files must be selected again.':'Restored a text draft from this tab. Selected mentions are preserved; reply selections and files are not restored.')
  }
 },[uid,group.id,groupListConfirmed,authorized,history.confirmed,history.fatal,draft,mentionBindings,fileRecovery])
 const rememberDraft=(value:string,bindings=remainingMentionBindings(value,mentionBindings),requiresFile=attachmentQueue.length>0||draftAttachment.current)=>{
  draftTouched.current=true;draftAttachment.current=requiresFile;setDraft(value);setMentionBindings(bindings)
  if(!value.trim()&&!attachmentQueue.length){setNeedsAttachment(false);draftAttachment.current=false}
  if(!groupListConfirmed||!authorized||!history.confirmed||history.fatal){setDraftStatus(value.trim()?'Draft stays in this chat until group access is confirmed.':'');return}
  if(value.trim()){
   const saved=saveGroupDraft(uid,group.id,{kind:'draft',text:value,at:Date.now(),...(bindings.length?{mentions:bindings}:{}),...(requiresFile?{attachmentRequired:true}:{})})
   setDraftStatus(saved?'Draft saved in this tab.':'Draft could not be saved. Keep this chat open.')
  }else{clearGroupDraft(uid,group.id);setDraftStatus('')}
 }

 const textSendSession=useRef<ReturnType<typeof createGroupTextSend>|null>(null)
 const composerRef=useRef<HTMLTextAreaElement|null>(null)
 const [mentionCaret,setMentionCaret]=useState<number|null>(null)
 const currentMembers=members
 const mentionToken=mentionCaret===null?null:activeMention(draft,mentionCaret)
 const suggestions=mentionToken?mentionSuggestions(currentMembers,uid,mentionToken.query):[]
 const selectMention=(member:Member)=>{
  if(checkingSavedDraft||recovery||fileRecovery||!mentionToken||sendInFlight.current||!authorizedMembers.includes(member.id))return
  const next=selectMentionBinding(draft,mentionToken,member,mentionBindings)
  if(!next){setNotice('Select up to three distinct mentions in a message.');return}
  rememberDraft(next.text,next.bindings);signalTyping(next.text);setMentionCaret(null)
  window.requestAnimationFrame(()=>{const input=composerRef.current;if(input){input.focus();input.setSelectionRange(next.caret,next.caret)}})
 }
 const renderGroupText=(message:Message)=>boundMentionParts(message.text,history.confirmed&&!message.pending?message.mentionBindings:[],authorizedMembers,!!message.editedAt,message.forwarded===true).map((part,index)=>part.memberId?<span key={index} className={'group-message-mention'+(part.memberId===uid?' own-mention':'')}>{part.text}</span>:part.text)
 const [attachmentQueue,setAttachmentQueue]=useState<QueuedAttachment[]>([])
 const photoPreparation=useAttachmentPhotoPreparation(attachmentQueue,setAttachmentQueue,group.memberIds.includes(uid)&&(!group.adminOnly||group.adminIds.includes(uid)))
 const [attachmentStage,setAttachmentStage]=useState('')
 const [attachmentSending,setAttachmentSending]=useState(false)
 const sendInFlight=useRef(false)
 const nextUploadAt=useRef(0)
 const attachmentMounted=useRef(true)
 const currentGroupMembers=useRef(group.memberIds)
 currentGroupMembers.current=group.memberIds
 const [uploadProgress,setUploadProgress]=useState<number|null>(null)
 const [voiceOpen,setVoiceOpen]=useState(false)
 const attachmentInput=useRef<HTMLInputElement|null>(null)
 const uploadAbort=useRef<AbortController|null>(null)
 useEffect(()=>{attachmentMounted.current=true;return()=>{attachmentMounted.current=false;uploadAbort.current?.abort()}},[uid,group.id])
 useEffect(()=>{if(!group.memberIds.includes(uid)||(group.adminOnly&&!group.adminIds.includes(uid)))uploadAbort.current?.abort()},[group.memberIds,group.adminOnly,group.adminIds,uid])
 const [memberSearch,setMemberSearch]=useState('')
 const [editTarget,setEditTarget]=useState<Message|null>(null)
 const [editText,setEditText]=useState('')
 const [retractTarget,setRetractTarget]=useState<Message|null>(null)
 const hiddenKey='chater:group-hidden:'+uid+':'+group.id
 const [hidden,setHidden]=useState<string[]>(()=>{try{const ids=JSON.parse(localStorage.getItem(hiddenKey)||'[]');return Array.isArray(ids)?ids.filter(id=>typeof id==='string'):[]}catch{return []}})
 useEffect(()=>{try{localStorage.setItem(hiddenKey,JSON.stringify(hidden))}catch{/* Device preference only. */}},[hidden,hiddenKey])
 const hideMessage=(id:string)=>{hiddenSync.hide(id,authorized&&history.confirmed&&messages.some(m=>m.id===id&&!m.pending));setAction(null);setReplyTo(previous=>previous?.id===id?null:previous)}
 const [replyTo,setReplyTo]=useState<Message|null>(null)
 const [forwardMessage,setForwardMessage]=useState<Message|null>(null)
 const [translateTarget,setTranslateTarget]=useState<TranslationTarget|null>(null)
 const canTranslate=translationStillVisible(translateTarget,messages.filter(m=>!hidden.includes(m.id)),groupListConfirmed&&authorized&&history.confirmed&&!history.fatal)
 useEffect(()=>{if(translateTarget&&!canTranslate)setTranslateTarget(null)},[translateTarget,canTranslate])
 const [action,setAction]=useState<Message|null>(null)
 const actionOpener=useRef<HTMLElement|null>(null)
 const actionModal=useModalKeyboardFocus(!!action,undefined,()=>setAction(null),actionOpener.current)
 const [reactionDetails,setReactionDetails]=useState<string|null>(null)
 const [expanded,setExpanded]=useState(false)
 const [anchor,setAnchor]=useState({top:80,left:12})
 const threadRef=useRef<HTMLDivElement|null>(null)
 const pressRef=useRef<{timer:number;x:number;y:number}|null>(null)
 const stopPress=()=>{if(pressRef.current){clearTimeout(pressRef.current.timer);pressRef.current=null}}
 const openActions=(message:Message,element:HTMLElement)=>{
  actionOpener.current=element.querySelector<HTMLElement>('button[data-message-action]')
  stopPress();const rect=element.getBoundingClientRect(),width=Math.min(340,window.innerWidth-24)
  setAnchor({left:Math.max(12,Math.min(rect.left,window.innerWidth-width-12)),top:Math.max(12,Math.min(rect.top>72?rect.top-62:rect.bottom+8,window.innerHeight-164))})
  setExpanded(false);setAction(message)
 }
 useEffect(()=>()=>{if(pressRef.current)clearTimeout(pressRef.current.timer)},[])
 const memberName=(id:string)=>id===uid?t('You'):members.find(m=>m.id===id)?.name||t('Chater member')
 const react=async(message:Message,emoji:string)=>{
  if(!db||message.deletedAt)return
  try{await updateDoc(doc(db,'groups',group.id,'messages',message.id),{['reactions.'+uid]:message.reactions?.[uid]===emoji?deleteField():emoji})}
  catch{setNotice('Could not update your reaction.')}
  setAction(null);setReactionDetails(null)
 }
 const jump=(id:string)=>{
  latestRef.current=false;setAtLatest(false);setSearch('')
  window.setTimeout(()=>Array.from(threadRef.current?.querySelectorAll<HTMLElement>('[data-message-id]')||[]).find(el=>el.dataset.messageId===id)?.scrollIntoView?.({behavior:preferredChatScroll(),block:'center'}),0)
 }
 const [name,setName]=useState(group.name)
 const [description,setDescription]=useState(group.description)
 const [infoBaseline,setInfoBaseline]=useState({name:group.name,description:group.description})
 const [adminOnly,setAdminOnly]=useState(group.adminOnly)
 const [inviteName,setInviteName]=useState('')
 const [inviteTarget,setInviteTarget]=useState<Member|null>(null)
 const [search,setSearch]=useState('')
 const [dateSearchOpen,setDateSearchOpen]=useState(false)
 useEffect(()=>{if(dateSearchOpen&&(!authorized||!history.confirmed))setDateSearchOpen(false)},[dateSearchOpen,authorized,history.confirmed])
 const [notice,setNotice]=useState('')
 const [busy,setBusy]=useState(false)
 const reactionOpener=useRef<HTMLElement|null>(null)
 const reactionsModal=useModalKeyboardFocus(!!reactionDetails,'[data-dialog-close]',()=>setReactionDetails(null),reactionOpener.current)
 const infoModal=useModalKeyboardFocus(!!messageInfo&&messages.some(m=>m.id===messageInfo&&!m.deletedAt),'[data-dialog-close]',()=>setMessageInfo(null),actionOpener.current)
 const reviseModal=useModalKeyboardFocus(!!(editTarget||retractTarget),editTarget?'textarea':'[data-dialog-cancel]',()=>{if(!busy){setEditTarget(null);setRetractTarget(null)}},actionOpener.current)
 const [confirm,setConfirm]=useState<{kind:'remove'|'leave'|'transfer'|'close';member:string}|null>(null)
 useEffect(()=>{
   const back=(event:Event)=>{if(event.defaultPrevented)return;if(dateExportOpen){setDateExportOpen(false)}else if(archiveOpen){setArchiveOpen(false)}else if(translateTarget){setTranslateTarget(null)}else if(dateSearchOpen){setDateSearchOpen(false)}else if(voiceOpen){setVoiceOpen(false)}else if(messageInfo){setMessageInfo(null)}else if(reportTarget){setReportTarget(null)}else if(reportsOpen){setReportsOpen(false)}else if(announcementsOpen){setAnnouncementsOpen(false)}else if(tasksOpen){setTasksOpen(false)}else if(eventsOpen){setEventsOpen(false)}else if(pollsOpen){setPollsOpen(false)}else if(mediaOpen){setMediaOpen(false)}else if(action){setAction(null)}else if(reactionDetails){setReactionDetails(null)}else if(editTarget){if(!busy)setEditTarget(null)}else if(retractTarget){if(!busy)setRetractTarget(null)}else if(confirm){setConfirm(null)}else if(settings){setSettings(false)}else {onClose()}event.preventDefault()}
   window.addEventListener('chater:android-back',back)
   return()=>window.removeEventListener('chater:android-back',back)
 },[dateExportOpen,archiveOpen,translateTarget,voiceOpen,messageInfo,mediaOpen,pollsOpen,eventsOpen,tasksOpen,announcementsOpen,reportsOpen,reportTarget,action,reactionDetails,editTarget,retractTarget,busy,confirm,settings,onClose,dateSearchOpen])
 const hiddenSync=useHiddenMessageSync(db,uid,"group",group.id,authorized&&history.confirmed,setHidden)
 const matchingMembers=members.filter(member=>(member.name+' @'+member.username).toLowerCase().includes(memberSearch.trim().toLowerCase()))
 const exportContext=useRef({hidden,members,authorized,groupListConfirmed})
 exportContext.current={hidden,members,authorized,groupListConfirmed}
 const exportGroup=async(recent=false,archive?:ArchiveRequest,dateExport?:DateExportRequest):Promise<boolean>=>{
  if(archive?.range)dateExport={range:archive.range,signal:archive.signal}
  if(exportRequest.current||!db||!firebaseApp||!settings||!groupListConfirmed||!authorized||!history.confirmed||history.busy||history.loadingOlder||archive?.signal.aborted||dateExport?.signal.aborted)return false
  const auth=getAuth(firebaseApp),operation={}
  if(auth.currentUser?.uid!==uid)return false
  exportRequest.current=operation
  const selectedIds=new Set(messages.filter(m=>!m.pending&&!hidden.includes(m.id)).map(m=>m.id))
  setExportBusy(recent?'recent':'visible');setNotice(dateExport?'Preparing selected date range…':recent?'Preparing recent group history…':'Checking group access…')
  const current=()=>exportRequest.current===operation&&auth.currentUser?.uid===uid
  const active=()=>{
   const latest=latestHistory.current,context=exportContext.current
   return current()&&!archive?.signal.aborted&&!dateExport?.signal.aborted&&context.authorized&&context.groupListConfirmed&&!!latest.membershipIds?.includes(uid)&&!latest.fatal&&latest.confirmed&&!latest.busy&&!latest.loadingOlder
  }
  try{
   const fresh=recent?await fetchRecentGroupExport(db,uid,group.id,active,dateExport?.range,dateExport?.page?.after):null
   const privacy=fresh??await fetchGroupExportPrivacy(db,uid,group.id,active)
   if(!active())return false
   const latest=latestHistory.current,context=exportContext.current
   const hiddenNow=new Set([...context.hidden,...privacy.hiddenIds,...latest.missingIds])
   // Include current device-local hides, including changes in another tab.
   for(const key of [hiddenKey,'chater:hidden-pending:'+uid+':'+hiddenStateKey('group',group.id)])try{const stored=JSON.parse(localStorage.getItem(key)||'[]');if((archive||dateExport)&&(!Array.isArray(stored)||stored.some((id:unknown)=>typeof id!=='string')))return false;if(Array.isArray(stored))for(const id of stored)if(typeof id==='string')hiddenNow.add(id)}catch{if(archive||dateExport)return false}
   // A row may have been retracted or become unconfirmed since the query.
   for(const row of latest.messages)if(row.deletedAt||row.pending)hiddenNow.add(row.id)
   const result=buildVisibleGroupExport({
    messages:fresh?fresh.messages:latest.messages.filter(m=>selectedIds.has(m.id)),hidden:hiddenNow,serverConfirmed:true,owner:uid,
    groupName:privacy.groupName,memberIds:privacy.memberIds,
    memberNames:new Map(context.members.map(m=>[m.id,m.name])),
    mayHaveOlder:latest.mayHaveOlder||latest.messages.some(m=>!selectedIds.has(m.id)&&!hiddenNow.has(m.id)&&!m.pending),
    recentLimit:fresh?{limit:RECENT_EXPORT_LIMIT,truncated:fresh.limited,range:dateExport?.range,page:dateExport?.page?.number}:undefined
   })
   if(result.status!=='ready'){if(result.status==='empty'&&fresh&&dateExport?.onPage&&!archive&&active()){dateExport.onPage({next:fresh.next,count:0});return true}setNotice(result.status==='empty'?'There are no confirmed visible messages to export.':'Group history is not ready.');return false}
   if(archive){
    const keys=[hiddenKey,'chater:hidden-pending:'+uid+':'+hiddenStateKey('group',group.id)]
    const hideBefore=keys.map(key=>localStorage.getItem(key))
    const sealed=await encryptChatArchive(result.text,archive.secret,archive.signal)
    if(!active())return false
    const checked=await fetchGroupExportPrivacy(db,uid,group.id,active)
    if(JSON.stringify([...checked.hiddenIds].sort())!==JSON.stringify([...privacy.hiddenIds].sort()))return false
    const now=latestHistory.current,currentContext=exportContext.current
    if(!active()||currentContext.hidden!==context.hidden||now.messages!==latest.messages||keys.some((key,i)=>localStorage.getItem(key)!==hideBefore[i]))return false
    downloadEncryptedChatArchive(sealed)
    setNotice('Encrypted group text archive prepared: '+result.count+' confirmed visible messages. Keep the passphrase safe. Media not included.')
    return true
   }
   downloadChatText(result.text,result.filename)
   if(fresh&&dateExport?.onPage){dateExport.onPage({next:fresh.next,count:result.count});setNotice('History part prepared: '+result.count+' confirmed visible messages.');return true}
   setNotice((dateExport?'Dated text export prepared: ':recent?'Recent text export prepared: ':'Text export prepared: ')+result.count+' confirmed visible message'+(result.count===1?'':'s')+'. '+(fresh?(fresh.limited?(dateExport?'Older messages within these dates beyond the 300-row limit are not included. ':'Older messages beyond the 300-row limit are not included. '):'')+'Media not included.':'Only loaded text is included.'))
   return true
  }catch{if(current()&&!archive?.signal.aborted&&!dateExport?.signal.aborted)setNotice('Could not verify group access, history or privacy. Reconnect and try again.');return false}
  finally{if(exportRequest.current===operation){exportRequest.current=null;setExportBusy(null)}}
 }
 const isAdmin=group.adminIds.includes(uid)
 const canInvite=canDirectGroupInvite(uid,group.memberIds,group.adminIds,group.memberInvitePeople,groupListConfirmed&&authorized&&history.confirmed)
 const canPin=authorized&&history.confirmed&&canManageGroupPin(group,uid)
 const sharedPin=useSharedPin('group',group.id,group.memberIds.includes(uid))
 const pinnedMessage=visiblePinnedMessage(sharedPin.pin,messages,m=>!hidden.includes(m.id))
 const [pinBusy,setPinBusy]=useState(false)
 const changePin=async(messageId:string|null)=>{
  if(!db||!canPin||!sharedPin.ready||pinBusy)return
  setPinBusy(true);setAction(null)
  try{await changeSharedPin(db,'group',group.id,uid,sharedPin.pin,messageId);setNotice(messageId?'Message pinned for the group.':'Message unpinned.')}
  catch(error){setNotice(error instanceof Error?error.message:'Could not change the pinned message.')}
  finally{setPinBusy(false)}
 }
 const isOwner=group.ownerId===uid
 const unloadedPin=!!(sharedPin.pin&&history.mayHaveOlder&&!history.missingIds.has(sharedPin.pin.messageId)&&!hidden.includes(sharedPin.pin.messageId)&&!messages.some(m=>m.id===sharedPin.pin?.messageId))
 const olderControl=<button type="button" className="secondary-button history-older-button" disabled={!history.canLoadOlder&&!history.loadingOlder} onClick={history.loadingOlder?cancelOlder:loadOlder} aria-label={history.loadingOlder?t('Cancel loading older messages'):undefined}>{t(history.loadingOlder?'Loading… tap to cancel':history.canLoadOlder?'Load older messages':'Connect to load older messages')}</button>
 useEffect(()=>{
  if(!db)return
  latestHistory.current=emptyGroupHistory;setHistory(emptyGroupHistory);prependAnchor.current=null;previousIds.current=new Set();lastId.current='';latestRef.current=true;setAtLatest(true);setNewMessageCount(newBelow.current.reset())
  const session=createGroupHistorySession(db,group.id,uid,(next,prepend)=>{
   if(prepend){
    const thread=threadRef.current
    if(thread){
     const bounds=thread.getBoundingClientRect()
     const first=Array.from(thread.querySelectorAll<HTMLElement>('[data-message-id]')).find(el=>{const rect=el.getBoundingClientRect();return rect.bottom>bounds.top&&rect.top<bounds.bottom})
     if(first?.dataset.messageId)prependAnchor.current={id:first.dataset.messageId,offset:first.getBoundingClientRect().top-bounds.top}
    }
   }
   latestHistory.current=next;setHistory(next)
   if(next.fatal)exportRequest.current=null
   // Unmount the entire thread on lost authorization (including private
   // media, pins, overlays, settings, presence and pending uploads).
   if(next.fatal)failureRef.current(next.error||'Could not load group history.')
  })
  historySession.current=session
  return()=>{session.dispose();if(historySession.current===session)historySession.current=null}
 },[db,uid,group.id,historyRetry])
 useLayoutEffect(()=>{
  const anchor=prependAnchor.current,thread=threadRef.current
  if(!anchor||!thread)return
  prependAnchor.current=null
  const row=Array.from(thread.querySelectorAll<HTMLElement>('[data-message-id]')).find(el=>el.dataset.messageId===anchor.id)
  if(row)thread.scrollTop+=row.getBoundingClientRect().top-thread.getBoundingClientRect().top-anchor.offset
  latestRef.current=isThreadNearLatest(thread)
  setAtLatest(latestRef.current)
 },[messages])
 useEffect(()=>{
  setNewMessageCount(newBelow.current.update(messages,history.confirmed&&!history.fatal,!latestRef.current,uid,hidden))
  const prior=previousIds.current;previousIds.current=new Set(messages.map(m=>m.id))
  const last=messages.at(-1)
  if(!last||last.id===lastId.current)return
  const first=!lastId.current;lastId.current=last.id
  if(!first&&prior.has(last.id))return
  if(first||latestRef.current||last.senderId===uid){endRef.current?.scrollIntoView?.({block:'end'});clearNewMessages()}
 },[messages,uid,history.confirmed,history.fatal,hidden,clearNewMessages])
 useEffect(()=>{
  if(!history.confirmed)return
  const current=(id:string)=>messages.find(m=>m.id===id&&!hidden.includes(id))
  if(action){const row=current(action.id);if(!row||row.deletedAt&&!action.deletedAt)setAction(null);else if(row.text!==action.text)setAction(row)}
  if(forwardMessage&&!current(forwardMessage.id))setForwardMessage(null)
  if(forwardMessage?.attachment){const row=current(forwardMessage.id);if(!row||row.deletedAt||row.text!==forwardMessage.text||!sameAttachment(row.attachment,forwardMessage.attachment))setForwardMessage(null)}
  if(replyTo){const row=current(replyTo.id);if(!row||row.deletedAt)setReplyTo(null)}
  if(editTarget&&!current(editTarget.id))setEditTarget(null)
  if(retractTarget&&!current(retractTarget.id))setRetractTarget(null)
  if(reportTarget){const row=current(reportTarget.id);if(!row||row.deletedAt)setReportTarget(null)}
  if(messageInfo&&!current(messageInfo))setMessageInfo(null)
  if(reactionDetails&&!current(reactionDetails))setReactionDetails(null)
 },[messages,history.confirmed,action,forwardMessage,replyTo,editTarget,retractTarget,reportTarget,messageInfo,reactionDetails,hidden])
 const latestInbound=[...(history.headMessages??[])].reverse().find(m=>!m.pending&&!m.deletedAt&&m.recipientIds?.includes(uid)&&m.senderId!==uid&&timestampToMillis(m.createdAt)>0)
 const inboundStamp=timestampToMillis(latestInbound?.createdAt)
 useEffect(()=>{
  if(!db||!receiptReady||!latestInbound)return
  const stamp=timestampToMillis(latestInbound.createdAt)
  const ref=doc(db,'groups',group.id,'presence',uid)
  if(stamp>Math.max(ack.current.delivered,timestampToMillis(presence[uid]?.deliveredAt))){
   ack.current.delivered=stamp
   void setDoc(ref,{deliveredAt:latestInbound.createdAt,deliveredMessageId:latestInbound.id},{merge:true}).catch(()=>{if(ack.current.delivered===stamp)ack.current.delivered=0})
  }
 },[db,group.id,latestInbound,receiptReady,uid,presence])
 useReadPresentation({
  thread:threadRef,scopeKey:uid+':'+group.id,messageId:latestInbound?.id||'',
  enabled:!!db&&receiptReady&&readReceiptsEnabled&&visible&&atLatest&&!settings&&!mediaOpen&&!gallery&&!pollsOpen&&!eventsOpen&&!tasksOpen&&!announcementsOpen&&!reportsOpen&&!reportTarget&&!dateSearchOpen&&!search.trim()&&!messageInfo&&!action&&!editTarget&&!retractTarget&&!forwardMessage&&!translateTarget&&!archiveOpen&&!dateExportOpen&&!reactionDetails&&!voiceOpen&&!confirm&&!!latestInbound&&!hidden.includes(latestInbound.id)&&inboundStamp>timestampToMillis(presence[uid]?.readAt),
  onPresented:async()=>{
   if(!db||!latestInbound||inboundStamp<=Math.max(ack.current.read,timestampToMillis(presence[uid]?.readAt)))return true
   ack.current.read=inboundStamp
   try{await commitReadReceipt(db,'groups',group.id,uid,latestInbound);return true}
   catch{if(ack.current.read===inboundStamp)ack.current.read=0;return false}
  }
 })
 // Private group inbox watermark: separate from shared read receipts. Only
 // advance on the exact current confirmed row actually presented to the user.
 const latestGroupRow=history.headMessages?.find(m=>m.id===group.lastMessageId&&!m.pending&&!m.deletedAt&&!hidden.includes(m.id)&&timestampToMillis(m.createdAt)===group.readSummary.stamp)
 const privateGroupRead=groupReads?.rows[group.id]
 useReadPresentation({
  thread:threadRef,scopeKey:'private:'+uid+':'+group.id,messageId:latestGroupRow?.id||'',
  enabled:!!groupReads?.ready&&groupListConfirmed&&receiptReady&&visible&&atLatest&&!settings&&!mediaOpen&&!gallery&&!pollsOpen&&!eventsOpen&&!tasksOpen&&!announcementsOpen&&!reportsOpen&&!reportTarget&&!dateSearchOpen&&!search.trim()&&!messageInfo&&!action&&!editTarget&&!retractTarget&&!forwardMessage&&!translateTarget&&!archiveOpen&&!dateExportOpen&&!reactionDetails&&!voiceOpen&&!confirm&&!!latestGroupRow&&!groupReads.pendingIds.includes(group.id)&&(group.readSummary.stamp>(privateGroupRead?.readAt??0)||privateGroupRead?.forceUnread===true),
  onPresented:()=>groupReads?.change(group.id,group.readSummary.stamp,false)??Promise.resolve(false)
 })
 const typers=activeGroupTypers(presence,group.memberIds,uid,now)
 // Group document (not cached group-list membership) authorizes lookups.
 // Recent loaded authors and explicit names are ahead of whole-directory
 // work. Exact standalone @handles in the draft are resolved via public claims,
 // but a profile is never fetched unless its UID is a current member.
 const visibleDirectoryRows=messages.filter(m=>!hidden.includes(m.id))
 const priorityIds=[uid,...typers.slice(0,2),sharedPin.pin?.pinnedBy||'',replyTo?.senderId||'',
  ...visibleDirectoryRows.slice().reverse().flatMap(m=>[m.senderId,m.deletedBy||'']),
  ...(messageInfo?messages.find(m=>m.id===messageInfo)?.recipientIds??[]:[]),
  ...Object.keys(messages.find(m=>m.id===reactionDetails)?.reactions??{})]
 const priorityKey=JSON.stringify([...new Set(priorityIds)].filter(Boolean))
 const handles=[...new Set(explicitMentionHandles(draft))]
 const handlesKey=JSON.stringify(handles.slice(0,64))
 const wantsDirectory=directoryRequested||settings||!!mentionToken||pollsOpen||eventsOpen||tasksOpen||announcementsOpen||reportsOpen||!!reportTarget||!!messageInfo||!!reactionDetails
 const membersKeyRef=useRef(authorizedKey);membersKeyRef.current=authorizedKey
 useLayoutEffect(()=>{
  setDirectory(emptyGroupDirectory)
  if(!authorized)return
  const session=profileDirectory.open(group.id,JSON.parse(membersKeyRef.current),setDirectory)
  directorySession.current=session
  return()=>{session?.close();if(directorySession.current===session)directorySession.current=null}
 },[authorized,group.id,profileDirectory])
 useLayoutEffect(()=>{
  if(!authorized)return
  directorySession.current?.request(JSON.parse(authorizedKey),JSON.parse(priorityKey),JSON.parse(handlesKey),wantsDirectory)
 },[authorized,authorizedKey,priorityKey,handlesKey,wantsDirectory])
 const directoryComplete=authorized&&directory.resolved>=authorizedMembers.length&&!directory.failed
 const infoChangedElsewhere=infoBaseline.name!==group.name||infoBaseline.description!==group.description
 const useLatestInfo=()=>{setName(group.name);setDescription(group.description);setInfoBaseline({name:group.name,description:group.description})}
 useEffect(()=>{
  if(!infoChangedElsewhere)return
  // Keep unsaved edits visible; only follow the live data when the editor is
  // clean or its just-saved values have arrived from the server.
  if((name===infoBaseline.name&&description===infoBaseline.description)||(name.trim()===group.name&&description.trim()===group.description)){
   setName(group.name);setDescription(group.description);setInfoBaseline({name:group.name,description:group.description})
  }
 },[group.name,group.description,name,description,infoBaseline,infoChangedElsewhere])
 useEffect(()=>setAdminOnly(group.adminOnly),[group.adminOnly])
 const execute=async(fn:()=>Promise<void>,success:string)=>{
  if(busy)return
  setBusy(true);setNotice('')
  try{await fn();setNotice(success)}
  catch{setNotice('Could not save that change. Check your connection and permissions.')}
  finally{setBusy(false)}
 }
 const revise=async(event:FormEvent)=>{
  event.preventDefault()
  if(!db||busy||(!editTarget&&!retractTarget))return
  const target=editTarget||retractTarget!
  setBusy(true);setNotice('')
  try{
   await reviseGroupMessage(db,group.id,uid,target.id,editTarget?editText:undefined)
   setEditTarget(null);setRetractTarget(null);setReplyTo(previous=>previous?.id===target.id?null:previous)
  }catch(error){setNotice(error instanceof Error?error.message:'Could not change this message. Check your connection.')}
  finally{setBusy(false)}
 }
 const finishFileRecovery=(record:GroupAttachmentRecovery,notice:string)=>{
  if(!clearGroupDraft(uid,group.id)||!clearGroupAttachmentRecovery(uid,group.id,record.attachment.ticketId)){setFileRecoveryNotice('Could not clear this recovery record. Try again.');return}
  draftInitialized.current=true;draftAttachment.current=false;setCheckingSavedDraft(false);setNeedsAttachment(false)
  setDraft('');setMentionBindings([]);setMentionCaret(null);setReplyTo(null);setDraftStatus('')
  setAttachmentQueue(old=>old.filter(entry=>entry.attachment?.ticketId!==record.attachment.ticketId));setFileRecovery(null);setFileRecoveryNotice('');setNotice(notice)
 }
 const verifyFileRecovery=async()=>{
  if(!db||!fileRecovery||!fileAccessConfirmed||fileCheckBusy.current||sendInFlight.current||busy)return
  const record=fileRecovery
  fileCheckBusy.current=true;setFileChecking(true);setFileRecoveryNotice('')
  try{
   const result=await checkGroupAttachmentRecovery(db,uid,group.id,record)
   if(!attachmentMounted.current||!fileAccessRef.current)return
   if(result==='confirmed')finishFileRecovery(record,'The original group file message is confirmed. Nothing was sent again.')
   else setFileRecoveryNotice(result==='missing'?'No matching file message exists on the server now. It may have been removed. Nothing was recreated.':'The original file message was changed, removed, or does not match. This does not prove that sending failed. Nothing was changed.')
  }catch{if(attachmentMounted.current&&fileAccessRef.current)setFileRecoveryNotice('Could not confirm the original file message. Reconnect and check again. Nothing was sent.')}
  finally{fileCheckBusy.current=false;if(attachmentMounted.current)setFileChecking(false)}
 }
 const send=async(event?:FormEvent,recording?:File)=>{
  event?.preventDefault()
  const items=recording?[queueAttachment(recording)]:attachmentQueue
  if(!db||checkingSavedDraft||fileRecovery||fileCheckBusy.current||needsAttachment||busy||sendInFlight.current||photoPreparation.isPreparing()||(!recovery&&group.adminOnly&&!isAdmin)||!group.memberIds.includes(uid)||(!isValidChatMessage(draft)&&!items.length))return
  const text=normalizeChatMessage(draft)
  const selectedMentions=recovery?.mentions??remainingMentionBindings(text,mentionBindings)
  if(!recovery&&selectedMentions.some(b=>!authorizedMembers.includes(b.uid))){setNotice('A mentioned member is no longer available. Remove the mention and select again.');return}
  if(!recovery&&replyTo&&messages.some(m=>m.id===replyTo.id&&m.deletedAt)&&!items[0]?.attachment){setReplyTo(null);setNotice('Original message was deleted. Send without a reply.');return}
  if(recovery&&(!groupListConfirmed||!authorized||!history.confirmed||items.length||(replyTo&&replyTo.id!==recovery.replyToId)||text!==recovery.text)){setNotice('Wait for confirmed group access before checking the interrupted message.');return}
  const expectedMembers=recovery?recovery.members:group.memberIds.slice()
  sendInFlight.current=true;setBusy(true);setAttachmentSending(!!items.length);setNotice('')
  const controller=new AbortController();uploadAbort.current=controller
  let sentCount=0
  const resetCaption=()=>{clearGroupDraft(uid,group.id);draftAttachment.current=false;setNeedsAttachment(false);setRecovery(null);setDraftStatus('');textSendSession.current=null;setDraft('');setMentionBindings([]);setMentionCaret(null);setReplyTo(null);signalTyping('')}
  try{
   if(items.length){
    if(recording)setAttachmentQueue(items)
    await sendAttachmentQueue(items,controller.signal,{
     upload:async (file,resumeTicket)=>{
      const wait=Math.max(0,nextUploadAt.current-performance.now())
      if(wait>0){setAttachmentStage('Waiting for upload slot…');await waitForUploadSlot(wait,controller.signal)}
      assertNotCancelled(controller.signal)
      if(currentGroupMembers.current.length!==expectedMembers.length||!expectedMembers.every(id=>currentGroupMembers.current.includes(id)))throw Error('Group membership changed. Review the group and send remaining files again.')
      setAttachmentStage('Uploading');setUploadProgress(0)
      try{return await uploadPrivateAttachment(file,uid,'group',group.id,group.id,controller.signal,progress=>{if(attachmentMounted.current)setUploadProgress(progress)},{remember:true,resumeTicket})}
      finally{nextUploadAt.current=performance.now()+UPLOAD_SPACING_MS;if(attachmentMounted.current)setUploadProgress(null)}
     },
     ready:(item,attachment)=>{if(attachmentMounted.current)setAttachmentQueue(old=>old.map(entry=>entry.id===item.id?{...entry,attachment}:entry))},
     commit:async(attachment,first)=>{
      const record:GroupAttachmentRecovery={attachment,text:first?text:'',at:Date.now(),members:[...expectedMembers],...(first&&replyTo?{replyToId:replyTo.id}:{}),...(first&&selectedMentions.length?{mentions:selectedMentions}:{})}
      if(!saveGroupAttachmentRecovery(uid,group.id,record))throw Error('Could not retain the file recovery record. No message was sent. Retry while this queue is open.')
      if(attachmentMounted.current){setFileRecovery(record);setFileRecoveryNotice('')}
      if(first&&readGroupDraft(uid,group.id)&&!clearGroupDraft(uid,group.id))throw Error('Could not clear the saved caption. Check the interrupted file before proceeding.')
      setDraftStatus('');setAttachmentStage('Confirming message…')
      await sendGroupMessage(db,group.id,uid,record.text,record.replyToId,attachment,controller.signal,record.members,false,record.mentions??[])
      if(!clearGroupAttachmentRecovery(uid,group.id,attachment.ticketId))throw Error('The file message needs a confirmation check.')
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
    const fast=authorized&&history.confirmed&&authorizedMembers.length===expectedMembers.length&&expectedMembers.every(id=>authorizedMembers.includes(id))
    const replyId=recovery?.replyToId??replyTo?.id
    if(!textSendSession.current?.matches(text,replyId,selectedMentions))textSendSession.current=createGroupTextSend(db,group.id,uid,text,replyId,expectedMembers,selectedMentions,recovery?.messageId)
    if(!recovery&&groupListConfirmed&&fast&&(!replyId||validRecoveredReplyId(replyId))&&validRecoveredMessageId(textSendSession.current.messageId)){
     const record:Extract<GroupDraftRecovery,{kind:'pending'}>={kind:'pending',text,at:Date.now(),messageId:textSendSession.current.messageId,members:[...textSendSession.current.memberIds],...(replyId?{replyToId:replyId}:{}),...(selectedMentions.length?{mentions:selectedMentions}:{})}
     if(saveGroupDraft(uid,group.id,record)){setRecovery(record);setDraftStatus('If sending is interrupted, return to this group or reload this tab to check the same message.')}
     else{if(readGroupDraft(uid,group.id)&&!clearGroupDraft(uid,group.id))throw Error('Could not clear the saved draft. Please retry.');setDraftStatus('Recovery storage is unavailable. Keep this chat open to retry.')}
    }else if(!recovery){if(readGroupDraft(uid,group.id)&&!clearGroupDraft(uid,group.id))throw Error('Could not clear the saved draft. Please retry.');setDraftStatus('Keep this chat open to retry this send.')}
    await textSendSession.current.send(controller.signal,fast)
    if(attachmentMounted.current)resetCaption()
   }
  }catch(error){
   if(attachmentMounted.current)setNotice((sentCount>0?sentCount+' file'+(sentCount===1?'':'s')+' sent. ':'')+(controller.signal.aborted?(items.length?'Stopped sending. Check any interrupted file before sending remaining files.':'Sending interrupted. Tap Send to check or retry this message.'):error instanceof Error?error.message+(selectedMentions.length&&('code' in error)&&error.code==='permission-denied'?(recovery?' A selected username may have changed. Discard recovery and select the current member only if you intend to send a new message.':' Check the selected mentions and choose them again if a username changed.'):''):'Could not send the message. Check your connection and permissions.'))
  }finally{
   if(uploadAbort.current===controller)uploadAbort.current=null
   sendInFlight.current=false
   if(attachmentMounted.current){setAttachmentSending(false);setAttachmentStage('');setUploadProgress(null);setBusy(false)}
  }
 }

 const lookup=async()=>{
  if(!db||!canInvite||!inviteName.trim()||busy)return
  setInviteTarget(null);setNotice('')
  try{
   const handle=inviteName.trim().toLowerCase().replace(/^@/,'')
   if(!/^[a-z0-9_]{3,20}$/.test(handle)){setNotice('Enter an exact Chater username.');return}
   const claim=await getDoc(doc(db,'usernames',handle))
   const id=claim.data()?.uid
   if(typeof id!=='string'){setNotice('That username was not found.');return}
   if(group.memberIds.includes(id)){setNotice('This member is already in the group.');return}
   const profile=await getDoc(doc(db,'users',id))
   if(!profile.exists()){setNotice('This profile is unavailable.');return}
   setInviteTarget({id,name:String(profile.data().displayName||handle),username:handle})
  }catch{setNotice('Could not find that account.')}
 }
 const inviteInFlight=useRef(false)
 const sendInvite=async()=>{
  if(!db||!inviteTarget||!canInvite||busy||inviteInFlight.current||group.memberIds.includes(inviteTarget.id))return
  const target=inviteTarget
  inviteInFlight.current=true;setBusy(true);setNotice('')
  try{
   await sendDirectGroupInvite(db,uid,group.id,group.name,target.id)
   setInviteTarget(null);setInviteName('');setNotice('Invitation sent.')
  }catch{
   setNotice('Could not send the invitation. Wait 10 seconds before trying again. Invitation privacy, a pending invitation, a recent response, or changed permissions may also prevent sending.')
  }finally{inviteInFlight.current=false;setBusy(false)}
 }
 const avatarUpload=useRef<AbortController|null>(null)
 useEffect(()=>()=>avatarUpload.current?.abort(),[])
 const setGroupPhoto=async(file:File|null)=>{
  if(!isAdmin||busy)return
  setBusy(true);setNotice('')
  const controller=new AbortController();avatarUpload.current=controller
  try{await changeGroupAvatar(uid,group.id,file,group.avatarKey,controller.signal);if(!controller.signal.aborted)setNotice(file?'Group photo updated.':'Group photo removed.')}
  catch(error){if(!controller.signal.aborted)setNotice(error instanceof Error?error.message:'Could not change group photo.')}
  finally{if(avatarUpload.current===controller){avatarUpload.current=null;setBusy(false)}}
 }
 const canEditInfo=isAdmin||group.memberEditInfo
 const infoSaveInFlight=useRef(false)
 const saveInfo=async()=>{
  if(!db||!groupListConfirmed||!authorized||!history.confirmed||!canEditInfo||busy||infoSaveInFlight.current||infoChangedElsewhere||!name.trim()||(name.trim()===group.name&&description.trim()===group.description))return
  infoSaveInFlight.current=true;setBusy(true);setNotice('')
  try{
   await commitGroupInfoChange(db,uid,group.id,infoBaseline,{name:name.trim(),description:description.trim()})
   setNotice(t('Group information saved.'))
  }catch(error){
   const message=error instanceof Error?error.message:''
   setNotice(t(message==='Group information changed. Review the latest details before saving again.'||message==='Group information editing is no longer permitted.'?message:'Could not save that change. Check your connection and permissions.'))
  }finally{infoSaveInFlight.current=false;setBusy(false)}
 }
 const savePosting=()=>{
  if(!db||!groupListConfirmed||!authorized||!history.confirmed||!isAdmin||busy||adminOnly===group.adminOnly)return
  return execute(()=>commitGroupPostingChange(db,uid,group.id,group.adminOnly,adminOnly),adminOnly?t('Only admins can now send messages and create group activities.'):t('Group posting is open to all members. Separate activity permissions still apply.'))
 }
 const toggleMemberEditInfo=()=>{
  if(!db||!groupListConfirmed||!authorized||!history.confirmed||!isOwner||busy)return
  const next=!group.memberEditInfo
  return execute(()=>commitGroupPermissionChange(db,uid,group.id,'memberEditInfo',group.memberEditInfo,next),next?'Members can now edit the group name and description.':'Only admins can now edit group information.')
 }
 const toggleMemberPinMessages=()=>{
  if(!db||!groupListConfirmed||!authorized||!history.confirmed||!isOwner||busy)return
  const next=!group.memberPinMessages
  return execute(()=>commitGroupPermissionChange(db,uid,group.id,'memberPinMessages',group.memberPinMessages,next),next?'All members can now pin and unpin messages.':'Only admins can now pin and unpin messages.')
 }
 const toggleMemberInvitePermission=()=>{
  if(!db||!groupListConfirmed||!authorized||!history.confirmed||!isOwner||busy)return
  const next=!group.memberInvitePeople
  return execute(()=>commitGroupPermissionChange(db,uid,group.id,'memberInvitePeople',group.memberInvitePeople,next),next?'All current members can send direct invitations.':'Only admins can send direct invitations.')
 }
 const toggleActivityPermission=(field:GroupActivityField)=>{
  if(!db||!groupListConfirmed||!authorized||!history.confirmed||!isOwner||busy)return
  const next=!group[field]
  return execute(()=>commitGroupPermissionChange(db,uid,group.id,field,group[field],next),'Group activity permission updated.')
 }
 const changeAdmin=(id:string,makeAdmin:boolean)=>{if(!db||!groupListConfirmed||!authorized||!history.confirmed||!isOwner||busy)return;return execute(()=>commitGroupRoleChange(db,uid,group.id,id,makeAdmin?'adminPromoted':'adminDemoted'),makeAdmin?'Admin promoted.':'Admin removed.')}
 const confirmChange=()=>{if(!db||!confirm)return;const change=confirm;void execute(async()=>{
  if(change.kind==='close'){
   if(!group.lastMessageId&&!group.legacyMetadata&&!group.auditHistoryStarted)await deleteDoc(doc(db,'groups',group.id))
   else await updateDoc(doc(db,'groups',group.id),{memberIds:[],adminIds:[],updatedAt:serverTimestamp()})
  }else if(change.kind==='transfer'){if(!groupListConfirmed||!authorized||!history.confirmed||!isOwner)throw Error('Owner access is not confirmed.');await commitGroupRoleChange(db,uid,group.id,change.member,'ownershipTransferred')}
  else {if(!groupListConfirmed||!authorized||!history.confirmed)throw Error('Group access is not confirmed.');await commitGroupDeparture(db,uid,group.id,change.member,group.adminIds.includes(change.member))}
  setConfirm(null);if(change.kind==='leave'||change.kind==='close')onClose()
 },'Group updated.')}
 useEffect(()=>{if(action&&messages.some(m=>m.id===action.id&&m.deletedAt))setAction(null);if(messageInfo&&messages.some(m=>m.id===messageInfo&&m.deletedAt))setMessageInfo(null)},[messages,action,messageInfo])
 if(history.fatal)return null
 return <section className="public-profile-screen conversation-entry-screen live-conversation-screen group-thread" role="dialog" aria-modal="true" aria-label={t('Group ')+group.name}>
  {dateExportOpen&&settings&&groupListConfirmed&&authorized&&history.confirmed&&<DateExportDialog key={uid+":"+group.id} onClose={()=>setDateExportOpen(false)} onExport={request=>exportGroup(true,undefined,request)}/> }
  {archiveOpen&&settings&&groupListConfirmed&&authorized&&history.confirmed&&<EncryptedArchiveDialog onClose={()=>setArchiveOpen(false)} onExport={request=>exportGroup(true,request)}/>}
  <header className="public-profile-toolbar conversation-entry-toolbar"><button type="button" className="icon-button" lang={language} aria-label={t("Back to groups")} onClick={onClose}><ArrowLeft size={20}/></button><GroupAvatarDisplay url={avatarUrl} size={20}/><div><strong>{group.name}</strong><span>{typers.length?typers.slice(0,2).map(memberName).join(', ')+(typers.length>2?t(' and others'):'')+(language==='fr'&&typers.length===1?' écrit…':t(' typing…')):group.memberIds.length+' '+(language==='fr'?'membres':'members')}</span></div><button type="button" className="icon-button" lang={language} aria-label={t("Group polls")} onClick={()=>{setPollsOpen(open=>!open);setEventsOpen(false);setTasksOpen(false);setAnnouncementsOpen(false);setReportsOpen(false);setSettings(false);setMediaOpen(false)}}><BarChart3 size={20}/></button><button type="button" className="icon-button" lang={language} aria-label={t("Group settings")} onClick={()=>{setPollsOpen(false);setEventsOpen(false);setTasksOpen(false);setAnnouncementsOpen(false);setReportsOpen(false);setSettings(open=>!open)}}><Settings size={20}/></button></header>
  {hiddenSync.notice&&<p role="status" className="conversation-message-notice">{hiddenSync.notice}</p>}{hiddenSync.pending.length>0&&<button type="button" className="text-button" disabled={hiddenSync.busy} onClick={()=>void hiddenSync.retry()}>{hiddenSync.busy?"Syncing hidden messages…":"Retry hidden-message sync"}</button>}
  {notice&&<p role="status" className="conversation-message-notice">{notice}</p>}
  {reportsOpen?<GroupReports key={group.id+uid+String(groupListConfirmed&&authorized&&history.confirmed&&isAdmin)} groupId={group.id} uid={uid} memberIds={groupListConfirmed&&authorized&&history.confirmed?authorizedMembers:[]} adminIds={group.adminIds} memberName={memberName} loadedIds={messages.filter(m=>!hidden.includes(m.id)).map(m=>m.id)} onClose={()=>setReportsOpen(false)} onJump={id=>{setReportsOpen(false);jump(id)}}/>:announcementsOpen?<GroupAnnouncements key={group.id+uid} groupId={group.id} uid={uid} memberIds={group.memberIds} adminIds={group.adminIds} memberName={memberName} onClose={()=>setAnnouncementsOpen(false)}/>:tasksOpen?<GroupTasks key={group.id+uid} groupId={group.id} uid={uid} memberIds={authorizedMembers} adminIds={group.adminIds} adminOnly={group.adminOnly} memberCanCreate={group.memberCreateTasks} confirmed={groupListConfirmed&&authorized&&history.confirmed} choices={members.map(m=>({id:m.id,label:m.name+(m.username?" (@"+m.username+")":"")}))} memberName={memberName} onClose={()=>setTasksOpen(false)}/>:eventsOpen?<GroupEvents key={group.id+uid} confirmed={groupListConfirmed&&authorized&&history.confirmed} groupId={group.id} uid={uid} memberIds={group.memberIds} adminIds={group.adminIds} adminOnly={group.adminOnly} memberCanCreate={group.memberCreateEvents} permissionReady={groupListConfirmed&&authorized&&history.confirmed} memberName={memberName} reminders={reminders} onClose={()=>setEventsOpen(false)}/>:pollsOpen?<GroupPolls groupId={group.id} uid={uid} memberIds={group.memberIds} adminIds={group.adminIds} adminOnly={group.adminOnly} memberCanCreate={group.memberCreatePolls} permissionReady={groupListConfirmed&&authorized&&history.confirmed} memberName={memberName} onClose={()=>setPollsOpen(false)}/>:settings?<div className="group-settings">
   {groupMutes&&<div className="group-mute-setting"><button type="button" className="secondary-button group-media-entry" disabled={!groupMutes.ready||!!groupMutes.pendingId} onClick={()=>{setNotice('');void groupMutes.changeMute(group.id,!groupMutes.mutedIds.includes(group.id)).catch(e=>setNotice(e instanceof Error?e.message:'Could not change group alerts.'))}}>{groupMutes.mutedIds.includes(group.id)?<Bell size={20}/>:<BellOff size={20}/>} {groupMutes.mutedIds.includes(group.id)?'Unmute group alerts':'Mute group alerts'}</button><p className="accent-help">Mute new-message alerts while Chater is open. Your choice follows this Chater account.</p></div>}
   {isAdmin&&<section className="group-editor group-avatar-settings"><GroupAvatarDisplay url={avatarUrl} size={32}/><label className="secondary-button">Change group photo<input type="file" accept="image/*" aria-label="Choose group photo" disabled={busy} onChange={e=>{const file=e.target.files?.[0];e.currentTarget.value='';if(file)void setGroupPhoto(file)}}/></label>{group.avatarKey&&<button type="button" className="text-button" disabled={busy} onClick={()=>void setGroupPhoto(null)}>Remove group photo</button>}</section>}
   {canEditInfo?<form className="group-editor" onSubmit={e=>{e.preventDefault();void saveInfo()}}><label>{t("Group name")}<input value={name} onChange={e=>setName(e.target.value)} maxLength={80} required disabled={busy||!authorized||!history.confirmed}/></label><label>{t("Description")}<textarea value={description} onChange={e=>setDescription(e.target.value)} maxLength={500} disabled={busy||!authorized||!history.confirmed}/></label><button type="submit" className="primary-button" disabled={busy||!name.trim()||!groupListConfirmed||!authorized||!history.confirmed||infoChangedElsewhere||(name.trim()===group.name&&description.trim()===group.description)}>{t("Save group settings")}</button>{infoChangedElsewhere&&<div role="status"><p>{t("Group information changed. Review the latest details before saving again.")}</p><button type="button" className="secondary-button" disabled={busy} onClick={useLatestInfo}>{t("Discard edits and load current details")}</button></div>}</form>:<p>{group.description||'No group description.'}</p>}
   <section className="group-editor" aria-label={t("Group posting permissions")}><h3>{t("Who can send messages?")}</h3><p>{group.adminOnly?t("Admins only"):t("All members")}</p><p className="accent-help">{t("Admin-only posting also restricts creating polls, events and tasks. Direct invitations and participation in existing activities use separate permissions.")}</p>{isAdmin&&<><label className="group-check"><input type="checkbox" checked={adminOnly} onChange={e=>setAdminOnly(e.target.checked)} disabled={busy||!groupListConfirmed||!authorized||!history.confirmed}/>{t("Only admins can send messages")}</label><button type="button" className="secondary-button" disabled={busy||adminOnly===group.adminOnly||!groupListConfirmed||!authorized||!history.confirmed} onClick={()=>void savePosting()}>{t("Save posting permission")}</button></>}</section>
   <section className="group-editor" aria-label={t("Group information permissions")}><h3>{t("Who can edit group details?")}</h3><p>{group.memberEditInfo?t("All members"):t("Admins only")}</p><p className="accent-help">{t("This controls the group name and description only. Direct invitations, invite links, photos and posting have separate controls.")}</p>{isOwner&&<button type="button" className="secondary-button" disabled={busy||!authorized||!history.confirmed} onClick={()=>void toggleMemberEditInfo()}>{group.memberEditInfo?t('Restrict to admins'):t('Allow all members to edit')}</button>}{!isOwner&&<small>{t('Only the group owner can change this permission.')}</small>}</section>
   <section className="group-editor" aria-label="Group pinning permissions"><h3>Who can pin messages?</h3><p>{group.memberPinMessages?'All members':'Admins only'}</p><p className="accent-help">Controls who can pin, replace or unpin a message for everyone in this group.</p>{isOwner&&<button type="button" className="secondary-button" disabled={busy||!authorized||!history.confirmed} onClick={()=>void toggleMemberPinMessages()}>{group.memberPinMessages?'Restrict pinning to admins':'Allow all members to pin'}</button>}{!isOwner&&<small>Only the group owner can change this permission.</small>}</section>
   <section className="group-editor" aria-label={t('Group invitation permissions')}>
    <h3>{t('Who can send direct invitations?')}</h3><p>{group.memberInvitePeople?t('All members'):t('Admins only')}</p>
    <p className="accent-help">{t('Direct invitations require the recipient to accept. Invite links and membership administration remain restricted to admins. Pending invitations require the inviter to still have permission when accepted.')}</p><p className="accent-help">{t('Changing this permission pauses acceptance of pending invitations from ineligible senders. It does not cancel invitations; they may work again if the sender becomes eligible.')}</p>
    {isOwner?<button type="button" className="secondary-button" disabled={busy||!groupListConfirmed||!authorized||!history.confirmed} onClick={()=>void toggleMemberInvitePermission()}>{group.memberInvitePeople?t('Restrict invitations to admins'):t('Allow all members to invite')}</button>:<small>{t('Only the group owner can change these permissions.')}</small>}
   </section>
   <section className="group-editor" aria-label={t('Group activity permissions')}>
    <h3>{t('Who can create group activities?')}</h3>
    <p className="accent-help">{t('Control creation separately. All current members can still vote, RSVP and complete their assigned tasks.')}</p>
    {group.adminOnly&&<p role="status" className="accent-help">{t('Only admins can create activities while admin-only messaging is on.')}</p>}
    {GROUP_ACTIVITY_FIELDS.map(field=>{
      const label=field==='memberCreatePolls'?t('Polls'):field==='memberCreateEvents'?t('Events'):t('Tasks')
      return <div className="group-activity-permission" key={field}><div><strong>{label}</strong><small>{group[field]?t('All members'):t('Admins only')}</small></div>{isOwner&&<button type="button" className="secondary-button" aria-label={label+': '+(group[field]?t('Restrict creation to admins'):t('Allow all members to create'))} disabled={busy||!groupListConfirmed||!authorized||!history.confirmed} onClick={()=>void toggleActivityPermission(field)}>{group[field]?t('Restrict creation to admins'):t('Allow all members to create')}</button>}</div>
    })}
    {!isOwner&&<small>{t('Only the group owner can change these permissions.')}</small>}
   </section>
   {isAdmin&&<GroupInviteLinks groupId={group.id} uid={uid} name={group.name} adminIds={group.adminIds}/>}
   {canInvite&&<form className="group-editor" onSubmit={e=>{e.preventDefault();void lookup()}}><h3>{t("Invite a member")}</h3><small>{t("Send one direct invitation every 10 seconds.")}{isAdmin&&<> {t("Or share an invite link.")}</>}</small><label>{t("Chater username")}<input value={inviteName} onChange={e=>{setInviteName(e.target.value);setInviteTarget(null)}} placeholder="@username"/></label><button type="submit" className="secondary-button"><UserPlus size={16}/>{t("Find member")}</button>{inviteTarget&&<div className="group-invite"><strong>{inviteTarget.name}</strong><span>@{inviteTarget.username}</span><button type="button" className="primary-button" disabled={busy} onClick={()=>void sendInvite()}>{t("Send invitation")}</button></div>}</form>}
   {db&&groupListConfirmed&&authorized&&history.confirmed&&<MyReports db={db} uid={uid} groupId={group.id}/>}
   {db&&isAdmin&&groupListConfirmed&&authorized&&history.confirmed&&<GroupAdminActivity key={uid+':'+group.id} db={db} uid={uid} groupId={group.id} memberName={memberName}/>}
   {isAdmin&&<button type="button" className="secondary-button group-media-entry" disabled={!groupListConfirmed||!authorized||!history.confirmed} onClick={()=>{setSettings(false);setReportsOpen(true)}}><ShieldCheck size={20}/>{t("Group reports")}</button>}<button type="button" className="secondary-button group-media-entry" onClick={()=>{setSettings(false);setAnnouncementsOpen(true)}}><Megaphone size={20}/>{t("Announcements")}</button><button type="button" className="secondary-button group-media-entry" onClick={()=>{setSettings(false);setPollsOpen(true)}}><BarChart3 size={20}/>{t("Group polls")}</button><button type="button" className="secondary-button group-media-entry" onClick={()=>{setSettings(false);setEventsOpen(true)}}><CalendarDays size={20}/>{t("Group events")}</button><button type="button" className="secondary-button group-media-entry" onClick={()=>{setSettings(false);setTasksOpen(true)}}><ListChecks size={20}/>{t("Group tasks")}</button><button type="button" className="secondary-button group-media-entry" onClick={()=>{setSettings(false);setMediaOpen(true)}}><FolderOpen size={20}/>{t("Media, links, and docs")}</button>
   <div className="group-mute-setting"><button type="button" className="secondary-button group-media-entry" disabled={!!exportBusy||!groupListConfirmed||!authorized||!history.confirmed||history.busy||history.loadingOlder} onClick={()=>void exportGroup()}><Download size={20}/>{t(exportBusy==='visible'?'Checking group access…':'Export visible group chat (text only)')}</button><p className="accent-help">Save confirmed, currently loaded messages to your device. Hidden messages and media are excluded.</p><button type="button" className="secondary-button group-media-entry" disabled={!!exportBusy||!groupListConfirmed||!authorized||!history.confirmed||history.busy||history.loadingOlder} onClick={()=>void exportGroup(true)}><Download size={20}/>{t(exportBusy==='recent'?'Preparing recent history…':'Export recent group history (up to 300)')}</button><p className="accent-help">Fetch up to 300 recent message rows, including those not loaded in chat. Hidden messages, unsynced messages and media are excluded. Keep the downloaded text private.</p><button type="button" className="secondary-button group-media-entry" disabled={!!exportBusy||!groupListConfirmed||!authorized||!history.confirmed||history.busy||history.loadingOlder} onClick={()=>setDateExportOpen(true)}><Download size={20}/>{t("Export by date")}</button><button type="button" className="secondary-button group-media-entry" disabled={!!exportBusy||!groupListConfirmed||!authorized||!history.confirmed||history.busy||history.loadingOlder} onClick={()=>setArchiveOpen(true)}><Download size={20}/>{t("Export encrypted archive")}</button></div>
   <h3>{t("Members")}</h3><label className="search-box group-search"><input lang={language} aria-label={t("Search group members")} placeholder={t("Search members")} value={memberSearch} onChange={e=>setMemberSearch(e.target.value)}/></label>{!directoryComplete&&<p className="accent-help" role="status">{!authorized?'Checking membership…':directory.failed?'Some member profiles could not load.':'Loading member names…'} {authorized&&directory.resolved+' of '+authorizedMembers.length}</p>}{directory.failed>0&&<button type="button" className="text-button" onClick={retryDirectory}>Retry member names</button>}{memberSearch.trim()&&!matchingMembers.length&&directoryComplete&&<p>No matching members.</p>}{matchingMembers.map(member=><article key={member.id} className="group-member"><div><strong>{member.name}{member.id===uid?' (you)':''}</strong><small>{member.username?'@'+member.username+' · ':''}{t(member.id===group.ownerId?'Owner':group.adminIds.includes(member.id)?'Admin':'Member')}</small></div>{member.id!==uid&&member.id!==group.ownerId&&isOwner&&<button type="button" className="text-button" disabled={busy} onClick={()=>void changeAdmin(member.id,!group.adminIds.includes(member.id))}>{t(group.adminIds.includes(member.id)?'Remove admin':'Make admin')}</button>}{member.id!==uid&&member.id!==group.ownerId&&isOwner&&<button type="button" className="text-button" onClick={()=>setConfirm({kind:'transfer',member:member.id})}>{t("Transfer ownership")}</button>}{member.id!==uid&&member.id!==group.ownerId&&isAdmin&&(isOwner||!group.adminIds.includes(member.id))&&<button type="button" className="text-button" onClick={()=>setConfirm({kind:'remove',member:member.id})}>{t("Remove")}</button>}</article>)}
   {!isOwner&&<button type="button" className="secondary-button" onClick={()=>setConfirm({kind:'leave',member:uid})}>{t("Leave group")}</button>}{isOwner&&group.memberIds.length>1&&<p className="accent-help">Transfer ownership before leaving.</p>}{isOwner&&group.memberIds.length===1&&<button type="button" className="secondary-button" onClick={()=>setConfirm({kind:'close',member:uid})}>{t("Disband group")}</button>}
   {confirm&&<div className="group-editor" role="group" aria-label="Confirm group change"><strong>{confirm.kind==='transfer'?t('Transfer group ownership?'):confirm.kind==='leave'?'Leave this group?':confirm.kind==='close'?'Disband this group?':'Remove this member?'}</strong>{confirm.kind==='transfer'&&<p className="accent-help">{t('The new owner takes ownership. You stay an admin until demoted or you leave the group.')}</p>}<div className="group-row-actions"><button type="button" className="secondary-button" onClick={()=>setConfirm(null)}>{t("Cancel")}</button><button type="button" className="primary-button" disabled={busy} onClick={confirmChange}>{t("Confirm")}</button></div></div>}
  </div>:<>
    <button type="button" className="secondary-button group-announcement-entry" onClick={()=>setAnnouncementsOpen(true)}><Megaphone size={18}/>{t("Announcements")}</button><label className="search-box group-search"><input lang={language} aria-label={t("Search group messages")} value={search} onChange={e=>setSearch(e.target.value)} placeholder={t("Search messages")}/></label><button type="button" className="secondary-button group-date-search-trigger" disabled={!authorized||!history.confirmed||!db} onClick={()=>setDateSearchOpen(true)}>{t("Search message history")}</button>
    {pinnedMessage&&sharedPin.pin&&<PinnedMessageBanner text={pinnedMessage.text} attachment={pinnedMessage.attachment} by={memberName(sharedPin.pin.pinnedBy)} onJump={()=>jump(pinnedMessage.id)} onUnpin={canPin?()=>void changePin(null):undefined} busy={pinBusy}/>}
    {unloadedPin&&<div className="history-pin-placeholder"><Pin size={18}/><span>{t("Pinned message may be in older history.")}</span><button className="text-button" type="button" disabled={!history.canLoadOlder} onClick={loadOlder}>{t("Load older")}</button></div>}
    <div ref={threadRef} className="conversation-thread" role="log" aria-label={t("Group messages")} onScroll={e=>{const el=e.currentTarget;latestRef.current=isThreadNearLatest(el);setAtLatest(latestRef.current);if(latestRef.current)clearNewMessages()}}>{history.busy&&<p className="conversation-thread-notice" role="status">{t("Loading group history…")}</p>}{history.error&&<div className="history-status" role="status">{history.error}{!history.canLoadOlder&&!history.loadingOlder&&<button type="button" className="text-button" disabled={busy} onClick={()=>setHistoryRetry(n=>n+1)}>{t("Retry history")}</button>}</div>}{history.mayHaveOlder&&<div className="history-status">{search.trim()&&<span>{t("Search covers loaded messages only. Load older messages to expand results.")}</span>}{olderControl}</div>}{!history.busy&&!history.confirmed&&!messages.length&&<p role="status" className="conversation-thread-notice">{t("Waiting for group history to sync…")}</p>}{history.confirmed&&!history.mayHaveOlder&&messages.every(message=>message.deletedAt||hidden.includes(message.id))&&<div className="conversation-start-note"><strong>{t("No messages yet")}</strong><p>{t("Start the group conversation.")}</p></div>}{search.trim()&&!messages.some(message=>!hidden.includes(message.id)&&!message.deletedAt&&(message.text+' '+(message.attachment?.name||'')).toLowerCase().includes(search.toLowerCase()))&&<p className="conversation-thread-notice" role="status">{t(history.mayHaveOlder?'No matches in loaded messages.':'No matching messages found.')}</p>}{messages.filter(message=>!message.deletedAt&&!hidden.includes(message.id)&&(!search.trim()||((message.text+' '+(message.attachment?.name||'')).toLowerCase().includes(search.toLowerCase())))).map((message,index,visible)=>{
      const sender=message.senderId===uid,day=chatDayLabel(message.createdAt,language),source=messages.find(m=>m.id===message.replyToId&&!m.deletedAt&&!hidden.includes(m.id))
      const counts=Object.values(message.reactions||{}).filter(emoji=>REACTION_EMOJIS.includes(emoji)).reduce<Record<string,number>>((acc,emoji)=>{acc[emoji]=(acc[emoji]||0)+1;return acc},{})
      const hasReactions=Object.keys(counts).length>0,receipt=groupReceipt(message,presence,readReceiptsEnabled)
      return <Fragment key={message.id}>{day&&(index===0||chatDayLabel(visible[index-1].createdAt,language)!==day)&&<span className="chat-date-divider" lang={language}>{day}</span>}<article data-message-id={message.id} className={'chat-message direct-chat-bubble '+(sender?'chat-message-sent':'chat-message-received')+(hasReactions?' has-reactions':'')} onContextMenu={e=>{e.preventDefault();openActions(message,e.currentTarget)}} onPointerDown={e=>{if(e.button!==0||(e.target as HTMLElement).closest('button'))return;const el=e.currentTarget;stopPress();pressRef.current={x:e.clientX,y:e.clientY,timer:window.setTimeout(()=>openActions(message,el),450)}}} onPointerMove={e=>{const press=pressRef.current;if(press&&Math.hypot(e.clientX-press.x,e.clientY-press.y)>10)stopPress()}} onPointerUp={stopPress} onPointerCancel={stopPress} onPointerLeave={stopPress}>
      <small className="group-message-author">{memberName(message.senderId)}</small>{message.forwarded===true&&!message.deletedAt&&<small className="chat-forward-label"><Forward size={13}/>{t("Forwarded")}</small>}{message.replyToId&&!message.deletedAt&&(!source&&history.mayHaveOlder&&!history.missingIds.has(message.replyToId)&&!hidden.includes(message.replyToId)&&!messages.some(m=>m.id===message.replyToId)?<button type="button" className="chat-reply-quote chat-quote-jump" disabled={!history.canLoadOlder} onClick={loadOlder}><strong>{t("Original message not loaded")}</strong><span>{t("Load older messages")}</span></button>:<button className="chat-reply-quote chat-quote-jump" type="button" disabled={!source} onClick={()=>jump(message.replyToId!)}><strong>{source?memberName(source.senderId):t('Original message unavailable')}</strong>{source&&<span>{source.text||source.attachment?.name||t('Message')}</span>}</button>)}
      {message.attachment&&!message.deletedAt&&<PrivateAttachment attachment={message.attachment} scope="group" id={group.id} message={message.id} sent={sender} senderPhoto={members.find(m=>m.id===message.senderId)?.photo} onOpenGallery={authorized&&history.confirmed&&!message.pending?blob=>setGallery({id:message.id,blob}):undefined}/>}<div className="chat-bubble-body">{message.text&&<p>{renderGroupText(message)}</p>}<div className="chat-message-meta"><time>{message.editedAt&&!message.deletedAt?t('Edited · '):''}{timeLabel(message.createdAt,language)}</time>{sender&&<span className="chat-receipt" data-receipt={receipt} lang={language} aria-label={t(receipt==='pending'?'Sending':receipt==='read'?'Read by all':receipt==='delivered'?'Delivered to all':'Sent')}>{receipt==='pending'?<Clock size={14}/>:receipt==='sent'?<Check size={16}/>:<CheckCheck size={17}/>}</span>}<button type="button" data-message-action lang={language} aria-label={t("Group message actions")} onClick={e=>openActions(message,e.currentTarget.closest('article')!)}><MoreVertical size={14}/></button></div></div>
      {hasReactions&&<button type="button" className="chat-reactions" lang={language} aria-label={t("Group message reactions")} onClick={e=>{reactionOpener.current=e.currentTarget;setReactionDetails(message.id)}}>{Object.entries(counts).map(([emoji,count])=><span key={emoji}>{emoji}{count>1&&<small>{count}</small>}</span>)}</button>}</article></Fragment>
    })}<div ref={endRef}/></div>
    {gallery&&<ChatAttachmentGallery key={gallery.id} items={authorized&&history.confirmed?galleryItems(messages.filter(m=>!hidden.includes(m.id))):[]} selection={gallery} scope="group" id={group.id} onClose={()=>setGallery(null)} hasOlder={history.mayHaveOlder} onLoadOlder={loadOlder} loadingOlder={history.loadingOlder} canLoadOlder={history.canLoadOlder}/>}
    {mediaOpen&&<ChatMediaBrowser archive={db?{db,uid,scope:"group",id:group.id}:undefined} archiveAllowed={groupListConfirmed&&authorized&&history.confirmed&&!history.busy&&!history.loadingOlder&&!history.fatal} messages={messages.filter(m=>!hidden.includes(m.id))} scope="group" id={group.id} memberName={memberName} onClose={()=>setMediaOpen(false)} onJump={id=>{setMediaOpen(false);jump(id)}} historyPartial={history.mayHaveOlder} onLoadOlder={loadOlder} onCancelOlder={cancelOlder} loadingOlder={history.loadingOlder} canLoadOlder={history.canLoadOlder}/>}
    <ChatJumpLatest away={!atLatest&&!search.trim()&&!dateSearchOpen&&!settings&&!mediaOpen&&!gallery&&!history.fatal} newMessageCount={newMessageCount} onClick={goToEnd}/>
    {replyTo&&<div className="chat-composer-context"><span>{t('Replying to ')}{memberName(replyTo.senderId)}<small>{messages.some(m=>m.id===replyTo.id&&m.deletedAt)?'Original message is no longer available.':replyTo.text||replyTo.attachment?.name}</small></span><button type="button" lang={language} aria-label={t("Cancel group reply")} disabled={busy||!!recovery||!!fileRecovery||!!attachmentQueue[0]?.attachment} onClick={()=>setReplyTo(null)}><X size={18}/></button></div>}
    {dateSearchOpen&&db&&authorized&&history.confirmed&&<ChatDateSearch key={uid+':'+group.id} db={db} scope="groups" id={group.id} uid={uid} allowed={authorized&&history.confirmed} hiddenIds={hidden} hiddenKey={hiddenKey} senderName={id=>memberName(id)} onClose={()=>setDateSearchOpen(false)}/>}
    {messageInfo&&(()=>{const msg=messages.find(m=>m.id===messageInfo);return msg&&!msg.deletedAt?<div className="chat-action-overlay" onClick={e=>{if(e.target===e.currentTarget)setMessageInfo(null)}}><section ref={infoModal} tabIndex={-1} className="chat-action-sheet media-browser" role="dialog" aria-modal="true" aria-label={t("Group message info")}><div className="groups-heading"><h3>{t("Message info")}</h3><button type="button" className="icon-button" lang={language} data-dialog-close aria-label={t("Close message info")} onClick={()=>setMessageInfo(null)}><X size={18}/></button></div><p>{t('Sent: ')}{timeLabel(msg.createdAt,language)||t('Pending')}</p>{msg.recipientIds?.length?msg.recipientIds.map(id=>{const status=groupRecipientStatus(msg,id,presence,readReceiptsEnabled);return <div className="chat-reaction-detail" key={id}><span>{memberName(id)}{!group.memberIds.includes(id)?t(' (former member)'):''}</span><small>{t(status==='read'?'Read':status==='delivered'?'Delivered':'Not confirmed')}</small></div>}):<p>{t("No recipient confirmations available for this message.")}</p>}</section></div>:null})()}
    {translateTarget&&canTranslate&&<LocalTranslationDialog key={uid+':'+group.id+':'+translateTarget.id} text={translateTarget.text} returnFocus={actionOpener.current} onClose={()=>setTranslateTarget(null)}/>}
    {forwardMessage&&<ForwardMessageDialog returnFocus={actionOpener.current} key={uid+":"+forwardMessage.id} uid={uid} text={forwardMessage.text} mixedSelection={{scope:"group",id:group.id,initialId:forwardMessage.id,choices:authorized&&history.confirmed?mixedForwardChoices(messages.filter(m=>!hidden.includes(m.id)&&(!search.trim()||m.text.toLowerCase().includes(search.toLowerCase()))),forwardMessage.id):[]}} textSelection={!forwardMessage.attachment?{scope:"group",id:group.id,initialId:forwardMessage.id,choices:authorized&&history.confirmed?textForwardChoices(messages.filter(m=>!hidden.includes(m.id)&&(!search.trim()||m.text.toLowerCase().includes(search.toLowerCase()))),forwardMessage.id):[]}:undefined} attachmentSelection={forwardMessage.attachment?{scope:"group",id:group.id,initialId:forwardMessage.id,choices:authorized&&history.confirmed?fileForwardChoices("group",group.id,messages.filter(m=>!hidden.includes(m.id)&&(!search.trim()||m.text.toLowerCase().includes(search.toLowerCase()))),forwardMessage.id):[]}:undefined} attachmentSource={forwardMessage.attachment?{scope:"group",id:group.id,messageId:forwardMessage.id,senderId:forwardMessage.senderId,text:forwardMessage.text,attachment:forwardMessage.attachment}:undefined} onClose={()=>setForwardMessage(null)} onSent={name=>{setForwardMessage(null);setNotice('Forwarded to '+name+'.')}}/>}
    {(editTarget||retractTarget)&&<div className="chat-action-overlay"><section ref={reviseModal} tabIndex={-1} className="chat-action-sheet" role="dialog" aria-modal="true" aria-busy={busy} aria-label={t(editTarget?'Edit group message':'Delete group message')}><form className="group-editor" onSubmit={revise}><h3>{t(editTarget?'Edit message':'Delete for everyone?')}</h3>{editTarget?<><textarea lang={language} aria-label={t("Edit message text")} maxLength={4000} rows={3} disabled={busy} value={editText} onChange={e=>setEditText(e.target.value)}/>{!!editTarget.mentionBindings?.length&&<small>{t("Editing removes mention links. The text stays as entered.")}</small>}</>:<p>{t(retractTarget?.senderId===uid?'This removes your message from the group for everyone.':'As an admin, you will remove this message for every member. Your name will be shown.')}</p>}{notice&&<p role="alert">{notice}</p>}<div className="group-row-actions"><button type="button" className="secondary-button" data-dialog-cancel disabled={busy} onClick={()=>{setEditTarget(null);setRetractTarget(null)}}>{t("Cancel")}</button><button type="submit" className="primary-button" disabled={busy||!!editTarget&&!isValidChatMessage(editText)}>{t(busy?'Saving…':editTarget?'Save edit':'Delete for everyone')}</button></div></form></section></div>}
    {reportTarget&&groupListConfirmed&&authorized&&history.confirmed&&<GroupReportDialog key={uid+group.id+reportTarget.id} groupId={group.id} uid={uid} target={reportTarget} onClose={()=>setReportTarget(null)} onReported={text=>{setReportTarget(null);setNotice(text)}}/>}
    {action&&<div className="chat-action-overlay" onClick={e=>{if(e.target===e.currentTarget)setAction(null)}}><section ref={actionModal} tabIndex={-1} className="chat-action-sheet" role="dialog" aria-modal="true" aria-label={t("Group message actions")}>{!action.deletedAt&&<div className={'chat-reaction-picker floating-reactions'+(expanded?' expanded':'')} style={anchor}>{(expanded?REACTION_EMOJIS:REACTION_EMOJIS.slice(0,6)).map(emoji=><button type="button" key={emoji} lang={language} aria-label={t('React ')+emoji} aria-pressed={action.reactions?.[uid]===emoji} onClick={()=>void react(action,emoji)}>{emoji}</button>)}<button type="button" lang={language} aria-label={t(expanded?'Fewer reactions':'More reactions')} onClick={()=>setExpanded(v=>!v)}>{expanded?<X size={19}/>:<Plus size={19}/>}</button></div>}{action.senderId===uid&&<button type="button" onClick={()=>{setMessageInfo(action.id);setAction(null)}}><CheckCheck size={18}/>{t("Message info")}</button>}{!action.deletedAt&&(!group.adminOnly||isAdmin)&&!busy&&!checkingSavedDraft&&!recovery&&!fileRecovery&&!attachmentQueue[0]?.attachment&&<button type="button" onClick={()=>{setReplyTo(action);setAction(null)}}><Reply size={18}/>{t("Reply")}</button>}{groupListConfirmed&&authorized&&history.confirmed&&!history.fatal&&translationStillVisible(translationTarget(action),messages.filter(m=>!hidden.includes(m.id)),true)&&<button type="button" onClick={()=>{setTranslateTarget(translationTarget(action));setAction(null)}}><Languages size={18}/>{t("Translate message")}</button>}{!action.deletedAt&&!action.pending&&history.confirmed&&authorized&&(!!action.attachment||isValidChatMessage(action.text))&&<button type="button" onClick={()=>{setForwardMessage(action);setAction(null)}}><Forward size={18}/>{t("Forward")}</button>}{!action.deletedAt&&!!action.text&&<button type="button" onClick={()=>{void navigator.clipboard?.writeText(action.text).then(()=>setNotice('Message copied.')).catch(()=>setNotice('Could not copy message.'));setAction(null)}}><Copy size={18}/>{t("Copy")}</button>}{canPin&&sharedPin.ready&&!action.pending&&(!action.deletedAt||sharedPin.pin?.messageId===action.id)&&<button type="button" disabled={pinBusy} onClick={()=>void changePin(sharedPin.pin?.messageId===action.id?null:action.id)}><Pin size={18}/>{t(sharedPin.pin?.messageId===action.id?'Unpin message':sharedPin.pin?'Replace pinned message':'Pin for group')}</button>}{availableGroupActions(action,uid,isAdmin).edit&&!!action.text&&<button type="button" onClick={()=>{setEditTarget(action);setEditText(action.text);setAction(null);setNotice('')}}><Pencil size={18}/>{t("Edit message")}</button>}{action.senderId!==uid&&!action.pending&&!action.deletedAt&&groupListConfirmed&&authorized&&history.confirmed&&<button type="button" onClick={()=>{setReportTarget(action);setAction(null)}}><Flag size={18}/>{t("Report message")}</button>}<button type="button" onClick={()=>hideMessage(action.id)}><Trash2 size={18}/>{t("Delete for me")}</button>{availableGroupActions(action,uid,isAdmin).retract&&<button type="button" onClick={()=>{setRetractTarget(action);setAction(null);setNotice('')}}><Trash2 size={18}/>{t("Delete for everyone")}</button>}<button type="button" onClick={()=>setAction(null)}><X size={18}/>{t("Cancel")}</button></section></div>}
    {reactionDetails&&<div className="chat-action-overlay" onClick={e=>{if(e.target===e.currentTarget)setReactionDetails(null)}}><section ref={reactionsModal} tabIndex={-1} className="chat-action-sheet" role="dialog" aria-modal="true" aria-label={t("Group message reactions")}><div className="groups-heading"><h3>{t("Reactions")}</h3><button type="button" className="icon-button" lang={language} data-dialog-close aria-label={t("Close reactions")} onClick={()=>setReactionDetails(null)}><X size={18}/></button></div>{Object.entries(messages.find(m=>m.id===reactionDetails)?.reactions||{}).filter(([,emoji])=>REACTION_EMOJIS.includes(emoji)).map(([id,emoji])=><div className="chat-reaction-detail" key={id}><span>{memberName(id)}</span><span>{emoji}</span>{id===uid&&<button type="button" className="text-button" onClick={()=>{const msg=messages.find(m=>m.id===reactionDetails);if(msg)void react(msg,emoji)}}>{t("Remove")}</button>}</div>)}</section></div>}
    <AttachmentQueuePanel resumeContext={{uid:uid,scope:'group',targetUid:group.id,conversationId:group.id}} onResumeChoice={(entry,ticket)=>setAttachmentQueue(old=>old.map(item=>item.id===entry.id?{...item,resumeTicket:ticket}:{...item,resumeTicket:undefined}))} photo={photoPreparation} items={fileRecovery&&!attachmentSending?[]:attachmentQueue} busy={attachmentSending} progress={uploadProgress} stage={attachmentStage} onStop={()=>uploadAbort.current?.abort()} onRemove={(entry,index)=>{if(fileRecovery)return;if(index===0&&entry.attachment){clearGroupDraft(uid,group.id);setDraftStatus('');setDraft('');setMentionBindings([]);setMentionCaret(null);setReplyTo(null);draftAttachment.current=false;setNeedsAttachment(false);setNotice('Removed from queue. Any message already sent stays in the chat.')}else if(attachmentQueue.length===1){setNeedsAttachment(!!draft.trim());rememberDraft(draft,mentionBindings,!!draft.trim())}setAttachmentQueue(old=>old.filter(item=>item.id!==entry.id))}}/>
    {mentionBindings.length>0&&!busy&&<small className="accent-help">{mentionBindings.map(b=>'@'+b.handle).join(', ')} · {mentionBindings.length} selected mention{mentionBindings.length===1?'':'s'}</small>}
    {mentionToken&&!directoryComplete&&!voiceOpen&&!busy&&<div className="accent-help" role="status">{directory.failed?'Some member names did not load.':'Loading member suggestions…'} {directory.failed>0&&<button type="button" className="text-button" onClick={retryDirectory}>Retry member names</button>}</div>}
    {!mentionToken&&directory.failed>0&&<div className="accent-help" role="status">Some member names could not load. <button type="button" className="text-button" onClick={retryDirectory}>Retry member names</button></div>}
    {directory.handleFailed>0&&!directoryComplete&&<div className="accent-help" role="status">Some mention names could not be verified. <button type="button" className="text-button" onClick={retryDirectory}>Retry mention names</button></div>}
    {handles.length>64&&!directoryComplete&&!directoryRequested&&<button type="button" className="text-button" onClick={()=>setDirectoryRequested(true)}>Load remaining mention names</button>}
    {suggestions.length>0&&!recovery&&!fileRecovery&&!checkingSavedDraft&&!voiceOpen&&!busy&&!attachmentQueue[0]?.attachment&&(!group.adminOnly||isAdmin)&&<section className="group-mention-suggestions" lang={language} aria-label={t("Mention a group member")}><small>{t("Select up to 3 members to mention")}</small>{suggestions.map(member=><button key={member.id} type="button" onPointerDown={event=>event.preventDefault()} onClick={()=>selectMention(member)}><span>{member.name}</span><small>@{member.username}</small></button>)}</section>}
    {fileRecovery&&!attachmentSending&&fileAccessConfirmed&&<section className="conversation-block-confirm" aria-label={t("Interrupted group file send")}>
     <strong>{t("Check an interrupted group file send")}</strong><p className="accent-help">{t("Check only the original message. No file will be uploaded or sent again. After reopening, select files again.")}</p>
     <p>{fileRecovery.attachment.name}</p>{fileRecovery.text&&<p>{fileRecovery.text}</p>}
     {fileRecoveryNotice&&<p role="status">{systemNotice(fileRecoveryNotice)}</p>}
     <div className="conversation-block-actions"><button type="button" className="secondary-button" disabled={busy||fileChecking} onClick={()=>finishFileRecovery(fileRecovery,'Recovery dismissed. Any already-sent message is unchanged.')}>{t("Dismiss file recovery")}</button><button type="button" className="primary-button" disabled={busy||fileChecking||!fileAccessConfirmed} onClick={()=>void verifyFileRecovery()}>{t(fileChecking?'Checking…':'Check file message')}</button></div>
    </section>}
    {fileRecovery&&!fileAccessConfirmed&&!attachmentSending&&<p role="status" className="accent-help">{t("Confirming group access before showing the file recovery…")}</p>}
    {needsAttachment&&!fileRecovery&&fileAccessConfirmed&&<section className="conversation-block-confirm" aria-label={t("Recovered attachment caption")}><strong>{t("Unsent attachment caption")}</strong><p className="accent-help">{t("The original file is not retained. Choose it again or explicitly keep the caption as an unsent text message.")}</p><button type="button" className="secondary-button" disabled={busy} onClick={()=>{setNeedsAttachment(false);rememberDraft(draft,mentionBindings,false);setNotice('Caption is now an unsent text message. Review it before sending.')}}>{t("Keep as text message")}</button></section>}
    {checkingSavedDraft&&!fileRecovery&&<div className="accent-help group-draft-status" role="status">{t("Checking group access before restoring your saved draft…")}</div>}
    {draftStatus&&!fileRecovery&&<div className="accent-help group-draft-status" role="status">{draftStatus}{recovery?.replyToId&&!replyTo&&<span> The original reply reference is preserved.</span>}{recovery&&<button className="text-button" type="button" disabled={busy} onClick={()=>{if(!clearGroupDraft(uid,group.id)){setNotice('Could not discard recovery. Try again.');return}textSendSession.current=null;setRecovery(null);setReplyTo(null);setDraft('');setMentionBindings([]);setMentionCaret(null);setDraftStatus('Recovery discarded. A message already sent is not deleted.');setNotice('')}}>{t("Discard recovery")}</button>}</div>}
    {group.adminOnly&&!isAdmin&&!recovery?<div className="conversation-blocked-state">{t("Only admins can send messages in this group.")}</div>:voiceOpen?<VoiceRecorder autoStart onReady={recording=>{setVoiceOpen(false);void send(undefined,recording)}} onCancel={()=>setVoiceOpen(false)}/>:<form className="conversation-entry-composer live-conversation-composer" onSubmit={e=>void send(e)}><input ref={attachmentInput} type="file" hidden multiple accept={ATTACHMENT_EXTENSIONS.map(ext=>'.'+ext).join(',')} lang={language} aria-label={t("Choose group attachment")} onChange={e=>{const selected=Array.from(e.target.files||[]);e.currentTarget.value='';if(!selected.length||checkingSavedDraft||recovery||fileRecovery||sendInFlight.current||photoPreparation.isPreparing())return;try{const queued=prepareAttachmentSelection(selected);if(attachmentQueue.length+queued.length>MAX_QUEUED_ATTACHMENTS)throw Error('Choose up to 5 files at a time. Remove a file first.');setAttachmentQueue(old=>[...old,...queued]);setNeedsAttachment(false);rememberDraft(draft,mentionBindings,true);draftAttachment.current=true;setNotice('')}catch(error){setNotice(error instanceof Error?error.message:'Could not select files.')}}}/><button type="button" className="chat-attach-button" lang={language} aria-label={t("Attach group file")} disabled={checkingSavedDraft||!!recovery||!!fileRecovery||busy||attachmentQueue.length>=MAX_QUEUED_ATTACHMENTS||!!photoPreparation.busyId} onClick={()=>attachmentInput.current?.click()}><Paperclip size={21}/></button><textarea ref={composerRef} lang={language} aria-label={t("Group message")} value={draft} disabled={checkingSavedDraft||!!recovery||!!fileRecovery||busy||!!attachmentQueue[0]?.attachment} onChange={e=>{const value=e.target.value;rememberDraft(value);signalTyping(value);setMentionCaret(e.target.selectionStart)}} onSelect={e=>setMentionCaret(e.currentTarget.selectionStart)} onKeyDown={e=>{if(e.key==='Escape')setMentionCaret(null);if(e.key==='Tab'&&!e.shiftKey&&directoryComplete&&suggestions.length===1&&!attachmentQueue[0]?.attachment){e.preventDefault();selectMention(suggestions[0])}}} maxLength={4000} rows={1} placeholder={t("Write a message…")}/>{!draft.trim()&&!attachmentQueue.length?<button type="button" lang={language} aria-label={t("Record group voice message")} disabled={checkingSavedDraft||!!fileRecovery||busy} onClick={()=>setVoiceOpen(true)}><Mic size={21}/></button>:<button type="submit" lang={language} aria-label={t(recovery?'Check or retry group message':'Send group message')} disabled={checkingSavedDraft||!!fileRecovery||needsAttachment||busy||!!recovery&&(!groupListConfirmed||!authorized||!history.confirmed)||!!photoPreparation.busyId||(!isValidChatMessage(draft)&&!attachmentQueue.length)}><ArrowUpRight size={20}/></button>}</form>}
  </>}
 </section>
}
