import {InterfaceLanguageContext} from '../lib/interfaceLanguage'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getDoc, onSnapshot, runTransaction } from 'firebase/firestore'
import ConversationList from './ConversationList'
import {saveDirectCaption} from '../lib/directDraftRecovery'
import {saveGroupDraft} from '../lib/groupDraftRecovery'
import {storeSavedNoteRecovery} from '../lib/savedNoteRecovery'
import {checkUnreadCount} from '../lib/unreadCount'
vi.mock('../lib/unreadCount',()=>({UNREAD_SCAN_LIMIT:100,checkUnreadCount:vi.fn()}))
import {markInboxPresented,loadInbox} from '../lib/inboxPreferences'

vi.mock('../lib/firebase', () => ({ firestoreDb: {} }))

vi.mock('firebase/firestore', () => ({
  collection: vi.fn((...parts: string[]) => ({ path: parts.slice(1).join('/') })),
  doc: vi.fn((...parts: string[]) => ({ path: parts.slice(1).join('/') })),
  getDoc: vi.fn(),
  onSnapshot: vi.fn(),
  query: vi.fn((reference: unknown) => reference),
  where: vi.fn(() => ({})),
  limit: vi.fn(() => ({})),
  runTransaction:vi.fn(),serverTimestamp:()=> 'server-time'
}))

describe('ConversationList saved contacts', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
  })

  afterEach(() => {
    cleanup()
  })

  it('reviews only current confirmed drafts, never opens automatically, and removes access when membership changes',async()=>{
    sessionStorage.clear()
    const metadata={fromCache:false,hasPendingWrites:false}
    let threadUpdate:(s:unknown)=>void=()=>undefined
    const row={id:'alice__bob',data:()=>({participants:['alice','bob'],lastMessageSenderId:'bob',lastMessageText:'Existing message',lastMessageAt:10})}
    vi.mocked(getDoc).mockResolvedValue({exists:()=>true,data:()=>({displayName:'Bob',username:'bob'})} as never)
    vi.mocked(onSnapshot).mockImplementation(((ref:{path:string},_opts:unknown,next:(s:unknown)=>void)=>{
      if(ref.path==='conversations'){threadUpdate=next;next({metadata,docs:[row]})}
      else next({metadata,docs:[]})
      return vi.fn()
    }) as never)
    saveDirectCaption('alice','bob','private unsent caption')
    saveGroupDraft('alice','g',{kind:'draft',text:'private group draft',at:Date.now()})
    saveGroupDraft('alice','former',{kind:'draft',text:'former group draft',at:Date.now()})
    storeSavedNoteRecovery('alice',{kind:'draft',text:'private note',at:Date.now()})
    const open=vi.fn(),openGroup=vi.fn(),openSaved=vi.fn()
    const props={userId:'alice',search:'',filter:'Drafts' as const,verifiedDrafts:true,groupsReady:true,memberGroups:[{id:'g',name:'Study group',stamp:0,messageId:''}],onOpen:open,onOpenGroup:openGroup,onOpenSaved:openSaved,onStartConversation:vi.fn(),onFindPeople:vi.fn()}
    const view=render(<ConversationList {...props}/>)
    const panel=await screen.findByRole('region',{name:'Drafts and interrupted sends'})
    await screen.findByRole('button',{name:'Open unfinished chat Bob'})
    expect(panel).toHaveTextContent('Reselect attachment')
    expect(panel).not.toHaveTextContent('private unsent caption')
    expect(panel).not.toHaveTextContent('private group draft')
    expect(panel).not.toHaveTextContent('private note')
    expect(panel).not.toHaveTextContent('former')
    expect(open).not.toHaveBeenCalled();expect(openSaved).not.toHaveBeenCalled();expect(openGroup).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button',{name:'Open unfinished chat Bob'}))
    expect(open).toHaveBeenCalledWith(expect.objectContaining({uid:'bob'}))
    fireEvent.click(screen.getByRole('button',{name:'Open unfinished chat Study group'}))
    expect(openGroup).toHaveBeenCalledWith('g')
    fireEvent.click(screen.getByRole('button',{name:'Open unfinished chat Saved messages · Just for you'}))
    expect(openSaved).toHaveBeenCalledTimes(1)
    view.rerender(<ConversationList {...props} groupsReady={false}/>)
    expect(screen.queryByRole('button',{name:'Open unfinished chat Study group'})).not.toBeInTheDocument()
    act(()=>threadUpdate({metadata:{fromCache:true,hasPendingWrites:false},docs:[row]}))
    expect(screen.queryByRole('button',{name:'Open unfinished chat Bob'})).not.toBeInTheDocument()
    expect(runTransaction).not.toHaveBeenCalled()
    view.rerender(<ConversationList {...props} draftsVisible={false}/>)
    expect(screen.queryByRole('region',{name:'Drafts and interrupted sends'})).not.toBeInTheDocument()
    sessionStorage.clear()
    view.rerender(<ConversationList {...props}/>)
    expect(screen.getByText('No matching local drafts found.')).toBeInTheDocument()
  })

  it('localizes inbox controls but never translates actual names or message previews',async()=>{
    const metadata={fromCache:false,hasPendingWrites:false}
    vi.mocked(getDoc).mockResolvedValue({exists:()=>true,data:()=>({displayName:'Favorites',username:'bob'})} as never)
    vi.mocked(onSnapshot).mockImplementation(((ref:{path:string},_opts:unknown,next:(s:unknown)=>void)=>{
      next({metadata,docs:ref.path==='conversations'?[{id:'alice__bob',data:()=>({participants:['alice','bob'],lastMessageSenderId:'bob',lastMessageText:'Start chatting',lastMessageAt:10})}]:[]});return vi.fn()
    }) as never)
    const open=vi.fn()
    render(<InterfaceLanguageContext.Provider value="fr"><ConversationList userId="alice" search="" onOpen={open} onStartConversation={vi.fn()} onFindPeople={vi.fn()}/></InterfaceLanguageContext.Provider>)
    const row=await screen.findByRole('button',{name:'Ouvrir la discussion avec Favorites'})
    expect(row).toHaveTextContent('Favorites')
    expect(row).toHaveTextContent('Start chatting')
    expect(row.querySelector('[aria-label="Non lues"]')).not.toBeNull()
    fireEvent.click(screen.getByRole('button',{name:'Options de discussion pour Favorites'}))
    expect(screen.getByRole('menuitem',{name:'Marquer comme lue'})).toBeInTheDocument()
    fireEvent.click(screen.getByRole('menuitem',{name:'Fermer'}))
    fireEvent.click(row)
    expect(open).toHaveBeenCalledWith(expect.objectContaining({uid:'bob',displayName:'Favorites'}))
    expect(runTransaction).not.toHaveBeenCalled()
  })
  it('checks unread details from the menu without opening or marking a chat, and closes on Android Back',async()=>{
    const metadata={fromCache:false,hasPendingWrites:false}
    vi.mocked(getDoc).mockResolvedValue({exists:()=>true,data:()=>({displayName:'Bob',username:'bob'})} as never)
    vi.mocked(onSnapshot).mockImplementation(((ref:{path:string},_opts:unknown,next:(s:unknown)=>void)=>{
      next({metadata,docs:ref.path==='conversations'?[{id:'alice__bob',data:()=>({participants:['alice','bob'],lastMessageSenderId:'alice',lastMessageAt:10})}]:[]});return vi.fn()
    }) as never)
    vi.mocked(checkUnreadCount).mockResolvedValue({count:2,limited:false,manualUnread:false})
    const open=vi.fn()
    render(<ConversationList userId="alice" search="" onOpen={open} onStartConversation={vi.fn()} onFindPeople={vi.fn()}/>)
    fireEvent.click(await screen.findByRole('button',{name:'Chat options for Bob'}))
    fireEvent.click(screen.getByRole('menuitem',{name:'Unread details'}))
    expect(checkUnreadCount).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button',{name:'Check count'}))
    expect(await screen.findByText('2 unread messages')).toBeInTheDocument()
    expect(open).not.toHaveBeenCalled()
    expect(runTransaction).not.toHaveBeenCalled()
    const back=new Event('chater:android-back',{cancelable:true})
    act(()=>window.dispatchEvent(back))
    expect(back.defaultPrevented).toBe(true)
    expect(screen.queryByRole('region',{name:'Unread message details'})).not.toBeInTheDocument()
  })
  it('hides a synced individual message preview and unread badge without modifying a newer latest row',async()=>{
    const metadata={fromCache:false,hasPendingWrites:false}
    let hidden:(s:unknown)=>void=()=>undefined,threads:(s:unknown)=>void=()=>undefined
    const row=(id:string,text:string)=>({id:'alice__bob',data:()=>({participants:['alice','bob'],lastMessageId:id,lastMessageSenderId:'bob',lastMessageText:text,lastMessageAt:10})})
    vi.mocked(getDoc).mockResolvedValue({exists:()=>true,data:()=>({displayName:'Bob',username:'bob'})} as never)
    vi.mocked(onSnapshot).mockImplementation(((ref:{path:string},_opts:unknown,next:(s:unknown)=>void)=>{
      if(ref.path.endsWith('hiddenMessageStates')){hidden=next;next({metadata,docs:[]})}
      else if(ref.path==='conversations'){threads=next;next({metadata,docs:[row('old','Old message')]})}
      else next({metadata,docs:[]})
      return vi.fn()
    }) as never)
    render(<ConversationList userId="alice" search="" onOpen={vi.fn()} onStartConversation={vi.fn()} onFindPeople={vi.fn()}/>)
    const button=await screen.findByRole('button',{name:'Open conversation with Bob'})
    expect(button).toHaveTextContent('Old message')
    act(()=>hidden({metadata,docs:[{id:'direct_alice__bob',data:()=>({scope:'direct',threadId:'alice__bob',ids:['old']})}]}))
    expect(button).not.toHaveTextContent('Old message')
    expect(button.querySelector('[aria-label="Unread"]')).toBeNull()
    act(()=>threads({metadata,docs:[row('new','New message')]}))
    expect(button).toHaveTextContent('New message')
    expect(button.querySelector('[aria-label="Unread"]')).not.toBeNull()
  })
  it('hides a confirmed remotely cleared preview immediately, ignores pending clear and shows newer messages',async()=>{
    const metadata={fromCache:false,hasPendingWrites:false}
    let prefs:(s:unknown)=>void=()=>undefined,threads:(s:unknown)=>void=()=>undefined
    const row=(text:string,stamp:number)=>({id:'alice__bob',data:()=>({participants:['alice','bob'],lastMessageSenderId:'bob',lastMessageText:text,lastMessageAt:stamp})})
    vi.mocked(getDoc).mockResolvedValue({exists:()=>true,data:()=>({displayName:'Bob',username:'bob'})} as never)
    vi.mocked(onSnapshot).mockImplementation(((ref:{path:string},_opts:unknown,next:(s:unknown)=>void)=>{
      if(ref.path.endsWith('inboxPreferences')){prefs=next;next({metadata,docs:[]})}
      else if(ref.path==='conversations'){threads=next;next({metadata,docs:[row('Old message',10)]})}
      else next({metadata,docs:[]})
      return vi.fn()
    }) as never)
    render(<ConversationList userId="alice" search="" onOpen={vi.fn()} onStartConversation={vi.fn()} onFindPeople={vi.fn()}/>)
    const button=await screen.findByRole('button',{name:'Open conversation with Bob'})
    expect(button).toHaveTextContent('Old message')
    const doc={id:'bob',data:()=>({clearedThrough:{toMillis:()=>20},forceUnread:true,readAt:0})}
    act(()=>prefs({metadata:{...metadata,hasPendingWrites:true},docs:[doc]}))
    expect(button).toHaveTextContent('Old message')
    act(()=>prefs({metadata,docs:[doc]}))
    expect(button).not.toHaveTextContent('Old message')
    expect(button.querySelector('[aria-label="Unread"]')).toBeNull()
    act(()=>threads({metadata,docs:[row('New message',21)]}))
    expect(button).toHaveTextContent('New message')
    expect(button.querySelector('[aria-label="Unread"]')).not.toBeNull()
  })
  it('opens the per-chat list panel from a row menu, retaining group and other peer memberships',async()=>{
    const metadata={fromCache:false,hasPendingWrites:false}
    const list={key:'k1',revision:1,name:'School',peerUids:['other'],groupIds:['g1']}
    vi.mocked(getDoc).mockResolvedValue({exists:()=>true,data:()=>({displayName:'Bob',username:'bob'})} as never)
    vi.mocked(onSnapshot).mockImplementation(((ref:{path:string},_opts:unknown,next:(s:unknown)=>void)=>{
      next({metadata,docs:ref.path.endsWith('chatLists')?[{id:'0',data:()=>list}]:ref.path==='conversations'?[{id:'thread',data:()=>({participants:['alice','bob'],lastMessageSenderId:'bob',lastMessageText:'Hello',lastMessageAt:1})}]:[]})
      return vi.fn()
    }) as never)
    const set=vi.fn()
    vi.mocked(runTransaction).mockImplementationOnce(async(_db,callback)=>callback({get:async()=>({exists:()=>true,data:()=>list}),set} as never))
    render(<ConversationList userId="alice" search="" onCustomListChange={vi.fn()} onOpen={vi.fn()} onStartConversation={vi.fn()} onFindPeople={vi.fn()}/>)
    fireEvent.click(await screen.findByRole('button',{name:'Chat options for Bob'}))
    fireEvent.click(screen.getByRole('menuitem',{name:'Add to lists'}))
    expect(screen.getByRole('region',{name:'Assign chat to lists'})).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'Add to School'}))
    await waitFor(()=>expect(set).toHaveBeenCalledWith({path:'users/alice/chatLists/0'},{...list,revision:2,peerUids:['other','bob'],updatedAt:'server-time'}))
    const back=new Event('chater:android-back',{cancelable:true})
    act(()=>window.dispatchEvent(back))
    expect(back.defaultPrevented).toBe(true)
    expect(screen.queryByRole('region',{name:'Assign chat to lists'})).not.toBeInTheDocument()
  })
  it('reviews earlier unread direct and group messages despite outgoing latest summaries; excludes archived/cached rows and resets on changes',async()=>{
    const metadata={fromCache:false,hasPendingWrites:false}
    let threads:(s:unknown)=>void=()=>undefined
    const row=(id:string,stamp:number)=>({id:'alice__'+id,data:()=>({participants:['alice',id],lastMessageId:'m'+stamp,lastMessageSenderId:'alice',lastMessageText:'My latest reply',lastMessageAt:stamp})})
    vi.mocked(getDoc).mockImplementation(async ref=>({exists:()=>true,data:()=>({displayName:(ref as unknown as {path:string}).path.split('/').at(-1),username:'member'})}) as never)
    vi.mocked(onSnapshot).mockImplementation(((ref:{path:string},_opts:unknown,next:(s:unknown)=>void)=>{
      if(ref.path==='conversations'){threads=next;next({metadata:{...metadata,fromCache:true},docs:[row('bob',20),row('archived',30)]})}
      else if(ref.path.endsWith('inboxPreferences'))next({metadata,docs:[{id:'archived',data:()=>({archived:true,readAt:0,forceUnread:false})}]})
      else next({metadata,docs:[]})
      return vi.fn()
    }) as never)
    vi.mocked(checkUnreadCount).mockResolvedValue({count:2,limited:false,manualUnread:false})
    const props={userId:'alice',search:'',filter:'Unread' as const,onOpen:vi.fn(),onOpenGroup:vi.fn(),onStartConversation:vi.fn(),onFindPeople:vi.fn(),groupsReady:true,memberGroups:[{id:'g1',name:'Class group',messageId:'gmsg',stamp:10,senderId:'alice'}],groupReads:{ready:true,rows:{},pendingIds:[],change:vi.fn(async()=>true)}}
    const view=render(<ConversationList {...props}/>)
    expect(screen.getByRole('button',{name:'Review unread counts'})).toBeDisabled()
    act(()=>threads({metadata,docs:[row('bob',20),row('archived',30)]}))
    await waitFor(()=>expect(screen.getByRole('button',{name:'Review unread counts'})).toBeEnabled())
    expect(screen.queryByRole('button',{name:'Open conversation with bob'})).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'Review unread counts'}))
    const panel=screen.getByRole('region',{name:'Unread review'})
    expect(panel).toHaveTextContent('bob')
    expect(panel).toHaveTextContent('Class group')
    expect(panel.querySelector('li')?.textContent).not.toContain('archived')
    expect(checkUnreadCount).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button',{name:'Check this page'}))
    await waitFor(()=>expect(screen.getAllByText('2 unread messages')).toHaveLength(2))
    expect(vi.mocked(checkUnreadCount).mock.calls.map(call=>[call[2].scope,call[2].id])).toEqual([['direct','bob'],['group','g1']])
    expect(props.onOpen).not.toHaveBeenCalled();expect(props.onOpenGroup).not.toHaveBeenCalled()
    act(()=>threads({metadata,docs:[row('bob',21),row('archived',30)]}))
    expect(screen.queryByText('2 unread messages')).not.toBeInTheDocument()
    expect(checkUnreadCount).toHaveBeenCalledTimes(2)
    fireEvent.click(screen.getByRole('button',{name:'Check this page'}))
    await waitFor(()=>expect(screen.getAllByText('2 unread messages')).toHaveLength(2))
    view.rerender(<ConversationList {...props} groupsReady={false}/>)
    expect(screen.queryByRole('region',{name:'Unread review'})).not.toBeInTheDocument()
    expect(screen.queryByText('2 unread messages')).not.toBeInTheDocument()
  })
  it('shows only explicitly checked positive or manual unread rows, displays lower bounds and invalidates without additional reads',async()=>{
    const metadata={fromCache:false,hasPendingWrites:false}
    let threads:(s:unknown)=>void=()=>undefined
    const row=(id:string,stamp:number)=>({id:'alice__'+id,data:()=>({participants:['alice',id],lastMessageId:'m'+stamp,lastMessageSenderId:'alice',lastMessageText:'My reply',lastMessageAt:stamp})})
    vi.mocked(getDoc).mockImplementation(async ref=>({exists:()=>true,data:()=>({displayName:(ref as unknown as {path:string}).path.split('/').at(-1),username:'member'})}) as never)
    vi.mocked(onSnapshot).mockImplementation(((ref:{path:string},_opts:unknown,next:(s:unknown)=>void)=>{
      if(ref.path==='conversations'){threads=next;next({metadata,docs:[row('bob',20),row('zero',15)]})}
      else next({metadata,docs:[]})
      return vi.fn()
    }) as never)
    vi.mocked(checkUnreadCount).mockImplementation(async(_db,_uid,target)=>target.id==='bob'?{count:3,limited:true,manualUnread:false}:target.id==='g1'?{count:2,limited:false,manualUnread:false}:{count:0,limited:true,manualUnread:false})
    const props={userId:'alice',search:'',filter:'Unread' as const,onOpen:vi.fn(),onOpenGroup:vi.fn(),onStartConversation:vi.fn(),onFindPeople:vi.fn(),groupsReady:true,memberGroups:[{id:'g1',name:'Class group',messageId:'gmsg',stamp:10,senderId:'alice'}],groupReads:{ready:true,rows:{},pendingIds:[],change:vi.fn(async()=>true)}}
    const view=render(<ConversationList {...props}/>)
    await waitFor(()=>expect(screen.getByRole('button',{name:'Review unread counts'})).toBeEnabled())
    const check=async()=>{
      fireEvent.click(screen.getByRole('button',{name:'Review unread counts'}))
      fireEvent.click(screen.getByRole('button',{name:'Check this page'}))
      fireEvent.click(await screen.findByRole('button',{name:'Show checked counts in inbox'}))
    }
    expect(checkUnreadCount).not.toHaveBeenCalled()
    await check()
    expect(screen.getByLabelText('Checked unread count: At least 3')).toHaveTextContent('3+')
    expect(screen.getByLabelText('Checked unread count: 2')).toHaveTextContent('2')
    expect(screen.queryByRole('button',{name:'Open conversation with zero'})).not.toBeInTheDocument()
    expect(screen.getByText('Checked counts only · expire after one minute')).toBeInTheDocument()
    expect(checkUnreadCount).toHaveBeenCalledTimes(3)
    act(()=>threads({metadata,docs:[row('bob',21),row('zero',15)]}))
    expect(screen.queryByLabelText('Checked unread count: At least 3')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Checked unread count: 2')).not.toBeInTheDocument()
    await check()
    act(()=>window.dispatchEvent(new Event('offline')))
    expect(screen.queryByText('Checked counts only · expire after one minute')).not.toBeInTheDocument()
    await check()
    view.rerender(<ConversationList {...props} filter="All"/>)
    expect(screen.queryByLabelText('Checked unread count: 2')).not.toBeInTheDocument()
    view.rerender(<ConversationList {...props}/>)
    expect(screen.queryByLabelText('Checked unread count: At least 3')).not.toBeInTheDocument()
    expect(checkUnreadCount).toHaveBeenCalledTimes(9)
    // A page that took too long cannot be promoted to a fresh badge.
    const now=Date.now(),clock=vi.spyOn(Date,'now').mockReturnValue(now)
    try{
      fireEvent.click(screen.getByRole('button',{name:'Review unread counts'}))
      fireEvent.click(screen.getByRole('button',{name:'Check this page'}))
      const show=await screen.findByRole('button',{name:'Show checked counts in inbox'})
      clock.mockReturnValue(now+60000)
      fireEvent.click(show)
      expect(screen.getByText('Check expired. Refresh this page.')).toBeInTheDocument()
      expect(screen.queryByLabelText('Checked unread count: 2')).not.toBeInTheDocument()
      fireEvent.click(screen.getByRole('button',{name:'Refresh this page'}))
      fireEvent.click(await screen.findByRole('button',{name:'Show checked counts in inbox'}))
      expect(screen.getByLabelText('Checked unread count: 2')).toBeInTheDocument()
      clock.mockReturnValue(now+120000)
      view.rerender(<ConversationList {...props} search="Class"/>)
      expect(screen.queryByLabelText('Checked unread count: 2')).not.toBeInTheDocument()
    }finally{clock.mockRestore()}
    expect(checkUnreadCount).toHaveBeenCalledTimes(15)
    expect(props.onOpen).not.toHaveBeenCalled();expect(props.onOpenGroup).not.toHaveBeenCalled()
    expect(runTransaction).not.toHaveBeenCalled()
  })
  it('includes only confirmed unread groups in Chats Unread without reading each group',async()=>{
    vi.mocked(onSnapshot).mockImplementation(((_ref:unknown,_opts:unknown,next:(s:unknown)=>void)=>{next({metadata:{fromCache:false,hasPendingWrites:false},docs:[]});return vi.fn()}) as never)
    const props={userId:'alice',search:'',filter:'Unread' as const,onOpen:vi.fn(),onOpenGroup:vi.fn(),onStartConversation:vi.fn(),onFindPeople:vi.fn(),groupsReady:true,memberGroups:[{id:'g1',name:'New group activity',messageId:'m',stamp:1000,senderId:'bob'},{id:'g2',name:'My own group message',messageId:'m2',stamp:1000,senderId:'alice'}],groupReads:{ready:true,rows:{},pendingIds:[],change:vi.fn(async()=>true)}}
    const view=render(<ConversationList {...props}/>)
    const row=await screen.findByRole('button',{name:'Open group New group activity'})
    expect(row.querySelector('[aria-label="Unread"]')).not.toBeNull()
    expect(screen.queryByRole('button',{name:'Open group My own group message'})).not.toBeInTheDocument()
    fireEvent.click(row);expect(props.onOpenGroup).toHaveBeenCalledWith('g1')
    expect(getDoc).not.toHaveBeenCalled()
    view.rerender(<ConversationList {...props} groupReads={{...props.groupReads,rows:{g1:{readAt:1000,forceUnread:false}}}}/>)
    expect(screen.queryByRole('button',{name:'Open group New group activity'})).not.toBeInTheDocument()
  })
  it('shows selected verified groups without extra reads, hides removed or cached membership and opens by group ID',async()=>{
    const metadata={fromCache:false,hasPendingWrites:false}
    vi.mocked(onSnapshot).mockImplementation(((ref:{path:string},_opts:unknown,next:(s:unknown)=>void)=>{
      next({metadata,docs:ref.path.endsWith('chatLists')?[{id:'0',data:()=>({key:'key1',revision:1,name:'School',peerUids:[],groupIds:['g1','gone']})}]:[]})
      return vi.fn()
    }) as never)
    const props={userId:'alice',search:'',customListId:'key1',onCustomListChange:vi.fn(),onOpen:vi.fn(),onOpenGroup:vi.fn(),onStartConversation:vi.fn(),onFindPeople:vi.fn(),groupsReady:true,memberGroups:[{id:'g1',name:'Class',messageId:'m',stamp:1},{id:'other',name:'Other',messageId:'',stamp:0}]}
    const view=render(<ConversationList {...props}/>)
    const row=await screen.findByRole('button',{name:'Open group Class'})
    expect(screen.queryByRole('button',{name:'Open group Other'})).not.toBeInTheDocument()
    fireEvent.click(row);expect(props.onOpenGroup).toHaveBeenCalledWith('g1')
    expect(getDoc).not.toHaveBeenCalled()
    view.rerender(<ConversationList {...props} groupsReady={false}/>)
    expect(screen.queryByRole('button',{name:'Open group Class'})).not.toBeInTheDocument()
    expect(screen.getByText('Connect to verify groups in this list.')).toBeInTheDocument()
    view.rerender(<ConversationList {...props} memberGroups={[]}/>)
    expect(screen.queryByRole('button',{name:'Open group Class'})).not.toBeInTheDocument()
    expect(screen.getByText('No chats match this selection.')).toBeInTheDocument()
  })
  it('filters only existing direct chats on confirmed custom list, keeping archived and search policy',async()=>{
    const uid='alice',rows=['bob','cara','dan']
    vi.mocked(getDoc).mockImplementation(async(ref:unknown)=>{
      const id=(ref as {path:string}).path.split('/').pop()!
      return {exists:()=>true,data:()=>({displayName:id.toUpperCase(),username:id})} as never
    })
    let updateLists:(s:unknown)=>void=()=>undefined
    const metadata={fromCache:false,hasPendingWrites:false}
    vi.mocked(onSnapshot).mockImplementation(((ref:{path:string},_opts:unknown,next:(s:unknown)=>void)=>{
      if(ref.path.endsWith('chatLists')){updateLists=next;next({metadata,docs:[{id:'0',data:()=>({key:'key1',revision:1,name:'School',peerUids:['bob','cara','unknown']})}]})}
      else if(ref.path.endsWith('inboxPreferences'))next({metadata,docs:[{id:'cara',data:()=>({archived:true})}]})
      else if(ref.path==='conversations')next({metadata,docs:rows.map(peer=>({id:peer,data:()=>({participants:[uid,peer],lastMessageSenderId:peer,lastMessageText:'hello',lastMessageAt:1})}))})
      else next({metadata,docs:[]})
      return vi.fn()
    }) as never)
    const onCustomListChange=vi.fn()
    const props={userId:uid,search:'',customListId:'key1',onCustomListChange,onOpen:vi.fn(),onStartConversation:vi.fn(),onFindPeople:vi.fn()}
    const view=render(<ConversationList {...props}/>)
    await screen.findByRole('button',{name:'Open conversation with BOB'})
    expect(screen.queryByRole('button',{name:'Open conversation with CARA'})).not.toBeInTheDocument()
    expect(screen.queryByRole('button',{name:'Open conversation with DAN'})).not.toBeInTheDocument()
    expect(getDoc).toHaveBeenCalledTimes(3)
    view.rerender(<ConversationList {...props} search="dan"/>)
    expect(screen.queryByRole('button',{name:'Open conversation with BOB'})).not.toBeInTheDocument()
    view.rerender(<ConversationList {...props}/>)
    act(()=>updateLists({metadata:{fromCache:true,hasPendingWrites:false},docs:[]}))
    expect(screen.queryByRole('button',{name:'Open conversation with BOB'})).not.toBeInTheDocument()
    expect(onCustomListChange).not.toHaveBeenCalled()
    act(()=>updateLists({metadata,docs:[]}))
    expect(onCustomListChange).toHaveBeenCalledWith(null)
  })
  it('shows saved contacts in Chats and opens a direct conversation when tapped', async () => {
    const contactProfile = {
      uid: 'ada-user',
      username: 'ada_lovelace',
      displayName: 'Ada Lovelace',
      photoURL: 'https://media.example/ada.jpg'
    }
    vi.mocked(getDoc).mockResolvedValue({
      exists: () => true,
      data: () => contactProfile
    } as never)
    vi.mocked(onSnapshot).mockImplementation(((reference: { path: string }, _options:unknown, next: (snapshot: { docs: Array<{ id: string; data: () => Record<string, unknown> }> }) => void) => {
      void _options
      if (reference.path.endsWith('inboxPreferences')) {next({docs:[]})}
      else if (reference.path === 'conversations') {
        next({ docs: [] })
      } else {
        next({ docs: [{ id: 'ada-user', data: () => ({ uid: 'ada-user' }) }] })
      }
      return vi.fn()
    }) as never)

    const onOpen = vi.fn()
    render(
      <ConversationList
        userId="signed-in-user"
        search=""
        onOpen={onOpen}
        onStartConversation={vi.fn()}
        onFindPeople={vi.fn()}
      />
    )

    const contactRow = await screen.findByRole('button', { name: 'Open conversation with Ada Lovelace' })
    expect(contactRow).toBeInTheDocument()
    expect(contactRow).toHaveTextContent('Start chatting')
    expect(contactRow.querySelector('img')).toHaveAttribute('src', contactProfile.photoURL)

    fireEvent.click(contactRow)
    await waitFor(() => expect(onOpen).toHaveBeenCalledWith({
      uid: 'ada-user',
      username: 'ada_lovelace',
      displayName: 'Ada Lovelace',
      photoURL: 'https://media.example/ada.jpg'
    }))
  })

  it('shows unread conversations and correctly filters favorites and archived chats', async () => {
    vi.mocked(getDoc).mockResolvedValue({exists:()=>true,data:()=>({displayName:'Ada Lovelace',username:'ada',photoURL:''})} as never)
    vi.mocked(onSnapshot).mockImplementation(((reference:{path:string},_options:unknown,next:(s:unknown)=>void)=>{
      void _options
      next({docs:reference.path==='conversations'?[{id:'thread',data:()=>({participants:['signed-in-user','ada-user'],lastMessageText:'Incoming',lastMessageSenderId:'ada-user',lastMessageAt:Date.now()})}]:[]})
      return vi.fn()
    }) as never)
    let remote:Record<string,unknown>={}
    let listener:(s:unknown)=>void=()=>undefined
    vi.mocked(onSnapshot).mockImplementation(((reference:{path:string},_options:unknown,next:(s:unknown)=>void)=>{
      if(reference.path.endsWith('inboxPreferences')){listener=next;next({docs:[],metadata:{fromCache:false,hasPendingWrites:false}})}
      else next({docs:reference.path==='conversations'?[{id:'thread',data:()=>({participants:['signed-in-user','ada-user'],lastMessageText:'Incoming',lastMessageSenderId:'ada-user',lastMessageAt:Date.now()})}]:[]})
      return vi.fn()
    }) as never)
    vi.mocked(runTransaction).mockImplementation(async(_db,callback)=>{
      const result=await callback({get:async()=>({exists:()=>true}),set:(_ref:unknown,patch:Record<string,unknown>)=>{remote={...remote,...patch}}} as never)
      listener({docs:[{id:'ada-user',data:()=>remote}],metadata:{fromCache:false,hasPendingWrites:false}})
      return result
    })
    const props={userId:'signed-in-user',search:'',onOpen:vi.fn(),onStartConversation:vi.fn(),onFindPeople:vi.fn()}
    const view=render(<ConversationList {...props} filter="Unread"/>)
    await screen.findByRole('button',{name:'Open conversation with Ada Lovelace'})
    expect(screen.getByLabelText('Unread')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'Chat options for Ada Lovelace'}))
    fireEvent.click(screen.getByRole('menuitem',{name:'Add to favorites'}))
    view.rerender(<ConversationList {...props} filter="Favorites"/>)
    await screen.findByRole('button',{name:'Open conversation with Ada Lovelace'})
    fireEvent.click(screen.getByRole('button',{name:'Chat options for Ada Lovelace'}))
    await waitFor(()=>expect(screen.getByRole('menuitem',{name:'Archive chat'})).toBeEnabled())
    fireEvent.click(screen.getByRole('menuitem',{name:'Archive chat'}))
    await waitFor(()=>expect(screen.queryByRole('button',{name:'Open conversation with Ada Lovelace'})).not.toBeInTheDocument())
    view.rerender(<ConversationList {...props} filter="Archived"/>)
    expect(screen.getByRole('button',{name:'Open conversation with Ada Lovelace'})).toBeInTheDocument()
    expect(remote).toEqual({favorite:true,archived:true,updatedAt:'server-time'})
  })

  it('does not clear on opening or a failed thread load; only actual presentation or intentional marking clears',async()=>{
    const user='signed-in-user',peer='peer',now=Date.now()
    vi.mocked(getDoc).mockResolvedValue({exists:()=>true,data:()=>({displayName:'Peer',username:'peer',photoURL:''})} as never)
    vi.mocked(onSnapshot).mockImplementation(((ref:{path:string},_opts:unknown,next:(s:unknown)=>void)=>{
      next({docs:ref.path==='conversations'?[{id:'thread',data:()=>({participants:[user,peer],lastMessageAt:now,lastMessageSenderId:peer,lastMessageText:'Unread fixture'})}]:[],metadata:{fromCache:false,hasPendingWrites:false}})
      return vi.fn()
    }) as never)
    const set=vi.fn()
    let remote:Record<string,unknown>={}
    vi.mocked(runTransaction).mockImplementation(async(_db,callback)=>callback({get:async()=>({exists:()=>Object.keys(remote).length>0,data:()=>remote}),set:(_ref:unknown,value:Record<string,unknown>,opts:unknown)=>{set(_ref,value,opts);remote={...remote,...value}}} as never))
    const open=vi.fn()
    const props={userId:user,search:'',onOpen:open,onStartConversation:vi.fn(),onFindPeople:vi.fn()}
    const view=render(<ConversationList {...props} filter="Unread"/>)
    const row=await screen.findByRole('button',{name:'Open conversation with Peer'})
    fireEvent.click(row)
    expect(open).toHaveBeenCalledTimes(1)
    // Opening alone (including a load failure/no presentation) does not write.
    expect(screen.getByLabelText('Unread')).toBeInTheDocument()
    expect(loadInbox(user)[peer]?.readAt).toBeUndefined()
    act(()=>markInboxPresented({uid:'other-account',peerUid:peer,at:now}))
    expect(screen.getByLabelText('Unread')).toBeInTheDocument()
    act(()=>markInboxPresented({uid:user,peerUid:peer,at:now-1}))
    expect(screen.getByLabelText('Unread')).toBeInTheDocument()
    act(()=>markInboxPresented({uid:user,peerUid:peer,at:now}))
    expect(screen.queryByLabelText('Unread')).not.toBeInTheDocument()
    view.rerender(<ConversationList {...props} filter="All"/>)
    fireEvent.click(screen.getByRole('button',{name:'Chat options for Peer'}))
    fireEvent.click(screen.getByRole('menuitem',{name:'Mark as unread'}))
    expect(screen.getByLabelText('Unread')).toBeInTheDocument()
    act(()=>markInboxPresented({uid:user,peerUid:peer,at:now-1}))
    expect(screen.getByLabelText('Unread')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'Open conversation with Peer'}))
    expect(screen.getByLabelText('Unread')).toBeInTheDocument()
    act(()=>markInboxPresented({uid:user,peerUid:peer,at:now}))
    expect(screen.queryByLabelText('Unread')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'Chat options for Peer'}))
    fireEvent.click(screen.getByRole('menuitem',{name:'Mark as unread'}))
    fireEvent.click(screen.getByRole('button',{name:'Chat options for Peer'}))
    fireEvent.click(screen.getByRole('menuitem',{name:'Mark as read'}))
    expect(screen.queryByLabelText('Unread')).not.toBeInTheDocument()
    expect(loadInbox(user)[peer]).toMatchObject({readAt:now,forceUnread:false})
    await waitFor(()=>expect(set).toHaveBeenLastCalledWith({path:'users/signed-in-user/inboxPreferences/peer'},{readAt:now,forceUnread:false,updatedAt:'server-time'},{merge:true}))
    expect(set.mock.calls.some(([,value])=>value.forceUnread===true)).toBe(true)
  })
  it('uses confirmed organization from another device without changing local read marker',async()=>{
    localStorage.setItem('chater:inbox:signed-in-user',JSON.stringify({'peer':{favorite:true,pinned:true,readAt:999,forceUnread:false}}))
    vi.mocked(getDoc).mockResolvedValue({exists:()=>true,data:()=>({displayName:'Peer',username:'peer'})} as never)
    vi.mocked(onSnapshot).mockImplementation(((reference:{path:string},_opts:unknown,next:(s:unknown)=>void)=>{
      if(reference.path.endsWith('inboxPreferences'))next({docs:[{id:'peer',data:()=>({favorite:false,archived:true})}],metadata:{fromCache:false,hasPendingWrites:false}})
      else if(reference.path==='conversations')next({docs:[{id:'thread',data:()=>({participants:['signed-in-user','peer'],lastMessageAt:100})}]})
      else next({docs:[]})
      return vi.fn()
    }) as never)
    render(<ConversationList userId="signed-in-user" search="" filter="Archived" onOpen={vi.fn()} onStartConversation={vi.fn()} onFindPeople={vi.fn()}/>)
    await screen.findByRole('button',{name:'Open conversation with Peer'})
    expect(JSON.parse(localStorage.getItem('chater:inbox:signed-in-user')||'{}').peer).toEqual({readAt:999,forceUnread:false,favorite:false,archived:true})
    expect(runTransaction).not.toHaveBeenCalled()
  })
  it('uses another device’s confirmed read/unread marker, ignoring cached, pending and older updates',async()=>{
    const uid='reader',peer='peer',now=Date.now(),metadata={fromCache:false,hasPendingWrites:false}
    let update:(s:unknown)=>void=()=>undefined
    vi.mocked(getDoc).mockResolvedValue({exists:()=>true,data:()=>({displayName:'Peer',username:'peer'})} as never)
    vi.mocked(onSnapshot).mockImplementation(((ref:{path:string},_opts:unknown,next:(s:unknown)=>void)=>{
      if(ref.path.endsWith('inboxPreferences')){update=next;next({metadata,docs:[]})}
      else next({metadata,docs:ref.path==='conversations'?[{id:'thread',data:()=>({participants:[uid,peer],lastMessageAt:now,lastMessageSenderId:peer,lastMessageText:'Unread fixture'})}]:[]})
      return vi.fn()
    }) as never)
    render(<ConversationList userId={uid} search="" filter="All" onOpen={vi.fn()} onStartConversation={vi.fn()} onFindPeople={vi.fn()}/>)
    await screen.findByRole('button',{name:'Open conversation with Peer'})
    const send=(readAt:number,forceUnread:boolean,meta=metadata)=>act(()=>update({metadata:meta,docs:[{id:peer,data:()=>({favorite:true,readAt,forceUnread})}]}))
    expect(screen.getByLabelText('Unread')).toBeInTheDocument()
    send(now,false,{...metadata,fromCache:true});expect(screen.getByLabelText('Unread')).toBeInTheDocument()
    send(now,false,{...metadata,hasPendingWrites:true});expect(screen.getByLabelText('Unread')).toBeInTheDocument()
    send(now,false);expect(screen.queryByLabelText('Unread')).not.toBeInTheDocument()
    send(now-100,true);expect(screen.queryByLabelText('Unread')).not.toBeInTheDocument()
    send(now,true);expect(screen.getByLabelText('Unread')).toBeInTheDocument()
    send(now,false);expect(screen.queryByLabelText('Unread')).not.toBeInTheDocument()
    expect(loadInbox(uid)[peer]).toMatchObject({favorite:true,readAt:now,forceUnread:false})
  })
  it('migrates legacy flags only if a remote document is still absent',async()=>{
    localStorage.setItem('chater:inbox:signed-in-user',JSON.stringify({peer:{favorite:true,readAt:42}}))
    vi.mocked(onSnapshot).mockImplementation(((_ref:unknown,_opts:unknown,next:(s:unknown)=>void)=>{next({docs:[],metadata:{fromCache:false,hasPendingWrites:false}});return vi.fn()}) as never)
    const set=vi.fn()
    vi.mocked(runTransaction).mockImplementation(async(_db,callback)=>callback({get:async()=>({exists:()=>false}),set} as never))
    render(<ConversationList userId="signed-in-user" search="" onOpen={vi.fn()} onStartConversation={vi.fn()} onFindPeople={vi.fn()}/>)
    await waitFor(()=>expect(set).toHaveBeenCalledWith({path:'users/signed-in-user/inboxPreferences/peer'},{favorite:true,updatedAt:'server-time'}))
  })
  it('drains over twenty legacy preferences without another snapshot or reopening Chats',async()=>{
    const choices=Object.fromEntries(Array.from({length:25},(_,i)=>['peer'+i,{favorite:true,pinned:true,readAt:100+i,forceUnread:i===0}]))
    localStorage.setItem('chater:inbox:signed-in-user',JSON.stringify(choices))
    vi.mocked(onSnapshot).mockImplementation(((ref:{path:string},_opts:unknown,next:(s:unknown)=>void)=>{
      next({docs:ref.path.endsWith('inboxPreferences')?[{id:'peer0',data:()=>({favorite:false,pinned:false})}]:[],metadata:{fromCache:false,hasPendingWrites:false}})
      return vi.fn()
    }) as never)
    const set=vi.fn()
    const batchSizes:number[]=[]
    vi.mocked(runTransaction).mockImplementation(async(_db,callback)=>{
      let reads=0
      const result=await callback({get:async()=>{reads++;return {exists:()=>false}},set} as never)
      batchSizes.push(reads)
      return result
    })
    render(<ConversationList userId="signed-in-user" search="" onOpen={vi.fn()} onStartConversation={vi.fn()} onFindPeople={vi.fn()}/>)
    await waitFor(()=>expect(set).toHaveBeenCalledTimes(24))
    expect(batchSizes).toEqual([20,4])
    expect(set).not.toHaveBeenCalledWith({path:'users/signed-in-user/inboxPreferences/peer0'},expect.anything())
    expect(JSON.parse(localStorage.getItem('chater:inbox:signed-in-user')||'{}').peer0).toEqual({favorite:false,pinned:false,readAt:100,forceUnread:true})
    expect(set).toHaveBeenCalledWith({path:'users/signed-in-user/inboxPreferences/peer24'},{favorite:true,pinned:true,updatedAt:'server-time'})
  })
  it('does not overwrite a preference created remotely during legacy migration',async()=>{
    localStorage.setItem('chater:inbox:signed-in-user',JSON.stringify({peer:{favorite:true,pinned:true}}))
    vi.mocked(onSnapshot).mockImplementation(((_ref:unknown,_opts:unknown,next:(s:unknown)=>void)=>{next({docs:[],metadata:{fromCache:false,hasPendingWrites:false}});return vi.fn()}) as never)
    const set=vi.fn()
    vi.mocked(runTransaction).mockImplementation(async(_db,callback)=>callback({get:async()=>({exists:()=>true}),set} as never))
    render(<ConversationList userId="signed-in-user" search="" onOpen={vi.fn()} onStartConversation={vi.fn()} onFindPeople={vi.fn()}/>)
    await waitFor(()=>expect(runTransaction).toHaveBeenCalledTimes(1))
    expect(set).not.toHaveBeenCalled()
  })
  it('does not upload cached device preferences while offline',async()=>{
    localStorage.setItem('chater:inbox:signed-in-user',JSON.stringify({peer:{favorite:true}}))
    vi.mocked(onSnapshot).mockImplementation(((_ref:unknown,_opts:unknown,next:(s:unknown)=>void)=>{next({docs:[],metadata:{fromCache:true,hasPendingWrites:false}});return vi.fn()}) as never)
    render(<ConversationList userId="signed-in-user" search="" onOpen={vi.fn()} onStartConversation={vi.fn()} onFindPeople={vi.fn()}/>)
    expect(runTransaction).not.toHaveBeenCalled()
  })
  it('does not list a saved contact twice when a conversation already exists', async () => {
    const contactProfile = {
      uid: 'ada-user',
      username: 'ada_lovelace',
      displayName: 'Ada Lovelace',
      photoURL: ''
    }
    vi.mocked(getDoc).mockResolvedValue({
      exists: () => true,
      data: () => contactProfile
    } as never)
    vi.mocked(onSnapshot).mockImplementation(((reference: { path: string }, _options:unknown, next: (snapshot: { docs: Array<{ id: string; data: () => Record<string, unknown> }> }) => void) => {
      void _options
      if (reference.path.endsWith('inboxPreferences')) {next({docs:[]})}
      else if (reference.path === 'conversations') {
        next({ docs: [{
          id: 'conversation-id',
          data: () => ({
            participants: ['signed-in-user', 'ada-user'],
            lastMessageText: 'Hello',
            lastMessageSenderId: 'signed-in-user',
            lastMessageAt: 1
          })
        }] })
      } else {
        next({ docs: [{ id: 'ada-user', data: () => ({ uid: 'ada-user' }) }] })
      }
      return vi.fn()
    }) as never)

    render(
      <ConversationList
        userId="signed-in-user"
        search=""
        onOpen={vi.fn()}
        onStartConversation={vi.fn()}
        onFindPeople={vi.fn()}
      />
    )

    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: 'Open conversation with Ada Lovelace' })).toHaveLength(1)
      expect(screen.getByText('You: Hello')).toBeInTheDocument()
    })
  })
  it('renders authorized chats immediately without waiting for a slow profile and shares profile requests',async()=>{
    let complete:(v:unknown)=>void=()=>undefined
    vi.mocked(getDoc).mockImplementation(()=>new Promise(resolve=>{complete=resolve}) as never)
    const now=Date.now()
    vi.mocked(onSnapshot).mockImplementation(((reference:{path:string},options:unknown,next:(s:unknown)=>void)=>{
      void options
      next({docs:reference.path==='conversations'?[{id:'thread',data:()=>({participants:['signed-in-user','peer'],lastMessageText:'Already delivered',lastMessageSenderId:'peer',lastMessageAt:now})}]:[{id:'peer',data:()=>({uid:'peer'})}]})
      return vi.fn()
    }) as never)
    localStorage.setItem('chater:inbox-public-profiles:signed-in-user',JSON.stringify([{at:now-180000,profile:{uid:'peer',username:'peer_user',displayName:'Cached Peer',photoURL:''}}]))
    render(<ConversationList userId="signed-in-user" search="" onOpen={vi.fn()} onStartConversation={vi.fn()} onFindPeople={vi.fn()}/>)
    expect(screen.getByRole('button',{name:'Open conversation with Cached Peer'})).toHaveTextContent('Already delivered')
    expect(getDoc).toHaveBeenCalledTimes(1)
    complete({exists:()=>true,data:()=>({username:'peer_user',displayName:'Updated Peer'})})
    expect(await screen.findByRole('button',{name:'Open conversation with Updated Peer'})).toBeInTheDocument()
  })
})
