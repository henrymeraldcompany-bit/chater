import {textMomentPng} from './test/textMomentPng'
import {addMomentTextMetadata,readMomentTextMetadata} from './lib/momentTextMetadata'
import {readDirectAttachmentRecovery} from './lib/directAttachmentRecovery'
import {readDirectRecovery,saveDirectRecovery,readDirectCaption,saveDirectCaption} from './lib/directDraftRecovery'
import {saveGroupDraft,readGroupDraft} from './lib/groupDraftRecovery'
import {INTERFACE_LANGUAGE_KEY,InterfaceLanguageContext} from './lib/interfaceLanguage'
import * as attachmentApi from './lib/attachments'
import * as qrImageApi from './lib/qrImage'
import * as accountReportApi from './lib/accountReport'
import * as chatArchive from './lib/chatArchive'
import * as chatExport from './lib/chatExport'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createUserWithEmailAndPassword, deleteUser, getAuth, onAuthStateChanged, reauthenticateWithCredential, sendEmailVerification, sendPasswordResetEmail, signInWithEmailAndPassword, signOut, reload, updateProfile, updatePassword } from 'firebase/auth'
import { addDoc, deleteDoc, doc, getDoc, getDocFromServer, getDocs, getDocsFromServer, onSnapshot, query, runTransaction, setDoc, updateDoc, where, Timestamp, writeBatch } from 'firebase/firestore'
import App, { MomentComposer,MomentViewer,MomentsScreen,extractChaterUsernameFromQR, matchChaterContactsByName, normalizeContactDisplayName } from './App'
import ConversationScreen from './components/ConversationScreen'
import ConversationList from './components/ConversationList'
import {loadInbox} from './lib/inboxPreferences'
import GroupsScreen from './components/GroupsScreen'
import { createConversationId, isValidChatMessage, normalizeChatMessage } from './lib/chat'

vi.mock('firebase/firestore', async importOriginal => ({
  Timestamp:(await importOriginal<typeof import('firebase/firestore')>()).Timestamp,
  getFirestore: vi.fn(() => ({})),
  getDoc: vi.fn(async () => ({ exists: () => false, data: () => undefined })),
  getDocs: vi.fn(async () => ({ docs: [] })),
  getDocsFromServer: vi.fn(async () => ({ docs: [],metadata:{fromCache:false,hasPendingWrites:false} })),
  getDocFromServer:vi.fn(async()=>({exists:()=>false,data:()=>undefined,metadata:{fromCache:false,hasPendingWrites:false}})),
  query: vi.fn((...parts: unknown[]) => ({ parts })),
  orderBy: vi.fn((...parts: unknown[]) => ({ parts })),
  documentId: vi.fn(() => '__name__'),
  startAfter: vi.fn((...parts: unknown[]) => ({ parts })),
  endAt: vi.fn((...parts:unknown[])=>({parts})),
  onSnapshot: vi.fn((_reference: unknown, next: (snapshot: { docs: unknown[] }) => void) => { next({ docs: [] }); return vi.fn() }),
  limit: vi.fn((...parts: unknown[]) => ({ parts })),
  where: vi.fn((...parts: unknown[]) => ({ parts })),
  collection: vi.fn((...parts: unknown[]) => ({ parts })),
  addDoc: vi.fn(async () => ({ id: 'test-moment' })),
  doc: vi.fn((...parts: unknown[]) => ({ parts })),
  serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP'),
  deleteDoc: vi.fn(async () => undefined),
  updateDoc: vi.fn(async () => undefined),
  deleteField: vi.fn(() => 'DELETE_FIELD'),
  arrayUnion: vi.fn((...values: unknown[])=>({arrayUnion:values})),
  arrayRemove: vi.fn((...values: unknown[])=>({arrayRemove:values})),
  writeBatch: vi.fn(()=>({set:vi.fn(),update:vi.fn(),commit:vi.fn(async()=>undefined)})),
  setDoc: vi.fn(async () => undefined),
  runTransaction: vi.fn(async (_db: unknown, callback: (transaction: { get: (ref: unknown) => Promise<{ exists: () => boolean; data: () => Record<string, unknown> | undefined }>; set: (...args: unknown[]) => void; update: (...args: unknown[]) => void; delete: (ref: unknown) => void }) => Promise<void>) => callback({
    get: vi.fn(async () => ({ exists: () => false, data: () => undefined })),
    set: vi.fn(),
    update: vi.fn(),
    delete: vi.fn()
  }))
}))

vi.mock('firebase/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/auth')>()
  return {
    ...actual,
    getAuth: vi.fn(() => ({})),
    initializeAuth:vi.fn(()=>({})),
    onAuthStateChanged: vi.fn((_auth: unknown, callback: (user: null) => void) => { callback(null); return vi.fn() }),
    createUserWithEmailAndPassword: vi.fn(),
    deleteUser: vi.fn(async () => undefined),
    reauthenticateWithCredential: vi.fn(async () => undefined),
    signInWithEmailAndPassword: vi.fn(),
    reload: vi.fn(),
    signOut: vi.fn(),
    sendEmailVerification: vi.fn(),
    sendPasswordResetEmail: vi.fn(),
    updateProfile: vi.fn(),
    updatePassword: vi.fn()
  }
})

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(onAuthStateChanged).mockImplementation((_auth,callback)=>{if(typeof callback==='function')callback(null);return vi.fn()})
  vi.mocked(getDoc).mockResolvedValue({exists:()=>false,data:()=>undefined} as never)
  vi.mocked(getDocs).mockResolvedValue({docs:[]} as never)
  vi.mocked(reload).mockResolvedValue(undefined)
  vi.mocked(onSnapshot).mockImplementation(((_reference: unknown,optionsOrNext:unknown,next?: (snapshot:unknown)=>void)=>{const callback=typeof optionsOrNext==='function'?optionsOrNext:next;callback?.(JSON.stringify(_reference).includes('callHistory')?{exists:()=>false,metadata:{fromCache:false,hasPendingWrites:false}}:{docs:[],empty:true,metadata:{fromCache:false}});return vi.fn()}) as never)
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  window.localStorage.clear()
  window.sessionStorage.clear()
})

function openApp() {
  vi.useFakeTimers()
  render(<App />)
  act(() => { vi.advanceTimersByTime(1500) })
  vi.useRealTimers()
}

describe('Chater QR profile codes', () => {
  it('extracts usernames from Chater QR links and handles while rejecting unrelated links', () => {
    expect(extractChaterUsernameFromQR('chater://user/mee_maw')).toBe('mee_maw')
    expect(extractChaterUsernameFromQR('https://henrymeraldcompany-bit.github.io/chater/?chater_user=mee_maw')).toBe('mee_maw')
    expect(extractChaterUsernameFromQR('https://chater.example/u/@mee_maw')).toBe('mee_maw')
    expect(extractChaterUsernameFromQR('@Mee_Maw')).toBe('mee_maw')
    expect(extractChaterUsernameFromQR('https://example.com/not-a-chater-profile')).toBe('')
    expect(extractChaterUsernameFromQR('ab')).toBe('')
  })
})

describe('Moments Data Saver',()=>{
  const story=(id:string,mediaType:'image'|'video'|'audio',uid='other-user')=>({id,uid,displayName:'Other Person',mediaType,mediaUrl:'https://media.example/'+id,caption:id,createdAt:1000,expiresAt:Date.now()+86400000})
  const group=(uid:string,displayName:string,moments:ReturnType<typeof story>[])=>({uid,displayName,photoURL:'',previewURL:moments.find(item=>item.mediaType==='image')?.mediaUrl||'',moments})
  const own=group('my-user','Me',[story('own-photo','image','my-user')])
  const other=group('other-user','Other Person',[story('other-photo','image'),story('other-video','video'),story('other-audio','audio')])
  const groups=[own,other,...Array.from({length:12},(_,i)=>group('user'+i,'Person '+i,[story('video'+i,'video','user'+i)]))]
  it('renders the entire rail without original photo, video or audio source URLs in Data Saver',()=>{
    const onView=vi.fn()
    const props={groups,userId:'my-user',photoURL:'',displayName:'Me',onAdd:vi.fn(),onView,seenIds:[],mutedCount:0,showingMuted:false,onShowMuted:vi.fn()}
    const {container,rerender}=render(<MomentsScreen {...props} dataSaver/>)
    expect(container.querySelectorAll('img[src*="media.example"],video[src],audio[src]')).toHaveLength(0)
    expect(screen.getByText(/Data saver · 24 hours/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:/Other Person/}))
    expect(onView).toHaveBeenCalledWith(1)
    rerender(<MomentsScreen {...props} dataSaver={false}/>)
    expect(container.querySelectorAll('video[src]')).toHaveLength(12)
    expect(container.querySelector('img[src*="own-photo"]')).toBeInTheDocument()
  })

  it('never marks an unloaded, canceled or failed Moment viewed; every media item waits for its own request',async()=>{
    const plays=vi.spyOn(HTMLMediaElement.prototype,'play').mockResolvedValue(undefined)
    const pauses=vi.spyOn(HTMLMediaElement.prototype,'pause').mockImplementation(()=>{})
    const loads=vi.spyOn(HTMLMediaElement.prototype,'load').mockImplementation(()=>{})
    const onSeen=vi.fn()
    const refFor=(id:string)=>expect.objectContaining({parts:expect.arrayContaining(['moments',id,'views','my-user'])})
    const props={groups:[own,other],initialGroupIndex:1,viewerUid:'my-user',onClose:vi.fn(),onSeen,onToggleMute:vi.fn(async()=>{}),mutedOwners:[],dataSaver:true}
    const {container,unmount}=render(<MomentViewer {...props}/>)
    try{
      expect(container.querySelectorAll('img[src*="media.example"],video[src],audio[src]')).toHaveLength(0)
      expect(screen.getByRole('button',{name:'Like Moment'})).toBeDisabled()
      vi.useFakeTimers()
      act(()=>vi.advanceTimersByTime(7500))
      vi.useRealTimers()
      expect(screen.getByText('1 of 3')).toBeInTheDocument()
      expect(setDoc).not.toHaveBeenCalled()
      fireEvent.click(screen.getByRole('button',{name:'Load photo'}))
      const img=screen.getByAltText('other-photo')
      expect(img).toHaveAttribute('src','https://media.example/other-photo')
      expect(setDoc).not.toHaveBeenCalled()
      fireEvent.error(img)
      expect(screen.getByText('Could not load this Moment')).toBeInTheDocument()
      expect(setDoc).not.toHaveBeenCalled()
      fireEvent.click(screen.getByRole('button',{name:'Retry'}))
      fireEvent.load(screen.getByAltText('other-photo'))
      await waitFor(()=>expect(onSeen).toHaveBeenCalledWith('other-photo'))
      expect(setDoc).toHaveBeenCalledWith(refFor('other-photo'),expect.objectContaining({viewerUid:'my-user'}),{merge:true})
      fireEvent.click(screen.getByRole('button',{name:'Next Moment'}))
      expect(container.querySelector('video[src]')).not.toBeInTheDocument()
      fireEvent.click(screen.getByRole('button',{name:'Load and play video'}))
      let video=container.querySelector('video')!
      fireEvent.loadedMetadata(video)
      expect(onSeen).not.toHaveBeenCalledWith('other-video')
      fireEvent.click(screen.getByRole('button',{name:'Cancel load'}))
      expect(container.querySelector('video[src]')).not.toBeInTheDocument()
      expect(onSeen).not.toHaveBeenCalledWith('other-video')
      fireEvent.click(screen.getByRole('button',{name:'Load and play video'}))
      video=container.querySelector('video')!
      fireEvent.playing(video)
      await waitFor(()=>expect(onSeen).toHaveBeenCalledWith('other-video'))
      fireEvent.ended(video)
      expect(screen.getByText('3 of 3')).toBeInTheDocument()
      expect(container.querySelector('audio[src]')).not.toBeInTheDocument()
      expect(onSeen).not.toHaveBeenCalledWith('other-audio')
      fireEvent.click(screen.getByRole('button',{name:'Load and play audio'}))
      const audio=container.querySelector('audio')!
      expect(audio.closest('.moment-audio-playback')).not.toBeNull()
      expect(audio).toHaveAttribute('controls')
      fireEvent.touchStart(audio,{touches:[{clientX:300,clientY:200}]})
      fireEvent.touchEnd(audio,{changedTouches:[{clientX:100,clientY:200}]})
      expect(screen.getByText('3 of 3')).toBeInTheDocument()
      fireEvent.playing(audio)
      await waitFor(()=>expect(onSeen).toHaveBeenCalledWith('other-audio'))
      expect(setDoc).toHaveBeenCalledWith(refFor('other-audio'),expect.objectContaining({viewerUid:'my-user'}),{merge:true})
      fireEvent.click(screen.getByRole('button',{name:'Previous Moment'}))
      expect(container.querySelector('video[src]')).not.toBeInTheDocument()
      expect(screen.getByRole('button',{name:'Load and play video'})).toBeInTheDocument()
    }finally{unmount();await Promise.resolve();plays.mockRestore();pauses.mockRestore();loads.mockRestore();vi.useRealTimers()}
  })

  it('pauses the photo countdown explicitly before loading and resumes only the remaining time',()=>{
    vi.useFakeTimers()
    const onClose=vi.fn()
    const view=render(<MomentViewer groups={[own,other]} initialGroupIndex={1} viewerUid="my-user" onClose={onClose} onSeen={vi.fn()} onToggleMute={vi.fn(async()=>{})} mutedOwners={[]} dataSaver/>)
    try{
      const pause=screen.getByRole('button',{name:'Pause Moment'})
      pause.focus()
      fireEvent.click(pause)
      expect(screen.getByRole('button',{name:'Resume Moment'})).toHaveFocus()
      expect(view.container.querySelector('img[src*="media.example"]')).toBeNull()
      expect(setDoc).not.toHaveBeenCalled()
      fireEvent.click(screen.getByRole('button',{name:'Load photo'}))
      fireEvent.load(screen.getByAltText('other-photo'))
      act(()=>vi.advanceTimersByTime(60000))
      expect(screen.getByText('1 of 3')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button',{name:'Resume Moment'}))
      act(()=>vi.advanceTimersByTime(2400))
      const width=()=>view.container.querySelector<HTMLElement>('.moment-story-track i')!.style.width
      expect(width()).toBe('40%')
      fireEvent.click(screen.getByRole('button',{name:'Pause Moment'}))
      act(()=>vi.advanceTimersByTime(60000))
      expect(width()).toBe('40%')
      fireEvent.click(screen.getByRole('button',{name:'Report Moment'}))
      expect(screen.getByRole('button',{name:'Resume Moment'})).toBeDisabled()
      fireEvent.keyDown(window,{key:'Escape'})
      expect(screen.getByRole('dialog')).toHaveAttribute('data-paused','true')
      fireEvent.click(screen.getByRole('button',{name:'Resume Moment'}))
      act(()=>vi.advanceTimersByTime(3500))
      expect(screen.getByText('1 of 3')).toBeInTheDocument()
      act(()=>vi.advanceTimersByTime(160))
      expect(screen.getByText('2 of 3')).toBeInTheDocument()
      expect(screen.getByRole('button',{name:'Load and play video'})).toBeInTheDocument()
      expect(screen.queryByRole('button',{name:'Pause Moment'})).toBeNull()
      expect(onClose).not.toHaveBeenCalled()
    }finally{view.unmount();vi.useRealTimers()}
  })

  it('keeps manual pause independent of a reply, and resets it on manual photo navigation',()=>{
    vi.useFakeTimers()
    const twoPhotos={...other,moments:[other.moments[0],{...other.moments[0],id:'photo2',caption:'Second photo',mediaUrl:'https://media.example/photo2'}]}
    const view=render(<MomentViewer groups={[twoPhotos]} initialGroupIndex={0} viewerUid="my-user" onClose={vi.fn()} onSeen={vi.fn()} onToggleMute={vi.fn(async()=>{})} mutedOwners={[]}/>)
    try{
      fireEvent.load(screen.getByAltText('other-photo'))
      fireEvent.click(screen.getByRole('button',{name:'Pause Moment'}))
      fireEvent.click(screen.getByRole('button',{name:'Reply privately'}))
      expect(screen.getByRole('button',{name:'Resume Moment'})).toBeDisabled()
      fireEvent.click(screen.getByRole('button',{name:'Cancel'}))
      expect(screen.getByRole('dialog')).toHaveAttribute('data-paused','true')
      fireEvent.keyDown(window,{key:'ArrowRight'})
      expect(screen.getByText('2 of 2')).toBeInTheDocument()
      expect(screen.getByRole('button',{name:'Pause Moment'})).toBeEnabled()
      expect(screen.getByRole('dialog')).toHaveAttribute('data-paused','false')
      fireEvent.keyDown(window,{key:'ArrowLeft'})
      expect(screen.getByRole('button',{name:'Pause Moment'})).toBeEnabled()
    }finally{view.unmount();vi.useRealTimers()}
  })

  it('never previews private media by URL and authenticates only after explicit Data Saver request',async()=>{
    const base='https://chater-media.henrymeraldcompany.workers.dev/moment-media/'
    const item={...other.moments[0],mediaUrl:base+other.uid+'/'+other.moments[0].id+'/12345678-1234-1234-1234-123456789abc.jpg'}
    const group={...other,previewURL:item.mediaUrl,moments:[item]}
    const fetchMock=vi.fn(async()=>new Response('picture',{headers:{'content-type':'image/jpeg'}}))
    const revoke=vi.fn()
    vi.stubGlobal('fetch',fetchMock)
    vi.stubGlobal('URL',class extends URL {static createObjectURL=vi.fn(()=> 'blob:private-qa');static revokeObjectURL=revoke})
    const rail=render(<MomentsScreen groups={[own,group]} userId="my-user" photoURL="" displayName="Me" onAdd={vi.fn()} onView={vi.fn()} seenIds={[]} mutedCount={0} showingMuted={false} onShowMuted={vi.fn()}/>)
    expect(rail.container.querySelector('img[src*="moment-media/"],video[src*="moment-media/"]')).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
    rail.unmount()
    const onSeen=vi.fn()
    const viewer=render(<MomentViewer groups={[own,group]} initialGroupIndex={1} viewerUid="my-user" viewerUser={{uid:'my-user',getIdToken:vi.fn(async()=> 'TEST_TOKEN')}} onClose={vi.fn()} onSeen={onSeen} onToggleMute={vi.fn(async()=>{})} mutedOwners={[]} dataSaver/>)
    try{
      expect(fetchMock).not.toHaveBeenCalled()
      fireEvent.click(screen.getByRole('button',{name:'Load photo'}))
      const img=await screen.findByAltText(item.caption)
      expect(img).toHaveAttribute('src','blob:private-qa')
      expect(fetchMock).toHaveBeenCalledWith(item.mediaUrl,expect.objectContaining({headers:{Authorization:'Bearer TEST_TOKEN'},cache:'no-store',redirect:'error'}))
      expect(onSeen).not.toHaveBeenCalled()
      fireEvent.load(img)
      await waitFor(()=>expect(onSeen).toHaveBeenCalledWith(item.id))
    }finally{viewer.unmount();expect(revoke).toHaveBeenCalledWith('blob:private-qa');vi.unstubAllGlobals()}
  })

  it('does not carry standard-mode or previous-account media permission into Data Saver',()=>{
    const props={groups:[own,other],initialGroupIndex:1,viewerUid:'my-user',onClose:vi.fn(),onSeen:vi.fn(),onToggleMute:vi.fn(async()=>{}),mutedOwners:[]}
    const {container,rerender}=render(<MomentViewer {...props}/>)
    fireEvent.load(screen.getByAltText('other-photo'))
    rerender(<MomentViewer {...props} dataSaver/>)
    expect(container.querySelector('img[src*="media.example"]')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'Load photo'}))
    expect(screen.getByAltText('other-photo')).toBeInTheDocument()
    rerender(<MomentViewer {...props} viewerUid="second-user" dataSaver/>)
    expect(container.querySelector('img[src*="media.example"]')).not.toBeInTheDocument()
    expect(screen.getByRole('button',{name:'Load photo'})).toBeInTheDocument()
  })

  it('reports a visible caption privately in Data Saver without loading media, recording a view or advancing',async()=>{
    const onSeen=vi.fn(),onClose=vi.fn(),set=vi.fn()
    vi.mocked(runTransaction).mockImplementationOnce(async(_db,cb)=>cb({get:async()=>({exists:()=>false}),set} as never))
    const {container}=render(<MomentViewer groups={[own,other]} initialGroupIndex={1} viewerUid="my-user" onClose={onClose} onSeen={onSeen} onToggleMute={vi.fn(async()=>{})} mutedOwners={[]} dataSaver/>)
    const action=screen.getByRole('button',{name:'Report Moment'})
    fireEvent.click(action)
    expect(screen.getByRole('group',{name:'Report Moment'})).toBeInTheDocument()
    expect(screen.getByRole('dialog',{name:'Moment from Other Person'})).toHaveAttribute('data-paused','true')
    expect(screen.getByRole('button',{name:'Next Moment'})).toBeDisabled()
    fireEvent.keyDown(window,{key:'ArrowRight'})
    expect(screen.getByText('1 of 3')).toBeInTheDocument()
    expect(screen.getByRole('button',{name:'Submit report'})).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Moment report reason'),{target:{value:'spam'}})
    fireEvent.click(screen.getByRole('button',{name:'Submit report'}))
    expect(await screen.findByText('Report submitted privately.')).toBeInTheDocument()
    expect(set).toHaveBeenCalledTimes(3)
    expect(set).toHaveBeenCalledWith(expect.objectContaining({parts:[expect.anything(),'users','my-user','settings','momentReportRate']}),{momentId:'other-photo',lastAt:'SERVER_TIMESTAMP'})
    expect(set).toHaveBeenCalledWith(expect.objectContaining({parts:[expect.anything(),'users','my-user','momentReportReceipts','other-photo']}),{reason:'spam',createdAt:'SERVER_TIMESTAMP'})
    expect(set).toHaveBeenCalledWith(expect.objectContaining({parts:[expect.anything(),'moments','other-photo','reports','my-user']}),{momentId:'other-photo',reporterUid:'my-user',reportedUid:'other-user',reason:'spam',createdAt:'SERVER_TIMESTAMP',status:'pending'})
    expect(container.querySelector('img[src*="media.example"],video[src],audio[src]')).toBeNull()
    expect(onSeen).not.toHaveBeenCalled();expect(setDoc).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
  })
  it('recovers the exact old receipt without creating a second report',async()=>{
    const set=vi.fn(),createdAt=Timestamp.fromMillis(1000)
    const get=vi.fn().mockResolvedValueOnce({exists:()=>true,data:()=>({momentId:'other-photo',reporterUid:'my-user',reportedUid:'other-user',reason:'spam',createdAt})}).mockResolvedValueOnce({exists:()=>false})
    vi.mocked(runTransaction).mockImplementationOnce(async(_db,cb)=>cb({get,set} as never))
    render(<MomentViewer groups={[own,other]} initialGroupIndex={1} viewerUid="my-user" onClose={vi.fn()} onSeen={vi.fn()} onToggleMute={vi.fn(async()=>{})} mutedOwners={[]} dataSaver/>)
    fireEvent.click(screen.getByRole('button',{name:'Report Moment'}))
    fireEvent.change(screen.getByLabelText('Moment report reason'),{target:{value:'other'}})
    fireEvent.click(screen.getByRole('button',{name:'Submit report'}))
    expect(await screen.findByText('You have already reported this Moment.')).toBeInTheDocument()
    expect(set).toHaveBeenCalledTimes(1)
    expect(set).toHaveBeenCalledWith(expect.objectContaining({parts:[expect.anything(),'users','my-user','momentReportReceipts','other-photo']}),{reason:'spam',createdAt})
  })
  it('handles duplicate, denied and cancelled reports without a second write or navigation',async()=>{
    const set=vi.fn(),onClose=vi.fn()
    vi.mocked(runTransaction).mockImplementationOnce(async(_db,cb)=>cb({get:async()=>({exists:()=>true}),set} as never))
    render(<MomentViewer groups={[own,other]} initialGroupIndex={1} viewerUid="my-user" onClose={onClose} onSeen={vi.fn()} onToggleMute={vi.fn(async()=>{})} mutedOwners={[]} dataSaver/>)
    const open=()=>fireEvent.click(screen.getByRole('button',{name:'Report Moment'}))
    const submit=()=>{fireEvent.change(screen.getByLabelText('Moment report reason'),{target:{value:'other'}});fireEvent.click(screen.getByRole('button',{name:'Submit report'}))}
    open();submit();expect(await screen.findByText('You have already reported this Moment.')).toBeInTheDocument()
    expect(set).not.toHaveBeenCalled()
    vi.mocked(runTransaction).mockRejectedValueOnce(Error('permission denied'))
    open();submit();expect(await screen.findByRole('alert')).toHaveTextContent('This Moment may have expired')
    expect(screen.getByRole('alert')).toHaveTextContent('Wait 30 seconds')
    expect(screen.getByLabelText('Moment report reason')).toHaveValue('other')
    const evt=new Event('chater:android-back',{cancelable:true})
    act(()=>window.dispatchEvent(evt))
    expect(evt.defaultPrevented).toBe(true)
    expect(screen.queryByRole('group',{name:'Report Moment'})).not.toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
    open();fireEvent.keyDown(window,{key:'Escape'})
    expect(screen.queryByRole('group',{name:'Report Moment'})).not.toBeInTheDocument()
  })
  it('does not report own Moments or submit a pending report after the viewer account changes',async()=>{
    const props={groups:[own,other],initialGroupIndex:0,viewerUid:'my-user',onClose:vi.fn(),onSeen:vi.fn(),onToggleMute:vi.fn(async()=>{}),mutedOwners:[],dataSaver:true}
    const view=render(<MomentViewer {...props}/>)
    expect(screen.queryByRole('button',{name:'Report Moment'})).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'Next Moment'}))
    fireEvent.click(screen.getByRole('button',{name:'Report Moment'}))
    fireEvent.change(screen.getByLabelText('Moment report reason'),{target:{value:'spam'}})
    let resolve:()=>void=()=>{}
    const set=vi.fn()
    vi.mocked(runTransaction).mockImplementationOnce(async(_db,cb)=>cb({get:async()=>{await new Promise<void>(r=>{resolve=r});return {exists:()=>false}},set} as never))
    fireEvent.click(screen.getByRole('button',{name:'Submit report'}))
    view.rerender(<MomentViewer {...props} viewerUid="new-user"/>)
    await act(async()=>resolve())
    expect(set).not.toHaveBeenCalled()
    expect(screen.queryByRole('group',{name:'Report Moment'})).not.toBeInTheDocument()
  })

  it('skips a placeholder directly without a seen write or auto-loading the following story',()=>{
    const onSeen=vi.fn()
    const {container}=render(<MomentViewer groups={[own,other]} initialGroupIndex={1} viewerUid="my-user" onClose={vi.fn()} onSeen={onSeen} onToggleMute={vi.fn(async()=>{})} mutedOwners={[]} dataSaver/>)
    fireEvent.click(screen.getByRole('button',{name:'Next Moment'}))
    expect(screen.getByText('2 of 3')).toBeInTheDocument()
    expect(container.querySelector('video[src]')).not.toBeInTheDocument()
    expect(onSeen).not.toHaveBeenCalled()
    expect(setDoc).not.toHaveBeenCalled()
  })
})

describe('Chater contact discovery', () => {
  it('normalizes selected contact names consistently', () => {
    expect(normalizeContactDisplayName('  Ada   Lovelace  ')).toBe('ada lovelace')
    expect(normalizeContactDisplayName('Élodie  Example')).toBe('élodie example')
  })

  it('returns exact display-name candidates, deduplicates selected names and excludes the signed-in account', () => {
    const profiles = [
      { uid: 'self', username: 'henry_cee', displayName: 'Henry Cee', photoURL: '' },
      { uid: 'ada-1', username: 'ada_lovelace', displayName: 'Ada Lovelace', photoURL: '' },
      { uid: 'ada-2', username: 'ada_example', displayName: 'ADA LOVELACE', photoURL: '' },
      { uid: 'grace', username: 'grace_hopper', displayName: 'Grace Hopper', photoURL: '' }
    ]
    const matches = matchChaterContactsByName(
      [' Ada Lovelace ', 'ada   lovelace', 'Grace Hopper', 'Ada'],
      profiles,
      'self'
    )
    expect(matches).toHaveLength(3)
    expect(matches[0].contactName).toBe('Ada Lovelace')
    expect(matches[0].matches.map(profile => profile.uid)).toEqual(['ada-1', 'ada-2'])
    expect(matches[1].matches.map(profile => profile.uid)).toEqual(['grace'])
    expect(matches[2].matches).toEqual([])
  })
})

describe('Chater direct-message rules', () => {
  it('shows Scroll to bottom in a private chat when browsing history even without a new message',async()=>{
    render(<ConversationScreen currentUserId="scroll-owner" target={{uid:'scroll-peer',username:'scroll_peer',displayName:'Scroll Peer',photoURL:''}} isBlocked={false} onClose={vi.fn()} onBlock={vi.fn(async()=>undefined)} onUnblock={vi.fn(async()=>undefined)}/>)
    const log=await screen.findByRole('log',{name:'Messages'})
    Object.defineProperties(log,{scrollHeight:{configurable:true,value:2200},clientHeight:{configurable:true,value:400}})
    log.scrollTop=1800;fireEvent.scroll(log)
    expect(screen.queryByRole('button',{name:'Scroll to bottom'})).not.toBeInTheDocument()
    log.scrollTop=300;fireEvent.scroll(log)
    const jump=screen.getByRole('button',{name:'Scroll to bottom'})
    expect(jump).toBeInTheDocument()
    expect(jump).not.toHaveAttribute('aria-description')
    fireEvent.click(jump)
    expect(log.scrollTop).toBe(1800)
    expect(screen.queryByRole('button',{name:'Scroll to bottom'})).not.toBeInTheDocument()
    log.scrollTop=500;fireEvent.scroll(log)
    expect(screen.getByRole('button',{name:'Scroll to bottom'})).toBeInTheDocument()
    log.scrollTop=1790;fireEvent.scroll(log)
    expect(screen.queryByRole('button',{name:'Scroll to bottom'})).not.toBeInTheDocument()
  })

  it('shows an exact private-chat badge for multiple newly delivered messages below the viewport',async()=>{
    const meta={fromCache:false,hasPendingWrites:false}
    const stamp=Date.now()
    const row=(id:string,ms:number)=>({id,metadata:meta,data:()=>({senderId:'scroll-peer',recipientId:'scroll-owner',text:id,createdAt:ms})})
    const first=row('Original message',stamp-3000),one=row('New one',stamp-2000),two=row('New two',stamp-1000)
    let notify:(s:unknown)=>void=()=>undefined
    vi.mocked(onSnapshot).mockImplementation(((_ref:unknown,options:unknown,onNext?:(s:unknown)=>void)=>{
      const key=JSON.stringify(_ref),next=typeof options==='function'?options:onNext!
      if(key.includes('messages')){notify=next as (s:unknown)=>void;notify({metadata:meta,docs:[first]});return vi.fn()}
      next({metadata:meta,docs:[],exists:()=>false,data:()=>undefined});return vi.fn()
    }) as never)
    render(<ConversationScreen currentUserId="scroll-owner" target={{uid:'scroll-peer',username:'scroll_peer',displayName:'Scroll Peer',photoURL:''}} isBlocked={false} onClose={vi.fn()} onBlock={vi.fn(async()=>undefined)} onUnblock={vi.fn(async()=>undefined)}/>)
    await screen.findByText('Original message')
    const log=screen.getByRole('log',{name:'Messages'})
    Object.defineProperties(log,{scrollHeight:{configurable:true,value:2400},clientHeight:{configurable:true,value:400}})
    log.scrollTop=200;fireEvent.scroll(log)
    expect(screen.getByRole('button',{name:'Scroll to bottom'})).not.toHaveAttribute('aria-description')
    await act(async()=>notify({metadata:meta,docs:[two,one,first]}))
    expect(screen.getByRole('button',{name:'Scroll to bottom'})).toHaveTextContent('2')
    expect(screen.getByRole('button',{name:'Scroll to bottom'})).toHaveAttribute('aria-description','2 new messages below')
    await act(async()=>notify({metadata:meta,docs:[two,one,first]}))
    expect(screen.getByRole('button',{name:'Scroll to bottom'})).toHaveTextContent('2')
    fireEvent.click(screen.getByRole('button',{name:'Scroll to bottom'}))
    expect(log.scrollTop).toBe(2000)
    expect(screen.queryByRole('button',{name:'Scroll to bottom'})).not.toBeInTheDocument()
    log.scrollTop=100;fireEvent.scroll(log)
    expect(screen.getByRole('button',{name:'Scroll to bottom'})).not.toHaveAttribute('aria-description')
  })

  it('creates the same private conversation ID for either participant order', () => {
    expect(createConversationId('alice_uid', 'bob_uid')).toBe(createConversationId('bob_uid', 'alice_uid'))
    expect(createConversationId('alice_uid', 'bob_uid')).not.toBe(createConversationId('alice_uid', 'charlie_uid'))
    expect(() => createConversationId('alice_uid', 'alice_uid')).toThrow('two different Chater accounts')
  })

  it('normalizes and validates direct messages before sending', () => {
    expect(normalizeChatMessage('  Hello\r\nthere  ')).toBe('Hello\nthere')
    expect(isValidChatMessage('  hello  ')).toBe(true)
    expect(isValidChatMessage('   ')).toBe(false)
    expect(isValidChatMessage('x'.repeat(4001))).toBe(false)
  })

  it.each([false,true])('journals the actual generated private text ID before commit and reopens without sending (reply=%s)',async(withReply)=>{
    const meta={fromCache:false,hasPendingWrites:false}
    const uid='direct-journal-owner',peer='direct-journal-peer',stamp=Timestamp.fromMillis(Date.now()-1000),id='Aa1234567890Bb123456'
    const original=vi.mocked(doc).getMockImplementation()
    vi.mocked(doc).mockImplementation(((...parts:unknown[])=>({parts,id:parts.length===1?id:parts.at(-1)})) as never)
    vi.mocked(onSnapshot).mockImplementation(((ref:unknown,options:unknown,onNext?:(s:unknown)=>void)=>{
      const key=JSON.stringify(ref),next=(typeof options==='function'?options:onNext!) as (s:unknown)=>void
      if(key.includes('messages'))next({metadata:meta,docs:[{id:'old',metadata:meta,data:()=>({senderId:uid,recipientId:peer,text:'Older message',createdAt:stamp})}]})
      else next({metadata:meta,docs:[],data:()=>({})})
      return vi.fn()
    }) as never)
    const view=()=> <ConversationScreen currentUserId={uid} target={{uid:peer,username:peer,displayName:'Recovery Peer',photoURL:''}} isBlocked={false} onClose={vi.fn()} onBlock={vi.fn(async()=>undefined)} onUnblock={vi.fn(async()=>undefined)}/>
    try{
      const first=render(view());await screen.findByText('Older message')
      if(withReply){fireEvent.click(screen.getByRole('button',{name:'Message actions'}));fireEvent.click(screen.getByRole('button',{name:'Reply'}))}
      const input=screen.getByRole('textbox',{name:'Message'})
      fireEvent.change(input,{target:{value:'Recover me'}})
      const set=vi.fn(),update=vi.fn(),commit=vi.fn(async()=>{
        expect(readDirectRecovery(uid,peer)).toMatchObject({messageId:id,parentSeen:true,text:'Recover me',...(withReply?{replyToId:'old'}:{})})
        expect(localStorage.getItem('chater:draft:'+uid+':'+createConversationId(uid,peer))).toBeNull()
        throw Error('Lost direct response')
      })
      vi.mocked(writeBatch).mockReturnValueOnce({set,update,commit} as never)
      fireEvent.click(screen.getByRole('button',{name:'Send message'}));await screen.findByText(/Lost direct response/)
      expect(input).toBeDisabled();expect(commit).toHaveBeenCalledTimes(1)
      if(withReply)expect(screen.getByRole('button',{name:'Cancel reply or edit'})).toBeDisabled()
      first.unmount();render(view())
      await screen.findByText(/A previous send may have succeeded/)
      expect(screen.getByRole('textbox',{name:'Message'})).toHaveValue('Recover me')
      if(withReply)expect(screen.getByText(/original reply reference is preserved/)).toBeInTheDocument()
      expect(screen.getByRole('button',{name:'Attach a file'})).toBeDisabled()
      expect(commit).toHaveBeenCalledTimes(1)
      const lookup=vi.fn().mockResolvedValueOnce({exists:()=>true,data:()=>({participants:[uid,peer]})}).mockResolvedValueOnce({exists:()=>true,data:()=>({senderId:uid,recipientId:peer,text:'Recover me',createdAt:stamp,...(withReply?{replyToId:'old'}:{})})})
      const retrySet=vi.fn(),retryUpdate=vi.fn()
      vi.mocked(runTransaction).mockImplementationOnce(async(_db,cb)=>cb({get:lookup,set:retrySet,update:retryUpdate} as never))
      fireEvent.click(screen.getByRole('button',{name:'Check or retry message'}))
      await waitFor(()=>expect(screen.getByRole('textbox',{name:'Message'})).toHaveValue(''))
      expect(lookup).toHaveBeenNthCalledWith(2,expect.objectContaining({id}))
      expect(retrySet).not.toHaveBeenCalled();expect(retryUpdate).not.toHaveBeenCalled();expect(readDirectRecovery(uid,peer)).toBeNull()
    }finally{if(original)vi.mocked(doc).mockImplementation(original)}
  })
  it('records parent observation before a slow private text commit, then recovers without creating a new ID',async()=>{
    const uid='slow-owner',peer='slow-peer',id='Aa1234567890Bb123456'
    const original=vi.mocked(doc).getMockImplementation()
    vi.mocked(doc).mockImplementation(((...parts:unknown[])=>({parts,id:parts.length===1?id:parts.at(-1)})) as never)
    const props={currentUserId:uid,target:{uid:peer,username:peer,displayName:'Peer',photoURL:''},isBlocked:false,onClose:vi.fn(),onBlock:vi.fn(async()=>undefined),onUnblock:vi.fn(async()=>undefined)}
    try{
      const first=render(<ConversationScreen {...props}/>)
      await screen.findByText('No messages yet')
      fireEvent.change(screen.getByRole('textbox',{name:'Message'}),{target:{value:'Slow send'}})
      const get=vi.fn(async()=>{
        expect(readDirectRecovery(uid,peer)).toMatchObject({messageId:id,parentSeen:false,text:'Slow send'})
        return {exists:()=>true,data:()=>({participants:[uid,peer]})}
      })
      const update=vi.fn(()=>expect(readDirectRecovery(uid,peer)?.parentSeen).toBe(true)),set=vi.fn()
      vi.mocked(runTransaction).mockImplementationOnce(async(_db,cb)=>{await cb({get,update,set} as never);throw Error('Lost slow response')})
      fireEvent.click(screen.getByRole('button',{name:'Send message'}))
      await screen.findByText(/Lost slow response/)
      expect(readDirectRecovery(uid,peer)?.parentSeen).toBe(true)
      expect(set).toHaveBeenCalledWith(expect.objectContaining({id}),expect.objectContaining({text:'Slow send'}))
      first.unmount();render(<ConversationScreen {...props}/>)
      await screen.findByText(/A previous send may have succeeded/)
      const retryGet=vi.fn().mockResolvedValueOnce({exists:()=>true,data:()=>({participants:[uid,peer]})}).mockResolvedValueOnce({exists:()=>false})
      const retrySet=vi.fn(),retryUpdate=vi.fn()
      vi.mocked(runTransaction).mockImplementationOnce(async(_db,cb)=>cb({get:retryGet,set:retrySet,update:retryUpdate} as never))
      fireEvent.click(screen.getByRole('button',{name:'Check or retry message'}))
      await waitFor(()=>expect(readDirectRecovery(uid,peer)).toBeNull())
      expect(retrySet).toHaveBeenCalledWith(expect.objectContaining({id}),expect.objectContaining({text:'Slow send'}))
      expect(writeBatch).not.toHaveBeenCalled()
    }finally{if(original)vi.mocked(doc).mockImplementation(original)}
  })
  it('does not reveal recovery to a blocked chat and discard does not send a message',async()=>{
    const uid='recover-owner',peer='recover-peer',id='Aa1234567890Bb123456'
    saveDirectRecovery(uid,peer,{messageId:id,parentSeen:true,text:'private recovery',at:Date.now()})
    const props={currentUserId:uid,target:{uid:peer,username:peer,displayName:'Peer',photoURL:''},onClose:vi.fn(),onBlock:vi.fn(async()=>undefined),onUnblock:vi.fn(async()=>undefined)}
    const view=render(<ConversationScreen {...props} isBlocked={true}/>)
    expect(screen.queryByRole('textbox',{name:'Message'})).not.toBeInTheDocument()
    expect(screen.queryByText('private recovery')).not.toBeInTheDocument()
    view.rerender(<ConversationScreen {...props} isBlocked={false}/>)
    await screen.findByText(/A previous send may have succeeded/)
    fireEvent.click(screen.getByRole('button',{name:'Discard recovery'}))
    expect(screen.getByRole('textbox',{name:'Message'})).toHaveValue('')
    expect(readDirectRecovery(uid,peer)).toBeNull();expect(writeBatch).not.toHaveBeenCalled();expect(runTransaction).not.toHaveBeenCalled()
  })
  it('retains a direct text draft after lost confirmation and acknowledges the same committed row',async()=>{
    const meta={fromCache:false,hasPendingWrites:false}
    const uid='direct-retry-owner',peer='direct-retry-peer',stamp=Timestamp.fromMillis(Date.now()-1000)
    vi.mocked(onSnapshot).mockImplementation(((ref:unknown,options:unknown,onNext?:(s:unknown)=>void)=>{
      const key=JSON.stringify(ref),next=(typeof options==='function'?options:onNext!) as (s:unknown)=>void
      if(key.includes('messages'))next({metadata:meta,docs:[{id:'old',metadata:meta,data:()=>({senderId:uid,recipientId:peer,text:'Older message',createdAt:stamp})}]})
      else next({metadata:meta,docs:[],data:()=>({})})
      return vi.fn()
    }) as never)
    render(<ConversationScreen currentUserId={uid} target={{uid:peer,username:peer,displayName:'Retry Peer',photoURL:''}} isBlocked={false} onClose={vi.fn()} onBlock={vi.fn(async()=>undefined)} onUnblock={vi.fn(async()=>undefined)}/>)
    await screen.findByText('Older message')
    const input=screen.getByRole('textbox',{name:'Message'}),set=vi.fn(),update=vi.fn(),commit=vi.fn(async()=>{throw Error('Lost direct confirmation')})
    vi.mocked(writeBatch).mockReturnValueOnce({set,update,commit} as never)
    fireEvent.change(input,{target:{value:'Exactly one message'}})
    fireEvent.click(screen.getByRole('button',{name:'Send message'}))
    await screen.findByText(/Lost direct confirmation/)
    expect(input).toHaveValue('Exactly one message')
    expect(set).toHaveBeenCalledTimes(1)
    const originalRef=set.mock.calls[0][0],retrySet=vi.fn(),retryUpdate=vi.fn()
    const lookup=vi.fn().mockResolvedValueOnce({exists:()=>true,data:()=>({participants:[uid,peer]})}).mockResolvedValueOnce({exists:()=>true,data:()=>({senderId:uid,recipientId:peer,text:'Exactly one message',createdAt:stamp})})
    vi.mocked(runTransaction).mockImplementationOnce(async(_db,callback)=>callback({get:lookup,set:retrySet,update:retryUpdate} as never))
    fireEvent.click(screen.getByRole('button',{name:'Send message'}))
    await waitFor(()=>expect(input).toHaveValue(''))
    expect(lookup).toHaveBeenNthCalledWith(2,originalRef)
    expect(commit).toHaveBeenCalledTimes(1)
    expect(retrySet).not.toHaveBeenCalled();expect(retryUpdate).not.toHaveBeenCalled()
  })

  it('allows an explicit private report even for a blocked peer, prevents duplicate submits, and explains an unconfirmed send',async()=>{
    let reject!: (error:Error)=>void
    const submit=vi.spyOn(accountReportApi,'submitAccountReport').mockImplementationOnce(()=>new Promise<void>((_,r)=>{reject=r})).mockResolvedValueOnce(undefined)
    try{
      render(<ConversationScreen currentUserId="report-owner" target={{uid:'report-peer',username:'report_peer',displayName:'Report Peer',photoURL:''}} isBlocked={true} onClose={vi.fn()} onBlock={vi.fn(async()=>undefined)} onUnblock={vi.fn(async()=>undefined)}/>)
      fireEvent.click(screen.getByRole('button',{name:'Chat options'}))
      fireEvent.click(screen.getByRole('menuitem',{name:'Report'}))
      const form=screen.getByRole('form',{name:'Report this account'})
      expect(form).toHaveTextContent('no messages are copied')
      expect(submit).not.toHaveBeenCalled()
      fireEvent.change(screen.getByLabelText('Reason'),{target:{value:'harassment'}})
      fireEvent.submit(form);fireEvent.submit(form)
      expect(submit).toHaveBeenCalledTimes(1)
      expect(submit).toHaveBeenCalledWith(expect.anything(),'report-owner','report-peer','harassment')
      expect(screen.getByLabelText('Reason')).toBeDisabled()
      await act(async()=>reject(Error('unconfirmed')))
      expect(await screen.findByText(/Report submission was not confirmed/)).toHaveTextContent('Check My reports')
      expect(screen.getByRole('button',{name:'Submit report'})).toBeEnabled()
      expect(screen.getByRole('form',{name:'Report this account'})).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button',{name:'Submit report'}))
      expect(await screen.findByText(/Your private report was submitted/)).toHaveTextContent('receipt')
      expect(submit).toHaveBeenCalledTimes(2)
      expect(screen.queryByRole('form',{name:'Report this account'})).not.toBeInTheDocument()
    }finally{submit.mockRestore()}
  })

  it('sends selected direct files separately, keeps a partially failed queue, and uses the caption only once',async()=>{
    const file=(name:string)=>new File(['test'],name,{type:'text/plain'})
    const upload=vi.spyOn(attachmentApi,'uploadPrivateAttachment')
    upload.mockResolvedValueOnce({ticketId:'qa-a',name:'a.txt',mime:'text/plain',size:4})
      .mockRejectedValueOnce(new Error('Synthetic upload failure'))
      .mockResolvedValueOnce({ticketId:'qa-b',name:'b.txt',mime:'text/plain',size:4})
    const writes=vi.fn()
    const commit=async(_db:unknown,fn:(tx:unknown)=>Promise<void>)=>fn({
      get:async()=>({exists:()=>false}),set:writes,update:vi.fn()
    })
    vi.mocked(runTransaction).mockImplementationOnce(commit as never).mockImplementationOnce(commit as never)
    try{
      render(<ConversationScreen currentUserId="signed-in-user" target={{uid:'other-user',username:'other_user',displayName:'Other User',photoURL:''}} isBlocked={false} onClose={vi.fn()} onBlock={vi.fn(async()=>undefined)} onUnblock={vi.fn(async()=>undefined)}/>)
      const input=screen.getByLabelText('Choose private attachment')
      expect(input).toHaveAttribute('multiple')
      fireEvent.change(input,{target:{files:[file('a.txt'),file('b.txt')]}})
      expect(screen.getByText('2 files selected')).toBeInTheDocument()
      fireEvent.change(screen.getByRole('textbox',{name:'Message'}),{target:{value:'One caption'}})
      expect(upload).not.toHaveBeenCalled()
      fireEvent.click(screen.getByRole('button',{name:'Send message'}))
      await screen.findByText(/1 file sent. Synthetic upload failure/,{},{timeout:8000})
      expect(screen.queryByText('a.txt')).not.toBeInTheDocument()
      expect(screen.getByText('b.txt')).toBeInTheDocument()
      expect(screen.getByRole('textbox',{name:'Message'})).toHaveValue('')
      expect(writes).toHaveBeenCalledWith(expect.objectContaining({parts:expect.arrayContaining(['att_qa-a'])}),expect.objectContaining({text:'One caption',attachment:expect.objectContaining({ticketId:'qa-a'})}))
      fireEvent.click(screen.getByRole('button',{name:'Send message'}))
      await waitFor(()=>expect(screen.queryByRole('region',{name:'Selected attachments'})).not.toBeInTheDocument(),{timeout:8000})
      expect(upload.mock.calls.map(([f])=>f.name)).toEqual(['a.txt','b.txt','b.txt'])
      expect(writes).toHaveBeenCalledWith(expect.objectContaining({parts:expect.arrayContaining(['att_qa-b'])}),expect.objectContaining({text:'',attachment:expect.objectContaining({ticketId:'qa-b'})}))
    }finally{upload.mockRestore()}
  },20000)

  it('restores an unsent private file caption only after chat access, and requires reselection or explicit text conversion',async()=>{
    const uid='caption-owner',peer='caption-peer',key='chater:draft:'+uid+':'+createConversationId(uid,peer)
    const props={currentUserId:uid,target:{uid:peer,username:peer,displayName:'Caption Peer',photoURL:''},isBlocked:false,onClose:vi.fn(),onBlock:vi.fn(async()=>undefined),onUnblock:vi.fn(async()=>undefined)}
    const upload=vi.spyOn(attachmentApi,'uploadPrivateAttachment').mockRejectedValue(Error('Synthetic pre-commit upload failure'))
    try{
      const first=render(<ConversationScreen {...props}/>)
      const textbox=screen.getByRole('textbox',{name:'Message'})
      fireEvent.change(textbox,{target:{value:'My unsent caption'}})
      expect(localStorage.getItem(key)).toBe('My unsent caption')
      fireEvent.change(screen.getByLabelText('Choose private attachment'),{target:{files:[new File(['test'],'caption.txt',{type:'text/plain'})]}})
      expect(localStorage.getItem(key)).toBeNull()
      expect(readDirectCaption(uid,peer)?.text).toBe('My unsent caption')
      fireEvent.click(screen.getByRole('button',{name:'Send message'}))
      await screen.findByText(/Synthetic pre-commit upload failure/)
      expect(readDirectAttachmentRecovery(uid,peer)).toBeNull()
      first.unmount()
      const blocked=render(<ConversationScreen {...props} isBlocked/>)
      expect(screen.queryByDisplayValue('My unsent caption')).not.toBeInTheDocument()
      blocked.rerender(<ConversationScreen {...props}/>)
      await screen.findByRole('region',{name:'Recovered attachment caption'})
      expect(screen.getByRole('textbox',{name:'Message'})).toHaveValue('My unsent caption')
      expect(screen.getByRole('button',{name:'Send message'})).toBeDisabled()
      fireEvent.change(screen.getByLabelText('Choose private attachment'),{target:{files:[new File(['test'],'new.txt',{type:'text/plain'})]}})
      expect(screen.getByRole('button',{name:'Send message'})).toBeEnabled()
      fireEvent.click(screen.getByRole('button',{name:'Remove attachment new.txt'}))
      expect(screen.getByRole('button',{name:'Send message'})).toBeDisabled()
      fireEvent.click(screen.getByRole('button',{name:'Keep as text message'}))
      expect(screen.getByRole('button',{name:'Send message'})).toBeEnabled()
      expect(readDirectCaption(uid,peer)).toBeNull()
      expect(localStorage.getItem(key)).toBe('My unsent caption')
      expect(upload).toHaveBeenCalledOnce();expect(runTransaction).not.toHaveBeenCalled();expect(writeBatch).not.toHaveBeenCalled()
    }finally{upload.mockRestore()}
  })
  it('does not let an old ordinary draft label override a recovered private caption',async()=>{
    const uid='caption-old',peer='caption-friend',key='chater:draft:'+uid+':'+createConversationId(uid,peer)
    localStorage.setItem(key,'Older ordinary text')
    saveDirectCaption(uid,peer,'Confirmed caption intent')
    render(<ConversationScreen currentUserId={uid} target={{uid:peer,username:peer,displayName:'Friend',photoURL:''}} isBlocked={false} onClose={vi.fn()} onBlock={vi.fn(async()=>undefined)} onUnblock={vi.fn(async()=>undefined)}/>)
    await screen.findByRole('region',{name:'Recovered attachment caption'})
    expect(screen.getByRole('textbox',{name:'Message'})).toHaveValue('Confirmed caption intent')
    expect(screen.getByRole('button',{name:'Send message'})).toBeDisabled()
    expect(screen.queryByDisplayValue('Older ordinary text')).not.toBeInTheDocument()
  })

  it('checks an interrupted direct attachment after remount without sending or uploading a second time',async()=>{
    const uid='file-owner',peer='file-peer',meta={fromCache:false,hasPendingWrites:false}
    const attachment={ticketId:'qa-file-lost',name:'note.txt',mime:'text/plain',size:4}
    const stamp=Timestamp.fromMillis(Date.now()-1000)
    const upload=vi.spyOn(attachmentApi,'uploadPrivateAttachment').mockResolvedValue(attachment)
    const view=()=> <ConversationScreen currentUserId={uid} target={{uid:peer,username:'file_peer',displayName:'File Peer',photoURL:''}} isBlocked={false} onClose={vi.fn()} onBlock={vi.fn(async()=>undefined)} onUnblock={vi.fn(async()=>undefined)}/>
    vi.mocked(onSnapshot).mockImplementation(((ref:unknown,options:unknown,onNext?:(s:unknown)=>void)=>{
      const next=(typeof options==='function'?options:onNext!) as (s:unknown)=>void
      const parts=(ref as {parts?:unknown[]}).parts
      if(parts?.slice(1).join('/')==='conversations/'+createConversationId(uid,peer))next({exists:()=>true,data:()=>({participants:[uid,peer]}),metadata:meta})
      else next({docs:[],empty:true,metadata:meta})
      return vi.fn()
    }) as never)
    const set=vi.fn(),update=vi.fn()
    vi.mocked(runTransaction).mockImplementationOnce((async(_db:unknown,fn:(tx:unknown)=>Promise<void>)=>{
      await fn({get:vi.fn().mockResolvedValueOnce({exists:()=>true,data:()=>({participants:[uid,peer]})}).mockResolvedValueOnce({exists:()=>false}),set,update});throw Error('lost file confirmation')
    }) as never)
    try{
      const first=render(view())
      fireEvent.change(screen.getByLabelText('Choose private attachment'),{target:{files:[new File(['test'],'note.txt',{type:'text/plain'})]}})
      fireEvent.change(screen.getByRole('textbox',{name:'Message'}),{target:{value:'File caption'}})
      fireEvent.click(screen.getByRole('button',{name:'Send message'}))
      await screen.findByText('Check an interrupted file send')
      expect(readDirectAttachmentRecovery(uid,peer)?.text).toBe('File caption')
      expect(set).toHaveBeenCalledTimes(1);first.unmount()
      render(view())
      expect(screen.getByText('Check an interrupted file send')).toBeInTheDocument()
      expect(screen.getByRole('button',{name:'Attach a file'})).toBeDisabled()
      vi.mocked(getDocFromServer).mockImplementation((async (ref:unknown)=>{
       const parts=(ref as unknown as {parts?:unknown[]}).parts
       return {metadata:meta,exists:()=>true,data:()=>parts?.at(-1)==='att_qa-file-lost'?{senderId:uid,recipientId:peer,attachment,text:'File caption',createdAt:stamp}:{participants:[uid,peer]}}
      }) as never)
      await waitFor(()=>expect(screen.getByRole('button',{name:'Check file message'})).toBeEnabled())
      fireEvent.click(screen.getByRole('button',{name:'Check file message'}))
      await screen.findByText('The original file message is confirmed. Nothing was sent again.')
      expect(readDirectAttachmentRecovery(uid,peer)).toBeNull();expect(upload).toHaveBeenCalledOnce();expect(set).toHaveBeenCalledTimes(1)
    }finally{upload.mockRestore();vi.mocked(getDocFromServer).mockReset().mockResolvedValue({exists:()=>false,data:()=>undefined} as never)}
  })

  it('opens separate read-only date search from direct message search without merging into the thread',async()=>{
    const meta={fromCache:false,hasPendingWrites:false}
    const timestamp=Timestamp.fromDate(new Date(2026,11,24,12)),recent=Timestamp.fromMillis(Date.now()-1000)
    let dateSubscriptions=0
    vi.mocked(onSnapshot).mockImplementation(((ref:unknown,opts:unknown,onNext?:(s:unknown)=>void)=>{
      const key=JSON.stringify(ref),next=(typeof opts==='function'?opts:onNext!) as (s:unknown)=>void
      if(key.includes('messages')&&key.includes('>=')){
        dateSubscriptions++;next({metadata:meta,docs:[{id:'old',metadata:meta,data:()=>({senderId:'other-user',text:'Historical date fixture',createdAt:timestamp})}]})
      }else if(key.includes('messages'))next({metadata:meta,docs:[{id:'new',metadata:meta,data:()=>({senderId:'signed-in-user',recipientId:'other-user',text:'Current chat',createdAt:recent})}]})
      else next({metadata:meta,docs:[],data:()=>({})})
      return vi.fn()
    }) as never)
    render(<ConversationScreen currentUserId="signed-in-user" target={{uid:'other-user',username:'other_user',displayName:'Other User',photoURL:''}} isBlocked={false} onClose={vi.fn()} onBlock={vi.fn(async()=>{})} onUnblock={vi.fn(async()=>{})}/>)
    await screen.findByText('Current chat')
    fireEvent.click(screen.getByRole('button',{name:'Chat options'}))
    fireEvent.click(screen.getByRole('menuitem',{name:'Search'}))
    fireEvent.click(screen.getByRole('button',{name:'Search message history'}))
    const panel=screen.getByRole('dialog',{name:'Search message history'})
    expect(dateSubscriptions).toBe(0)
    fireEvent.change(within(panel).getByLabelText('Message date'),{target:{value:'2026-12-24'}})
    fireEvent.click(within(panel).getByRole('button',{name:'Search date'}))
    expect(await within(panel).findByText('Historical date fixture')).toBeInTheDocument()
    expect(dateSubscriptions).toBe(1)
    expect(within(screen.getByRole('log')).queryByText('Historical date fixture')).not.toBeInTheDocument()
    expect(runTransaction).not.toHaveBeenCalled()
    const back=new Event('chater:android-back',{cancelable:true})
    act(()=>window.dispatchEvent(back))
    expect(back.defaultPrevented).toBe(true);expect(screen.queryByRole('dialog',{name:'Search message history'})).not.toBeInTheDocument()
    expect(screen.getByRole('textbox',{name:'Search messages'})).toBeInTheDocument()
  })
  it('loads direct history in confirmed 60-row ranges, preserves older edits and labels incomplete search/media/export',async()=>{
    const uid='history-owner',peer='history-peer',id=createConversationId(uid,peer)
    const stamp=new Timestamp(1700000000,123456000)
    const rowId=(n:number)=>'row-'+String(n).padStart(4,'0')
    const item=(n:number,overrides:Record<string,unknown>={},pending=false)=>({id:rowId(n),metadata:{hasPendingWrites:pending},data:()=>({senderId:peer,recipientId:uid,text:n===20?'Older link https://example.test/old':'Message '+n,createdAt:stamp,...(n===99?{replyToId:rowId(20)}:{}),...overrides})})
    const set=(docs:ReturnType<typeof item>[],fromCache=false,hasPendingWrites=false)=>({docs,metadata:{fromCache,hasPendingWrites}})
    const page=(top:number,bottom:number)=>Array.from({length:top-bottom+1},(_,i)=>item(top-i))
    type Listener={ref:unknown;next:(snapshot:unknown)=>void;error:(err:unknown)=>void;stop:ReturnType<typeof vi.fn>}
    const streams:Listener[]=[]
    const queryParts=(ref:unknown)=>(ref as {parts:unknown[]}).parts as {parts?:unknown[]}[]
    vi.mocked(onSnapshot).mockImplementation(((ref:unknown,options:unknown,next?:(snapshot:unknown)=>void,error?:(err:unknown)=>void)=>{
      const cb=(typeof options==='function'?options:next) as (s:unknown)=>void
      const key=JSON.stringify(ref)
      if(key.includes('"messages"')){
        const listener={ref,next:cb,error:error||vi.fn(),stop:vi.fn()};streams.push(listener);return listener.stop
      }
      if(key.includes('"pins"'))cb({exists:()=>true,data:()=>({messageId:rowId(20),pinnedBy:peer,pinnedAt:stamp}),metadata:{fromCache:false,hasPendingWrites:false}})
      else cb({docs:[],exists:()=>false,data:()=>({}),metadata:{fromCache:false,hasPendingWrites:false}})
      return vi.fn()
    }) as never)
    const download=vi.spyOn(chatExport,'downloadChatText').mockImplementation(()=>{})
    const props={currentUserId:uid,target:{uid:peer,username:peer,displayName:'History peer',photoURL:''},isBlocked:false,onClose:vi.fn(),onBlock:vi.fn(async()=>undefined),onUnblock:vi.fn(async()=>undefined)}
    try{
      const view=render(<ConversationScreen {...props}/>)
      const thread=screen.getByRole('log',{name:'Messages'})
      const count=()=>thread.querySelectorAll('[data-message-id]').length
      expect(streams).toHaveLength(1)
      expect(JSON.stringify(streams[0].ref)).toContain(id)
      expect(queryParts(streams[0].ref).at(-1)?.parts).toEqual([60])
      const recent=page(119,60)
      act(()=>streams[0].next(set(recent,true)))
      expect(count()).toBe(60);expect(streams).toHaveLength(1)
      expect(screen.getByRole('button',{name:'Connect to load older messages'})).toBeDisabled()
      act(()=>streams[0].next(set(recent,false,true)))
      expect(streams).toHaveLength(1)
      act(()=>streams[0].next(set(recent)))
      expect(streams).toHaveLength(2)
      expect(queryParts(streams[1].ref).at(-1)?.parts).toEqual([stamp,rowId(60)])
      // The rolling query's next result must not evict the confirmed boundary
      // before the fixed replacement has its server snapshot.
      act(()=>streams[0].next(set(page(120,61))))
      expect(thread.querySelector('[data-message-id="'+rowId(60)+'"]')).not.toBeNull()
      act(()=>streams[1].next(set(page(120,60),true)))
      expect(streams[0].stop).not.toHaveBeenCalled()
      act(()=>streams[1].next(set(page(120,60))))
      expect(streams[0].stop).toHaveBeenCalledTimes(1);expect(count()).toBe(61)
      expect(screen.getByText('Original message not loaded')).toBeInTheDocument()
      expect(screen.getByText(/Pinned message may be in older history/)).toBeInTheDocument()
      const openMenu=()=>fireEvent.click(screen.getByRole('button',{name:'Chat options'}))
      openMenu();fireEvent.click(screen.getByRole('menuitem',{name:'Search'}))
      fireEvent.change(screen.getByRole('textbox',{name:'Search messages'}),{target:{value:'Older link'}})
      expect(screen.getByText('No matches in loaded messages.')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button',{name:'Close message search'}))
      openMenu();fireEvent.click(screen.getByRole('menuitem',{name:'More'}))
      fireEvent.click(screen.getByRole('menuitem',{name:'Export visible chat (text only)'}))
      expect(download.mock.calls[0][0]).toContain('Currently loaded messages')
      expect(download.mock.calls[0][0]).not.toContain('Older link')
      expect(screen.getByText(/Older unloaded messages and media not included/)).toBeInTheDocument()
      openMenu();fireEvent.click(screen.getByRole('menuitem',{name:'More'}));fireEvent.click(screen.getByRole('menuitem',{name:'Media, links, and docs'}))
      const media=screen.getByRole('dialog',{name:'Media, links, and docs'})
      expect(within(media).getByText(/Showing items from loaded messages only/)).toBeInTheDocument()
      fireEvent.click(within(media).getByRole('button',{name:'Load older messages'}))
      expect(streams).toHaveLength(3)
      fireEvent.click(within(media).getByRole('button',{name:'Cancel loading older messages'}))
      expect(streams[2].stop).toHaveBeenCalledTimes(1)
      act(()=>streams[2].next(set(page(59,0))))
      expect(streams).toHaveLength(3);expect(count()).toBe(61)
      streams.splice(2,1)
      fireEvent.click(within(media).getByRole('button',{name:'Load older messages'}))
      expect(streams).toHaveLength(3);expect(queryParts(streams[2].ref).at(-2)?.parts).toEqual([stamp,rowId(60)])
      act(()=>streams[2].next(set(page(59,0),true)));expect(streams).toHaveLength(3)
      act(()=>streams[2].next(set(page(59,0))));expect(streams).toHaveLength(4)
      act(()=>streams[1].next(set([item(122),...page(120,60)])))
      act(()=>streams[3].next(set(page(59,0))))
      expect(count()).toBe(122);expect(thread.querySelector('[data-message-id="'+rowId(60)+'"]')).not.toBeNull()
      fireEvent.click(within(media).getByRole('button',{name:/^Links/}))
      expect(within(media).getByText('https://example.test/old')).toBeInTheDocument()
      fireEvent.click(within(media).getByRole('button',{name:'Close media browser'}))
      expect(screen.getByRole('button',{name:'Go to pinned message'})).toBeInTheDocument()
      expect(screen.queryByText('Original message not loaded')).not.toBeInTheDocument()
      act(()=>streams[3].next(set(page(59,0).map(d=>d.id===rowId(20)?item(20,{text:'',deletedAt:stamp}):d))))
      expect(screen.queryByText('This message was deleted')).not.toBeInTheDocument();expect(thread.querySelector('[data-message-id="'+rowId(20)+'"]')).toBeNull()
      expect(screen.queryByRole('button',{name:'Go to pinned message'})).not.toBeInTheDocument()
      expect(screen.queryByText('Older link https://example.test/old')).not.toBeInTheDocument()
      act(()=>streams[3].next(set(page(59,0).filter(d=>d.id!==rowId(20)))))
      expect(thread.querySelector('[data-message-id="'+rowId(20)+'"]')).toBeNull()
      expect(screen.queryByText(/Pinned message may be in older history/)).not.toBeInTheDocument()
      // Access loss invalidates all loaded ranges and ignores late callbacks.
      act(()=>streams[1].error({code:'permission-denied'}))
      expect(count()).toBe(0);expect(screen.getByRole('button',{name:'Retry history'})).toBeInTheDocument()
      act(()=>streams[3].next(set(page(59,0))));expect(count()).toBe(0)
      expect(streams[3].stop).toHaveBeenCalledTimes(1)
      view.unmount()
    }finally{download.mockRestore()}
  })

  it('keeps short histories live, renders pending outgoing rows and ignores callbacks after account change',async()=>{
    const stamp=new Timestamp(1700000000,1000)
    const a='first-owner',peer='peer',b='other-owner'
    const row=(id:string,senderId:string,recipientId:string,pending=false)=>({id,metadata:{hasPendingWrites:pending},data:()=>({senderId,recipientId,text:id,createdAt:pending?null:stamp})})
    const streams:{next:(s:unknown)=>void;stop:ReturnType<typeof vi.fn>}[]=[]
    vi.mocked(onSnapshot).mockImplementation(((ref:unknown,options:unknown,next?:(snapshot:unknown)=>void)=>{
      const cb=(typeof options==='function'?options:next) as (s:unknown)=>void
      if(JSON.stringify(ref).includes('"messages"')){const entry={next:cb,stop:vi.fn()};streams.push(entry);return entry.stop}
      cb({docs:[],exists:()=>false,data:()=>({}),metadata:{fromCache:false,hasPendingWrites:false}});return vi.fn()
    }) as never)
    const props={target:{uid:peer,username:'peer',displayName:'Peer',photoURL:''},isBlocked:false,onClose:vi.fn(),onBlock:vi.fn(async()=>undefined),onUnblock:vi.fn(async()=>undefined)}
    const first=render(<ConversationScreen {...props} currentUserId={a}/>)
    act(()=>streams[0].next({docs:[row('First private row',peer,a)],metadata:{fromCache:false,hasPendingWrites:false}}))
    expect(streams).toHaveLength(1)
    expect(screen.getByText('First private row')).toBeInTheDocument()
    expect(screen.queryByRole('button',{name:'Load older messages'})).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'Message actions'}))
    fireEvent.click(screen.getByRole('button',{name:'Translate message'}))
    expect(screen.getByRole('dialog',{name:'Translate message'})).toBeInTheDocument()
    const back=new Event('chater:android-back',{cancelable:true})
    act(()=>window.dispatchEvent(back))
    expect(back.defaultPrevented).toBe(true)
    expect(screen.queryByRole('dialog',{name:'Translate message'})).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'Message actions'}))
    fireEvent.click(screen.getByRole('button',{name:'Translate message'}))
    act(()=>streams[0].next({docs:[{...row('First private row',peer,a),data:()=>({senderId:peer,recipientId:a,text:'Edited private row',createdAt:stamp})}],metadata:{fromCache:false,hasPendingWrites:false}}))
    expect(screen.queryByRole('dialog',{name:'Translate message'})).not.toBeInTheDocument()
    act(()=>streams[0].next({docs:[row('First private row',peer,a)],metadata:{fromCache:false,hasPendingWrites:false}}))

    act(()=>streams[0].next({docs:[row('Pending outgoing',a,peer,true),row('First private row',peer,a)],metadata:{fromCache:false,hasPendingWrites:true}}))
    expect(screen.getByText('Pending outgoing').closest('article')?.querySelector('[data-receipt]')).toHaveAttribute('data-receipt','pending')
    act(()=>streams[0].next({docs:[row('Pending outgoing',a,peer),row('First private row',peer,a)],metadata:{fromCache:false,hasPendingWrites:false}}))
    expect(screen.getByText('Pending outgoing').closest('article')?.querySelector('[data-receipt]')).toHaveAttribute('data-receipt','sent')
    first.unmount();expect(streams[0].stop).toHaveBeenCalledTimes(1)
    render(<ConversationScreen {...props} currentUserId={b}/>)
    act(()=>streams[0].next({docs:[row('First private row',peer,a)],metadata:{fromCache:false,hasPendingWrites:false}}))
    act(()=>streams[1].next({docs:[row('Other private row',peer,b),row('Wrong participant',peer,a)],metadata:{fromCache:false,hasPendingWrites:false}}))
    expect(screen.getByText('Other private row')).toBeInTheDocument()
    expect(screen.queryByText('First private row')).not.toBeInTheDocument()
    expect(screen.queryByText('Wrong participant')).not.toBeInTheDocument()
  })

  it('exposes reply, reaction, starring and local deletion on real message rows', async () => {
    vi.mocked(onSnapshot).mockImplementationOnce(((_ref: unknown, _options: unknown, next: (snapshot: unknown) => void) => {
      next({docs:[{id:'message-1',data:()=>({senderId:'other-user',recipientId:'signed-in-user',text:'A test message',createdAt:Date.now()})}]})
      return vi.fn()
    }) as never)
    render(<ConversationScreen currentUserId="signed-in-user" target={{uid:'other-user',username:'other_user',displayName:'Other User',photoURL:''}} isBlocked={false}
      onClose={vi.fn()} onBlock={vi.fn(async()=>undefined)} onUnblock={vi.fn(async()=>undefined)} />)
    await screen.findByText('A test message')
    fireEvent.click(screen.getByRole('button',{name:'Message actions'}))
    expect(screen.queryByRole('button',{name:'Edit message'})).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'Reply'}))
    expect(screen.getByText('Replying to Other User')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'Cancel reply or edit'}))
    fireEvent.click(screen.getByRole('button',{name:'Message actions'}))
    fireEvent.click(screen.getByRole('button',{name:'React 👍'}))
    await waitFor(()=>expect(updateDoc).toHaveBeenCalledWith(expect.anything(),{'reactions.signed-in-user':'👍'}))
    fireEvent.click(screen.getByRole('button',{name:'Message actions'}))
    fireEvent.click(screen.getByRole('button',{name:'Star message'}))
    fireEvent.click(screen.getByRole('button',{name:'Message actions'}))
    expect(screen.getByRole('button',{name:'Unstar message'})).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'Delete for me'}))
    expect(screen.queryByText('A test message')).not.toBeInTheDocument()
  })

  it('shows actual sent, delivered and read states and opens the expanded reaction picker', async () => {
    const now=Date.now()
    let presence:(snapshot:unknown)=>void=()=>undefined
    vi.mocked(onSnapshot).mockImplementationOnce(((_ref:unknown,_options:unknown,next:(s:unknown)=>void)=>{
      next({docs:[
        {id:'read',data:()=>({senderId:'signed-in-user',recipientId:'other-user',text:'Read message',createdAt:now-3000})},
        {id:'delivered',data:()=>({senderId:'signed-in-user',recipientId:'other-user',text:'Delivered message',createdAt:now-2000})},
        {id:'sent',data:()=>({senderId:'signed-in-user',recipientId:'other-user',text:'Sent message',createdAt:now-1000})},
        {id:'pending',metadata:{hasPendingWrites:true},data:()=>({senderId:'signed-in-user',recipientId:'other-user',text:'Pending message',createdAt:now})}
      ]});return vi.fn()
    }) as never)
    vi.mocked(onSnapshot).mockImplementation(((ref:unknown,options:unknown,next?:(s:unknown)=>void)=>{
      const cb=(typeof options==='function'?options:next) as (s:unknown)=>void
      if(JSON.stringify(ref).includes('"presence"'))presence=cb
      else cb({exists:()=>false,data:()=>({}),docs:[],metadata:{fromCache:false,hasPendingWrites:false}})
      return vi.fn()
    }) as never)
    render(<ConversationScreen currentUserId="signed-in-user" target={{uid:'other-user',username:'other_user',displayName:'Other User',photoURL:''}} isBlocked={false} onClose={vi.fn()} onBlock={vi.fn(async()=>undefined)} onUnblock={vi.fn(async()=>undefined)}/>)
    await screen.findByText('Read message')
    act(()=>presence({data:()=>({readAt:now-3000,readMessageId:'read',deliveredAt:now-2000,deliveredMessageId:'delivered'})}))
    for(const [name,state] of [['Read message','read'],['Delivered message','delivered'],['Sent message','sent'],['Pending message','pending']]){
      expect(screen.getByText(name).closest('article')?.querySelector('[data-receipt]')).toHaveAttribute('data-receipt',state)
    }
    fireEvent.contextMenu(screen.getByText('Read message').closest('article')!)
    fireEvent.click(screen.getByRole('button',{name:'More reactions'}))
    fireEvent.click(screen.getByRole('button',{name:'React 🔥'}))
    await waitFor(()=>expect(updateDoc).toHaveBeenCalledWith(expect.anything(),{'reactions.signed-in-user':'🔥'}))
  })

  it('keeps a synthetic sender delivered, not read, until the receiving row is presented outside overlays',async()=>{
    const now=Date.now(),a='sender',b='receiver'
    const old={id:'old',data:()=>({senderId:b,recipientId:a,text:'Old sent message',createdAt:now-3000}),metadata:{hasPendingWrites:false}}
    const incoming={id:'new',data:()=>({senderId:a,recipientId:b,text:'New inbound',createdAt:now}),metadata:{hasPendingWrites:false}}
    type FixtureSnapshot={docs:typeof old[];metadata:{fromCache:boolean;hasPendingWrites:boolean}}
    let snapshot:FixtureSnapshot={docs:[old],metadata:{fromCache:false,hasPendingWrites:false}}
    const messagesListeners:((snapshot:FixtureSnapshot)=>void)[]=[]
    let senderReceipt:(snapshot:unknown)=>void=()=>undefined
    let receipt:Record<string,unknown>={}
    let expose=false,disposition:'visible'|'hidden'='visible'
    let receiverRoot:HTMLElement|null=null
    const visibleState=vi.spyOn(document,'visibilityState','get').mockImplementation(()=>disposition)
    const geometry=vi.spyOn(HTMLElement.prototype,'getBoundingClientRect').mockImplementation(function(this:HTMLElement){
      if(this.classList.contains('conversation-thread'))return new DOMRect(0,100,360,500)
      if(this.classList.contains('chater-call-overlay'))return new DOMRect(0,0,360,700)
      if(this.dataset.messageId==='new')return new DOMRect(16,expose?430:700,200,50)
      return new DOMRect(0,0,100,30)
    })
    const originalHit=Object.getOwnPropertyDescriptor(document,'elementFromPoint')
    Object.defineProperty(document,'elementFromPoint',{configurable:true,value:()=>receiverRoot?.querySelector('[data-message-id="new"]')||null})
    const writes=vi.fn()
    const originalTransaction=vi.mocked(runTransaction).getMockImplementation()
    vi.mocked(onSnapshot).mockImplementation(((ref:{parts?:unknown[]},options:unknown,next?:(value:unknown)=>void)=>{
      const cb=(typeof options==='function'?options:next) as (value:unknown)=>void
      const key=JSON.stringify(ref)
      if(key.includes('"messages"')){messagesListeners.push(cb);cb(snapshot)}
      else if(key.includes('"conversations"')&&key.includes('"participants"'))cb({docs:[{id:createConversationId(a,b),data:()=>({participants:[a,b],lastMessageAt:now,lastMessageSenderId:a,lastMessageText:'New inbound'})}],metadata:{fromCache:false,hasPendingWrites:false}})
      else if(key.includes('"presence"')){if(ref.parts?.at(-1)===b)senderReceipt=cb;cb({data:()=>ref.parts?.at(-1)===b?receipt:{}})}
      else cb({docs:[],exists:()=>false,data:()=>({}),metadata:{fromCache:false}})
      return vi.fn()
    }) as never)
    vi.mocked(runTransaction).mockImplementation((async(_db:unknown,fn:(tr:unknown)=>Promise<void>)=>{
      await fn({get:async()=>({data:()=>receipt}),set:(_ref:unknown,patch:Record<string,unknown>)=>{writes(patch);receipt={...receipt,...patch};senderReceipt({data:()=>receipt})}})
    }) as never)
    const common={isBlocked:false,onClose:vi.fn(),onBlock:vi.fn(async()=>undefined),onUnblock:vi.fn(async()=>undefined)}
    const receiverProps={...common,currentUserId:b,target:{uid:a,username:a,displayName:'Sender',photoURL:''}}
    const senderProps={...common,currentUserId:a,target:{uid:b,username:b,displayName:'Receiver',photoURL:''}}
    const settle=async()=>{await act(async()=>{await new Promise(resolve=>setTimeout(resolve,60))})}
    let covering:HTMLElement|undefined
    try{
      const inbox=render(<ConversationList userId={b} filter="Unread" search="" onOpen={vi.fn()} onStartConversation={vi.fn()} onFindPeople={vi.fn()}/>)
      const unread=()=>within(inbox.container).queryByLabelText('Unread')
      expect(unread()).toBeInTheDocument()
      const receiver=render(<ConversationScreen {...receiverProps}/>)
      receiverRoot=receiver.container
      const rec=within(receiver.container)
      fireEvent.click(rec.getByRole('button',{name:'Message actions'}))
      fireEvent.click(rec.getByRole('button',{name:'Message info'}))
      expect(rec.getByRole('dialog',{name:'Message info'})).toBeInTheDocument()
      const sender=render(<ConversationScreen {...senderProps}/>)
      const sen=within(sender.container)
      snapshot={docs:[incoming,old],metadata:{fromCache:false,hasPendingWrites:false}}
      expose=true
      act(()=>messagesListeners.forEach(cb=>cb(snapshot)))
      // Simulate the independent receiver fetch acknowledgment; sender's
      // actual receipt UI must not turn accent merely because it was fetched.
      act(()=>{receipt={deliveredAt:now,deliveredMessageId:'new'};senderReceipt({data:()=>receipt})})
      await settle()
      expect(sen.getByText('New inbound').closest('article')?.querySelector('[data-receipt]')).toHaveAttribute('data-receipt','delivered')
      expect(writes).not.toHaveBeenCalled()
      expect(unread()).toBeInTheDocument()
      snapshot={...snapshot,metadata:{fromCache:true,hasPendingWrites:false}}
      act(()=>messagesListeners.forEach(cb=>cb(snapshot)))
      fireEvent.click(rec.getByRole('button',{name:'Close message info'}))
      await settle();expect(writes).not.toHaveBeenCalled();expect(unread()).toBeInTheDocument()
      expose=false
      snapshot={...snapshot,metadata:{fromCache:false,hasPendingWrites:false}}
      act(()=>messagesListeners.forEach(cb=>cb(snapshot)))
      await settle();expect(writes).not.toHaveBeenCalled();expect(unread()).toBeInTheDocument()
      // Near-bottom state alone is insufficient. A parent call covers the
      // geometry even after the row comes into view.
      covering=document.createElement('div');covering.className='chater-call-overlay'
      document.body.append(covering);expose=true
      fireEvent.scroll(rec.getByRole('log',{name:'Messages'}))
      await settle();expect(writes).not.toHaveBeenCalled();expect(unread()).toBeInTheDocument()
      disposition='hidden';covering.remove();document.dispatchEvent(new Event('visibilitychange'))
      await settle();expect(writes).not.toHaveBeenCalled();expect(unread()).toBeInTheDocument()
      disposition='visible'
      receiver.rerender(<ConversationScreen {...receiverProps} readReceiptsEnabled={false}/>)
      document.dispatchEvent(new Event('visibilitychange'))
      await settle();expect(writes).not.toHaveBeenCalled()
      await waitFor(()=>expect(unread()).not.toBeInTheDocument())
      expect(loadInbox(b)[a]).toMatchObject({readAt:now,forceUnread:false})
      expect(loadInbox(a)[b]).toBeUndefined()
      expect(sen.getByText('New inbound').closest('article')?.querySelector('[data-receipt]')).toHaveAttribute('data-receipt','delivered')
      receiver.rerender(<ConversationScreen {...receiverProps} readReceiptsEnabled/>)
      await waitFor(()=>expect(writes).toHaveBeenCalledWith({readAt:now,readMessageId:'new'}))
      expect(sen.getByText('New inbound').closest('article')?.querySelector('[data-receipt]')).toHaveAttribute('data-receipt','read')
      document.dispatchEvent(new Event('visibilitychange'));fireEvent.scroll(rec.getByRole('log',{name:'Messages'}))
      await settle();expect(writes).toHaveBeenCalledTimes(1)
    }finally{
      covering?.remove();geometry.mockRestore();visibleState.mockRestore()
      if(originalTransaction)vi.mocked(runTransaction).mockImplementation(originalTransaction)
      if(originalHit)Object.defineProperty(document,'elementFromPoint',originalHit);else Reflect.deleteProperty(document,'elementFromPoint')
    }
  })

  it('keeps an opened inbox row unread when the message subscription is denied',async()=>{
    const now=Date.now(),uid='receiver-failure',peer='sender-failure'
    vi.mocked(onSnapshot).mockImplementation(((ref:unknown,options:unknown,next?: (snapshot:unknown)=>void,error?:()=>void)=>{
      const cb=(typeof options==='function'?options:next) as (snapshot:unknown)=>void
      const key=JSON.stringify(ref)
      if(key.includes('"conversations"')&&key.includes('"participants"'))cb({docs:[{id:createConversationId(uid,peer),data:()=>({participants:[uid,peer],lastMessageAt:now,lastMessageSenderId:peer,lastMessageText:'Unread before failed load'})}],metadata:{fromCache:false}})
      else if(key.includes('"messages"'))error?.()
      else if(key.includes('"conversations"')&&key.includes(createConversationId(uid,peer))&&!key.includes('"presence"')&&typeof options==='function')next?.({code:'permission-denied'})
      else cb({docs:[],exists:()=>false,data:()=>({}),metadata:{fromCache:false}})
      return vi.fn()
    }) as never)
    const inbox=render(<ConversationList userId={uid} filter="Unread" search="" onOpen={vi.fn()} onStartConversation={vi.fn()} onFindPeople={vi.fn()}/>)
    const dot=()=>within(inbox.container).queryByLabelText('Unread')
    expect(dot()).toBeInTheDocument()
    const thread=render(<ConversationScreen currentUserId={uid} target={{uid:peer,username:peer,displayName:'Synthetic sender',photoURL:''}} isBlocked={false} onClose={vi.fn()} onBlock={vi.fn(async()=>undefined)} onUnblock={vi.fn(async()=>undefined)}/>)
    await waitFor(()=>expect(within(thread.container).getByText(/conversation could not be loaded/i)).toBeInTheDocument())
    expect(dot()).toBeInTheDocument()
    expect(loadInbox(uid)[peer]?.readAt).toBeUndefined()
    expect(runTransaction).not.toHaveBeenCalled()
  })

  it('shows a server-confirmed shared pin in a direct chat and jumps to the original message',async()=>{
    const now=Date.now()
    let pinCallback:(snapshot:unknown)=>void=()=>undefined
    let messageCallback:(snapshot:unknown)=>void=()=>undefined
    const message={senderId:'other-user',recipientId:'signed-in-user',text:'Important directions',createdAt:now-5000}
    vi.mocked(onSnapshot).mockImplementation(((ref:unknown,options:unknown,next?: (snapshot:unknown)=>void)=>{
      const cb=(typeof options==='function'?options:next) as (snapshot:unknown)=>void
      const key=JSON.stringify(ref)
      if(key.includes('"pins"')){pinCallback=cb;cb({exists:()=>false,metadata:{fromCache:false}})}
      else if(key.includes('"messages"')){messageCallback=cb;cb({docs:[{id:'one',data:()=>message}]})}
      else cb({docs:[],data:()=>({}),metadata:{fromCache:false}})
      return vi.fn()
    }) as never)
    render(<ConversationScreen currentUserId="signed-in-user" target={{uid:'other-user',username:'other_user',displayName:'Other User',photoURL:''}} isBlocked={false} onClose={vi.fn()} onBlock={vi.fn(async()=>undefined)} onUnblock={vi.fn(async()=>undefined)}/>)
    await screen.findByText('Important directions')
    fireEvent.click(screen.getByRole('button',{name:'Message actions'}))
    const pinButton=await screen.findByRole('button',{name:'Pin for both'})
    expect(pinButton).toBeEnabled()
    const writes=vi.fn()
    vi.mocked(runTransaction).mockImplementationOnce((async(_db:unknown,fn:(tx:unknown)=>Promise<void>)=>fn({get:async()=>({exists:()=>false}),set:writes})) as never)
    fireEvent.click(pinButton)
    await waitFor(()=>expect(writes).toHaveBeenCalledWith(expect.anything(),{messageId:'one',pinnedBy:'signed-in-user',pinnedAt:'SERVER_TIMESTAMP'}))
    expect(screen.queryByRole('region',{name:'Pinned message'})).not.toBeInTheDocument()
    act(()=>pinCallback({exists:()=>true,data:()=>({messageId:'one',pinnedBy:'signed-in-user',pinnedAt:now}),metadata:{fromCache:false}}))
    expect(screen.getByRole('region',{name:'Pinned message'})).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'Go to pinned message'}))
    expect(screen.getAllByText('Important directions').find(e=>e.closest('article'))?.closest('article')).toHaveClass('chat-message-highlight')
    act(()=>messageCallback({docs:[{id:'one',data:()=>({...message,text:'',deletedAt:now})}]}))
    expect(screen.queryByRole('region',{name:'Pinned message'})).not.toBeInTheDocument()
  })

  it('shows online and last seen from confirmed availability while preserving typing and block privacy',async()=>{
    const now=Date.now()
    let availability:(snapshot:unknown)=>void=()=>undefined
    vi.mocked(onSnapshot).mockImplementation(((ref:unknown,options:unknown,next?: (snapshot:unknown)=>void)=>{
      const callback=(typeof options==='function'?options:next) as (snapshot:unknown)=>void
      const key=JSON.stringify(ref)
      if(key.includes('"availability"')){availability=callback;callback({docs:[],metadata:{fromCache:false}})}
      else if(key.includes('"messages"'))callback({metadata:{fromCache:false,hasPendingWrites:false},docs:[{id:'hello',data:()=>({senderId:'other-user',recipientId:'signed-in-user',text:'Hello from peer',createdAt:now-1000})}]})
      else callback({data:()=>({}),docs:[]})
      return vi.fn()
    }) as never)
    const props={currentUserId:'signed-in-user',target:{uid:'other-user',username:'other_user',displayName:'Other User',photoURL:''},isBlocked:false,onClose:vi.fn(),onBlock:vi.fn(async()=>undefined),onUnblock:vi.fn(async()=>undefined)}
    const view=render(<ConversationScreen {...props}/>)
    await screen.findByText('Hello from peer')
    const signal=(online:boolean,stamp:number,fromCache=false)=>({metadata:{fromCache},docs:[{data:()=>({online,lastSeenAt:stamp})}]})
    act(()=>availability(signal(true,now)))
    expect(screen.getByText('online',{exact:true})).toBeInTheDocument()
    act(()=>availability(signal(false,now-5000)))
    expect(screen.getByText(/last seen today at/i)).toBeInTheDocument()
    act(()=>availability(signal(true,now,true)))
    expect(screen.queryByText('online',{exact:true})).not.toBeInTheDocument()
    expect(screen.getByText('last seen unavailable')).toBeInTheDocument()
    act(()=>availability(signal(true,now)))
    view.rerender(<ConversationScreen {...props} isBlocked/>)
    expect(screen.queryByText('online',{exact:true})).not.toBeInTheDocument()
  })

  it('shows date separators, reply navigation and reaction details in a direct conversation', async () => {
    const now=Date.now()
    vi.mocked(onSnapshot).mockImplementationOnce(((_ref:unknown,_options:unknown,next:(s:unknown)=>void)=>{
      next({docs:[
        {id:'reply',data:()=>({senderId:'other-user',recipientId:'signed-in-user',text:'My answer',replyToId:'first',createdAt:now})},
        {id:'first',data:()=>({senderId:'signed-in-user',recipientId:'other-user',text:'Original question',createdAt:now-1000,reactions:{'signed-in-user':'👍','other-user':'👍'}})}
      ]});return vi.fn()
    }) as never)
    render(<ConversationScreen currentUserId="signed-in-user" target={{uid:'other-user',username:'other_user',displayName:'Other User',photoURL:''}} isBlocked={false} onClose={vi.fn()} onBlock={vi.fn(async()=>undefined)} onUnblock={vi.fn(async()=>undefined)}/>)
    expect(await screen.findByText('Today')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'You Original question'}))
    expect(screen.getAllByText('Original question')[0].closest('article')).toHaveClass('chat-message-highlight')
    const pill=screen.getByRole('button',{name:'Message reactions'})
    pill.focus();fireEvent.click(pill)
    let details=screen.getByRole('dialog',{name:'Message reactions'})
    expect(details).toHaveAttribute('aria-modal','true')
    expect(within(details).getByText('Other User')).toBeInTheDocument()
    const close=within(details).getByRole('button',{name:'Close reactions'})
    expect(close).toHaveFocus()
    fireEvent.keyDown(close,{key:'Tab',shiftKey:true})
    expect(within(details).getByRole('button',{name:'Remove'})).toHaveFocus()
    fireEvent.keyDown(document.activeElement!,{key:'Tab'})
    expect(close).toHaveFocus()
    fireEvent.keyDown(close,{key:'Escape'})
    await waitFor(()=>expect(pill).toHaveFocus())
    expect(screen.queryByRole('dialog',{name:'Message reactions'})).toBeNull()
    fireEvent.click(pill);details=screen.getByRole('dialog',{name:'Message reactions'})
    fireEvent.click(within(details).getByRole('button',{name:'Remove'}))
    await waitFor(()=>expect(updateDoc).toHaveBeenCalledWith(expect.anything(),{'reactions.signed-in-user':'DELETE_FIELD'}))
  })

  it('returns focus from direct message info and safely cancels keyboard deletion',async()=>{
    const now=Date.now()
    vi.mocked(onSnapshot).mockImplementationOnce(((_ref:unknown,_options:unknown,next:(s:unknown)=>void)=>{
      next({docs:[{id:'own',data:()=>({senderId:'signed-in-user',recipientId:'other-user',text:'Do not delete',createdAt:now-1000})}]});return vi.fn()
    }) as never)
    render(<ConversationScreen currentUserId="signed-in-user" target={{uid:'other-user',username:'other_user',displayName:'Other User',photoURL:''}} isBlocked={false} onClose={vi.fn()} onBlock={vi.fn(async()=>undefined)} onUnblock={vi.fn(async()=>undefined)}/>)
    await screen.findByText('Do not delete')
    const opener=screen.getByRole('button',{name:'Message actions'})
    opener.focus();fireEvent.click(opener);fireEvent.click(screen.getByRole('button',{name:'Message info'}))
    const close=screen.getByRole('button',{name:'Close message info'})
    expect(close).toHaveFocus()
    fireEvent.keyDown(close,{key:'Escape'})
    await waitFor(()=>expect(opener).toHaveFocus())
    fireEvent.click(opener);fireEvent.click(screen.getByRole('button',{name:'Delete for everyone'}))
    const dialog=screen.getByRole('dialog',{name:'Confirm delete for everyone'})
    const cancel=within(dialog).getByRole('button',{name:'Cancel'})
    expect(cancel).toHaveFocus()
    fireEvent.keyDown(cancel,{key:'Tab',shiftKey:true})
    const deleteButton=within(dialog).getByRole('button',{name:'Delete message'})
    expect(deleteButton).toHaveFocus()
    fireEvent.keyDown(deleteButton,{key:'Tab'})
    expect(cancel).toHaveFocus()
    fireEvent.keyDown(cancel,{key:'Escape'})
    await waitFor(()=>expect(opener).toHaveFocus())
    expect(screen.queryByRole('dialog',{name:'Confirm delete for everyone'})).toBeNull()
    expect(screen.getByText('Do not delete')).toBeInTheDocument()
    let rejectDeletion!:(error:Error)=>void
    vi.mocked(runTransaction).mockImplementationOnce((()=>new Promise((_resolve,reject)=>{rejectDeletion=reject})) as never)
    fireEvent.click(opener);fireEvent.click(screen.getByRole('button',{name:'Delete for everyone'}))
    const pending=screen.getByRole('dialog',{name:'Confirm delete for everyone'})
    fireEvent.click(within(pending).getByRole('button',{name:'Delete message'}))
    expect(pending).toHaveAttribute('aria-busy','true')
    expect(within(pending).getByRole('button',{name:'Cancel'})).toBeDisabled()
    fireEvent.keyDown(window,{key:'Escape'})
    const back=new Event('chater:android-back',{cancelable:true})
    act(()=>window.dispatchEvent(back))
    expect(back.defaultPrevented).toBe(true)
    expect(pending).toBeInTheDocument()
    await act(async()=>rejectDeletion(Error('synthetic failure')))
    expect(within(pending).getByRole('alert')).toHaveTextContent('Could not delete')
    expect(within(pending).getByRole('button',{name:'Cancel'})).toBeEnabled()
    fireEvent.keyDown(window,{key:'Escape'})
    await waitFor(()=>expect(opener).toHaveFocus())
  })

  it('lets the recipient block a sender from the conversation screen', async () => {
    const onBlock = vi.fn(async () => undefined)
    const target = { uid: 'other-user', username: 'other_user', displayName: 'Other User', photoURL: '' }
    render(<ConversationScreen
      currentUserId="signed-in-user"
      target={target}
      isBlocked={false}
      onClose={vi.fn()}
      onBlock={onBlock}
      onUnblock={vi.fn(async () => undefined)}
    />)
    expect(await screen.findByText('No messages yet')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Chat options' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Block' }))
    fireEvent.click(screen.getByRole('button', { name: 'Block account' }))
    await waitFor(() => expect(onBlock).toHaveBeenCalledWith('other-user'))
  })

  it('uses the private account mute control and reflects confirmed mute state in chat options',async()=>{
    const target={uid:'other-user',username:'other_user',displayName:'Other User',photoURL:''}
    const changeMute=vi.fn(async()=>undefined)
    const props={currentUserId:'signed-in-user',target,isBlocked:false,onClose:vi.fn(),onBlock:vi.fn(async()=>undefined),onUnblock:vi.fn(async()=>undefined)}
    const {rerender}=render(<ConversationScreen {...props} directMutes={{ready:true,pendingPeer:'',isMuted:()=>false,changeMute}}/>)
    await screen.findByText('No messages yet')
    fireEvent.click(screen.getByRole('button',{name:'Chat options'}))
    fireEvent.click(screen.getByRole('menuitem',{name:'Mute notifications'}))
    await waitFor(()=>expect(changeMute).toHaveBeenCalledWith('other-user',true))
    await screen.findByText('Chat alerts muted.')
    rerender(<ConversationScreen {...props} directMutes={{ready:true,pendingPeer:'',isMuted:()=>true,changeMute}}/>)
    fireEvent.click(screen.getByRole('button',{name:'Chat options'}))
    fireEvent.click(screen.getByRole('menuitem',{name:'Unmute notifications'}))
    await waitFor(()=>expect(changeMute).toHaveBeenCalledWith('other-user',false))
  })

  it('shows the WhatsApp-style chat menu with its More submenu and contact search', async () => {
    const target = { uid: 'other-user', username: 'other_user', displayName: 'Other User', photoURL: '' }
    render(<ConversationScreen
      currentUserId="signed-in-user"
      target={target}
      isBlocked={false}
      onClose={vi.fn()}
      onBlock={vi.fn(async () => undefined)}
      onUnblock={vi.fn(async () => undefined)}
    />)

    await screen.findByText('No messages yet')
    fireEvent.click(screen.getByRole('button', { name: 'Chat options' }))
    expect(screen.getByRole('menuitem', { name: 'View contact' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Search' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Report' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Mute notifications' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Chat theme' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('menuitem', { name: 'Search' }))
    expect(screen.getByRole('textbox', { name: 'Search messages' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Close message search' }))

    fireEvent.click(screen.getByRole('button', { name: 'Chat options' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'More' }))
    expect(screen.getByRole('menuitem', { name: 'Media, links, and docs' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Clear chat' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Export visible chat (text only)' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Add shortcut' })).toBeInTheDocument()
  })

  it('exports confirmed visible direct chat only, independently of starred and search filters',async()=>{
    const chatId=createConversationId('signed-in-user','other-user')
    const now=Date.now()
    localStorage.setItem('chater:message-actions:signed-in-user:'+chatId,JSON.stringify({hidden:['hidden'],starred:['starred']}))
    localStorage.setItem('chater:chat-cleared-at:'+chatId,String(now-10000))
    let emit:(snapshot:unknown)=>void=()=>undefined
    const docs=[
      ['cleared','Cleared secret',now-10000],['hidden','Hidden secret',now-9000],
      ['starred','Starred visible',now-8000],['plain','Unstarred visible',now-7000],
      ['pending','Pending secret',now-6000]
    ].map(([id,text,createdAt])=>({id,metadata:{hasPendingWrites:id==='pending'},data:()=>({senderId:'signed-in-user',recipientId:'other-user',text,createdAt})})).reverse()
    vi.mocked(onSnapshot).mockImplementation(((ref:unknown,options:unknown,next?:(snapshot:unknown)=>void)=>{
      const callback=(typeof options==='function'?options:next) as (snapshot:unknown)=>void
      if(JSON.stringify(ref).includes('"messages"')){
        expect(options).toEqual({includeMetadataChanges:true})
        emit=callback;callback({docs,metadata:{fromCache:true}})
      }else callback({docs:[],data:()=>({}),exists:()=>false,metadata:{fromCache:false}})
      return vi.fn()
    }) as never)
    const download=vi.spyOn(chatExport,'downloadChatText').mockImplementation(()=>{})
    try{
      render(<ConversationScreen currentUserId="signed-in-user" target={{uid:'other-user',username:'friend',displayName:'Friend',photoURL:''}} isBlocked={false} onClose={vi.fn()} onBlock={vi.fn(async()=>undefined)} onUnblock={vi.fn(async()=>undefined)}/>)
      await screen.findByText('Starred visible')
      const exportMenu=()=>{
        fireEvent.click(screen.getByRole('button',{name:'Chat options'}))
        fireEvent.click(screen.getByRole('menuitem',{name:'More'}))
        fireEvent.click(screen.getByRole('menuitem',{name:'Export visible chat (text only)'}))
      }
      exportMenu()
      expect(screen.getByText(/wait for the chat to sync/)).toBeInTheDocument()
      expect(download).not.toHaveBeenCalled()
      act(()=>emit({docs,metadata:{fromCache:false}}))
      fireEvent.click(screen.getByRole('button',{name:'Chat options'}))
      fireEvent.click(screen.getByRole('menuitem',{name:'Starred messages'}))
      expect(screen.queryByText('Unstarred visible')).not.toBeInTheDocument()
      exportMenu()
      expect(download).toHaveBeenCalledTimes(1)
      const [text,filename]=download.mock.calls[0]
      expect(filename).toBe('chater-friend-chat.txt')
      expect(text).toContain('Starred visible')
      expect(text).toContain('Unstarred visible')
      expect(text).not.toMatch(/Cleared secret|Hidden secret|Pending secret/)
      fireEvent.click(screen.getByRole('button',{name:'Show all'}))
      fireEvent.click(screen.getByRole('button',{name:'Chat options'}))
      fireEvent.click(screen.getByRole('menuitem',{name:'Search'}))
      fireEvent.change(screen.getByRole('textbox',{name:'Search messages'}),{target:{value:'Unstarred visible'}})
      expect(screen.queryByText('Starred visible')).not.toBeInTheDocument()
      exportMenu()
      expect(download).toHaveBeenCalledTimes(2)
      expect(download.mock.calls[1][0]).toBe(text)
      act(()=>emit({docs,metadata:{fromCache:true}}))
      exportMenu()
      expect(download).toHaveBeenCalledTimes(2)
      expect(screen.getByText(/wait for the chat to sync/)).toBeInTheDocument()
      act(()=>emit({docs:[],metadata:{fromCache:false}}))
      exportMenu()
      expect(download).toHaveBeenCalledTimes(2)
      expect(screen.getByText(/no confirmed visible messages to export/)).toBeInTheDocument()
    }finally{download.mockRestore()}
  })

  it('localizes private chat controls and receipt labels while preserving raw message and draft content and focus',async()=>{
    const uid='signed-in-user',peer='other-user',metadata={fromCache:false,hasPendingWrites:false}
    const row={id:'fr-fixture',metadata,data:()=>({senderId:uid,recipientId:peer,text:'Delete for me',createdAt:Timestamp.fromMillis(Date.now()-1000)})}
    vi.mocked(onSnapshot).mockImplementation(((ref:unknown,options:unknown,next?:(snapshot:unknown)=>void)=>{
      const callback=(typeof options==='function'?options:next) as (snapshot:unknown)=>void
      callback(JSON.stringify(ref).includes('"messages"')?{docs:[row],metadata}:{docs:[],exists:()=>false,data:()=>undefined,metadata})
      return vi.fn()
    }) as never)
    const chat=<ConversationScreen currentUserId={uid} target={{uid:peer,username:'actual-user',displayName:'Read',photoURL:''}} isBlocked={false} onClose={vi.fn()} onBlock={vi.fn(async()=>undefined)} onUnblock={vi.fn(async()=>undefined)}/>
    const view=render(<InterfaceLanguageContext.Provider value="fr">{chat}</InterfaceLanguageContext.Provider>)
    await screen.findByText('Delete for me',{exact:true})
    expect(screen.getByRole('dialog',{name:'Discussion avec Read'})).toBeInTheDocument()
    expect(screen.getByLabelText('Envoyé')).toHaveAttribute('data-receipt','sent')
    const composer=screen.getByRole('textbox',{name:'Message'})
    expect(composer).toHaveAttribute('placeholder','Écrire un message…')
    fireEvent.change(composer,{target:{value:'Do not translate this draft'}})
    expect(screen.getByRole('button',{name:'Envoyer le message'})).toBeInTheDocument()
    const actions=screen.getByRole('button',{name:'Actions du message'})
    actions.focus()
    fireEvent.click(actions)
    const sheet=screen.getByRole('dialog',{name:'Actions du message'})
    expect(within(sheet).getByRole('button',{name:'Supprimer pour moi'})).toBeInTheDocument()
    expect(within(sheet).getByRole('button',{name:'Répondre'})).toBeInTheDocument()
    fireEvent.click(within(sheet).getByRole('button',{name:'Annuler'}))
    await waitFor(()=>expect(actions).toHaveFocus())
    fireEvent.click(screen.getByRole('button',{name:'Options de discussion'}))
    fireEvent.click(screen.getByRole('menuitem',{name:'Plus'}))
    expect(screen.getByRole('menuitem',{name:'Exporter par date'})).toBeInTheDocument()
    view.rerender(<InterfaceLanguageContext.Provider value="en">{chat}</InterfaceLanguageContext.Provider>)
    expect(screen.getByRole('button',{name:'Chat options'})).toBeInTheDocument()
    expect(screen.getByRole('textbox',{name:'Message'})).toHaveValue('Do not translate this draft')
    expect(screen.getByText('Delete for me',{exact:true})).toBeInTheDocument()
  })

  it('exports recent server-confirmed history beyond loaded rows only on explicit action, and cancels on close',async()=>{
    const uid='signed-in-user',peer='other-user',id=createConversationId(uid,peer)
    const metadata={fromCache:false,hasPendingWrites:false}
    const base=new Date(2026,10,1,12).getTime()
    const row=(key:string,text:string,stamp:number)=>({id:key,metadata,data:()=>({senderId:uid,recipientId:peer,text,createdAt:Timestamp.fromMillis(base+stamp)})})
    vi.mocked(onSnapshot).mockImplementation(((ref:unknown,options:unknown,next?:(snapshot:unknown)=>void)=>{
      const callback=(typeof options==='function'?options:next) as (snapshot:unknown)=>void
      callback(JSON.stringify(ref).includes('"messages"')?{docs:[row('loaded','Loaded',3000)],metadata}:{docs:[],exists:()=>false,data:()=>undefined,metadata})
      return vi.fn()
    }) as never)
    const priorAuth=vi.mocked(getAuth).getMockImplementation()
    vi.mocked(getAuth).mockReturnValue({currentUser:{uid}} as never)
    const docs=vi.mocked(getDocsFromServer),read=vi.mocked(getDocFromServer)
    const priorDocs=docs.getMockImplementation(),priorRead=read.getMockImplementation()
    const snapshot=(data?:unknown)=>({exists:()=>data!==undefined,data:()=>data,metadata}) as never
    docs.mockResolvedValue({docs:[row('loaded','Loaded',3000),row('hidden','Hidden on another device',2000),row('older','Older unloaded',1000)],metadata} as never)
    read.mockImplementation(async ref=>{
      const parts=(ref as unknown as {parts:unknown[]}).parts
      return parts.includes('hiddenMessageStates')?snapshot({scope:'direct',threadId:id,ids:['hidden']}):parts.includes('conversations')?snapshot({participants:[uid,peer]}):snapshot()
    })
    const download=vi.spyOn(chatExport,'downloadChatText').mockImplementation(()=>{})
    try{
      const view=render(<ConversationScreen currentUserId={uid} target={{uid:peer,username:'friend',displayName:'Friend',photoURL:''}} isBlocked={false} onClose={vi.fn()} onBlock={vi.fn(async()=>undefined)} onUnblock={vi.fn(async()=>undefined)}/>)
      await screen.findByText('Loaded')
      expect(screen.queryByText('Older unloaded')).not.toBeInTheDocument()
      const open=()=>{
        fireEvent.click(screen.getByRole('button',{name:'Chat options'}))
        fireEvent.click(screen.getByRole('menuitem',{name:'More'}))
        fireEvent.click(screen.getByRole('menuitem',{name:'Export recent history (up to 300)'}))
      }
      expect(download).not.toHaveBeenCalled()
      open()
      await waitFor(()=>expect(download).toHaveBeenCalledTimes(1))
      expect(download.mock.calls[0][0]).toContain('Older unloaded')
      expect(download.mock.calls[0][0]).not.toContain('Hidden on another device')
      const available=vi.spyOn(chatArchive,'archiveCryptoAvailable').mockReturnValue(true)
      const seal=vi.spyOn(chatArchive,'encryptChatArchive').mockResolvedValue(new Uint8Array([1,2,3]))
      const encrypted=vi.spyOn(chatArchive,'downloadEncryptedChatArchive').mockImplementation(()=>{})
      try{
        fireEvent.click(screen.getByRole('button',{name:'Chat options'}))
        fireEvent.click(screen.getByRole('menuitem',{name:'More'}))
        fireEvent.click(screen.getByRole('menuitem',{name:'Export encrypted archive'}))
        const dialog=screen.getByRole('dialog',{name:'Encrypted chat archive'})
        const localDay=new Date(base+3000)
        const day=localDay.getFullYear()+'-'+String(localDay.getMonth()+1).padStart(2,'0')+'-'+String(localDay.getDate()).padStart(2,'0')
        fireEvent.change(within(dialog).getByLabelText('Archive scope'),{target:{value:'dates'}})
        fireEvent.change(within(dialog).getByLabelText('From date'),{target:{value:day}})
        fireEvent.change(within(dialog).getByLabelText('Through date'),{target:{value:day}})
        fireEvent.change(within(dialog).getByLabelText('Archive passphrase',{exact:true}),{target:{value:'separate long passphrase'}})
        fireEvent.change(within(dialog).getByLabelText('Confirm archive passphrase'),{target:{value:'separate long passphrase'}})
        fireEvent.click(within(dialog).getByRole('button',{name:'Encrypt and download'}))
        await waitFor(()=>expect(encrypted).toHaveBeenCalledTimes(1))
        expect(seal.mock.calls[0][0]).toContain('Selected local calendar dates '+day+' through '+day)
        expect(seal.mock.calls[0][0]).toContain('Older unloaded')
        expect(seal.mock.calls[0][0]).not.toContain('Hidden on another device')
        expect(download).toHaveBeenCalledTimes(1)
        await waitFor(()=>expect(dialog).not.toBeInTheDocument())
        fireEvent.click(screen.getByRole('button',{name:'Chat options'}))
        fireEvent.click(screen.getByRole('menuitem',{name:'More'}))
        fireEvent.click(screen.getByRole('menuitem',{name:'Export encrypted archive'}))
        const second=screen.getByRole('dialog',{name:'Encrypted chat archive'})
        fireEvent.change(within(second).getByLabelText('Archive passphrase',{exact:true}),{target:{value:'separate long passphrase'}})
        fireEvent.change(within(second).getByLabelText('Confirm archive passphrase'),{target:{value:'separate long passphrase'}})
        seal.mockImplementationOnce(async()=>{
          read.mockResolvedValueOnce(snapshot({scope:'direct',threadId:id,ids:['hidden','older']}))
          return new Uint8Array([1,2,3])
        })
        fireEvent.click(within(second).getByRole('button',{name:'Encrypt and download'}))
        await within(second).findByText(/Could not prepare the archive/)
        expect(encrypted).toHaveBeenCalledTimes(1)
        expect(download).toHaveBeenCalledTimes(1)
        fireEvent.click(within(second).getByRole('button',{name:'Close'}))
      }finally{available.mockRestore();seal.mockRestore();encrypted.mockRestore()}
      fireEvent.click(screen.getByRole('button',{name:'Chat options'}))
      fireEvent.click(screen.getByRole('menuitem',{name:'More'}))
      fireEvent.click(screen.getByRole('menuitem',{name:'Export by date'}))
      const dateDialog=screen.getByRole('dialog',{name:'Export chat by date'})
      const date=new Date(base+3000)
      const localDay=date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0')
      fireEvent.change(within(dateDialog).getByLabelText('From date'),{target:{value:localDay}})
      fireEvent.change(within(dateDialog).getByLabelText('Through date'),{target:{value:localDay}})
      fireEvent.click(within(dateDialog).getByRole('button',{name:'Download text'}))
      await waitFor(()=>expect(download).toHaveBeenCalledTimes(2))
      expect(download.mock.calls[1][0]).toContain('Selected local calendar dates')
      expect(download.mock.calls[1][0]).toContain('Older unloaded')
      expect(download.mock.calls[1][0]).not.toContain('Hidden on another device')
      fireEvent.click(within(dateDialog).getByRole('button',{name:'Close'}))
      let finish!:(value:never)=>void
      docs.mockReturnValueOnce(new Promise(resolve=>{finish=resolve}))
      open();view.unmount()
      await act(async()=>finish({docs:[row('late','Late private text',1000)],metadata} as never))
      expect(download).toHaveBeenCalledTimes(2)
    }finally{
      download.mockRestore()
      if(priorAuth)vi.mocked(getAuth).mockImplementation(priorAuth)
      if(priorDocs)docs.mockImplementation(priorDocs)
      if(priorRead)read.mockImplementation(priorRead)
    }
  })

  it('opens the full contact profile from the chat menu and keeps chat theme controls available', async () => {
    const target = { uid: 'other-user', username: 'other_user', displayName: 'Other User', photoURL: '' }
    const onViewContact = vi.fn()
    render(<ConversationScreen
      currentUserId="signed-in-user"
      target={target}
      isBlocked={false}
      onClose={vi.fn()}
      onBlock={vi.fn(async () => undefined)}
      onUnblock={vi.fn(async () => undefined)}
      onViewContact={onViewContact}
    />)

    await screen.findByText('No messages yet')
    fireEvent.click(screen.getByRole('button', { name: 'Chat options' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'View contact' }))
    expect(onViewContact).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('region', { name: 'Contact information' })).not.toBeInTheDocument()
    expect(screen.queryByRole('menu', { name: 'Chat options menu' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Chat options' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Chat theme' }))
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Forest' }))
    expect(document.querySelector('.live-conversation-screen')).toHaveAttribute('data-chat-theme', 'forest')
  })

  it('uploads and saves a custom image theme for one personal conversation', async () => {
    const target = { uid: 'other-user', username: 'other_user', displayName: 'Other User', photoURL: '' }
    const imageUrl = 'https://chater-media.henrymeraldcompany.workers.dev/media/users/test-user/wallpapers/chats/conversation/background.png'
    const onWallpaperUpload = vi.fn(async () => imageUrl)
    render(<ConversationScreen
      currentUserId="signed-in-user"
      target={target}
      isBlocked={false}
      onClose={vi.fn()}
      onBlock={vi.fn(async () => undefined)}
      onUnblock={vi.fn(async () => undefined)}
      generalWallpaper="ocean"
      onWallpaperUpload={onWallpaperUpload}
    />)

    await screen.findByText('No messages yet')
    fireEvent.click(screen.getByRole('button', { name: 'Chat options' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Chat theme' }))
    const imageInput = screen.getByLabelText('Choose this chat wallpaper image')
    const file = new File(['personal wallpaper'], 'background.png', { type: 'image/png' })
    fireEvent.change(imageInput, { target: { files: [file] } })

    await waitFor(() => expect(onWallpaperUpload).toHaveBeenCalledWith(file, createConversationId('signed-in-user', 'other-user'),expect.any(AbortSignal)))
    await waitFor(() => expect(document.querySelector('.live-conversation-screen')).toHaveAttribute('data-chat-theme', 'custom'))
    expect(document.querySelector('.conversation-thread')?.getAttribute('style')).toContain(imageUrl)
    await waitFor(() => expect(setDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ theme: 'custom', imageUrl }),
      { merge: true }
    ))
  })


  it('keeps the newer per-chat preset when a slow image upload completes after close and reopen',async()=>{
    const uid='wallpaper-owner',peer='wallpaper-peer',conversation=createConversationId(uid,peer)
    const url='https://chater-media.henrymeraldcompany.workers.dev/media/users/'+uid+'/wallpapers/chats/'+conversation+'/old.png'
    let finish:(value:string)=>void=()=>undefined
    const upload=vi.fn<(_file:File,_id:string,_signal?:AbortSignal)=>Promise<string>>(()=>new Promise(resolve=>{finish=resolve}))
    const props={currentUserId:uid,target:{uid:peer,username:peer,displayName:'Wallpaper Peer',photoURL:''},isBlocked:false,onClose:vi.fn(),onBlock:vi.fn(async()=>undefined),onUnblock:vi.fn(async()=>undefined),onWallpaperUpload:upload}
    const baseline=vi.mocked(setDoc).getMockImplementation()
    let cloud:{theme:string,imageUrl:string}|null=null
    vi.mocked(setDoc).mockImplementation(async (ref,data)=>{
      if(JSON.stringify(ref).includes('chatPreferences'))cloud=data as typeof cloud
    })
    vi.mocked(getDoc).mockImplementation(async ref=>JSON.stringify(ref).includes('chatPreferences')?{exists:()=>!!cloud,data:()=>cloud,metadata:{fromCache:false,hasPendingWrites:false}} as never:{exists:()=>false} as never)
    const choose=()=>{fireEvent.click(screen.getByRole('button',{name:'Chat options'}));fireEvent.click(screen.getByRole('menuitem',{name:'Chat theme'}))}
    const file=new File(['synthetic old image'],'old.png',{type:'image/png'})
    try{
      const first=render(<ConversationScreen {...props}/>)
      fireEvent.change(screen.getByLabelText('Choose this chat wallpaper image'),{target:{files:[file]}})
      await waitFor(()=>expect(upload).toHaveBeenCalledTimes(1))
      expect(screen.getByRole('log',{name:'Messages'}).getAttribute('style')).toContain('data:image/png;base64,')
      first.unmount()
      const second=render(<ConversationScreen {...props}/>)
      choose()
      expect(screen.getByRole('menuitem',{name:'Retry wallpaper sync'})).toBeInTheDocument()
      fireEvent.click(screen.getByRole('menuitemradio',{name:'Forest'}))
      await waitFor(()=>expect(cloud).toMatchObject({theme:'forest',imageUrl:''}))
      await act(async()=>finish(url))
      expect(cloud).toMatchObject({theme:'forest',imageUrl:''})
      expect(localStorage.getItem('chater:chat-theme:'+uid+':'+conversation)).toBe('forest')
      expect(localStorage.getItem('chater:pending-wallpaper:'+uid+':'+conversation)).toBeNull()
      expect(upload.mock.calls[0]?.[2]?.aborted).toBe(true)
      second.unmount()
      render(<ConversationScreen {...props}/>)
      await waitFor(()=>expect(screen.getByRole('dialog',{name:'Conversation with Wallpaper Peer'})).toHaveAttribute('data-chat-theme','forest'))
      expect(screen.getByRole('log').getAttribute('style')||'').not.toContain(url)
    }finally{if(baseline)vi.mocked(setDoc).mockImplementation(baseline)}
  })

  it('retains a canceled preview for retry and isolates a different active account',async()=>{
    const uid='wallpaper-first',peer='wallpaper-peer',conversation=createConversationId(uid,peer)
    const oldUrl='https://chater-media.henrymeraldcompany.workers.dev/media/users/'+uid+'/wallpapers/chats/'+conversation+'/old.png'
    const newUrl=oldUrl.replace('old.png','new.png')
    let finish:(value:string)=>void=()=>undefined
    const upload=vi.fn<(_file:File,_id:string,_signal?:AbortSignal)=>Promise<string>>().mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve})).mockResolvedValueOnce(newUrl)
    const props={currentUserId:uid,target:{uid:peer,username:peer,displayName:'Wallpaper Peer',photoURL:''},isBlocked:false,onClose:vi.fn(),onBlock:vi.fn(async()=>undefined),onUnblock:vi.fn(async()=>undefined),onWallpaperUpload:upload}
    const first=render(<ConversationScreen {...props}/>)
    fireEvent.change(screen.getByLabelText('Choose this chat wallpaper image'),{target:{files:[new File(['synthetic image'],'image.png',{type:'image/png'})]}})
    await waitFor(()=>expect(upload).toHaveBeenCalledTimes(1))
    first.unmount()
    const other=render(<ConversationScreen {...props} currentUserId="wallpaper-second"/>)
    await act(async()=>finish(oldUrl))
    expect(screen.getByRole('log').getAttribute('style')||'').not.toContain('data:image')
    expect(setDoc).not.toHaveBeenCalledWith(expect.anything(),expect.objectContaining({theme:'custom',imageUrl:oldUrl}),expect.anything())
    expect(localStorage.getItem('chater:pending-wallpaper:'+uid+':'+conversation)).toContain('data:image/png;base64,')
    other.unmount()
    render(<ConversationScreen {...props}/>)
    fireEvent.click(screen.getByRole('button',{name:'Chat options'}));fireEvent.click(screen.getByRole('menuitem',{name:'Chat theme'}))
    fireEvent.click(screen.getByRole('menuitem',{name:'Retry wallpaper sync'}))
    await waitFor(()=>expect(screen.getByRole('log').getAttribute('style')).toContain(newUrl))
    expect(upload).toHaveBeenCalledTimes(2)
    expect(localStorage.getItem('chater:pending-wallpaper:'+uid+':'+conversation)).toBeNull()
  })

  it('does not let a late wallpaper preference read undo a newer removal',async()=>{
    const uid='wallpaper-stale',peer='wallpaper-peer',conversation=createConversationId(uid,peer)
    const url='https://chater-media.henrymeraldcompany.workers.dev/media/users/'+uid+'/wallpapers/chats/'+conversation+'/old.png'
    let finish:(value:unknown)=>void=()=>undefined
    localStorage.setItem('chater:chat-theme:'+uid+':'+conversation,'custom')
    localStorage.setItem('chater:chat-theme-image:'+uid+':'+conversation,url)
    vi.mocked(getDoc).mockImplementation(async ref=>JSON.stringify(ref).includes('chatPreferences')?new Promise(resolve=>{finish=resolve}) as never:{exists:()=>false} as never)
    render(<ConversationScreen currentUserId={uid} target={{uid:peer,username:peer,displayName:'Peer',photoURL:''}} isBlocked={false} onClose={vi.fn()} onBlock={vi.fn(async()=>undefined)} onUnblock={vi.fn(async()=>undefined)}/>)
    fireEvent.click(screen.getByRole('button',{name:'Chat options'}));fireEvent.click(screen.getByRole('menuitem',{name:'Chat theme'}))
    fireEvent.click(screen.getByRole('menuitem',{name:'Remove personal image'}))
    await act(async()=>finish({exists:()=>true,data:()=>({theme:'custom',imageUrl:url}),metadata:{fromCache:false,hasPendingWrites:false}}))
    expect(screen.getByRole('dialog',{name:'Conversation with Peer'})).toHaveAttribute('data-chat-theme','default')
    expect(localStorage.getItem('chater:chat-theme-image:'+uid+':'+conversation)).toBeNull()
    expect(screen.getByRole('log').getAttribute('style')||'').not.toContain(url)
  })

  it('retries only the per-chat preference write after the image was uploaded',async()=>{
    const uid='wallpaper-retry',peer='wallpaper-peer',conversation=createConversationId(uid,peer)
    const url='https://chater-media.henrymeraldcompany.workers.dev/media/users/'+uid+'/wallpapers/chats/'+conversation+'/image.png'
    const upload=vi.fn(async()=>url),baseline=vi.mocked(setDoc).getMockImplementation()
    let writes=0
    vi.mocked(setDoc).mockImplementation(async ref=>{if(JSON.stringify(ref).includes('chatPreferences')&&++writes===1)throw Error('Synthetic offline preference write')})
    try{
      const props={currentUserId:uid,target:{uid:peer,username:peer,displayName:'Peer',photoURL:''},isBlocked:false,onClose:vi.fn(),onBlock:vi.fn(async()=>undefined),onUnblock:vi.fn(async()=>undefined),onWallpaperUpload:upload}
      const view=render(<ConversationScreen {...props}/>)
      fireEvent.change(screen.getByLabelText('Choose this chat wallpaper image'),{target:{files:[new File(['image'],'image.png',{type:'image/png'})]}})
      await screen.findByText(/could not sync to your account/)
      expect(localStorage.getItem('chater:pending-wallpaper:'+uid+':'+conversation)).toContain(url)
      view.unmount()
      // A cache result cannot establish a confirmed remote preference even
      // when it exactly matches, so keep the URL-only retry available.
      vi.mocked(getDoc).mockImplementation(async ref=>JSON.stringify(ref).includes('chatPreferences')?{exists:()=>true,data:()=>({theme:'custom',imageUrl:url}),metadata:{fromCache:true,hasPendingWrites:false}} as never:{exists:()=>false} as never)
      render(<ConversationScreen {...props}/>)
      fireEvent.click(screen.getByRole('button',{name:'Chat options'}));fireEvent.click(screen.getByRole('menuitem',{name:'Chat theme'}))
      fireEvent.click(screen.getByRole('menuitem',{name:'Retry wallpaper sync'}))
      await screen.findByText(/saved to your Chater account/)
      expect(writes).toBe(2);expect(upload).toHaveBeenCalledTimes(1)
      expect(localStorage.getItem('chater:pending-wallpaper:'+uid+':'+conversation)).toBeNull()
    }finally{if(baseline)vi.mocked(setDoc).mockImplementation(baseline)}
  })

  it('ignores a late acknowledgment of an already enqueued wallpaper write after a newer preset',async()=>{
    const uid='wallpaper-writes',peer='wallpaper-peer',conversation=createConversationId(uid,peer)
    const url='https://chater-media.henrymeraldcompany.workers.dev/media/users/'+uid+'/wallpapers/chats/'+conversation+'/image.png'
    const upload=vi.fn(async()=>url),baseline=vi.mocked(setDoc).getMockImplementation()
    let ack:()=>void=()=>undefined
    const enqueued:string[]=[]
    vi.mocked(setDoc).mockImplementation(async (ref,data)=>{
      if(!JSON.stringify(ref).includes('chatPreferences'))return
      const theme=(data as {theme:string}).theme
      enqueued.push(theme)
      // Firestore queues writes from one SDK instance in invocation order;
      // simulate an acknowledgment delayed behind the subsequent local choice.
      if(theme==='custom')await new Promise<void>(resolve=>{ack=resolve})
    })
    try{
      render(<ConversationScreen currentUserId={uid} target={{uid:peer,username:peer,displayName:'Peer',photoURL:''}} isBlocked={false} onClose={vi.fn()} onBlock={vi.fn(async()=>undefined)} onUnblock={vi.fn(async()=>undefined)} onWallpaperUpload={upload}/>)
      fireEvent.change(screen.getByLabelText('Choose this chat wallpaper image'),{target:{files:[new File(['image'],'image.png',{type:'image/png'})]}})
      await waitFor(()=>expect(enqueued).toEqual(['custom']))
      fireEvent.click(screen.getByRole('button',{name:'Chat options'}));fireEvent.click(screen.getByRole('menuitem',{name:'Chat theme'}))
      fireEvent.click(screen.getByRole('menuitemradio',{name:'Rose'}))
      await waitFor(()=>expect(enqueued).toEqual(['custom','rose']))
      await act(async()=>ack())
      expect(screen.getByRole('dialog',{name:'Conversation with Peer'})).toHaveAttribute('data-chat-theme','rose')
      expect(localStorage.getItem('chater:pending-wallpaper:'+uid+':'+conversation)).toBeNull()
      expect(localStorage.getItem('chater:chat-theme-image:'+uid+':'+conversation)).toBeNull()
      expect(enqueued).toEqual(['custom','rose'])
    }finally{if(baseline)vi.mocked(setDoc).mockImplementation(baseline)}
  })

  it('uses Android Back to step through the chat options menu and its theme submenu', async () => {
    const target = { uid: 'other-user', username: 'other_user', displayName: 'Other User', photoURL: '' }
    render(<ConversationScreen
      currentUserId="signed-in-user"
      target={target}
      isBlocked={false}
      onClose={vi.fn()}
      onBlock={vi.fn(async () => undefined)}
      onUnblock={vi.fn(async () => undefined)}
    />)

    await screen.findByText('No messages yet')
    fireEvent.click(screen.getByRole('button', { name: 'Chat options' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Chat theme' }))
    expect(screen.getByRole('menuitemradio', { name: 'Forest' })).toBeInTheDocument()

    const submenuBack = new Event('chater:android-back', { cancelable: true })
    act(() => { window.dispatchEvent(submenuBack) })
    expect(submenuBack.defaultPrevented).toBe(true)
    expect(screen.getByRole('menuitem', { name: 'View contact' })).toBeInTheDocument()

    const menuBack = new Event('chater:android-back', { cancelable: true })
    act(() => { window.dispatchEvent(menuBack) })
    expect(menuBack.defaultPrevented).toBe(true)
    expect(screen.queryByRole('menu', { name: 'Chat options menu' })).not.toBeInTheDocument()
  })

  it('applies a confirmed remote clear to an open conversation but ignores a pending cutoff',async()=>{
    const stamp=Date.now(),uid='signed-in-user',peer='other-user'
    let cutoff:(s:unknown)=>void=()=>undefined
    const meta={fromCache:false,hasPendingWrites:false}
    vi.mocked(onSnapshot).mockImplementation(((ref:unknown,opts:unknown,next?:(s:unknown)=>void)=>{
      const cb=(typeof opts==='function'?opts:next) as (s:unknown)=>void
      const key=JSON.stringify(ref)
      if(key.includes('"inboxPreferences"')){cutoff=cb;cb({exists:()=>false,metadata:meta})}
      else if(key.includes('"messages"'))cb({metadata:meta,docs:[{id:'new',data:()=>({senderId:peer,recipientId:uid,text:'New stays',createdAt:stamp+1})},{id:'old',data:()=>({senderId:peer,recipientId:uid,text:'Old cleared',createdAt:stamp})}]})
      else cb({exists:()=>false,metadata:meta,data:()=>({}),docs:[]})
      return vi.fn()
    }) as never)
    render(<ConversationScreen currentUserId={uid} target={{uid:peer,username:'other_user',displayName:'Other User',photoURL:''}} isBlocked={false} onClose={vi.fn()} onBlock={vi.fn(async()=>undefined)} onUnblock={vi.fn(async()=>undefined)}/>)
    await screen.findByText('Old cleared')
    act(()=>cutoff({exists:()=>true,metadata:{...meta,hasPendingWrites:true},data:()=>({clearedThrough:Timestamp.fromMillis(stamp)})}))
    expect(screen.getByText('Old cleared')).toBeInTheDocument()
    act(()=>cutoff({exists:()=>true,metadata:meta,data:()=>({clearedThrough:Timestamp.fromMillis(stamp)})}))
    expect(screen.queryByText('Old cleared')).not.toBeInTheDocument()
    expect(screen.getByText('New stays')).toBeInTheDocument()
  })
  it('clears chat for the signed-in account only after server confirmation without deleting shared conversation', async () => {
    const stamp=Date.now()
    vi.mocked(getDocFromServer).mockResolvedValueOnce({exists:()=>true,data:()=>({clearedThrough:Timestamp.fromMillis(stamp)}),metadata:{fromCache:false,hasPendingWrites:false}} as never)
    const target = { uid: 'other-user', username: 'other_user', displayName: 'Other User', photoURL: '' }
    render(<ConversationScreen
      currentUserId="signed-in-user"
      target={target}
      isBlocked={false}
      onClose={vi.fn()}
      onBlock={vi.fn(async () => undefined)}
      onUnblock={vi.fn(async () => undefined)}
    />)

    await screen.findByText('No messages yet')
    fireEvent.click(screen.getByRole('button', { name: 'Chat options' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'More' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Clear chat' }))
    expect(screen.getByText(/other participant keeps their copy/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Clear chat' }))
    await waitFor(()=>expect(window.localStorage.getItem('chater:chat-cleared-at:signed-in-user:' + createConversationId('signed-in-user', 'other-user'))).toBe(String(stamp)))
    expect(window.localStorage.getItem('chater:chat-cleared-at:' + createConversationId('signed-in-user', 'other-user'))).toBeNull()
    expect(screen.getByRole('status')).toHaveTextContent('Chat cleared for your account')
    expect(deleteDoc).not.toHaveBeenCalled()
  })
})

describe('Chater Groups', () => {
  it('shows the same Scroll to bottom in a group chat and moves only the message log to the end',async()=>{
    const group={name:'Scroll Study',ownerId:'owner',adminOnly:false,memberIds:['owner','peer'],adminIds:['owner']}
    const meta={fromCache:false,hasPendingWrites:false}
    let notify:(s:unknown)=>void=()=>undefined
    const stamp=Date.now()
    const incoming=(id:string,ms:number)=>({id,metadata:meta,data:()=>({senderId:'peer',text:id,createdAt:ms})})
    const first=incoming('Earlier group message',stamp-3000)
    vi.mocked(onSnapshot).mockImplementation(((_ref:unknown,options:unknown,onNext?:(s:unknown)=>void)=>{
      const key=JSON.stringify(_ref),next=typeof options==='function'?options:onNext!
      if((_ref as {parts?:unknown[]}).parts?.slice(1).join('/')==='groups/scroll-grp'){next({metadata:meta,exists:()=>true,data:()=>group});return vi.fn()}
      if(key.includes('messages')){notify=next as (s:unknown)=>void;notify({metadata:meta,docs:[first]});return vi.fn()}
      const docs=key.includes('groupInvites')||key.includes('presence')?[]:[{id:'scroll-grp',data:()=>group}]
      next({metadata:meta,docs});return vi.fn()
    }) as never)
    render(<GroupsScreen uid="owner"/>)
    fireEvent.click(await screen.findByRole('button',{name:'Open group Scroll Study'}))
    const log=await screen.findByRole('log',{name:'Group messages'})
    await screen.findByText('Earlier group message')
    Object.defineProperties(log,{scrollHeight:{configurable:true,value:2800},clientHeight:{configurable:true,value:600}})
    log.scrollTop=2200;fireEvent.scroll(log)
    expect(screen.queryByRole('button',{name:'Scroll to bottom'})).not.toBeInTheDocument()
    log.scrollTop=400;fireEvent.scroll(log)
    const jump=screen.getByRole('button',{name:'Scroll to bottom'})
    expect(jump).not.toHaveAttribute('aria-description')
    await act(async()=>notify({metadata:meta,docs:[incoming('Group new 2',stamp-1000),incoming('Group new 1',stamp-2000),first]}))
    expect(screen.getByRole('button',{name:'Scroll to bottom'})).toHaveTextContent('2')
    expect(screen.getByRole('button',{name:'Scroll to bottom'})).toHaveAttribute('aria-description','2 new messages below')
    fireEvent.click(jump)
    expect(log.scrollTop).toBe(2200)
    expect(screen.queryByRole('button',{name:'Scroll to bottom'})).not.toBeInTheDocument()
  })

  it('exports only loaded group text after a fresh exact membership check, and cancels on access loss',async()=>{
    const meta={fromCache:false,hasPendingWrites:false}
    const group={name:'Study',ownerId:'owner',adminOnly:false,memberIds:['owner','peer'],adminIds:['owner']}
    const stamp=new Timestamp(1700000000,123456000)
    let groupWatch:(s:unknown)=>void=()=>{}
    const groupSnap=(memberIds=['owner','peer'])=>({metadata:meta,exists:()=>true,data:()=>({...group,memberIds})})
    const hiddenSnap={metadata:meta,exists:()=>true,data:()=>({scope:'group',threadId:'grp',ids:['remote-hidden']})}
    vi.mocked(onSnapshot).mockImplementation(((_ref:unknown,options:unknown,onNext?:(s:unknown)=>void)=>{
      const key=JSON.stringify(_ref),next=typeof options==='function'?options:onNext!
      if((_ref as {parts?:unknown[]}).parts?.slice(1).join('/')==='groups/grp'){groupWatch=next as (s:unknown)=>void;groupWatch(groupSnap());return vi.fn()}
      const docs=key.includes('messages')?[
        {id:'one',metadata:meta,data:()=>({senderId:'owner',text:'Visible group text',createdAt:stamp})},
        {id:'hidden',metadata:meta,data:()=>({senderId:'owner',text:'HIDDEN_SECRET',createdAt:stamp})},
        {id:'remote-hidden',metadata:meta,data:()=>({senderId:'owner',text:'REMOTE_HIDDEN_SECRET',createdAt:stamp})},
        {id:'pending',metadata:{hasPendingWrites:true},data:()=>({senderId:'peer',text:'PENDING_SECRET',createdAt:stamp})},
      ]:key.includes('groupInvites')||key.includes('presence')?[]:[{id:'grp',data:()=>group}]
      next({metadata:meta,docs});return vi.fn()
    }) as never)
    vi.mocked(getAuth).mockReturnValue({currentUser:{uid:'peer'}} as never)
    const server=vi.mocked(getDocFromServer)
    const download=vi.spyOn(chatExport,'downloadChatText').mockImplementation(()=>{})
    try{
      localStorage.setItem('chater:group-hidden:peer:grp',JSON.stringify(['hidden']))
      render(<GroupsScreen uid="peer"/>)
      fireEvent.click(await screen.findByRole('button',{name:'Open group Study'}))
      await screen.findByText('Visible group text')
      fireEvent.click(screen.getByRole('button',{name:'Group settings'}))
      server.mockResolvedValueOnce(hiddenSnap as never).mockResolvedValueOnce(groupSnap() as never)
      fireEvent.click(screen.getByRole('button',{name:'Export visible group chat (text only)'}))
      await waitFor(()=>expect(download).toHaveBeenCalledTimes(1))
      expect(server).toHaveBeenCalledWith(expect.objectContaining({parts:[expect.anything(),'groups','grp']}))
      expect(download.mock.calls[0][0]).toContain('Visible group text')
      expect(download.mock.calls[0][0]).not.toContain('HIDDEN_SECRET')
      expect(download.mock.calls[0][0]).not.toContain('REMOTE_HIDDEN_SECRET')
      expect(server).toHaveBeenCalledWith(expect.objectContaining({parts:[expect.anything(),'users','peer','hiddenMessageStates','group_grp']}))
      expect(download.mock.calls[0][0]).not.toContain('PENDING_SECRET')
      const available=vi.spyOn(chatArchive,'archiveCryptoAvailable').mockReturnValue(true)
      const seal=vi.spyOn(chatArchive,'encryptChatArchive').mockResolvedValue(new Uint8Array([4,5,6]))
      const encrypted=vi.spyOn(chatArchive,'downloadEncryptedChatArchive').mockImplementation(()=>{})
      try{
        const recentRow=(id:string,text:string)=>({id,metadata:meta,data:()=>({senderId:'owner',text,createdAt:stamp})})
        vi.mocked(getDocsFromServer).mockResolvedValueOnce({docs:[recentRow('one','Visible group text'),recentRow('remote-hidden','REMOTE_HIDDEN_SECRET'),recentRow('older','Older group text')],metadata:meta} as never)
        server.mockResolvedValueOnce(hiddenSnap as never).mockResolvedValueOnce(groupSnap() as never).mockResolvedValueOnce(hiddenSnap as never).mockResolvedValueOnce(groupSnap() as never)
        fireEvent.click(screen.getByRole('button',{name:'Export encrypted archive'}))
        const dialog=screen.getByRole('dialog',{name:'Encrypted chat archive'})
        const localDay=stamp.toDate()
        const day=localDay.getFullYear()+'-'+String(localDay.getMonth()+1).padStart(2,'0')+'-'+String(localDay.getDate()).padStart(2,'0')
        fireEvent.change(within(dialog).getByLabelText('Archive scope'),{target:{value:'dates'}})
        fireEvent.change(within(dialog).getByLabelText('From date'),{target:{value:day}})
        fireEvent.change(within(dialog).getByLabelText('Through date'),{target:{value:day}})
        fireEvent.change(within(dialog).getByLabelText('Archive passphrase',{exact:true}),{target:{value:'separate group passphrase'}})
        fireEvent.change(within(dialog).getByLabelText('Confirm archive passphrase'),{target:{value:'separate group passphrase'}})
        fireEvent.click(within(dialog).getByRole('button',{name:'Encrypt and download'}))
        await waitFor(()=>expect(encrypted).toHaveBeenCalledTimes(1))
        expect(seal.mock.calls[0][0]).toContain('Selected local calendar dates '+day+' through '+day)
        expect(seal.mock.calls[0][0]).toContain('Older group text')
        expect(seal.mock.calls[0][0]).not.toContain('REMOTE_HIDDEN_SECRET')
        expect(download).toHaveBeenCalledTimes(1)
        await waitFor(()=>expect(dialog).not.toBeInTheDocument())
        vi.mocked(getDocsFromServer).mockResolvedValueOnce({docs:[recentRow('one','Visible group text')],metadata:meta} as never)
        server.mockResolvedValueOnce(hiddenSnap as never).mockResolvedValueOnce(groupSnap() as never).mockResolvedValueOnce(hiddenSnap as never).mockResolvedValueOnce(groupSnap(['owner']) as never)
        fireEvent.click(screen.getByRole('button',{name:'Export encrypted archive'}))
        const second=screen.getByRole('dialog',{name:'Encrypted chat archive'})
        fireEvent.change(within(second).getByLabelText('Archive passphrase',{exact:true}),{target:{value:'separate group passphrase'}})
        fireEvent.change(within(second).getByLabelText('Confirm archive passphrase'),{target:{value:'separate group passphrase'}})
        fireEvent.click(within(second).getByRole('button',{name:'Encrypt and download'}))
        await within(second).findByText(/Could not prepare the archive/)
        expect(encrypted).toHaveBeenCalledTimes(1)
        expect(download).toHaveBeenCalledTimes(1)
        fireEvent.click(within(second).getByRole('button',{name:'Close'}))
      }finally{available.mockRestore();seal.mockRestore();encrypted.mockRestore()}
      server.mockResolvedValueOnce(hiddenSnap as never).mockResolvedValueOnce(groupSnap(['owner']) as never)
      fireEvent.click(screen.getByRole('button',{name:'Export visible group chat (text only)'}))
      await screen.findByText(/Could not verify group access/)
      expect(download).toHaveBeenCalledTimes(1)
      let finish:(s:never)=>void=()=>{}
      server.mockResolvedValueOnce(hiddenSnap as never).mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve}))
      fireEvent.click(screen.getByRole('button',{name:'Export visible group chat (text only)'}))
      expect(screen.getByRole('button',{name:'Checking group access…'})).toBeDisabled()
      await act(async()=>{groupWatch(groupSnap(['owner']));finish(groupSnap() as never)})
      expect(download).toHaveBeenCalledTimes(1)
      expect(screen.queryByRole('dialog',{name:'Group Study'})).not.toBeInTheDocument()
    }finally{download.mockRestore();vi.mocked(getAuth).mockReturnValue({} as never)}
  })
  it('restores an unsent group draft only in its own tab and never sends it automatically',async()=>{
    const meta={fromCache:false,hasPendingWrites:false}
    const group={name:'Draft Study',ownerId:'owner',adminOnly:false,memberIds:['owner','peer'],adminIds:['owner']}
    vi.mocked(onSnapshot).mockImplementation(((ref:unknown,options:unknown,onNext?:(s:unknown)=>void)=>{
      const key=JSON.stringify(ref),next=(typeof options==='function'?options:onNext!) as (s:unknown)=>void
      if((ref as {parts?:unknown[]}).parts?.slice(1).join('/')==='groups/draft-grp')next({metadata:meta,exists:()=>true,data:()=>group})
      else if(key.includes('messages'))next({metadata:meta,docs:[]})
      else if(key.includes('groups')&&key.includes('array-contains'))next({metadata:meta,docs:[{id:'draft-grp',data:()=>group}]})
      else next({metadata:meta,docs:[]})
      return vi.fn()
    }) as never)
    render(<GroupsScreen uid="peer"/>)
    fireEvent.click(await screen.findByRole('button',{name:'Open group Draft Study'}))
    const input=await screen.findByRole('textbox',{name:'Group message'})
    fireEvent.change(input,{target:{value:'Still writing'}})
    expect(readGroupDraft('peer','draft-grp')).toMatchObject({kind:'draft',text:'Still writing'})
    fireEvent.click(screen.getByRole('button',{name:'Back to groups'}))
    fireEvent.click(await screen.findByRole('button',{name:'Open group Draft Study'}))
    await waitFor(()=>expect(screen.getByRole('textbox',{name:'Group message'})).toHaveValue('Still writing'))
    expect(screen.getByText(/Restored a text draft/)).toBeInTheDocument()
    expect(writeBatch).not.toHaveBeenCalled()
    fireEvent.change(screen.getByRole('textbox',{name:'Group message'}),{target:{value:''}})
    expect(readGroupDraft('peer','draft-grp')).toBeNull()
  })
  it('restores an interrupted plain-text send, checks the old reference and does not resend a committed row',async()=>{
    const meta={fromCache:false,hasPendingWrites:false}
    const group={name:'Recovery Study',ownerId:'owner',adminOnly:false,memberIds:['owner','peer'],adminIds:['owner']}
    const id='Aa1234567890Bb123456'
    expect(saveGroupDraft('peer','recover-grp',{kind:'pending',text:'One only',at:Date.now(),messageId:id,members:['owner','peer']})).toBe(true)
    vi.mocked(onSnapshot).mockImplementation(((ref:unknown,options:unknown,onNext?:(s:unknown)=>void)=>{
      const key=JSON.stringify(ref),next=(typeof options==='function'?options:onNext!) as (s:unknown)=>void
      if((ref as {parts?:unknown[]}).parts?.slice(1).join('/')==='groups/recover-grp')next({metadata:meta,exists:()=>true,data:()=>group})
      else if(key.includes('messages'))next({metadata:meta,docs:[]})
      else if(key.includes('groups')&&key.includes('array-contains'))next({metadata:meta,docs:[{id:'recover-grp',data:()=>group}]})
      else next({metadata:meta,docs:[]})
      return vi.fn()
    }) as never)
    render(<GroupsScreen uid="peer"/>)
    fireEvent.click(await screen.findByRole('button',{name:'Open group Recovery Study'}))
    await screen.findByText(/A previous send may have succeeded/)
    const input=screen.getByRole('textbox',{name:'Group message'})
    expect(input).toHaveValue('One only');expect(input).toBeDisabled()
    expect(screen.getByRole('button',{name:'Attach group file'})).toBeDisabled()
    expect(writeBatch).not.toHaveBeenCalled()
    const lookup=vi.fn().mockResolvedValueOnce({exists:()=>true,data:()=>group}).mockResolvedValueOnce({exists:()=>true,data:()=>({senderId:'peer',text:'One only',recipientIds:['owner'],createdAt:Timestamp.fromMillis(Date.now()-1000)})})
    const set=vi.fn(),update=vi.fn()
    vi.mocked(runTransaction).mockImplementationOnce(async(_db,callback)=>callback({get:lookup,set,update} as never))
    fireEvent.click(screen.getByRole('button',{name:'Check or retry group message'}))
    await waitFor(()=>expect(input).toHaveValue(''))
    expect(lookup).toHaveBeenNthCalledWith(2,expect.objectContaining({parts:expect.arrayContaining(['groups','recover-grp','messages',id])}))
    expect(set).not.toHaveBeenCalled();expect(update).not.toHaveBeenCalled();expect(writeBatch).not.toHaveBeenCalled()
    expect(readGroupDraft('peer','recover-grp')).toBeNull()
  })
  it('keeps a pre-upgrade group composer usable and honors its original posting permission',async()=>{
    const meta={fromCache:false,hasPendingWrites:false}
    let group={name:'Legacy study',ownerId:'owner',onlyAdminsCanSend:false,memberIds:['owner','peer'],adminIds:['owner'],lastMessageSenderId:'owner',photoURL:'legacy-photo'}
    let groupList:(snapshot:unknown)=>void=()=>{}
    vi.mocked(onSnapshot).mockImplementation(((ref:unknown,options:unknown,onNext?:(s:unknown)=>void)=>{
      const key=JSON.stringify(ref),next=(typeof options==='function'?options:onNext!) as (s:unknown)=>void
      if((ref as {parts?:unknown[]}).parts?.slice(1).join('/')==='groups/legacy-grp')next({metadata:meta,exists:()=>true,data:()=>group})
      else if(key.includes('messages'))next({metadata:meta,docs:[]})
      else if(key.includes('groups')&&key.includes('array-contains')){groupList=next;next({metadata:meta,docs:[{id:'legacy-grp',data:()=>group}]})}
      else next({metadata:meta,docs:[]})
      return vi.fn()
    }) as never)
    render(<GroupsScreen uid="peer"/>)
    fireEvent.click(await screen.findByRole('button',{name:'Open group Legacy study'}))
    const input=await screen.findByRole('textbox',{name:'Group message'})
    fireEvent.change(input,{target:{value:'Legacy group send'}})
    fireEvent.click(screen.getByRole('button',{name:'Send group message'}))
    await waitFor(()=>expect(vi.mocked(writeBatch).mock.results.some(r=>vi.mocked(r.value.set).mock.calls.some((args:unknown[])=>JSON.stringify(args[1]).includes('Legacy group send')))).toBe(true))
    await waitFor(()=>expect(input).toHaveValue(''))
    group={...group,onlyAdminsCanSend:true}
    act(()=>groupList({metadata:meta,docs:[{id:'legacy-grp',data:()=>group}]}))
    await screen.findByText('Only admins can send messages in this group.')
    expect(screen.queryByRole('textbox',{name:'Group message'})).not.toBeInTheDocument()
  })
  it('keeps the exact group text draft after a lost acknowledgment and retries without duplicate writes',async()=>{
    const meta={fromCache:false,hasPendingWrites:false}
    const group={name:'Retry study',ownerId:'owner',adminOnly:false,memberIds:['owner','peer'],adminIds:['owner']}
    vi.mocked(onSnapshot).mockImplementation(((ref:unknown,options:unknown,onNext?:(s:unknown)=>void)=>{
      const key=JSON.stringify(ref),next=(typeof options==='function'?options:onNext!) as (s:unknown)=>void
      if((ref as {parts?:unknown[]}).parts?.slice(1).join('/')==='groups/retry-grp')next({metadata:meta,exists:()=>true,data:()=>group})
      else if(key.includes('messages'))next({metadata:meta,docs:[]})
      else if(key.includes('groups')&&key.includes('array-contains'))next({metadata:meta,docs:[{id:'retry-grp',data:()=>group}]})
      else next({metadata:meta,docs:[]})
      return vi.fn()
    }) as never)
    render(<GroupsScreen uid="peer"/>)
    fireEvent.click(await screen.findByRole('button',{name:'Open group Retry study'}))
    const input=await screen.findByRole('textbox',{name:'Group message'})
    const set=vi.fn(),update=vi.fn(),commit=vi.fn(async()=>{throw Error('Lost confirmation')})
    vi.mocked(writeBatch).mockReturnValueOnce({set,update,commit} as never)
    fireEvent.change(input,{target:{value:'One message only'}})
    fireEvent.click(screen.getByRole('button',{name:'Send group message'}))
    await screen.findByText(/Lost confirmation/)
    expect(input).toHaveValue('One message only')
    expect(set).toHaveBeenCalledTimes(1)
    const originalRef=set.mock.calls[0][0],retrySet=vi.fn(),retryUpdate=vi.fn()
    const lookup=vi.fn().mockResolvedValueOnce({exists:()=>true,data:()=>group}).mockResolvedValueOnce({exists:()=>true,data:()=>({senderId:'peer',text:'One message only',recipientIds:['owner'],createdAt:Timestamp.fromMillis(Date.now()-1000)})})
    vi.mocked(runTransaction).mockImplementationOnce(async(_db,callback)=>callback({get:lookup,set:retrySet,update:retryUpdate} as never))
    fireEvent.click(screen.getByRole('button',{name:'Send group message'}))
    await waitFor(()=>expect(input).toHaveValue(''))
    expect(lookup).toHaveBeenNthCalledWith(2,originalRef)
    expect(commit).toHaveBeenCalledTimes(1)
    expect(retrySet).not.toHaveBeenCalled();expect(retryUpdate).not.toHaveBeenCalled()
  })
  it('keeps bound historical mentions on the original UID and sends a selected current member',async()=>{
    const meta={fromCache:false,hasPendingWrites:false}
    const group={name:'Mention Study',ownerId:'owner',adminOnly:false,memberIds:['owner','peer','other'],adminIds:['owner']}
    const profile=(id:string)=>({uid:id,username:id==='owner'?'oldpeer':id==='peer'?'newpeer':'thirdmember',displayName:id==='owner'?'Owner member':id==='peer'?'Peer member':'Third member'})
    vi.mocked(getDoc).mockImplementation(async ref=>{
      const parts=(ref as unknown as {parts?:unknown[]}).parts
      return {exists:()=>true,data:()=>parts?.[1]==='users'?profile(String(parts[2])):undefined} as never
    })
    const stamp=Timestamp.fromMillis(Date.now()-1000)
    const rows=[{id:'historical',metadata:meta,data:()=>({senderId:'other',text:'@oldpeer',createdAt:stamp,mentionBindings:[{handle:'oldpeer',uid:'peer'}]})},{id:'plain',metadata:meta,data:()=>({senderId:'other',text:'Legacy @oldpeer',createdAt:stamp})}]
    vi.mocked(onSnapshot).mockImplementation(((ref:unknown,opts:unknown,onNext?:(s:unknown)=>void)=>{
      const key=JSON.stringify(ref),next=(typeof opts==='function'?opts:onNext!) as (s:unknown)=>void
      if((ref as {parts?:unknown[]}).parts?.slice(1).join('/')==='groups/mention-grp')next({metadata:meta,exists:()=>true,data:()=>group})
      else if(key.includes('messages'))next({metadata:meta,docs:rows})
      else next({metadata:meta,docs:key.includes('groupInvites')||key.includes('presence')?[]:[{id:'mention-grp',data:()=>group}]})
      return vi.fn()
    }) as never)
    render(<GroupsScreen uid="peer"/>)
    fireEvent.click(await screen.findByRole('button',{name:'Open group Mention Study'}))
    await screen.findByText('Legacy @oldpeer')
    const log=screen.getByRole('log',{name:'Group messages'})
    expect(log.querySelector('.own-mention')).toHaveTextContent('@oldpeer')
    expect(log.querySelectorAll('.group-message-mention')).toHaveLength(1)
    const input=screen.getByRole('textbox',{name:'Group message'}) as HTMLTextAreaElement
    fireEvent.change(input,{target:{value:'@old',selectionStart:4}})
    fireEvent.click(await screen.findByRole('button',{name:/Owner member.*@oldpeer/}))
    expect(input).toHaveValue('@oldpeer ')
    expect(screen.getByText('@oldpeer · 1 selected mention')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'Send group message'}))
    await waitFor(()=>expect(vi.mocked(writeBatch).mock.results.some(result=>vi.mocked(result.value.set).mock.calls.some((args:unknown[])=>JSON.stringify(args[1]).includes('"mentionBindings":[{"handle":"oldpeer","uid":"owner"}]')))).toBe(true))
  })
  it('opens verified group date search separately and closes it on membership loss',async()=>{
    const meta={fromCache:false,hasPendingWrites:false}
    const group={name:'Study',ownerId:'owner',adminOnly:false,memberIds:['owner','peer'],adminIds:['owner']}
    const timestamp=Timestamp.fromDate(new Date(2026,11,24,12))
    let groupWatch:(s:unknown)=>void=()=>{}
    vi.mocked(onSnapshot).mockImplementation(((ref:unknown,opts:unknown,onNext?:(s:unknown)=>void)=>{
      const key=JSON.stringify(ref),next=(typeof opts==='function'?opts:onNext!) as (s:unknown)=>void
      if((ref as {parts?:unknown[]}).parts?.slice(1).join('/')==='groups/grp'){
        groupWatch=next;next({metadata:meta,exists:()=>true,data:()=>group})
      }else if(key.includes('messages')&&key.includes('>='))next({metadata:meta,docs:[{id:'old',metadata:meta,data:()=>({senderId:'owner',text:'Group date fixture',createdAt:timestamp})}]})
      else if(key.includes('messages'))next({metadata:meta,docs:[{id:'new',metadata:meta,data:()=>({senderId:'peer',text:'Recent group message',createdAt:Timestamp.fromMillis(Date.now()-1000)})}]})
      else next({metadata:meta,docs:key.includes('groupInvites')||key.includes('presence')?[]:[{id:'grp',data:()=>group}]})
      return vi.fn()
    }) as never)
    render(<GroupsScreen uid="peer"/>)
    fireEvent.click(await screen.findByRole('button',{name:'Open group Study'}))
    await screen.findByText('Recent group message')
    fireEvent.click(screen.getByRole('button',{name:'Search message history'}))
    const panel=screen.getByRole('dialog',{name:'Search message history'})
    fireEvent.change(within(panel).getByLabelText('Message date'),{target:{value:'2026-12-24'}})
    fireEvent.click(within(panel).getByRole('button',{name:'Search date'}))
    expect(await within(panel).findByText('Group date fixture')).toBeInTheDocument()
    expect(within(screen.getByRole('log',{name:'Group messages'})).queryByText('Group date fixture')).not.toBeInTheDocument()
    expect(runTransaction).not.toHaveBeenCalled()
    act(()=>groupWatch({metadata:meta,exists:()=>true,data:()=>({...group,memberIds:['owner']})}))
    expect(screen.queryByRole('dialog',{name:'Search message history'})).not.toBeInTheDocument()
    expect(screen.queryByText('Group date fixture')).not.toBeInTheDocument()
  })
  it('allows verified group list assignment but closes on membership loss without updating shared groups',async()=>{
    const meta={fromCache:false,hasPendingWrites:false}
    const list={key:'key1',revision:1,name:'School',peerUids:['bob'],groupIds:[]}
    let groupList:(s:unknown)=>void=()=>{}
    const group={id:'grp',data:()=>({name:'Study',ownerId:'owner',adminOnly:false,memberIds:['owner','peer'],adminIds:['owner']})}
    vi.mocked(onSnapshot).mockImplementation(((ref:unknown,options:unknown,onNext?:(s:unknown)=>void)=>{
      const key=JSON.stringify(ref),next=(typeof options==='function'?options:onNext!) as (s:unknown)=>void
      if(key.includes('array-contains')&&key.includes('groups')){groupList=next;next({metadata:meta,docs:[group]})}
      else if(key.includes('chatLists'))next({metadata:meta,docs:[{id:'0',data:()=>list}]})
      else next({metadata:meta,docs:[]})
      return vi.fn()
    }) as never)
    const set=vi.fn()
    vi.mocked(runTransaction).mockImplementationOnce(async(_db,callback)=>callback({get:async()=>({exists:()=>true,data:()=>list}),set} as never))
    render(<GroupsScreen uid="peer"/>)
    fireEvent.click(await screen.findByRole('button',{name:'Lists for group Study'}))
    fireEvent.click(await screen.findByRole('button',{name:'Add to School'}))
    await waitFor(()=>expect(set).toHaveBeenCalledWith(expect.objectContaining({parts:[expect.anything(),'users','peer','chatLists','0']}),{...list,revision:2,groupIds:['grp'],updatedAt:'SERVER_TIMESTAMP'}))
    act(()=>groupList({metadata:{...meta,fromCache:true},docs:[group]}))
    expect(screen.queryByRole('region',{name:'Assign chat to lists'})).not.toBeInTheDocument()
    expect(screen.queryByRole('button',{name:'Lists for group Study'})).not.toBeInTheDocument()
    expect(updateDoc).not.toHaveBeenCalled()
  })
  it('waits for server-confirmed group membership before opening a requested group and rejects removal',async()=>{
    const meta={fromCache:false,hasPendingWrites:false}
    let groupList:(s:unknown)=>void=()=>{}
    const group={id:'grp',data:()=>({name:'Study',ownerId:'owner',adminOnly:false,memberIds:['owner','peer'],adminIds:['owner']})}
    vi.mocked(onSnapshot).mockImplementation(((ref:unknown,options:unknown,onNext?:(s:unknown)=>void)=>{
      const key=JSON.stringify(ref),next=(typeof options==='function'?options:onNext!) as (s:unknown)=>void
      if(key.includes('array-contains')&&key.includes('groups')){groupList=next;next({metadata:{...meta,fromCache:true},docs:[group]})}
      else next({metadata:meta,docs:[]})
      return vi.fn()
    }) as never)
    const consume=vi.fn()
    render(<GroupsScreen uid="peer" requestedGroup="grp" onRequestConsumed={consume}/>)
    expect(screen.getByText('Verifying group access…')).toBeInTheDocument()
    expect(screen.queryByRole('button',{name:'Open group Study'})).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog',{name:'Group Study'})).not.toBeInTheDocument()
    expect(consume).not.toHaveBeenCalled()
    act(()=>groupList({metadata:meta,docs:[]}))
    expect(screen.getByText('This group is no longer available.')).toBeInTheDocument()
    expect(consume).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog',{name:'Group Study'})).not.toBeInTheDocument()
  })
  it('offers verified admin activity only to a current confirmed administrator and clears it on demotion',async()=>{
    const meta={fromCache:false,hasPendingWrites:false}
    let groupList:(s:unknown)=>void=()=>{}
    const group={name:'Study',ownerId:'owner',adminOnly:false,memberIds:['admin','owner','peer'],adminIds:['owner','admin']}
    const docRow=(value=group)=>({id:'grp',metadata:meta,data:()=>value})
    vi.mocked(onSnapshot).mockImplementation(((_ref:unknown,options:unknown,onNext?:(s:unknown)=>void)=>{
      const ref=(_ref as {parts?:unknown[]}).parts?.slice(1).join('/'),key=JSON.stringify(_ref),next=typeof options==='function'?options:onNext!
      if(key.includes('array-contains')&&key.includes('groups')){groupList=next as (s:unknown)=>void;next({metadata:meta,docs:[docRow()]});return vi.fn()}
      if(ref==='groups/grp'){next({metadata:meta,exists:()=>true,data:()=>group});return vi.fn()}
      if(ref?.includes('inviteSettings')||ref?.includes('pins/')||ref?.includes('hiddenMessageStates/')){next({metadata:meta,exists:()=>false,data:()=>undefined});return vi.fn()}
      next({metadata:meta,docs:[]});return vi.fn()
    }) as never)
    const snapshot={metadata:meta,exists:()=>true,data:()=>group} as never
    vi.mocked(getDocFromServer).mockResolvedValueOnce(snapshot).mockResolvedValueOnce(snapshot)
    for(let i=0;i<10;i++)vi.mocked(getDocsFromServer).mockResolvedValueOnce({metadata:meta,docs:[]} as never)
    render(<GroupsScreen uid="admin"/>)
    fireEvent.click(await screen.findByRole('button',{name:'Open group Study'}))
    fireEvent.click(screen.getByRole('button',{name:'Group settings'}))
    const button=await screen.findByRole('button',{name:'Load recent activity'})
    expect(getDocsFromServer).not.toHaveBeenCalled()
    fireEvent.click(button)
    expect(await screen.findByText('No recorded activity in these recent results.')).toBeInTheDocument()
    expect(getDocsFromServer).toHaveBeenCalledTimes(10)
    act(()=>groupList({metadata:meta,docs:[docRow({...group,adminIds:['owner']})]}))
    expect(screen.queryByRole('region',{name:'Group administration activity'})).not.toBeInTheDocument()
    expect(screen.queryByText('No recorded activity in these recent results.')).not.toBeInTheDocument()
  })
  it('opens an alerted group and offers private mute settings without changing membership',async()=>{
    vi.mocked(onSnapshot).mockImplementation(((_ref:unknown,options:unknown,onNext?:(s:unknown)=>void)=>{
      const key =JSON.stringify(_ref),next=typeof options==='function'?options:onNext!
      if((_ref as {parts?:unknown[]}).parts?.slice(1).join('/')==='groups/grp'){next({metadata:{fromCache:false,hasPendingWrites:false},exists:()=>true,data:()=>({memberIds:['owner', 'peer']})});return vi.fn()}
      next({metadata:{fromCache:false,hasPendingWrites:false},docs:key.includes('groupInvites')||key.includes('presence')||key.includes('messages')?[]:[{id:'grp',data:()=>({name:'Study',ownerId:'owner',adminOnly:false,memberIds:['owner','peer'],adminIds:['owner']})}]})
      return vi.fn()
    }) as never)
    const changeMute=vi.fn(async()=>{}),consume=vi.fn(),active=vi.fn()
    const {rerender}=render(<GroupsScreen uid="peer" groupMutes={{mutedIds:[],ready:true,pendingId:'',changeMute}} requestedGroup="grp" onRequestConsumed={consume} onActiveGroup={active}/>)
    await screen.findByRole('dialog',{name:'Group Study'})
    expect(consume).toHaveBeenCalled()
    expect(active).toHaveBeenCalledWith('grp')
    fireEvent.click(screen.getByRole('button',{name:'Group settings'}))
    fireEvent.click(screen.getByRole('button',{name:'Mute group alerts'}))
    await waitFor(()=>expect(changeMute).toHaveBeenCalledWith('grp',true))
    rerender(<GroupsScreen uid="peer" groupMutes={{mutedIds:['grp'],ready:true,pendingId:'',changeMute}} onRequestConsumed={consume} onActiveGroup={active}/>)
    fireEvent.click(screen.getByRole('button',{name:'Unmute group alerts'}))
    await waitFor(()=>expect(changeMute).toHaveBeenCalledWith('grp',false))
  })
  it('opens the announcement board from a group thread and closes it with Android back',async()=>{
    vi.mocked(onSnapshot).mockImplementation(((_ref:unknown,options:unknown,onNext?:(s:unknown)=>void)=>{
      const key =JSON.stringify(_ref),next=typeof options==='function'?options:onNext!
      if((_ref as {parts?:unknown[]}).parts?.slice(1).join('/')==='groups/grp'){next({metadata:{fromCache:false,hasPendingWrites:false},exists:()=>true,data:()=>({memberIds:['owner', 'peer']})});return vi.fn()}
      next({metadata:{fromCache:false,hasPendingWrites:false},docs:key.includes('announcements')?[{id:'notice',data:()=>({title:'Campus notice',body:'Meeting at noon',createdBy:'owner',createdAt:1000,archived:false})}]:key.includes('groupInvites')||key.includes('presence')||key.includes('messages')?[]:[{id:'grp',data:()=>({name:'Study',ownerId:'owner',adminOnly:false,memberIds:['owner','peer'],adminIds:['owner']})}]})
      return vi.fn()
    }) as never)
    render(<GroupsScreen uid="peer"/>)
    fireEvent.click(await screen.findByRole('button',{name:'Open group Study'}))
    fireEvent.click(screen.getByRole('button',{name:'Announcements'}))
    expect(screen.getByRole('region',{name:'Group announcements'})).toBeInTheDocument()
    expect(screen.getByText('Meeting at noon')).toBeInTheDocument()
    expect(screen.queryByRole('button',{name:'New announcement'})).not.toBeInTheDocument()
    const back=new Event('chater:android-back',{cancelable:true})
    act(()=>window.dispatchEvent(back))
    expect(back.defaultPrevented).toBe(true)
    expect(screen.queryByRole('region',{name:'Group announcements'})).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'Group settings'}))
    fireEvent.click(screen.getByRole('button',{name:'Announcements'}))
    expect(screen.getByRole('region',{name:'Group announcements'})).toBeInTheDocument()
  })
  it('supports persistent group replies and member-owned emoji reactions', async () => {
    vi.mocked(onSnapshot).mockImplementation(((_ref:unknown,options:unknown,onNext?:(s:unknown)=>void)=>{
      const key =JSON.stringify(_ref),next=typeof options==='function'?options:onNext!
      if((_ref as {parts?:unknown[]}).parts?.slice(1).join('/')==='groups/grp'){next({metadata:{fromCache:false,hasPendingWrites:false},exists:()=>true,data:()=>({memberIds:['test-owner', 'peer']})});return vi.fn()}
      next({metadata:{fromCache:false,hasPendingWrites:false},docs:key.includes('messages')?[{id:'one',metadata:{hasPendingWrites:false},data:()=>({senderId:'peer',text:'Group question',createdAt:Date.now()})}]:key.includes('groupInvites')||key.includes('presence')?[]:[{id:'grp',data:()=>({name:'Study',ownerId:'test-owner',adminOnly:false,memberIds:['test-owner','peer'],adminIds:['test-owner']})}]})
      return vi.fn()
    }) as never)
    render(<GroupsScreen uid="test-owner"/>)
    fireEvent.click(await screen.findByRole('button',{name:'Open group Study'}))
    await screen.findByText('Group question')
    fireEvent.click(screen.getByRole('button',{name:'Group message actions'}))
    fireEvent.click(screen.getByRole('button',{name:'Translate message'}))
    expect(screen.getByRole('dialog',{name:'Translate message'})).toBeInTheDocument()
    const back=new Event('chater:android-back',{cancelable:true})
    act(()=>window.dispatchEvent(back))
    expect(back.defaultPrevented).toBe(true)
    expect(screen.queryByRole('dialog',{name:'Translate message'})).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'Group message actions'}))
    fireEvent.click(screen.getByRole('button',{name:'Reply'}))
    expect(screen.getByText(/Replying to/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'Cancel group reply'}))
    fireEvent.click(screen.getByRole('button',{name:'Group message actions'}))
    fireEvent.click(screen.getByRole('button',{name:'React 👍'}))
    await waitFor(()=>expect(updateDoc).toHaveBeenCalledWith(expect.anything(),{'reactions.test-owner':'👍'}))
    fireEvent.click(screen.getByRole('button',{name:'Group message actions'}))
    fireEvent.click(screen.getByRole('button',{name:'Report message'}))
    expect(screen.getByRole('dialog',{name:'Report group message'})).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Report reason'),{target:{value:'Other'}})
    fireEvent.click(screen.getByRole('button',{name:'Submit report'}))
    await waitFor(()=>{
      const batches=vi.mocked(writeBatch).mock.results.filter(result=>result.type==='return').map(result=>result.value)
      const submitted=batches.find(batch=>vi.mocked(batch.set).mock.calls.some(([,data])=>{const row=data as Record<string,unknown>;return row?.messageId==='one'&&row?.reason==='Other'}))
      expect(submitted).toBeDefined()
      expect(submitted!.set).toHaveBeenCalledWith({parts:[expect.anything(),'users','test-owner','settings','groupReportRate']},{groupId:'grp',reportId:'one__test-owner',lastAt:'SERVER_TIMESTAMP'})
      expect(submitted!.set).toHaveBeenCalledWith({parts:[expect.anything(),'groups','grp','reports','one__test-owner']},expect.objectContaining({messageId:'one',reporterUid:'test-owner',reportedUid:'peer',reason:'Other',status:'pending'}))
      expect(submitted!.commit).toHaveBeenCalledTimes(1)
    })
    expect(await screen.findByText('Report sent privately to group administrators.')).toBeInTheDocument()
  })
  it('shows aggregate delivery and each original recipient status without inventing a read', async()=>{
    const stamp=Date.now()-1000
    vi.mocked(onSnapshot).mockImplementation(((_ref:unknown,options:unknown,onNext?:(s:unknown)=>void)=>{
      const key =JSON.stringify(_ref),next=typeof options==='function'?options:onNext!
      if((_ref as {parts?:unknown[]}).parts?.slice(1).join('/')==='groups/grp'){next({metadata:{fromCache:false,hasPendingWrites:false},exists:()=>true,data:()=>({memberIds:['test-owner', 'peer', 'peer2']})});return vi.fn()}
      const docs=key.includes('messages')?[{id:'one',metadata:{hasPendingWrites:false},data:()=>({senderId:'test-owner',text:'Receipt fixture',recipientIds:['peer','peer2'],createdAt:stamp})}]:key.includes('presence')?[{id:'peer',data:()=>({readAt:stamp,readMessageId:'one'})},{id:'peer2',data:()=>({deliveredAt:stamp,deliveredMessageId:'one'})}]:key.includes('groupInvites')?[]:[{id:'grp',data:()=>({name:'Study',ownerId:'test-owner',adminOnly:false,memberIds:['test-owner','peer','peer2'],adminIds:['test-owner']})}]
      next({metadata:{fromCache:false,hasPendingWrites:false},docs});return vi.fn()
    }) as never)
    render(<GroupsScreen uid="test-owner" readReceiptsEnabled/>)
    fireEvent.click(await screen.findByRole('button',{name:'Open group Study'}))
    await screen.findByLabelText('Delivered to all')
    expect(screen.queryByLabelText('Read by all')).not.toBeInTheDocument()
    const opener=screen.getByRole('button',{name:'Group message actions'})
    opener.focus();fireEvent.click(opener)
    fireEvent.click(screen.getByRole('button',{name:'Message info'}))
    const info=screen.getByRole('dialog',{name:'Group message info'})
    expect(within(info).getByText('Read',{exact:true})).toBeInTheDocument()
    expect(within(info).getByText('Delivered',{exact:true})).toBeInTheDocument()
    const close=within(info).getByRole('button',{name:'Close message info'})
    expect(close).toHaveFocus()
    fireEvent.keyDown(close,{key:'Tab'})
    expect(close).toHaveFocus()
    fireEvent.keyDown(close,{key:'Escape'})
    await waitFor(()=>expect(opener).toHaveFocus())
    fireEvent.click(opener);fireEvent.click(screen.getByRole('button',{name:'Edit message'}))
    const edit=screen.getByRole('dialog',{name:'Edit group message'})
    expect(within(edit).getByRole('textbox')).toHaveFocus()
    fireEvent.change(within(edit).getByRole('textbox'),{target:{value:'Never saved'}})
    fireEvent.keyDown(document.activeElement!,{key:'Escape'})
    await waitFor(()=>expect(opener).toHaveFocus())
    fireEvent.click(opener);fireEvent.click(screen.getByRole('button',{name:'Delete for everyone'}))
    const deletion=screen.getByRole('dialog',{name:'Delete group message'})
    const cancel=within(deletion).getByRole('button',{name:'Cancel'})
    expect(cancel).toHaveFocus()
    fireEvent.keyDown(cancel,{key:'Escape'})
    await waitFor(()=>expect(opener).toHaveFocus())
    expect(screen.getByText('Receipt fixture')).toBeInTheDocument()
  })
  it('creates a real group with the signed-in user as owner and sole member', async () => {
    vi.mocked(onSnapshot).mockImplementationOnce(((_ref: unknown,options:unknown,next?:(s:unknown)=>void)=>{const cb=typeof options==='function'?options:next;cb?.({docs:[],metadata:{fromCache:false,hasPendingWrites:false}});return vi.fn()}) as never)
    vi.mocked(onSnapshot).mockImplementationOnce(((_ref: unknown,options:unknown,next?:(s:unknown)=>void)=>{const cb=typeof options==='function'?options:next;cb?.({docs:[],metadata:{fromCache:false,hasPendingWrites:false}});return vi.fn()}) as never)
    render(<GroupsScreen uid="test-owner"/>)
    fireEvent.click(screen.getByRole('button',{name:'Create group'}))
    fireEvent.change(screen.getByLabelText('Group name'),{target:{value:'Campus study group'}})
    fireEvent.change(screen.getByLabelText('Description'),{target:{value:'Study and share notes'}})
    fireEvent.click(screen.getAllByRole('button',{name:'Create group'})[1])
    await waitFor(()=>expect(addDoc).toHaveBeenCalledWith(expect.anything(),expect.objectContaining({name:'Campus study group',ownerId:'test-owner',adminOnly:false,memberIds:['test-owner'],adminIds:['test-owner']})))
  })
})

describe('Chater application shell', () => {
  it('changes the navigation and inbox language without altering the underlying tab or filter',()=>{
    openApp()
    fireEvent.click(screen.getAllByRole('button',{name:'Settings'})[0])
    fireEvent.change(screen.getByRole('combobox',{name:'Interface language'}),{target:{value:'fr'}})
    expect(localStorage.getItem(INTERFACE_LANGUAGE_KEY)).toBe('fr')
    expect(screen.getByRole('combobox',{name:'Langue de l’interface'})).toHaveValue('fr')
    expect(screen.getByText(/Sur cet appareil uniquement/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'Fermer'}))
    expect(screen.getAllByRole('button',{name:'Discussions'}).every(button=>button.getAttribute('aria-current')==='page')).toBe(true)
    expect(screen.getByRole('heading',{name:'Les discussions commencent ici.'})).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'Non lues'}))
    expect(screen.getByRole('button',{name:'Non lues'})).toHaveAttribute('aria-pressed','true')
    fireEvent.click(screen.getAllByRole('button',{name:'Vous'})[0])
    fireEvent.click(screen.getByRole('button',{name:'Paramètres de discussion'}))
    fireEvent.change(screen.getByRole('combobox',{name:'Langue de l’interface'}),{target:{value:'en'}})
    expect(screen.getByRole('combobox',{name:'Interface language'})).toHaveValue('en')
    fireEvent.click(screen.getByRole('button',{name:'Close'}))
    expect(screen.getAllByRole('button',{name:'You'}).every(button=>button.getAttribute('aria-current')==='page')).toBe(true)
    fireEvent.click(screen.getAllByRole('button',{name:'Chats'})[0])
    expect(screen.getByRole('button',{name:'Unread'})).toHaveAttribute('aria-pressed','true')
  })
  it('restores French on a fresh launch and follows device preference changes across tabs',()=>{
    localStorage.setItem(INTERFACE_LANGUAGE_KEY,'fr')
    openApp()
    expect(screen.getAllByRole('button',{name:'Discussions'}).length).toBeGreaterThan(0)
    act(()=>window.dispatchEvent(new StorageEvent('storage',{key:INTERFACE_LANGUAGE_KEY,newValue:'en'})))
    expect(screen.getAllByRole('button',{name:'Chats'}).length).toBeGreaterThan(0)
    expect(screen.getByRole('heading',{name:'Conversations start here.'})).toBeInTheDocument()
  })

  it('leaves the splash after a bounded wait and opens the verified account when the SDK finally responds',async()=>{
    vi.useFakeTimers()
    let notify:(u:unknown)=>void=()=>undefined
    vi.mocked(onAuthStateChanged).mockImplementation((_auth,cb)=>{if(typeof cb==='function')notify=cb as (u:unknown)=>void;return vi.fn()})
    render(<App/>)
    expect(screen.getByLabelText('Chater from GOZIE')).toBeInTheDocument()
    expect(document.querySelector('.splash-footer')).toHaveTextContent('from GOZIE')
    await act(async()=>vi.advanceTimersByTime(1700))
    expect(screen.queryByLabelText('Chater from GOZIE')).not.toBeInTheDocument()
    expect(screen.getByRole('heading',{name:'Connecting to your account'})).toBeInTheDocument()
    expect(screen.queryByRole('button',{name:'Sign in'})).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'Retry connection'}))
    expect(onAuthStateChanged).toHaveBeenCalledTimes(2)
    vi.useRealTimers()
    act(()=>notify({uid:'late-verified',emailVerified:true,photoURL:null,displayName:'Late User'}))
    await waitFor(()=>expect(screen.getByRole('heading',{name:/Chats/})).toBeInTheDocument())
    expect(screen.queryByRole('heading',{name:'Connecting to your account'})).not.toBeInTheDocument()
  })
  it('shows offline before auth readiness, re-arms once on reconnect, and ignores the stale observer',async()=>{
    vi.useFakeTimers()
    const online=vi.spyOn(navigator,'onLine','get').mockReturnValue(false)
    const observers:Array<(u:unknown)=>void>=[]
    const unsub=vi.fn()
    vi.mocked(onAuthStateChanged).mockImplementation((_auth,cb)=>{
      if(typeof cb==='function')observers.push(cb as (u:unknown)=>void)
      return unsub
    })
    try{
      render(<App/>)
      await act(async()=>vi.advanceTimersByTime(150))
      expect(screen.getByRole('heading',{name:'You’re offline'})).toBeInTheDocument()
      expect(screen.getByRole('button',{name:'Retry connection'})).toBeInTheDocument()
      expect(screen.queryByRole('button',{name:'Saved messages · Just for you'})).not.toBeInTheDocument()
      expect(onAuthStateChanged).toHaveBeenCalledTimes(1)
      online.mockReturnValue(true)
      await act(async()=>window.dispatchEvent(new Event('online')))
      expect(screen.getByRole('heading',{name:'Connecting to your account'})).toBeInTheDocument()
      expect(onAuthStateChanged).toHaveBeenCalledTimes(2)
      expect(unsub).toHaveBeenCalledTimes(1)
      await act(async()=>window.dispatchEvent(new Event('online')))
      expect(onAuthStateChanged).toHaveBeenCalledTimes(2)
      await act(async()=>observers[0]({uid:'stale',emailVerified:true,photoURL:null,displayName:'Stale account'}))
      expect(screen.queryByRole('button',{name:'Saved messages · Just for you'})).not.toBeInTheDocument()
      vi.useRealTimers()
      await act(async()=>observers[1]({uid:'recovered',emailVerified:true,photoURL:null,displayName:'Recovered account'}))
      expect(await screen.findByRole('button',{name:'Saved messages · Just for you'})).toBeInTheDocument()
      online.mockReturnValue(false);await act(async()=>window.dispatchEvent(new Event('offline')))
      online.mockReturnValue(true);await act(async()=>window.dispatchEvent(new Event('online')))
      expect(onAuthStateChanged).toHaveBeenCalledTimes(2)
      expect(signOut).not.toHaveBeenCalled()
      expect(reload).not.toHaveBeenCalled()
    }finally{online.mockRestore()}
  })
  it('shows a recoverable connection screen when the SDK observer reports a startup error',async()=>{
    vi.useFakeTimers()
    vi.mocked(onAuthStateChanged).mockImplementation((_auth,_cb,error)=>{if(typeof error==='function')error(new Error('network unavailable') as never);return vi.fn()})
    render(<App/>)
    await act(async()=>vi.advanceTimersByTime(1600))
    expect(screen.getByRole('heading',{name:'Connection interrupted'})).toBeInTheDocument()
    expect(screen.queryByRole('button',{name:'Sign in'})).not.toBeInTheDocument()
  })
  it('automatically retries two transient startup errors with bounded backoff and stays signed-out of private UI until verified',async()=>{
    vi.useFakeTimers()
    vi.mocked(onAuthStateChanged).mockImplementation((_auth,_cb,error)=>{if(typeof error==='function')error(new Error('temporary SDK error') as never);return vi.fn()})
    render(<App/>)
    await act(async()=>vi.advanceTimersByTime(1600))
    expect(screen.getByRole('heading',{name:'Connection interrupted'})).toBeInTheDocument()
    expect(onAuthStateChanged).toHaveBeenCalledTimes(1)
    await act(async()=>vi.advanceTimersByTime(1400))
    expect(onAuthStateChanged).toHaveBeenCalledTimes(2)
    await act(async()=>vi.advanceTimersByTime(9000))
    expect(onAuthStateChanged).toHaveBeenCalledTimes(3)
    await act(async()=>vi.advanceTimersByTime(60000))
    expect(onAuthStateChanged).toHaveBeenCalledTimes(3)
    expect(screen.queryByRole('button',{name:'Saved messages · Just for you'})).not.toBeInTheDocument()
    expect(signOut).not.toHaveBeenCalled()
    vi.mocked(onAuthStateChanged).mockImplementation((_auth,cb)=>{if(typeof cb==='function')cb({uid:'safe-recovery',emailVerified:true,displayName:'Recovered account',photoURL:null} as never);return vi.fn()})
    fireEvent.click(screen.getByRole('button',{name:'Retry connection'}))
    vi.useRealTimers()
    expect(await screen.findByRole('button',{name:'Saved messages · Just for you'})).toBeInTheDocument()
    expect(onAuthStateChanged).toHaveBeenCalledTimes(4)
  })
  it('shows the branded splash screen on launch', () => {
    vi.useFakeTimers()
    render(<App />)
    expect(screen.getByLabelText('Chater from GOZIE')).toBeInTheDocument()
    expect(screen.getByText('GOZIE')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Chater logo' })).toHaveAttribute('src', expect.stringContaining('icons/chater.svg'))
  })

  it('keeps exactly one Saved messages screen during rerenders and both forms of Back',async()=>{
    const user={uid:'saved-owner',emailVerified:true,displayName:'Saved Owner',photoURL:null}
    vi.mocked(onAuthStateChanged).mockImplementation((_auth,callback)=>{if(typeof callback==='function')callback(user as never);return vi.fn()})
    const meta={fromCache:false,hasPendingWrites:false}
    let refresh:(s:unknown)=>void=()=>{}
    vi.mocked(onSnapshot).mockImplementation(((ref:unknown,options:unknown,onNext?:(s:unknown)=>void)=>{
      const key=JSON.stringify(ref),next=(typeof options==='function'?options:onNext!) as (s:unknown)=>void
      if(key.includes('chatLists'))refresh=next
      next({docs:[],empty:true,metadata:meta,exists:()=>false,data:()=>({})});return vi.fn()
    }) as never)
    openApp()
    await screen.findByRole('button',{name:'Saved messages · Just for you'})
    for(let i=0;i<3;i++){
      fireEvent.click(screen.getByRole('button',{name:'Saved messages · Just for you'}))
      expect(await screen.findByRole('dialog',{name:'Saved messages'})).toBeInTheDocument()
      expect(screen.getAllByRole('dialog',{name:'Saved messages'})).toHaveLength(1)
      act(()=>refresh({docs:[],empty:true,metadata:meta}))
      expect(screen.getAllByRole('dialog',{name:'Saved messages'})).toHaveLength(1)
      if(i%2===0)fireEvent.click(screen.getByRole('button',{name:'Back to chats'}))
      else fireEvent(window,new PopStateEvent('popstate'))
      expect(screen.queryByRole('dialog',{name:'Saved messages'})).not.toBeInTheDocument()
    }
  })

  it('uses one top filter row for built-in choices, synced custom lists and My lists across Groups',async()=>{
    const user={uid:'list-user',emailVerified:true,displayName:'List User',photoURL:null}
    vi.mocked(onAuthStateChanged).mockImplementation((_auth,callback)=>{if(typeof callback==='function')callback(user as never);return vi.fn()})
    const meta={fromCache:false,hasPendingWrites:false}
    let rowsCallback:(s:unknown)=>void=()=>{}
    let subscriptions=0
    vi.mocked(onSnapshot).mockImplementation(((ref:unknown,options:unknown,onNext?:(s:unknown)=>void)=>{
      const key=JSON.stringify(ref),next=(typeof options==='function'?options:onNext!) as (s:unknown)=>void
      if(key.includes('chatLists')){subscriptions++;rowsCallback=next;next({metadata:meta,docs:[{id:'0',data:()=>({key:'list-1',revision:1,name:'School',peerUids:['peer'],groupIds:[]})}]})}
      else next({metadata:meta,docs:[],empty:true,exists:()=>false,data:()=>undefined})
      return vi.fn()
    }) as never)
    openApp()
    const row=await screen.findByRole('group',{name:'Chat filters'})
    await within(row).findByRole('button',{name:'School'})
    for(const label of ['All','Unread','Favorites','Groups','Archived','Drafts','My lists'])expect(within(row).getByRole('button',{name:label})).toBeInTheDocument()
    expect(screen.getAllByRole('button',{name:'My lists'})).toHaveLength(1)
    expect(screen.queryByRole('group',{name:'My chat lists'})).not.toBeInTheDocument()
    expect(subscriptions).toBe(1)
    fireEvent.click(within(row).getByRole('button',{name:'Drafts'}))
    expect(await screen.findByRole('region',{name:'Drafts and interrupted sends'})).toBeInTheDocument()
    expect(within(row).getByRole('button',{name:'Drafts'})).toHaveAttribute('aria-pressed','true')
    fireEvent.click(within(row).getByRole('button',{name:'School'}))
    expect(within(row).getByRole('button',{name:'School'})).toHaveAttribute('aria-pressed','true')
    fireEvent.click(within(row).getByRole('button',{name:'Groups'}))
    expect(within(row).getByRole('button',{name:'School'})).toBeInTheDocument()
    fireEvent.click(within(row).getByRole('button',{name:'My lists'}))
    expect(await screen.findByRole('region',{name:'Manage chat lists'})).toBeInTheDocument()
    expect(within(row).getByRole('button',{name:'My lists'})).toHaveAttribute('aria-expanded','true')
    fireEvent.click(screen.getByRole('button',{name:'Edit School'}))
    fireEvent.change(screen.getByLabelText('List name'),{target:{value:'Unsaved'}})
    fireEvent.click(within(row).getByRole('button',{name:'My lists'}))
    expect(screen.queryByRole('region',{name:'Manage chat lists'})).not.toBeInTheDocument()
    fireEvent.click(within(row).getByRole('button',{name:'My lists'}))
    expect(screen.queryByDisplayValue('Unsaved')).not.toBeInTheDocument()
    expect(subscriptions).toBe(1)
    act(()=>rowsCallback({metadata:{fromCache:true,hasPendingWrites:false},docs:[]}))
    expect(within(row).queryByRole('button',{name:'School'})).not.toBeInTheDocument()
    expect(within(row).getByRole('button',{name:'My lists'})).toBeInTheDocument()
  })

  it('restores a verified SDK account after 150 ms even when profile synchronization is indefinitely slow',async()=>{
    const user={uid:'fast-user',emailVerified:true,displayName:'Fast User',photoURL:null}
    vi.mocked(onAuthStateChanged).mockImplementation((_auth,callback)=>{if(typeof callback==='function')callback(user as never);return vi.fn()})
    vi.mocked(reload).mockImplementation(()=>new Promise(()=>undefined))
    vi.mocked(getDoc).mockImplementation(()=>new Promise(()=>undefined))
    localStorage.setItem('chater:preferences:theme:fast-user','light')
    vi.useFakeTimers();render(<App/>)
    act(()=>vi.advanceTimersByTime(150));vi.useRealTimers()
    expect(screen.getByRole('button',{name:'Saved messages · Just for you'})).toBeInTheDocument()
    expect(document.documentElement).toHaveAttribute('data-theme','light')
    expect(reload).not.toHaveBeenCalled()
    expect(vi.mocked(onSnapshot).mock.calls.some(args=>JSON.stringify(args[0]).includes('"moments"'))).toBe(false)
    expect(setDoc).not.toHaveBeenCalled()
  })

  it('never restores an unverified account when verification fails on refresh',async()=>{
    const user={uid:'unverified-user',emailVerified:false,displayName:'Unverified',photoURL:null}
    vi.mocked(onAuthStateChanged).mockImplementation((_auth,callback)=>{if(typeof callback==='function')callback(user as never);return vi.fn()})
    vi.mocked(reload).mockRejectedValue({code:'auth/network-request-failed'})
    openApp()
    await screen.findByRole('heading',{name:'Connection interrupted'})
    expect(screen.queryByRole('button',{name:'Saved messages · Just for you'})).not.toBeInTheDocument()
    expect(reload).toHaveBeenCalledWith(user)
    expect(signOut).not.toHaveBeenCalled()
    // Only a later successful Firebase verification can unlock the account.
    vi.mocked(reload).mockImplementation(async()=>{user.emailVerified=true})
    fireEvent.click(screen.getByRole('button',{name:'Retry connection'}))
    expect(await screen.findByRole('button',{name:'Saved messages · Just for you'})).toBeInTheDocument()
  })

  it('keeps explicitly invalid verification credentials signed out instead of restoring private data',async()=>{
    const user={uid:'invalid-user',emailVerified:false,displayName:'Invalid',photoURL:null}
    vi.mocked(onAuthStateChanged).mockImplementation((_auth,callback)=>{if(typeof callback==='function')callback(user as never);return vi.fn()})
    vi.mocked(reload).mockRejectedValue({code:'auth/user-disabled'})
    openApp()
    await screen.findByText('Conversations start here.')
    expect(signOut).toHaveBeenCalled()
    expect(screen.queryByRole('button',{name:'Saved messages · Just for you'})).not.toBeInTheDocument()
  })

  it('does not let a delayed old profile response appear after sign-out',async()=>{
    const user={uid:'old-user',emailVerified:true,displayName:'Old account',photoURL:null}
    let callback:(u:unknown)=>void=()=>undefined
    let resolveProfile:(p:unknown)=>void=()=>undefined
    vi.mocked(onAuthStateChanged).mockImplementation((_auth,next)=>{if(typeof next==='function'){callback=next as (u:unknown)=>void;callback(user)}return vi.fn()})
    vi.mocked(getDoc).mockImplementation(()=>new Promise(resolve=>{resolveProfile=resolve}) as never)
    openApp()
    expect(screen.getByRole('button',{name:'Saved messages · Just for you'})).toBeInTheDocument()
    await act(async()=>{await callback(null)})
    await act(async()=>resolveProfile({exists:()=>true,data:()=>({username:'old_secret',about:'Should not leak',preferences:{theme:'light'}})}))
    expect(screen.queryByRole('button',{name:'Saved messages · Just for you'})).not.toBeInTheDocument()
    expect(localStorage.getItem('chater:profile:username:old-user')).toBeNull()
    expect(document.documentElement).toHaveAttribute('data-theme','dark')
  })

  it('uses the original Chater logo in both responsive app headers', () => {
    openApp()
    const logos = screen.getAllByRole('img', { name: 'Chater logo' })
    expect(logos).toHaveLength(2)
    for (const logo of logos) {
      expect(logo).toHaveAttribute('src', expect.stringContaining('icons/chater.svg'))
    }
  })

  it('uses selected contact names for possible matches and saves only after profile review', async () => {
    const user = { uid: 'signed-in-user', email: 'member@example.com', emailVerified: true, photoURL: null, displayName: 'Signed In Member' }
    vi.mocked(onAuthStateChanged).mockImplementation((_auth, callback) => { if (typeof callback === 'function') callback(user as never); return vi.fn() })
    vi.mocked(reload).mockResolvedValue(undefined)
    vi.mocked(getDoc)
      .mockResolvedValueOnce({ exists: () => true, data: () => ({ username: 'signed_in', displayName: 'Signed In Member' }) } as never)
      .mockResolvedValueOnce({ exists: () => true, data: () => ({
        uid: 'ada-user', username: 'ada_lovelace', displayName: 'Ada Lovelace', photoURL: ''
      }) } as never)

    const contactPickerSelect = vi.fn().mockResolvedValue([{ name: ['Ada', 'Lovelace'] }])
    const secureContextDescriptor = Object.getOwnPropertyDescriptor(window, 'isSecureContext')
    const contactsDescriptor = Object.getOwnPropertyDescriptor(navigator, 'contacts')
    Object.defineProperty(window, 'isSecureContext', { configurable: true, value: true })
    Object.defineProperty(navigator, 'contacts', {
      configurable: true,
      value: { select: contactPickerSelect }
    })

    try {
      openApp()
      await waitFor(()=>expect(screen.getByRole('button',{name:'Start a conversation'})).toBeInTheDocument())
      fireEvent.click(screen.getByRole('button', { name: 'Start a conversation' }))
      fireEvent.click(screen.getByRole('button', { name: 'Sync contacts' }))
      await waitFor(() => expect(getDocs).toHaveBeenCalledTimes(1))
      vi.mocked(getDocs).mockResolvedValueOnce({
        docs: [{
          id: 'ada-user',
          data: () => ({
            uid: 'ada-user',
            username: 'ada_lovelace',
            displayName: 'Ada Lovelace',
            displayNameLower: 'ada lovelace',
            photoURL: ''
          })
        }]
      } as never)

      expect(screen.getByText(/sent to Chater only as exact-match search terms/)).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Choose contacts' }))
      expect(contactPickerSelect).toHaveBeenCalledWith(['name'], { multiple: true })
      const possibleMatch = await screen.findByRole('button', { name: 'Review possible match Ada Lovelace' })
      expect(setDoc).not.toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ uid: 'ada-user', addedAt: 'SERVER_TIMESTAMP' }))

      fireEvent.click(possibleMatch)
      expect(await screen.findByRole('dialog', { name: 'Ada Lovelace profile' })).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Add to contacts' }))
      await waitFor(() => expect(screen.getByText('Contact saved to your Chater account.')).toBeInTheDocument())
      expect(setDoc).toHaveBeenCalledWith(expect.anything(), {
        uid: 'ada-user',
        addedAt: 'SERVER_TIMESTAMP'
      })
    } finally {
      if (secureContextDescriptor) Object.defineProperty(window, 'isSecureContext', secureContextDescriptor)
      else Reflect.deleteProperty(window, 'isSecureContext')
      if (contactsDescriptor) Object.defineProperty(navigator, 'contacts', contactsDescriptor)
      else Reflect.deleteProperty(navigator, 'contacts')
    }
  })

  it('shows all five primary navigation destinations after the splash', () => {
    openApp()
    expect(screen.getAllByRole('navigation', { name: 'Main navigation' })).toHaveLength(2)
    for (const label of ['Chats', 'Moments', 'Groups', 'Calls', 'You']) {
      expect(screen.getAllByRole('button', { name: label }).length).toBeGreaterThanOrEqual(2)
    }
  })

  it('opens the Start a conversation flow as a full-screen page from both entry points', () => {
    openApp()
    fireEvent.click(screen.getByRole('button', { name: 'Start a conversation' }))
    expect(screen.getByRole('dialog', { name: 'Start a conversation' })).toBeInTheDocument()
    expect(document.querySelector('.new-chat-screen.full-screen-dialog')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    fireEvent.click(screen.getByRole('button', { name: 'Start a new chat', hidden: true }))
    expect(screen.getByRole('dialog', { name: 'Start a conversation' })).toBeInTheDocument()
    expect(document.querySelector('.new-chat-screen.full-screen-dialog')).toBeInTheDocument()
  })

  it('shows live partial matches by display name and username, including profile pictures', async () => {
    const user = { uid: 'signed-in-user', email: 'member@example.com', emailVerified: true, photoURL: null, displayName: 'Signed In Member' }
    vi.mocked(onAuthStateChanged).mockImplementation((_auth, callback) => { if (typeof callback === 'function') callback(user as never); return vi.fn() })
    vi.mocked(reload).mockResolvedValue(undefined)
    vi.mocked(getDoc).mockResolvedValue({ exists: () => true, data: () => ({ username: 'signed_in', displayName: 'Signed In Member' }) } as never)
    openApp()
    await waitFor(() => expect(getDoc).toHaveBeenCalledTimes(1))
    const member = {
      id: 'target-user', metadata:{fromCache:false,hasPendingWrites:false},
      data: () => ({
        uid: 'target-user',
        username: 'mee_maw',
        usernameLower: 'mee_maw',
        displayName: 'Mee Maw',
        displayNameLower: 'mee maw',
        photoURL: 'https://chater-media.henrymeraldcompany.workers.dev/media/users/target-user/profile/avatar.jpg'
      })
    }
    const meta={fromCache:false,hasPendingWrites:false}
    vi.mocked(getDocsFromServer)
      .mockResolvedValueOnce({docs:[],metadata:meta} as never)
      .mockResolvedValueOnce({docs:[member],metadata:meta} as never)
    fireEvent.click(screen.getByRole('button', { name: 'Find people by username' }))
    fireEvent.change(screen.getByPlaceholderText('Search'), { target: { value: 'e M' } })
    expect(screen.getByRole('button', { name: 'Clear search' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByText('Mee Maw')).toBeInTheDocument())
    expect(screen.getByText('@mee_maw')).toBeInTheDocument()
    expect(document.querySelector('.username-search-result img')).toHaveAttribute('src', 'https://chater-media.henrymeraldcompany.workers.dev/media/users/target-user/profile/avatar.jpg')
    const searchIcon = screen.getByRole('button', { name: 'Search people' })
    expect(searchIcon).toHaveClass('people-search-icon')
    expect(document.querySelector('.people-search-submit')).not.toBeInTheDocument()
    expect(document.querySelector('.people-search-input')).toBeInTheDocument()
    expect(document.querySelector('.people-search-toolbar')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument()
    expect(document.querySelector('.username-search-result')).toBeInTheDocument()
    expect(document.querySelector('.username-search-avatar')).toHaveClass('username-search-avatar')
    fireEvent.click(searchIcon)
    await waitFor(() => expect(getDocsFromServer).toHaveBeenCalledTimes(2))
    expect(vi.mocked(getDocsFromServer).mock.calls.every(([ref])=>JSON.stringify(ref).includes('21')||JSON.stringify(ref).includes('41'))).toBe(true)
    expect(document.querySelector('.people-search-screen')).toBeInTheDocument()
  })

  it('checks one bounded fallback page for a substring and waits for explicit page advance',async()=>{
    const user={uid:'signed-in-user',email:'member@example.com',emailVerified:true,photoURL:null,displayName:'Signed In Member'}
    vi.mocked(onAuthStateChanged).mockImplementation((_auth,callback)=>{if(typeof callback==='function')callback(user as never);return vi.fn()})
    vi.mocked(reload).mockResolvedValue(undefined)
    vi.mocked(getDoc).mockResolvedValue({exists:()=>true,data:()=>({username:'signed_in',displayName:'Signed In Member'})} as never)
    const meta={fromCache:false,hasPendingWrites:false}
    const row=(n:number,name='Other')=>({id:'a'+String(n).padStart(2,'0'),metadata:meta,data:()=>({username:'member_'+n,displayName:name})})
    openApp();await waitFor(()=>expect(getDoc).toHaveBeenCalledTimes(1))
    vi.mocked(getDocsFromServer).mockResolvedValueOnce({metadata:meta,docs:[]} as never).mockResolvedValueOnce({metadata:meta,docs:Array.from({length:41},(_,n)=>row(n))} as never)
    fireEvent.click(screen.getByRole('button',{name:'Find people by username'}))
    fireEvent.change(screen.getByPlaceholderText('Search'),{target:{value:'e M'}})
    expect(await screen.findByText('No matches in the checked profiles.')).toBeInTheDocument()
    expect(screen.getByText('Directory batches checked: 1 / 5')).toBeInTheDocument()
    expect(getDocsFromServer).toHaveBeenCalledTimes(2)
    vi.mocked(getDocsFromServer).mockResolvedValueOnce({metadata:meta,docs:[row(40,'Mee Maw')]} as never)
    fireEvent.click(screen.getByRole('button',{name:'Search more profiles'}))
    expect(await screen.findByRole('button',{name:'View Mee Maw profile'})).toBeInTheDocument()
    expect(screen.getByText('Reached the end of this directory check.')).toBeInTheDocument()
    expect(getDocsFromServer).toHaveBeenCalledTimes(3)
    expect(JSON.stringify(vi.mocked(getDocsFromServer).mock.calls[2][0])).toContain('a39')
    expect(screen.queryByRole('button',{name:'Search more profiles'})).not.toBeInTheDocument()
  })

  it('opens public profiles from people search and enters the selected conversation without exposing email', async () => {
    const user = { uid: 'signed-in-user', email: 'member@example.com', emailVerified: true, photoURL: null, displayName: 'Signed In Member' }
    vi.mocked(onAuthStateChanged).mockImplementation((_auth, callback) => { if (typeof callback === 'function') callback(user as never); return vi.fn() })
    vi.mocked(reload).mockResolvedValue(undefined)
    vi.mocked(getDoc)
      .mockResolvedValueOnce({ exists: () => true, data: () => ({ username: 'signed_in', displayName: 'Signed In Member' }) } as never)
      .mockResolvedValue({ exists: () => true, data: () => ({
        uid: 'target-user', username: 'mee_maw', displayName: 'Mee Maw',
        photoURL: 'https://media.example/avatar.jpg', about: 'A Chater member',
        location: 'Onitsha', occupation: 'Designer', email: 'private@example.com'
      }),metadata:{fromCache:false,hasPendingWrites:false} } as never)
    openApp()
    await waitFor(() => expect(getDoc).toHaveBeenCalledTimes(1))
    const member = { id: 'target-user', metadata:{fromCache:false,hasPendingWrites:false}, data: () => ({
      uid: 'target-user', username: 'mee_maw', displayName: 'Mee Maw',
      photoURL: 'https://media.example/avatar.jpg'
    }) }
    const meta={fromCache:false,hasPendingWrites:false}
    vi.mocked(getDocsFromServer).mockResolvedValueOnce({docs:[member],metadata:meta} as never).mockResolvedValueOnce({docs:[member],metadata:meta} as never)
    vi.mocked(getDocFromServer).mockResolvedValue({exists:()=>false,data:()=>undefined,metadata:meta} as never)
    fireEvent.click(screen.getByRole('button', { name: 'Find people by username' }))
    fireEvent.change(screen.getByPlaceholderText('Search'), { target: { value: 'mee' } })
    await waitFor(() => expect(screen.getByRole('button', { name: 'View Mee Maw profile' })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'View Mee Maw profile' }))
    const publicProfileDialog = await screen.findByRole('dialog', { name: 'Mee Maw profile' })
    expect(publicProfileDialog).toBeInTheDocument()
    expect(within(publicProfileDialog).getByText('@mee_maw')).toBeInTheDocument()
    expect(screen.getByText('A Chater member')).toBeInTheDocument()
    expect(screen.getByText('Onitsha')).toBeInTheDocument()
    expect(screen.getByText('Designer')).toBeInTheDocument()
    expect(screen.queryByText('private@example.com')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Message' }))
    expect(await screen.findByRole('dialog', { name: 'Conversation with Mee Maw' })).toBeInTheDocument()
    const messageInput = screen.getByRole('textbox', { name: 'Message' })
    expect(messageInput).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Record voice message' })).toBeEnabled()
    fireEvent.change(messageInput, { target: { value: 'Hello from Chater' } })
    const sendButton = screen.getByRole('button', { name: 'Send message' })
    expect(sendButton).toBeEnabled()
    fireEvent.click(sendButton)
    await waitFor(() => expect(runTransaction).toHaveBeenCalled())
    expect(messageInput).toHaveValue('')

    fireEvent.click(screen.getByRole('button', { name: 'Chat options' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'View contact' }))
    const chatContactProfile = await screen.findByRole('dialog', { name: 'Mee Maw profile' })
    expect(chatContactProfile).toHaveClass('conversation-contact-profile')
    expect(screen.getByRole('button', { name: 'Back to chat' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Message' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add to contacts' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Block account' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Add to contacts' }))
    await waitFor(() => expect(screen.getByText('Contact saved to your Chater account.')).toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Remove from contacts' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Block account' }))
    expect(screen.getByRole('group', { name: 'Confirm block account' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm block' }))
    await waitFor(() => expect(screen.getByText('@mee_maw can no longer contact you on Chater.')).toBeInTheDocument())
    expect(setDoc).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ uid: 'target-user', createdAt: 'SERVER_TIMESTAMP' }))

    fireEvent.click(screen.getByRole('button', { name: 'Back to chat' }))
    expect(await screen.findByRole('dialog', { name: 'Conversation with Mee Maw' })).toBeInTheDocument()
    expect(screen.getByText('You blocked this account. Unblock them to send messages again.')).toBeInTheDocument()
  })

  it('opens a scanned Chater QR username as the matching public profile', async () => {
    const user = { uid: 'signed-in-user', email: 'member@example.com', emailVerified: true, photoURL: null, displayName: 'Signed In Member' }
    vi.mocked(onAuthStateChanged).mockImplementation((_auth, callback) => { if (typeof callback === 'function') callback(user as never); return vi.fn() })
    vi.mocked(reload).mockResolvedValue(undefined)
    vi.mocked(getDoc)
      .mockResolvedValueOnce({ exists: () => true, data: () => ({ username: 'signed_in', displayName: 'Signed In Member' }) } as never)
      .mockResolvedValueOnce({ exists: () => true, data: () => ({ uid: 'target-user' }) } as never)
      .mockResolvedValueOnce({ exists: () => true, data: () => ({
        username: 'mee_maw', displayName: 'Mee Maw', photoURL: 'https://media.example/avatar.jpg',
        about: 'A public profile', location: 'Onitsha', occupation: 'Designer'
      }),metadata:{fromCache:false,hasPendingWrites:false} } as never)
    openApp()
    await waitFor(() => expect(getDoc).toHaveBeenCalledTimes(1))
    fireEvent.click(screen.getByRole('button', { name: 'Find people by username' }))
    fireEvent.click(screen.getByRole('button', { name: 'Scan Chater QR code' }))
    expect(screen.getByRole('dialog', { name: 'Scan a Chater QR code' })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Enter a Chater username or invite link'), { target: { value: '@mee_maw' } })
    fireEvent.click(screen.getByRole('button', { name: 'Find' }))
    expect(await screen.findByRole('dialog', { name: 'Mee Maw profile' })).toBeInTheDocument()
    expect(screen.getByText('A public profile')).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Scan a Chater QR code' })).not.toBeInTheDocument()
  })

  it('routes pasted group QR URL to invitation preview instead of joining or navigating externally',async()=>{
    const user={uid:'signed-in-user',email:'member@example.com',emailVerified:true,photoURL:null,displayName:'Signed In Member'}
    vi.mocked(onAuthStateChanged).mockImplementation((_auth,callback)=>{if(typeof callback==='function')callback(user as never);return vi.fn()})
    vi.mocked(reload).mockResolvedValue(undefined)
    vi.mocked(getDoc).mockResolvedValue({exists:()=>true,data:()=>({username:'signed_in',displayName:'Signed In Member'})} as never)
    openApp()
    await screen.findByRole('button',{name:'Find people by username'})
    fireEvent.click(screen.getByRole('button',{name:'Find people by username'}))
    fireEvent.click(screen.getByRole('button',{name:'Scan Chater QR code'}))
    const url='https://henrymeraldcompany-bit.github.io/chater/#invite='+'a'.repeat(48)
    fireEvent.change(screen.getByLabelText('Enter a Chater username or invite link'),{target:{value:url}})
    fireEvent.click(screen.getByRole('button',{name:'Find'}))
    expect(await screen.findByRole('dialog',{name:'Group invitation'})).toBeInTheDocument()
    expect(screen.queryByRole('dialog',{name:'Scan a Chater QR code'})).not.toBeInTheDocument()
    expect(window.location.hash).toBe('#invite='+'a'.repeat(48))
    expect(screen.queryByRole('button',{name:'Request to join'})).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'Close group invitation'}))
    expect(window.location.hash).toBe('')
  })

  function openGroupInvitation() {
    const user={uid:'signed-in-user',email:'member@example.com',emailVerified:true,photoURL:null,displayName:'Signed In Member'}
    vi.mocked(onAuthStateChanged).mockImplementation((_auth,callback)=>{if(typeof callback==='function')callback(user as never);return vi.fn()})
    vi.mocked(getDoc).mockResolvedValue({exists:()=>true,data:()=>({username:'signed_in',displayName:'Signed In Member'})} as never)
    openApp()
  }

  it('opens a copied group invite without ever invoking the camera',async()=>{
    const original=Object.getOwnPropertyDescriptor(navigator,'mediaDevices')
    const getUserMedia=vi.fn()
    Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia}})
    try{
      openGroupInvitation()
      await screen.findByRole('button',{name:'Find people by username'})
      fireEvent.click(screen.getAllByRole('button',{name:'Groups'})[0])
      fireEvent.click(await screen.findByRole('button',{name:'Open invite'}))
      const dialog=screen.getByRole('dialog',{name:'Open group invitation'})
      expect(within(dialog).queryByLabelText('Camera preview for QR scanning')).not.toBeInTheDocument()
      fireEvent.change(within(dialog).getByLabelText('Paste a group invite link'),{target:{value:'@not_a_group'}})
      fireEvent.click(within(dialog).getByRole('button',{name:'Open'}))
      expect(within(dialog).getByRole('status')).toHaveTextContent('valid Chater group invite link')
      const url='https://henrymeraldcompany-bit.github.io/chater/#invite='+'b'.repeat(48)
      fireEvent.change(within(dialog).getByLabelText('Paste a group invite link'),{target:{value:url}})
      fireEvent.click(within(dialog).getByRole('button',{name:'Open'}))
      expect(await screen.findByRole('dialog',{name:'Group invitation'})).toBeInTheDocument()
      expect(getUserMedia).not.toHaveBeenCalled()
      fireEvent.click(screen.getByRole('button',{name:'Close group invitation'}))
    }finally{
      if(original)Object.defineProperty(navigator,'mediaDevices',original)
      else Reflect.deleteProperty(navigator,'mediaDevices')
    }
  })

  it('reads a saved QR image locally and requires explicit confirmation before opening an invite',async()=>{
    const decode=vi.spyOn(qrImageApi,'scanQRImage').mockResolvedValue('https://henrymeraldcompany-bit.github.io/chater/#invite='+'a'.repeat(48))
    try{
      openGroupInvitation()
      await screen.findByRole('button',{name:'Find people by username'})
      fireEvent.click(screen.getAllByRole('button',{name:'Groups'})[0])
      fireEvent.click(await screen.findByRole('button',{name:'Open invite'}))
      const dialog=screen.getByRole('dialog',{name:'Open group invitation'})
      const file=new File(['fixture'],'test.png',{type:'image/png'})
      fireEvent.change(within(dialog).getByLabelText('Choose QR image'),{target:{files:[file]}})
      expect(await within(dialog).findByText('Group invitation found. Review the link, then open it.')).toBeInTheDocument()
      expect(decode).toHaveBeenCalledWith(file,expect.any(AbortSignal))
      expect(within(dialog).getByLabelText('Paste a group invite link')).toHaveValue('https://henrymeraldcompany-bit.github.io/chater/#invite='+'a'.repeat(48))
      expect(window.location.hash).toBe('')
      expect(screen.queryByRole('dialog',{name:'Group invitation'})).not.toBeInTheDocument()
      fireEvent.click(within(dialog).getByRole('button',{name:'Open'}))
      expect(await screen.findByRole('dialog',{name:'Group invitation'})).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button',{name:'Close group invitation'}))
    }finally{decode.mockRestore()}
  })
  it('rejects foreign or wrong-scope image QR codes and suppresses a late result after cancel',async()=>{
    let finish!:(value:string)=>void
    const decode=vi.spyOn(qrImageApi,'scanQRImage').mockResolvedValueOnce('https://evil.example/?chater_user=alpha').mockResolvedValueOnce('https://henrymeraldcompany-bit.github.io/chater/?chater_user=alpha').mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve}))
    try{
      openGroupInvitation()
      await screen.findByRole('button',{name:'Find people by username'})
      fireEvent.click(screen.getAllByRole('button',{name:'Groups'})[0])
      fireEvent.click(await screen.findByRole('button',{name:'Open invite'}))
      const dialog=screen.getByRole('dialog',{name:'Open group invitation'})
      const select=()=>fireEvent.change(within(dialog).getByLabelText('Choose QR image'),{target:{files:[new File(['fixture'],'test.png',{type:'image/png'})]}})
      select()
      expect(await within(dialog).findByText('This image does not contain a supported Chater code.')).toBeInTheDocument()
      expect(within(dialog).getByLabelText('Paste a group invite link')).toHaveValue('')
      select()
      expect(await within(dialog).findByText('This image does not contain a supported Chater code.')).toBeInTheDocument()
      select()
      expect(within(dialog).getByRole('button',{name:'Open'})).toBeDisabled()
      fireEvent.click(within(dialog).getByRole('button',{name:'Cancel scan'}))
      expect(decode.mock.calls[2][1].aborted).toBe(true)
      await act(async()=>finish('https://henrymeraldcompany-bit.github.io/chater/#invite='+'c'.repeat(48)))
      expect(within(dialog).getByLabelText('Paste a group invite link')).toHaveValue('')
      expect(window.location.hash).toBe('')
    }finally{decode.mockRestore()}
  })
  it('fills a profile username from a saved Chater QR without automatically querying the account',async()=>{
    const decode=vi.spyOn(qrImageApi,'scanQRImage').mockResolvedValue('https://henrymeraldcompany-bit.github.io/chater/?chater_user=alpha')
    try{
      openGroupInvitation()
      await screen.findByRole('button',{name:'Find people by username'})
      fireEvent.click(screen.getByRole('button',{name:'Find people by username'}))
      fireEvent.click(screen.getByRole('button',{name:'Scan Chater QR code'}))
      const dialog=screen.getByRole('dialog',{name:'Scan a Chater QR code'})
      const reads=vi.mocked(getDoc).mock.calls.length
      fireEvent.change(within(dialog).getByLabelText('Choose QR image'),{target:{files:[new File(['fixture'],'test.jpg',{type:'image/jpeg'})]}})
      expect(await within(dialog).findByText('Profile code found. Check the username, then find the profile.')).toBeInTheDocument()
      expect(within(dialog).getByLabelText('Enter a Chater username or invite link')).toHaveValue('@alpha')
      expect(vi.mocked(getDoc).mock.calls.length).toBe(reads)
      expect(screen.queryByRole('dialog',{name:'Group invitation'})).not.toBeInTheDocument()
    }finally{decode.mockRestore()}
  })

  it('requests a camera only after explicit action and stops a late grant after closing or stopping',async()=>{
    const original=Object.getOwnPropertyDescriptor(navigator,'mediaDevices')
    let resolveStream!:(stream:MediaStream)=>void
    const getUserMedia=vi.fn(()=>new Promise<MediaStream>(resolve=>{resolveStream=resolve}))
    Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia}})
    try{
      openGroupInvitation()
      await screen.findByRole('button',{name:'Find people by username'})
      fireEvent.click(screen.getAllByRole('button',{name:'Groups'})[0])
      fireEvent.click(await screen.findByRole('button',{name:'Open invite'}))
      expect(getUserMedia).not.toHaveBeenCalled()
      fireEvent.click(screen.getByRole('button',{name:'Scan QR with camera'}))
      expect(getUserMedia).toHaveBeenCalledWith({video:{facingMode:{ideal:'environment'}},audio:false})
      fireEvent.click(screen.getByRole('button',{name:'Stop camera'}))
      const stop=vi.fn()
      await act(async()=>{resolveStream({getTracks:()=>[{stop}]} as unknown as MediaStream)})
      expect(stop).toHaveBeenCalledOnce()
      expect(screen.getByLabelText('Paste a group invite link')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button',{name:'Scan QR with camera'}))
      fireEvent.click(screen.getByRole('button',{name:'Close QR scanner'}))
      const stop2=vi.fn()
      await act(async()=>{resolveStream({getTracks:()=>[{stop:stop2}]} as unknown as MediaStream)})
      expect(stop2).toHaveBeenCalledOnce()
      fireEvent.click(screen.getByRole('button',{name:'Open invite'}))
      expect(getUserMedia).toHaveBeenCalledTimes(2)
      expect(screen.getByRole('button',{name:'Scan QR with camera'})).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button',{name:'Scan QR with camera'}))
      fireEvent.change(screen.getByLabelText('Paste a group invite link'),{target:{value:'https://henrymeraldcompany-bit.github.io/chater/#invite='+'d'.repeat(48)}})
      fireEvent.click(screen.getByRole('button',{name:'Open'}))
      expect(await screen.findByRole('dialog',{name:'Group invitation'})).toBeInTheDocument()
      const stop3=vi.fn()
      await act(async()=>{resolveStream({getTracks:()=>[{stop:stop3}]} as unknown as MediaStream)})
      expect(stop3).toHaveBeenCalledOnce()
      fireEvent.click(screen.getByRole('button',{name:'Close group invitation'}))
    }finally{
      if(original)Object.defineProperty(navigator,'mediaDevices',original)
      else Reflect.deleteProperty(navigator,'mediaDevices')
    }
  })

  it('keeps paste available after a rejected camera permission and allows an explicit retry',async()=>{
    const original=Object.getOwnPropertyDescriptor(navigator,'mediaDevices')
    const getUserMedia=vi.fn(async()=>{throw new Error('Permission denied')})
    Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia}})
    try{
      openGroupInvitation()
      await screen.findByRole('button',{name:'Find people by username'})
      fireEvent.click(screen.getAllByRole('button',{name:'Groups'})[0])
      fireEvent.click(await screen.findByRole('button',{name:'Open invite'}))
      fireEvent.click(screen.getByRole('button',{name:'Scan QR with camera'}))
      expect(await screen.findByText(/Camera permission was not granted/)).toBeInTheDocument()
      expect(screen.getByLabelText('Paste a group invite link')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button',{name:'Scan QR with camera'}))
      expect(getUserMedia).toHaveBeenCalledTimes(2)
      await screen.findByText(/Camera permission was not granted/)
      fireEvent.change(screen.getByLabelText('Paste a group invite link'),{target:{value:'https://henrymeraldcompany-bit.github.io/chater/#invite='+'c'.repeat(48)}})
      fireEvent.click(screen.getByRole('button',{name:'Open'}))
      expect(await screen.findByRole('dialog',{name:'Group invitation'})).toBeInTheDocument()
      expect(getUserMedia).toHaveBeenCalledTimes(2)
      fireEvent.click(screen.getByRole('button',{name:'Close group invitation'}))
    }finally{
      if(original)Object.defineProperty(navigator,'mediaDevices',original)
      else Reflect.deleteProperty(navigator,'mediaDevices')
    }
  })

  it('offers ten selectable accent colour presets in settings', () => {
    openApp()
    fireEvent.click(screen.getAllByRole('button', { name: 'Settings' })[0])
    expect(screen.getByRole('group', { name: 'Choose an accent colour' })).toBeInTheDocument()
    const cyan = screen.getByRole('button', { name: 'Cyan' })
    const violet = screen.getByRole('button', { name: 'Violet' })
    const gold = screen.getByRole('button', { name: 'Gold' })
    expect(cyan).toHaveAttribute('aria-pressed', 'true')
    expect(gold).toHaveAttribute('aria-pressed', 'false')
    expect(document.documentElement.style.getPropertyValue('--accent')).toBe('#00fdff8b')
    fireEvent.click(violet)
    expect(violet).toHaveAttribute('aria-pressed', 'true')
    expect(gold).toHaveAttribute('aria-pressed', 'false')
    expect(document.documentElement.style.getPropertyValue('--accent')).toBe('#a78bfa')
    fireEvent.click(cyan)
    expect(cyan).toHaveAttribute('aria-pressed', 'true')
    expect(document.documentElement.style.getPropertyValue('--accent')).toBe('#00fdff8b')
    fireEvent.click(gold)
    expect(document.documentElement.style.getPropertyValue('--accent')).toBe('#eab308')
  })

  it('migrates the incorrectly saved Gold default back to original translucent cyan', () => {
    window.localStorage.setItem('chater:preferences:accent', '#eab308')
    openApp()
    expect(document.documentElement.style.getPropertyValue('--accent')).toBe('#00fdff8b')
    expect(window.localStorage.getItem('chater:preferences:accent')).toBe('#00fdff8b')
  })

  it('applies a valid custom HEX accent and rejects incomplete values', () => {
    openApp()
    fireEvent.click(screen.getAllByRole('button', { name: 'Settings' })[0])
    const hexInput = screen.getByLabelText('Custom HEX colour')
    const apply = screen.getByRole('button', { name: 'Apply' })
    fireEvent.change(hexInput, { target: { value: '#12ab' } })
    expect(apply).toBeDisabled()
    fireEvent.change(hexInput, { target: { value: '12ABEF' } })
    expect(apply).toBeEnabled()
    fireEvent.click(apply)
    expect(document.documentElement.style.getPropertyValue('--accent')).toBe('#12abef')
    expect(screen.getByRole('status')).toHaveTextContent('Custom accent colour applied')
    fireEvent.change(hexInput, { target: { value: '#00fdff8b' } })
    expect(apply).toBeEnabled()
    fireEvent.click(apply)
    expect(document.documentElement.style.getPropertyValue('--accent')).toBe('#00fdff8b')
  })

  it('remembers the selected accent colour after the app is reopened', () => {
    openApp()
    fireEvent.click(screen.getAllByRole('button', { name: 'Settings' })[0])
    fireEvent.click(screen.getByRole('button', { name: 'Gold' }))
    expect(window.localStorage.getItem('chater:preferences:accent')).toBe('#eab308')

    cleanup()
    openApp()
    expect(document.documentElement.style.getPropertyValue('--accent')).toBe('#eab308')
    fireEvent.click(screen.getAllByRole('button', { name: 'Settings' })[0])
    expect(screen.getByRole('button', { name: 'Gold' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('keeps the selected accent colour when switching between dark and light themes', () => {
    openApp()
    fireEvent.click(screen.getAllByRole('button', { name: 'Settings' })[0])
    fireEvent.click(screen.getByRole('button', { name: 'Gold' }))
    const theme = screen.getByLabelText('General theme')
    fireEvent.change(theme, { target: { value: 'light' } })
    expect(document.documentElement).toHaveAttribute('data-theme', 'light')
    expect(document.documentElement.style.getPropertyValue('--accent')).toBe('#eab308')
    fireEvent.change(theme, { target: { value: 'dark' } })
    expect(document.documentElement.style.getPropertyValue('--accent')).toBe('#eab308')
  })

  it('offers dark, light and system appearance choices and persists them', () => {
    openApp()
    fireEvent.click(screen.getAllByRole('button', { name: 'Settings' })[0])
    const theme = screen.getByLabelText('General theme')
    expect(theme).toHaveValue('dark')
    fireEvent.change(theme, { target: { value: 'light' } })
    expect(document.documentElement).toHaveAttribute('data-theme', 'light')
    expect(window.localStorage.getItem('chater:preferences:theme')).toBe('light')
    fireEvent.change(theme, { target: { value: 'dark' } })
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
    fireEvent.change(theme, { target: { value: 'system' } })
    expect(document.documentElement).toHaveAttribute('data-theme-preference', 'system')
    expect(['light', 'dark']).toContain(document.documentElement.getAttribute('data-theme'))
    expect(window.localStorage.getItem('chater:preferences:theme')).toBe('system')
  })

  it('restores the saved light appearance on the next launch', () => {
    window.localStorage.setItem('chater:preferences:theme', 'light')
    openApp()
    expect(document.documentElement).toHaveAttribute('data-theme', 'light')
  })

  it('uses dark appearance when the saved theme preference is invalid', () => {
    window.localStorage.setItem('chater:preferences:theme', 'sepia')
    openApp()
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
    expect(window.localStorage.getItem('chater:preferences:theme')).toBe('dark')
  })

  it('loads appearance settings from the signed-in account and saves changes back to that account', async () => {
    const user = { uid: 'appearance-user', email: 'appearance@example.com', emailVerified: true, photoURL: null, displayName: 'Appearance User' }
    vi.mocked(onAuthStateChanged).mockImplementation((_auth, callback) => { if (typeof callback === 'function') callback(user as never); return vi.fn() })
    vi.mocked(reload).mockResolvedValue(undefined)
    vi.mocked(getDoc).mockResolvedValue({
      exists: () => true,
      data: () => ({
        uid: user.uid,
        username: 'appearance_user',
        preferences: { theme: 'light', wallpaper: 'ocean', wallpaperImageUrl: '', bubbleStyle: 'soft' }
      })
    } as never)

    openApp()
    await waitFor(() => expect(document.documentElement).toHaveAttribute('data-theme', 'light'))
    expect(document.documentElement).toHaveAttribute('data-wallpaper', 'ocean')
    expect(document.documentElement).toHaveAttribute('data-bubble-style', 'soft')

    fireEvent.click(screen.getAllByRole('button', { name: 'Settings' })[0])
    expect(screen.getByLabelText('General theme')).toHaveValue('light')
    expect(screen.getByRole('button', { name: 'Soft' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.change(screen.getByLabelText('General theme'), { target: { value: 'dark' } })
    fireEvent.click(screen.getByRole('button', { name: 'Square' }))
    fireEvent.click(screen.getByRole('button', { name: 'Midnight' }))

    await waitFor(() => expect(setDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        uid: user.uid,
        preferences: expect.objectContaining({
          theme: 'dark',
          wallpaper: 'midnight',
          bubbleStyle: 'square'
        })
      }),
      { merge: true }
    ))
    expect(window.localStorage.getItem('chater:preferences:theme:' + user.uid)).toBe('dark')
    expect(window.localStorage.getItem('chater:preferences:bubble-style:' + user.uid)).toBe('square')
  })

  it('uploads a custom image for the general chat theme and saves its URL to the account', async () => {
    const user = { getIdToken:vi.fn(async()=> 'test-token'),uid: 'wallpaper-user', email: 'wallpaper@example.com', emailVerified: true, photoURL: null, displayName: 'Wallpaper User' }
    const imageUrl = 'https://chater-media.henrymeraldcompany.workers.dev/media/users/wallpaper-user/wallpapers/general/background.png'
    vi.mocked(onAuthStateChanged).mockImplementation((_auth, callback) => { if (typeof callback === 'function') callback(user as never); return vi.fn() })
    vi.mocked(reload).mockResolvedValue(undefined)
    vi.mocked(getDoc).mockResolvedValue({
      exists: () => true,
      data: () => ({ uid: user.uid, username: 'wallpaper_user' })
    } as never)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success:true,url: imageUrl })
    }))

    openApp()
    await waitFor(() => expect(getDoc).toHaveBeenCalled())
    fireEvent.click(screen.getAllByRole('button', { name: 'Settings' })[0])
    const file = new File(['wallpaper image'], 'background.png', { type: 'image/png' })
    fireEvent.change(screen.getByLabelText('Choose general wallpaper image'), { target: { files: [file] } })

    await waitFor(() => expect(document.querySelector('.chat-wallpaper-preview')?.getAttribute('style')).toContain(imageUrl))
    await waitFor(() => expect(setDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        uid: user.uid,
        preferences: expect.objectContaining({ wallpaperImageUrl: imageUrl })
      }),
      { merge: true }
    ))
    expect(fetch).toHaveBeenCalledWith(
      'https://chater-media.henrymeraldcompany.workers.dev/upload',
      expect.objectContaining({ method: 'POST' })
    )
  })

  it('applies a selected wallpaper immediately while the R2 upload is pending and retries a failure',async()=>{
    const user={getIdToken:vi.fn(async()=> 'test-token'),uid:'wallpaper-fast',emailVerified:true,displayName:'Wallpaper Fast',photoURL:null}
    vi.mocked(onAuthStateChanged).mockImplementation((_auth,callback)=>{if(typeof callback==='function')callback(user as never);return vi.fn()})
    let resolveUpload:(v:unknown)=>void=()=>undefined
    const upload=vi.fn().mockImplementationOnce(()=>new Promise(resolve=>{resolveUpload=resolve})).mockResolvedValueOnce({ok:true,json:async()=>({success:true,url:'https://chater-media.henrymeraldcompany.workers.dev/media/users/wallpaper-fast/wallpapers/general/ok.png'})})
    vi.stubGlobal('fetch',upload)
    openApp()
    fireEvent.click(screen.getAllByRole('button',{name:'Settings'})[0])
    const file=new File(['small photo'],'small.png',{type:'image/png'})
    fireEvent.change(screen.getByLabelText('Choose general wallpaper image'),{target:{files:[file]}})
    await waitFor(()=>expect(document.querySelector('.chat-wallpaper-preview')?.getAttribute('style')).toContain('data:image/png;base64,'))
    const request=upload.mock.calls[0]![1]
    expect(request.body).toBe(file)
    expect(request.headers).toMatchObject({'X-Chater-Media-Category':'wallpaper','X-Chater-Media-Scope':'general',Authorization:'Bearer test-token'})
    await act(async()=>resolveUpload({ok:false,json:async()=>({error:'Synthetic offline failure'})}))
    expect(await screen.findByRole('button',{name:'Retry sync'})).toBeInTheDocument()
    expect(document.querySelector('.chat-wallpaper-preview')?.getAttribute('style')).toContain('data:image/png;base64,')
    fireEvent.click(screen.getByRole('button',{name:'Retry sync'}))
    await waitFor(()=>expect(document.querySelector('.chat-wallpaper-preview')?.getAttribute('style')).toContain('chater-media.henrymeraldcompany.workers.dev'))
    expect(localStorage.getItem('chater:pending-wallpaper:wallpaper-fast:general')).toBeNull()
  })

  it('offers chat wallpaper presets and updates the preview', () => {
    openApp()
    fireEvent.click(screen.getAllByRole('button', { name: 'Settings' })[0])
    const group = screen.getByRole('group', { name: 'Choose a general chat wallpaper' })
    expect(group).toBeInTheDocument()
    const ocean = screen.getByRole('button', { name: 'Ocean' })
    fireEvent.click(ocean)
    expect(ocean).toHaveAttribute('aria-pressed', 'true')
    expect(document.documentElement).toHaveAttribute('data-wallpaper', 'ocean')
    expect(screen.getByLabelText('General chat theme preview')).toHaveAttribute('data-wallpaper', 'ocean')
    expect(window.localStorage.getItem('chater:preferences:wallpaper')).toBe('ocean')
  })

  it('restores the saved chat wallpaper preference on launch', () => {
    window.localStorage.setItem('chater:preferences:wallpaper', 'aurora')
    openApp()
    expect(document.documentElement).toHaveAttribute('data-wallpaper', 'aurora')
    fireEvent.click(screen.getAllByRole('button', { name: 'Settings' })[0])
    expect(screen.getByRole('button', { name: 'Aurora' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('falls back to the default wallpaper for an invalid saved value', () => {
    window.localStorage.setItem('chater:preferences:wallpaper', 'unknown')
    openApp()
    expect(document.documentElement).toHaveAttribute('data-wallpaper', 'default')
    expect(window.localStorage.getItem('chater:preferences:wallpaper')).toBe('default')
  })

  it('offers message bubble styles and updates the preview', () => {
    openApp()
    fireEvent.click(screen.getAllByRole('button', { name: 'Settings' })[0])
    const group = screen.getByRole('group', { name: 'Choose a message bubble style' })
    expect(group).toBeInTheDocument()
    const soft = screen.getByRole('button', { name: 'Soft' })
    fireEvent.click(soft)
    expect(soft).toHaveAttribute('aria-pressed', 'true')
    expect(document.documentElement).toHaveAttribute('data-bubble-style', 'soft')
    expect(screen.getByLabelText('Message bubble preview')).toHaveAttribute('data-bubble-style', 'soft')
    expect(window.localStorage.getItem('chater:preferences:bubble-style')).toBe('soft')
  })

  it('restores the saved message bubble style on launch', () => {
    window.localStorage.setItem('chater:preferences:bubble-style', 'square')
    openApp()
    expect(document.documentElement).toHaveAttribute('data-bubble-style', 'square')
    fireEvent.click(screen.getAllByRole('button', { name: 'Settings' })[0])
    expect(screen.getByRole('button', { name: 'Square' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('falls back to rounded message bubbles for an invalid saved value', () => {
    window.localStorage.setItem('chater:preferences:bubble-style', 'unknown')
    openApp()
    expect(document.documentElement).toHaveAttribute('data-bubble-style', 'rounded')
    expect(window.localStorage.getItem('chater:preferences:bubble-style')).toBe('rounded')
  })

  it('provides a keyboard skip link and marks the active navigation destination', () => {
    openApp()
    const skipLink = screen.getByRole('link', { name: 'Skip to main content' })
    expect(skipLink).toHaveAttribute('href', '#main-content')
    expect(document.getElementById('main-content')).toHaveAttribute('tabindex', '-1')
    const chats = screen.getAllByRole('button', { name: 'Chats' })
    expect(chats[0]).toHaveAttribute('aria-current', 'page')
    fireEvent.click(screen.getAllByRole('button', { name: 'Groups' })[0])
    expect(screen.getAllByRole('button', { name: 'Groups' })[0]).toHaveAttribute('aria-current', 'page')
    expect(screen.getAllByRole('button', { name: 'Chats' })[0]).not.toHaveAttribute('aria-current')
  })

  it('validates registration details and creates a Firebase account for valid details', async () => {
    vi.mocked(createUserWithEmailAndPassword).mockResolvedValue({
      user: { uid: 'test-user', email: 'henry@example.com', displayName: 'Henry Example', photoURL: null, emailVerified: false }
    } as never)
    vi.mocked(updateProfile).mockResolvedValue(undefined)
    vi.mocked(signOut).mockResolvedValue(undefined)
    vi.mocked(sendEmailVerification).mockResolvedValue(undefined)
    openApp()
    fireEvent.click(screen.getAllByRole('button', { name: 'You' })[0])
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Henry Example' } })
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'henry@example.com' } })
    fireEvent.change(screen.getByPlaceholderText('yourusername'), { target: { value: 'he' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password123' } })
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'password123' } })
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(screen.getByRole('status')).toHaveTextContent('Username must be 3–20 characters')
    fireEvent.change(screen.getByPlaceholderText('yourusername'), { target: { value: 'henry_cee' } })
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Your account has been created'))
    expect(screen.getByRole('status')).toHaveTextContent('Spam or Junk folder')
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
    expect(signOut).toHaveBeenCalled()
    expect(createUserWithEmailAndPassword).toHaveBeenCalledWith(expect.anything(), 'henry@example.com', 'password123')
    expect(updateProfile).toHaveBeenCalled()
    expect(sendEmailVerification).toHaveBeenCalled()
  })

  it('rejects a username already reserved by another Chater account', async () => {
    const user = { uid: 'duplicate-user', email: 'duplicate@example.com', emailVerified: false, photoURL: null, displayName: 'Duplicate User' }
    vi.mocked(createUserWithEmailAndPassword).mockResolvedValue({ user } as never)
    vi.mocked(runTransaction).mockRejectedValueOnce(Object.assign(new Error('That username is already taken. Choose another username.'), { code: 'chater/username-taken' }))
    vi.mocked(deleteUser).mockResolvedValue(undefined)
    vi.mocked(signOut).mockResolvedValue(undefined)
    openApp()
    fireEvent.click(screen.getAllByRole('button', { name: 'You' })[0])
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Duplicate User' } })
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'duplicate@example.com' } })
    fireEvent.change(screen.getByPlaceholderText('yourusername'), { target: { value: 'taken_name' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password123' } })
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'password123' } })
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('That username is already taken'))
    expect(deleteUser).toHaveBeenCalledWith(user)
    expect(sendEmailVerification).not.toHaveBeenCalled()
  })

  it('blocks unverified sign-in, resends verification, and keeps the user signed out', async () => {
    const user = { uid: 'pending-user', email: 'pending@example.com', emailVerified: false, photoURL: null, displayName: 'Pending User' }
    vi.mocked(signInWithEmailAndPassword).mockResolvedValue({ user } as never)
    vi.mocked(reload).mockResolvedValue(undefined)
    vi.mocked(sendEmailVerification).mockResolvedValue(undefined)
    vi.mocked(signOut).mockResolvedValue(undefined)
    openApp()
    fireEvent.click(screen.getAllByRole('button', { name: 'You' })[0])
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'pending@example.com' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password123' } })
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sign in' }))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Your email is not verified yet'))
    expect(screen.getByRole('status')).toHaveTextContent('Spam or Junk folder')
    expect(sendEmailVerification).toHaveBeenCalledWith(user)
    expect(signOut).toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('lets an unverified user explicitly request another verification email', async () => {
    const user = { uid: 'pending-user', email: 'pending@example.com', emailVerified: false, photoURL: null, displayName: 'Pending User' }
    vi.mocked(signInWithEmailAndPassword).mockResolvedValue({ user } as never)
    vi.mocked(reload).mockResolvedValue(undefined)
    vi.mocked(sendEmailVerification).mockResolvedValue(undefined)
    vi.mocked(signOut).mockResolvedValue(undefined)
    openApp()
    fireEvent.click(screen.getAllByRole('button', { name: 'You' })[0])
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'pending@example.com' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password123' } })
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sign in' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Resend verification email' })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'Resend verification email' }))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('A new verification email has been sent'))
    expect(sendEmailVerification).toHaveBeenCalledTimes(2)
    expect(signOut).toHaveBeenCalledTimes(2)
  })

  it('sends a password reset email and gives inbox and spam-folder guidance', async () => {
    vi.mocked(sendPasswordResetEmail).mockResolvedValue(undefined)
    openApp()
    fireEvent.click(screen.getAllByRole('button', { name: 'You' })[0])
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    fireEvent.click(screen.getByRole('button', { name: 'Forgot password?' }))
    expect(screen.getByRole('heading', { name: 'Reset your password' })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'henry@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send reset link' }))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('If an account exists for this email address'))
    expect(screen.getByRole('status')).toHaveTextContent('Spam or Junk folder')
    expect(sendPasswordResetEmail).toHaveBeenCalledWith(expect.anything(), 'henry@example.com')
    expect(screen.getByRole('button', { name: 'Back to sign in' })).toBeInTheDocument()
  })

  it('shows a useful message when password reset is rate limited', async () => {
    vi.mocked(sendPasswordResetEmail).mockRejectedValue({ code: 'auth/too-many-requests' })
    openApp()
    fireEvent.click(screen.getAllByRole('button', { name: 'You' })[0])
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    fireEvent.click(screen.getByRole('button', { name: 'Forgot password?' }))
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'henry@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send reset link' }))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Too many attempts'))
    expect(sendPasswordResetEmail).toHaveBeenCalledTimes(1)
  })

  it('allows a signed-in user to edit and save the complete profile from the pencil control', async () => {
    const user = { getIdToken:vi.fn(async()=> 'test-token'),uid: 'test-user', email: 'henry@example.com', emailVerified: true, photoURL: null, displayName: 'Henry Example' }
    vi.mocked(signInWithEmailAndPassword).mockResolvedValue({ user } as never)
    vi.mocked(reload).mockResolvedValue(undefined)
    vi.mocked(updateProfile).mockResolvedValue(undefined)
    vi.mocked(setDoc).mockResolvedValue(undefined)
    openApp()
    fireEvent.click(screen.getAllByRole('button', { name: 'You' })[0])
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'henry@example.com' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password123' } })
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sign in' }))
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Henry Example' })).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: 'Edit your profile' }))
    fireEvent.change(screen.getByLabelText('Profile name'), { target: { value: 'Henry Cee' } })
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'henry_cee' } })
    fireEvent.change(screen.getByLabelText('About you'), { target: { value: 'Building useful tools every day.' } })
    fireEvent.change(screen.getByLabelText('Occupation'), { target: { value: 'Software creator' } })
    fireEvent.change(screen.getByLabelText('Location'), { target: { value: 'Anambra, Nigeria' } })
    fireEvent.change(screen.getByLabelText('Who can see profile details?'),{target:{value:'only-me'}})
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }))

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Henry Cee' })).toBeInTheDocument())
    expect(updateProfile).toHaveBeenCalledWith(user, { displayName: 'Henry Cee' })
    expect(runTransaction).toHaveBeenCalled()
    expect(await screen.findByText('Building useful tools every day.')).toBeInTheDocument()
    expect(screen.getByText('Software creator')).toBeInTheDocument()
    expect(screen.getByText('Anambra, Nigeria')).toBeInTheDocument()
    expect(screen.getByText('About, location and occupation: Only me')).toBeInTheDocument()
    expect(screen.queryByText(/These details are optional/)).not.toBeInTheDocument()
  })

  it('opens privacy and security directly from the You profile options', () => {
    openApp()
    fireEvent.click(screen.getAllByRole('button', { name: 'You' })[0])
    fireEvent.click(screen.getByRole('button', { name: /Privacy and security/ }))
    expect(screen.getByRole('heading', { name: 'Privacy and security' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Change password' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Appearance' })).not.toBeInTheDocument()
  })

  it('keeps Chat settings, Notifications, and Help separate from privacy and security', () => {
    openApp()
    fireEvent.click(screen.getAllByRole('button', { name: 'You' })[0])
    fireEvent.click(screen.getByRole('button', { name: /Privacy and security/ }))
    expect(screen.getByRole('heading', { name: 'Privacy and security' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))

    for (const label of ['Chat settings', 'Notifications', 'Help and support']) {
      fireEvent.click(screen.getByRole('button', { name: new RegExp(label) }))
      expect(screen.getByRole('heading', { name: 'Appearance' })).toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'Change password' })).not.toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    }
  })

  it('localizes critical French account and privacy controls without changing account data', () => {
    localStorage.setItem(INTERFACE_LANGUAGE_KEY,'fr')
    openApp()
    fireEvent.click(screen.getAllByRole('button',{name:'Paramètres'})[0])
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:/Confidentialité et sécurité/}))
    expect(screen.getByRole('heading',{name:'Confidentialité et sécurité'})).toBeInTheDocument()
    expect(screen.getByLabelText('Mot de passe actuel')).toBeInTheDocument()
    expect(screen.getByRole('button',{name:'Modifier le mot de passe'})).toBeDisabled()
    expect(screen.getByText('Partager mon statut en ligne et ma dernière connexion')).toBeInTheDocument()
    expect(screen.getByText('Envoyer et afficher les confirmations de lecture des discussions privées')).toBeInTheDocument()
    expect(updatePassword).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button',{name:'Fermer les paramètres de sécurité'}))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Compte'}))
    fireEvent.click(screen.getByRole('button',{name:'Supprimer le compte'}))
    expect(screen.getByRole('heading',{name:'Supprimer votre compte ?'})).toBeInTheDocument()
    expect(screen.getByText(/Cette action est définitive/)).toBeInTheDocument()
    expect(screen.getByLabelText('Mot de passe actuel')).toHaveValue('')
    fireEvent.click(screen.getByRole('button',{name:'Annuler'}))
    expect(deleteUser).not.toHaveBeenCalled()
  })

  it('preserves profile drafts and visibility values when switching French and English', async () => {
    const user={uid:'test-user',email:'henry@example.com',emailVerified:true,photoURL:null,displayName:'Henry Example'}
    vi.mocked(signInWithEmailAndPassword).mockResolvedValue({user} as never)
    openApp()
    fireEvent.click(screen.getAllByRole('button',{name:'You'})[0])
    fireEvent.click(screen.getByRole('button',{name:'Sign in'}))
    fireEvent.change(screen.getByLabelText('Email address'),{target:{value:'henry@example.com'}})
    fireEvent.change(screen.getByLabelText('Password'),{target:{value:'password123'}})
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Sign in'}))
    await waitFor(()=>expect(screen.getByRole('heading',{name:'Henry Example'})).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button',{name:'Edit your profile'}))
    fireEvent.change(screen.getByLabelText('About you'),{target:{value:'My literal English note'}})
    fireEvent.change(screen.getByLabelText('Who can see profile details?'),{target:{value:'only-me'}})
    const before=vi.mocked(runTransaction).mock.calls.length
    act(()=>window.dispatchEvent(new StorageEvent('storage',{key:INTERFACE_LANGUAGE_KEY,newValue:'fr'})))
    expect(screen.getByLabelText('À propos de vous')).toHaveValue('My literal English note')
    expect(screen.getByLabelText('Qui peut voir les détails du profil ?')).toHaveValue('only-me')
    expect(screen.getByRole('option',{name:'Moi uniquement'})).toBeInTheDocument()
    expect(screen.getByText(/Votre nom, nom d’utilisateur et photo restent visibles/)).toBeInTheDocument()
    expect(screen.getByRole('heading',{name:'Henry Example'})).toBeInTheDocument()
    expect(vi.mocked(runTransaction).mock.calls.length).toBe(before)
    fireEvent.click(screen.getByRole('button',{name:'Annuler'}))
  })

  it('opens the privacy and security panel from settings', () => {
    openApp()
    fireEvent.click(screen.getAllByRole('button', { name: 'Settings' })[0])
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /Privacy and security/ }))
    expect(screen.getByRole('heading', { name: 'Privacy and security' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Change password' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Change password' })).toBeDisabled()
  })

  it('requires the current password before permanently deleting the account from Chat settings', async () => {
    const user = { uid: 'test-user', email: 'henry@example.com', emailVerified: true, photoURL: null, displayName: 'Henry Example', getIdToken: vi.fn(async () => 'test-firebase-id-token') }
    vi.mocked(signInWithEmailAndPassword).mockResolvedValue({ user } as never)
    vi.mocked(reload).mockResolvedValue(undefined)
    vi.mocked(reauthenticateWithCredential).mockResolvedValue(user as never)
    vi.mocked(deleteUser).mockResolvedValue(undefined)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true })
    }))
    openApp()
    fireEvent.click(screen.getAllByRole('button', { name: 'You' })[0])
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'henry@example.com' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password123' } })
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sign in' }))
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Henry Example' })).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: 'Chat settings' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Account' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete account' }))
    expect(screen.getByRole('heading', { name: 'Delete your account?' })).toBeInTheDocument()
    expect(screen.getByText(/This action is permanent/)).toBeInTheDocument()
    expect(deleteUser).not.toHaveBeenCalled()
    expect(screen.getByText(/Other participants retain shared message records/)).toBeInTheDocument()
    // First attempt: group ownership is not transferable by account deletion.
    const meta={fromCache:false,hasPendingWrites:false}
    vi.mocked(getDocFromServer).mockResolvedValue({exists:()=>false,data:()=>undefined,metadata:meta} as never)
    vi.mocked(getDocsFromServer).mockResolvedValueOnce({metadata:meta,docs:[{id:'owned-group',metadata:meta,data:()=>({ownerId:user.uid,memberIds:[user.uid,'other-member']})}]} as never)
    fireEvent.change(screen.getByLabelText('Current password'), { target: { value: 'password123' } })
    fireEvent.click(screen.getByRole('button', { name: 'Permanently delete' }))
    await waitFor(()=>expect(screen.getByText(/Transfer ownership of any groups/)).toBeInTheDocument())
    expect(fetch).not.toHaveBeenCalledWith(expect.stringContaining('/delete-media'),expect.anything())
    expect(deleteUser).not.toHaveBeenCalled()
    // A locally pending membership snapshot must not trigger irreversible R2 cleanup.
    vi.mocked(getDocsFromServer).mockResolvedValueOnce({metadata:{...meta,hasPendingWrites:true},docs:[]} as never)
    fireEvent.click(screen.getByRole('button', { name: 'Permanently delete' }))
    await waitFor(()=>expect(screen.getByText(/Group membership could not be confirmed/)).toBeInTheDocument())
    expect(fetch).not.toHaveBeenCalledWith(expect.stringContaining('/delete-media'),expect.anything())
    expect(deleteUser).not.toHaveBeenCalled()
    // Retry after server-confirmed transfer; audit-bearing/legacy sole groups
    // are sealed instead of physically deleted, and non-owner exit is journaled.
    const departureSet=vi.fn(),departureUpdate=vi.fn(),departureCommit=vi.fn(async()=>undefined)
    vi.mocked(writeBatch).mockReturnValueOnce({set:departureSet,update:departureUpdate,commit:departureCommit} as never)
    vi.mocked(getDocsFromServer).mockResolvedValueOnce({metadata:meta,docs:[
      {id:'audited-empty',metadata:meta,data:()=>({ownerId:user.uid,memberIds:[user.uid],adminIds:[user.uid],lastMessageId:'',lastPostingEventId:'audit'})},
      {id:'legacy-empty',metadata:meta,data:()=>({ownerId:user.uid,memberIds:[user.uid],adminIds:[user.uid],onlyAdminsCanSend:false})},
      {id:'member-group',metadata:meta,data:()=>({ownerId:'other-owner',memberIds:[user.uid,'other-owner'],adminIds:[user.uid,'other-owner'],lastMessageId:'existing'})}
    ]} as never)
    fireEvent.click(screen.getByRole('button', { name: 'Permanently delete' }))
    await waitFor(() => expect(deleteUser).toHaveBeenCalledWith(user))
    for(const id of ['audited-empty','legacy-empty']){
      expect(updateDoc).toHaveBeenCalledWith(expect.objectContaining({parts:expect.arrayContaining(['groups',id])}),{memberIds:[],adminIds:[],updatedAt:'SERVER_TIMESTAMP'})
      expect(vi.mocked(deleteDoc).mock.calls.some(([ref])=>JSON.stringify(ref).includes(id))).toBe(false)
    }
    expect(departureCommit).toHaveBeenCalledOnce()
    expect(departureUpdate).toHaveBeenCalledWith(expect.objectContaining({parts:expect.arrayContaining(['groups','member-group'])}),expect.objectContaining({lastDepartureEventId:expect.any(String)}))
    expect(departureSet).toHaveBeenCalledWith(expect.objectContaining({parts:expect.arrayContaining(['groups','member-group','departureHistory'])}),expect.objectContaining({actorId:user.uid,subjectId:user.uid,wasAdmin:true,kind:'memberLeft'}))
    expect(getDocsFromServer).toHaveBeenCalled()
    expect(vi.mocked(deleteDoc).mock.calls.some(([ref])=>JSON.stringify(ref).includes('"conversations"'))).toBe(false)
    expect(reauthenticateWithCredential).toHaveBeenCalled()
    expect(getDocs).toHaveBeenCalled()
    expect(query).toHaveBeenCalled()
    expect(where).toHaveBeenCalledWith('uid', '==', user.uid)
    expect(runTransaction).toHaveBeenCalled()
    await waitFor(() => expect(screen.getByRole('heading', { name: /Chats/ })).toBeInTheDocument())
    fireEvent.click(screen.getAllByRole('button', { name: 'You' })[0])
    expect(screen.getByRole('heading', { name: 'Your name' })).toBeInTheDocument()
  })

  it('resumes only the sign-in deletion after a committed profile removal and interrupted Auth deletion', async () => {
    const user={uid:'closing-user',email:'closing@example.test',emailVerified:true,displayName:'Closing User',photoURL:null,getIdToken:vi.fn(async()=> 'test-token')}
    vi.mocked(onAuthStateChanged).mockImplementation((_auth,cb)=>{if(typeof cb==='function')cb(user as never);return vi.fn()})
    vi.mocked(getDoc).mockResolvedValue({exists:()=>true,data:()=>({uid:user.uid})} as never)
    vi.mocked(getDocFromServer).mockResolvedValue({exists:()=>false,data:()=>undefined,metadata:{fromCache:false,hasPendingWrites:false}} as never)
    vi.mocked(getDocsFromServer).mockResolvedValue({docs:[],metadata:{fromCache:false,hasPendingWrites:false}} as never)
    vi.mocked(deleteUser).mockRejectedValueOnce(new Error('network interrupted')).mockResolvedValueOnce(undefined)
    vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:true,json:async()=>({success:true})}))
    openApp()
    fireEvent.click(screen.getAllByRole('button',{name:'You'})[0]);await screen.findByRole('heading',{name:'Closing User'})
    fireEvent.click(screen.getByRole('button',{name:'Chat settings'}));fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Account'}));fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Delete account'}))
    fireEvent.change(screen.getByLabelText('Current password'),{target:{value:'current-password'}});fireEvent.click(screen.getByRole('button',{name:'Permanently delete'}))
    await screen.findByRole('heading',{name:'Finish deleting your account'})
    await screen.findByText(/Your sign-in account still exists/)
    const cleanupCount=vi.mocked(fetch).mock.calls.filter(([url])=>String(url).includes('/delete-media')).length
    expect(cleanupCount).toBe(1)
    expect(screen.queryByRole('heading',{name:'Closing User'})).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Current password'),{target:{value:'current-password'}});fireEvent.click(screen.getByRole('button',{name:'Finish deletion'}))
    await waitFor(()=>expect(deleteUser).toHaveBeenCalledTimes(2))
    await waitFor(()=>expect(screen.queryByRole('heading',{name:'Finish deleting your account'})).not.toBeInTheDocument())
    expect(vi.mocked(fetch).mock.calls.filter(([url])=>String(url).includes('/delete-media'))).toHaveLength(1)
    expect(reauthenticateWithCredential).toHaveBeenCalledTimes(2)
  })

  it('detects a completed profile-removal marker on a new session before attempting profile repair',async()=>{
    const user={uid:'closing-user',email:'closing@example.test',emailVerified:true,displayName:'Closing User',photoURL:null}
    localStorage.setItem('chater:profile:username:closing-user','oldusername')
    vi.mocked(onAuthStateChanged).mockImplementation((_auth,cb)=>{if(typeof cb==='function')cb(user as never);return vi.fn()})
    vi.mocked(getDoc).mockResolvedValue({exists:()=>false,data:()=>undefined} as never)
    vi.mocked(getDocFromServer).mockImplementation(async ref=>JSON.stringify(ref).includes('accountClosures')?{exists:()=>true,data:()=>({profileRemovedAt:'SERVER_TIMESTAMP'})} as never:{exists:()=>false,data:()=>undefined} as never)
    openApp();await screen.findByRole('heading',{name:'Finish deleting your account'})
    expect(deleteUser).not.toHaveBeenCalled()
    expect(runTransaction).not.toHaveBeenCalled()
    expect(vi.mocked(setDoc).mock.calls.some(([ref])=>JSON.stringify(ref).endsWith('"users","closing-user"]}'))).toBe(false)
    vi.mocked(getDocFromServer).mockResolvedValue({exists:()=>false,data:()=>undefined} as never)
  })

  it('normalizes an old Auth avatar and stored profile to the verified R2 copy on account restoration',async()=>{
    const oldUrl='https://res.cloudinary.com/amzak6nf/image/upload/v123/chater/profiles/migrated-user/avatar.png'
    const newUrl='https://chater-media.henrymeraldcompany.workers.dev/media/users/migrated-user/profile/legacy-avatar.png'
    const user={uid:'migrated-user',emailVerified:true,displayName:'Migrated User',photoURL:oldUrl}
    vi.mocked(onAuthStateChanged).mockImplementation((_auth,cb)=>{if(typeof cb==='function')cb(user as never);return vi.fn()})
    vi.mocked(getDoc).mockResolvedValue({exists:()=>true,data:()=>({uid:user.uid,username:'migrated',photoURL:oldUrl})} as never)
    vi.mocked(updateProfile).mockResolvedValue(undefined)
    openApp()
    await waitFor(()=>expect(updateProfile).toHaveBeenCalledWith(user,{photoURL:newUrl}))
    await waitFor(()=>expect(setDoc).toHaveBeenCalledWith(expect.anything(),expect.objectContaining({uid:user.uid,photoURL:newUrl}),{merge:true}))
    fireEvent.click(screen.getAllByRole('button',{name:'You'})[0])
    await waitFor(()=>expect(document.querySelector('.profile-avatar img')).toHaveAttribute('src',newUrl))
    expect(vi.mocked(setDoc).mock.calls.some(([,data])=>data&&typeof data==='object'&&'photoURL' in data&&data.photoURL===oldUrl)).toBe(false)
  })

  it('uploads a profile picture to Cloudflare R2 and saves its URL to Firebase Auth', async () => {
    const user = { getIdToken:vi.fn(async()=> 'test-token'),uid: 'test-user', email: 'henry@example.com', emailVerified: true, photoURL: null, displayName: 'Henry Example' }
    vi.mocked(signInWithEmailAndPassword).mockResolvedValue({ user } as never)
    vi.mocked(reload).mockResolvedValue(undefined)
    vi.mocked(updateProfile).mockResolvedValue(undefined)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success:true,url: 'https://chater-media.henrymeraldcompany.workers.dev/media/users/test-user/profile/avatar.png' })
    }))
    openApp()
    fireEvent.click(screen.getAllByRole('button', { name: 'You' })[0])
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'henry@example.com' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password123' } })
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sign in' }))
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Henry Example' })).toBeInTheDocument())

    const file = new File(['image bytes'], 'avatar.png', { type: 'image/png' })
    fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [file] } })
    await waitFor(() => expect(document.querySelector('.profile-avatar img')).toHaveAttribute('src', 'https://chater-media.henrymeraldcompany.workers.dev/media/users/test-user/profile/avatar.png'))
    expect(screen.queryByText('Your profile picture has been updated.')).not.toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith(
      'https://chater-media.henrymeraldcompany.workers.dev/upload',
      expect.objectContaining({ method: 'POST' })
    )
    expect(updateProfile).toHaveBeenCalledWith(user, {
      photoURL: 'https://chater-media.henrymeraldcompany.workers.dev/media/users/test-user/profile/avatar.png'
    })
  })

  it('shows a clear R2 upload error and resets the uploading state', async () => {
    const user = { getIdToken:vi.fn(async()=> 'test-token'),uid: 'test-user', email: 'henry@example.com', emailVerified: true, photoURL: null, displayName: 'Henry Example' }
    vi.mocked(signInWithEmailAndPassword).mockResolvedValue({ user } as never)
    vi.mocked(reload).mockResolvedValue(undefined)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ error: 'Storage rejected the file' })
    }))
    openApp()
    fireEvent.click(screen.getAllByRole('button', { name: 'You' })[0])
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'henry@example.com' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password123' } })
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sign in' }))
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Henry Example' })).toBeInTheDocument())

    const file = new File(['image bytes'], 'avatar.png', { type: 'image/png' })
    fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [file] } })
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Storage rejected the file'))
    expect(screen.getByLabelText('Add or change profile picture')).toBeEnabled()
  })

  it('asks for confirmation before signing out from Chat settings', async () => {
    const user = { getIdToken:vi.fn(async()=> 'test-token'),uid: 'test-user', email: 'henry@example.com', emailVerified: true, photoURL: null, displayName: 'Henry Example' }
    vi.mocked(signInWithEmailAndPassword).mockResolvedValue({ user } as never)
    vi.mocked(reload).mockResolvedValue(undefined)
    vi.mocked(signOut).mockResolvedValue(undefined)
    openApp()
    fireEvent.click(screen.getAllByRole('button', { name: 'You' })[0])
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'henry@example.com' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password123' } })
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sign in' }))
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Henry Example' })).toBeInTheDocument())
    expect(screen.queryByText('Email verified')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Chat settings' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Account' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sign out' }))
    expect(screen.getByRole('heading', { name: 'Sign out?' })).toBeInTheDocument()
    expect(screen.getByText('Are you sure you want to sign out of your account?')).toBeInTheDocument()
    expect(signOut).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('heading', { name: 'Sign out?' })).not.toBeInTheDocument()
    expect(signOut).not.toHaveBeenCalled()
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sign out' }))
    fireEvent.click(screen.getByRole('button', { name: 'Yes, sign out' }))
    await waitFor(() => expect(signOut).toHaveBeenCalled())
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Your name' })).toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()
    expect(screen.queryByText('Henry Example')).not.toBeInTheDocument()
  })


  it('uses Android system Back to close Settings and return to the current Chater tab', () => {
    openApp()
    fireEvent.click(screen.getByRole('button', { name: 'More options' }))
    expect(screen.getByRole('heading', { name: 'Settings' })).toBeInTheDocument()

    act(() => { window.dispatchEvent(new PopStateEvent('popstate')) })
    expect(screen.queryByRole('heading', { name: 'Settings' })).not.toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Chats' })[0]).toHaveAttribute('aria-current', 'page')
  })

  it('uses Android system Back to return through previously visited tabs', () => {
    openApp()
    fireEvent.click(screen.getAllByRole('button', { name: 'Moments' })[0])
    fireEvent.click(screen.getAllByRole('button', { name: 'You' })[0])
    expect(screen.getAllByRole('button', { name: 'You' })[0]).toHaveAttribute('aria-current', 'page')

    act(() => { window.dispatchEvent(new PopStateEvent('popstate')) })
    expect(screen.getAllByRole('button', { name: 'Moments' })[0]).toHaveAttribute('aria-current', 'page')
  })

  it('shows only the horizontal Moments cards with blank space below', () => {
    openApp()
    fireEvent.click(screen.getAllByRole('button', { name: 'Moments' })[0])
    expect(screen.getAllByRole('heading', { name: 'Moments' }).length).toBeGreaterThan(0)
    expect(screen.getAllByText('My Moments').length).toBeGreaterThan(0)
    expect(screen.getByText('Share a Moment')).toBeInTheDocument()
    expect(screen.queryByText('Recent Moments')).not.toBeInTheDocument()
    expect(screen.queryByText('No recent Moments yet')).not.toBeInTheDocument()
    expect(screen.queryByText('Status')).not.toBeInTheDocument()
    expect(screen.queryByText('Updates')).not.toBeInTheDocument()
    expect(screen.queryByText('Channels')).not.toBeInTheDocument()
    expect(screen.queryByPlaceholderText('Search conversations or @username')).not.toBeInTheDocument()
  })

  it('groups one person’s Moments together and opens the full-screen story viewer', async () => {
    const user = { uid: 'my-user', email: 'me@example.com', emailVerified: true, photoURL: null, displayName: 'My Name' }
    const timestamp = (value: number) => ({ toMillis: () => value })
    vi.mocked(signInWithEmailAndPassword).mockResolvedValue({ user } as never)
    vi.mocked(reload).mockResolvedValue(undefined)
    const storyDocs=[
      { id: 'other-1', metadata:{hasPendingWrites:false}, data: () => ({ uid: 'other-user', displayName: 'Other Person', mediaUrl: 'https://media.example/one.jpg', mediaType: 'image', caption: 'First update', createdAt: timestamp(1000), expiresAt: Date.now() + 86400000 }) },
      { id: 'other-2', metadata:{hasPendingWrites:false}, data: () => ({ uid: 'other-user', displayName: 'Other Person', mediaUrl: 'https://media.example/two.jpg', mediaType: 'image', caption: 'Second update', createdAt: timestamp(2000), expiresAt: Date.now() + 86400000 }) }
    ]
    vi.mocked(onSnapshot).mockImplementation(((reference: { parts?: unknown[] }, optionsOrNext: unknown, onNext?: (snapshot: unknown) => void) => {
      const next=(typeof optionsOrNext==='function'?optionsOrNext:onNext) as (snapshot:unknown)=>void
      const serialized=JSON.stringify(reference)
      const isConversationQuery = serialized.includes('array-contains') && serialized.includes('conversations')
      const isOtherMoments = serialized.includes('moments') && serialized.includes('other-user') && serialized.includes('==')
      next({ docs: isConversationQuery ? [{ id: 'my-user__other-user', data: () => ({ participants: ['my-user', 'other-user'] }) }] : isOtherMoments?storyDocs:[] })
      return vi.fn()
    }) as never)

    openApp()
    fireEvent.click(screen.getAllByRole('button', { name: 'You' })[0])
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'me@example.com' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password123' } })
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sign in' }))
    await waitFor(() => expect(screen.getByRole('heading', { name: 'My Name' })).toBeInTheDocument())
    fireEvent.click(screen.getAllByRole('button', { name: 'Moments' })[0])

    const otherMomentCards = await screen.findAllByRole('button', { name: /Other Person/ })
    expect(otherMomentCards).toHaveLength(1)
    expect(otherMomentCards[0]).toHaveTextContent('2 Moments')
    expect(screen.getAllByText('Other Person')).toHaveLength(1)
    fireEvent.click(otherMomentCards[0])
    expect(screen.getByRole('dialog', { name: 'Moment from Other Person' })).toBeInTheDocument()
    expect(screen.getByText('1 of 2')).toBeInTheDocument()
    const momentViewer = screen.getByRole('dialog', { name: 'Moment from Other Person' })
    const nextMomentButton = screen.getByRole('button', { name: 'Next Moment' })
    fireEvent.pointerDown(nextMomentButton, { pointerId: 1, pointerType: 'touch', button: 0 })
    await waitFor(() => expect(momentViewer).toHaveAttribute('data-paused', 'true'), { timeout: 1500 })
    expect(screen.queryByText('Paused')).not.toBeInTheDocument()
    fireEvent.pointerUp(nextMomentButton, { pointerId: 1, pointerType: 'touch' })
    expect(momentViewer).toHaveAttribute('data-paused', 'false')
    // The browser's click after a long press must not skip the Moment.
    fireEvent.click(nextMomentButton)
    expect(screen.getByText('1 of 2')).toBeInTheDocument()
    // A normal tap still advances to the next Moment.
    fireEvent.click(nextMomentButton)
    expect(screen.getByText('2 of 2')).toBeInTheDocument()
    fireEvent.load(screen.getByAltText('Second update'))
    fireEvent.click(screen.getByRole('button',{name:'Like Moment'}))
    await waitFor(()=>expect(setDoc).toHaveBeenCalledWith(expect.anything(),expect.objectContaining({viewerUid:'my-user',liked:true}),{merge:true}))
    fireEvent.click(screen.getByRole('button',{name:'Reply privately'}))
    fireEvent.change(screen.getByLabelText('Private Moment reply'),{target:{value:'Nice update'}})
    fireEvent.click(screen.getByRole('button',{name:'Send'}))
    await screen.findByText('Private reply sent.')
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Moment from Other Person' })).not.toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button',{name:'Settings'})[0])
    fireEvent.click(screen.getByRole('checkbox',{name:'Data saver for chat media and Moments'}))
    expect(localStorage.getItem('chater:media-data-saver:my-user')).toBe('true')
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Close'}))
    expect(document.querySelector('.moment-card-rail img[src*="media.example"]')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:/Other Person/}))
    expect(screen.getByRole('button',{name:'Load photo'})).toBeInTheDocument()
    expect(document.querySelector('.moment-story-media img[src]')).not.toBeInTheDocument()
  })

  it('opens the full-screen Moment creation flow with Text, Music, Layout and Voice choices', async () => {
    const user = { uid: 'create-user', email: 'create@example.com', emailVerified: true, photoURL: null, displayName: 'Creator' }
    vi.mocked(signInWithEmailAndPassword).mockResolvedValue({ user } as never)
    vi.mocked(reload).mockResolvedValue(undefined)
    openApp()
    fireEvent.click(screen.getAllByRole('button', { name: 'You' })[0])
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'create@example.com' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password123' } })
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sign in' }))
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Creator' })).toBeInTheDocument())
    fireEvent.click(screen.getAllByRole('button', { name: 'Moments' })[0])
    fireEvent.click(screen.getByRole('button', { name: 'Privacy' }))
    expect(await screen.findByRole('radio',{name:/All my chats/})).toBeChecked()
    expect(screen.getByRole('button',{name:'Save privacy'})).toBeDisabled()
    fireEvent.click(screen.getByRole('button',{name:'Close Moment privacy'}))
    expect(screen.queryByRole('dialog',{name:'Moment privacy'})).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Add a moment' }))
    expect(screen.getByRole('dialog', { name: 'Add Moments' })).toBeInTheDocument()
    for (const label of ['Text', 'Music', 'Layout', 'Voice']) {
      expect(screen.getByRole('button', { name: new RegExp(label) })).toBeInTheDocument()
    }
    fireEvent.click(screen.getByRole('button', { name: /Text/ }))
    expect(screen.getByPlaceholderText('Type a Moment')).toBeInTheDocument()
    const shareTextMoment = screen.getByRole('button', { name: /Share Moment/ })
    expect(shareTextMoment).toBeDisabled()
    fireEvent.change(screen.getByPlaceholderText('Type a Moment'), { target: { value: 'Hello from Chater' } })
    expect(shareTextMoment).toBeEnabled()
  })

  it('hides the shared search field on Groups and You', () => {
    openApp()
    fireEvent.click(screen.getAllByRole('button', { name: 'Groups' })[0])
    expect(screen.queryByPlaceholderText('Search conversations or @username')).not.toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: 'You' })[0])
    expect(screen.queryByPlaceholderText('Search conversations or @username')).not.toBeInTheDocument()
  })

  it('removes the keypad shortcut and keeps the Calls actions interactive', () => {
    openApp()
    fireEvent.click(screen.getAllByRole('button', { name: 'Calls' })[0])
    expect(screen.queryByText('Keypad')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Schedule' }))
    expect(screen.getByRole('heading', { name: 'Schedule a call' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Phone number')).not.toBeInTheDocument()
  })

  it('opens only the Chater calling action from the Calls floating button', () => {
    openApp()
    fireEvent.click(screen.getAllByRole('button', { name: 'Calls' })[0])
    fireEvent.click(screen.getAllByRole('button', { name: 'Make a call' }).find(button => button.classList.contains('compose-button'))!)
    expect(screen.getByRole('heading', { name: 'Make a call' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Phone number')).not.toBeInTheDocument()
    expect(screen.queryByText('Phone call')).not.toBeInTheDocument()
    expect(document.querySelector('a[href^="tel:"]')).toBeNull()
    expect(screen.getByText('Sign in to make voice or video calls with Chater contacts.')).toBeInTheDocument()
  })

  it('offers authenticated Chater contacts and schedules only an in-app call',async()=>{
    const user={uid:'call-user',email:'caller@example.com',emailVerified:true,photoURL:null,displayName:'Call User'}
    vi.mocked(onAuthStateChanged).mockImplementation((_auth,callback)=>{if(typeof callback==='function')callback(user as never);return vi.fn()})
    vi.mocked(getDocs).mockImplementation(async(ref)=>{
      const p=JSON.stringify(ref)
      return {docs:p.includes('conversations')&&p.includes('array-contains')?[{data:()=>({participants:['call-user','peer-user']})}]:[]} as never
    })
    vi.mocked(getDoc).mockImplementation(async(ref)=>JSON.stringify(ref).includes('peer-user')?{exists:()=>true,data:()=>({displayName:'Test peer',username:'peer_user'})} as never:{exists:()=>false,data:()=>undefined} as never)
    const legacyKey='chater:scheduled-calls:call-user'
    const legacy=JSON.stringify([{id:'old',phone:'+1234567890',at:'2030-01-02T10:00:00Z'}])
    localStorage.setItem(legacyKey,legacy)
    openApp()
    fireEvent.click(screen.getAllByRole('button',{name:'Calls'})[0])
    fireEvent.click(screen.getByRole('button',{name:'Favorites'}))
    expect(await screen.findByText('No favorite contacts yet')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'Choose favorites in Chats'}))
    expect(screen.getByRole('button',{name:'Start a new chat'})).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button',{name:'Calls'})[0])
    fireEvent.click(screen.getByRole('button',{name:'Call'}))
    expect(await screen.findByRole('button',{name:'Voice call Test peer'})).toBeInTheDocument()
    expect(screen.getByRole('button',{name:'Video call Test peer'})).toBeInTheDocument()
    expect(screen.queryByLabelText('Phone number')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'Close'}))
    fireEvent.click(screen.getByRole('button',{name:'Schedule'}))
    fireEvent.click(await screen.findByRole('button',{name:'Schedule video call with Test peer'}))
    fireEvent.change(screen.getByLabelText('Date'),{target:{value:'2030-01-02'}})
    fireEvent.change(screen.getByLabelText('Time'),{target:{value:'10:00'}})
    fireEvent.click(screen.getByRole('button',{name:'Save call reminder'}))
    expect(await screen.findByRole('button',{name:'Remove reminder for Test peer'})).toBeInTheDocument()
    expect(screen.getByText(/does not automatically ring, call or notify anyone/)).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem('chater:scheduled-chater-calls:call-user')||'[]')[0]).toMatchObject({target:{uid:'peer-user'},kind:'video'})
    expect(localStorage.getItem(legacyKey)).toBe(legacy)
    expect(screen.queryByText('+1234567890')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'Remove reminder for Test peer'}))
    expect(localStorage.getItem('chater:scheduled-chater-calls:call-user')).toBe('[]')
    vi.mocked(onAuthStateChanged).mockImplementation((_auth,callback)=>{if(typeof callback==='function')callback(null);return vi.fn()})
    vi.mocked(getDoc).mockResolvedValue({exists:()=>false,data:()=>undefined} as never)
    vi.mocked(getDocs).mockResolvedValue({docs:[]} as never)
  })

  it('moves between tabs with a horizontal swipe', () => {
    openApp()
    const mainColumn = document.querySelector('#main-content')!
    fireEvent.touchStart(mainColumn, { touches: [{ clientX: 300, clientY: 300 }] })
    fireEvent.touchEnd(mainColumn, { changedTouches: [{ clientX: 190, clientY: 305 }] })
    expect(screen.getAllByRole('heading', { name: 'Moments' }).length).toBeGreaterThan(0)
    expect(document.querySelector('.content-wrap')).toHaveClass('tab-slide-forward')
    fireEvent.touchStart(mainColumn, { touches: [{ clientX: 180, clientY: 300 }] })
    fireEvent.touchEnd(mainColumn, { changedTouches: [{ clientX: 295, clientY: 302 }] })
    expect(screen.getAllByRole('button', { name: 'Chats' })[0]).toHaveAttribute('aria-current', 'page')
    expect(document.querySelector('.content-wrap')).toHaveClass('tab-slide-backward')
  })

  it('opens the sign-in flow when a signed-out user tries to add a Moment', () => {
    openApp()
    fireEvent.click(screen.getAllByRole('button', { name: 'Moments' })[0])
    fireEvent.click(screen.getByRole('button', { name: 'Add a moment' }))
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
  })
})

describe('Moment composer single sharing indicator',()=>{
 const props={busy:false,stage:null,allowStop:false,onStop:vi.fn(),notice:'',onClose:vi.fn(),onShare:vi.fn()}
 it('shows exactly one busy button and the actual percentage, without the duplicate storage status',()=>{
  vi.stubGlobal('URL',class extends URL {static createObjectURL=vi.fn(()=> 'blob:qa');static revokeObjectURL=vi.fn()})
  try{
   const view=render(<MomentComposer {...props}/>)
   const input=view.container.querySelector('input[type="file"]')!
   fireEvent.change(input,{target:{files:[new File(['photo'],'photo.jpg',{type:'image/jpeg'})]}})
   expect(screen.getByRole('button',{name:'Share Moment'})).toBeEnabled()
   view.rerender(<MomentComposer {...props} busy stage="Uploading to storage… 42%" allowStop/>)
   expect(screen.getAllByText('Sharing… 42%',{exact:true})).toHaveLength(1)
   expect(screen.getByRole('button',{name:'Sharing… 42%'})).toBeDisabled()
   expect(screen.queryByText(/Uploading to storage/)).not.toBeInTheDocument()
   fireEvent.click(screen.getByRole('button',{name:'Stop upload'}))
   expect(props.onStop).toHaveBeenCalledTimes(1)
   view.rerender(<MomentComposer {...props} busy stage="Confirming Moment…"/>)
   expect(screen.getAllByText('Sharing…',{exact:true})).toHaveLength(1)
   expect(screen.queryByRole('button',{name:'Stop upload'})).not.toBeInTheDocument()
   view.rerender(<MomentComposer {...props} notice="Check your connection and retry."/>)
   expect(screen.getByRole('alert')).toHaveTextContent('Check your connection and retry.')
   expect(screen.getByRole('button',{name:'Share Moment'})).toBeEnabled()
  }finally{cleanup();vi.unstubAllGlobals()}
 })
 it('opens trim mode for a selected video and restores the original and caption on Back',()=>{
  vi.stubGlobal('URL',class extends URL {static createObjectURL=vi.fn(()=> 'blob:original-video');static revokeObjectURL=vi.fn()})
  const share=vi.fn(),original=new File(['video'],'video.webm',{type:'video/webm'})
  try{
   const view=render(<MomentComposer {...props} onShare={share}/>)
   fireEvent.change(view.container.querySelector('input[type="file"]')!,{target:{files:[original]}})
   fireEvent.change(screen.getByPlaceholderText('Add a caption…'),{target:{value:'Original caption'}})
   fireEvent.click(screen.getByRole('button',{name:'Trim video'}))
   expect(screen.getByText('Trim your video')).toBeInTheDocument()
   expect(share).not.toHaveBeenCalled()
   fireEvent.click(screen.getByRole('button',{name:'Back'}))
   expect(screen.getByPlaceholderText('Add a caption…')).toHaveValue('Original caption')
   fireEvent.click(screen.getByRole('button',{name:'Share Moment'}))
   expect(share).toHaveBeenCalledWith(original,'Original caption')
  }finally{cleanup();vi.unstubAllGlobals()}
 })
 it('previews an actual edited JPEG locally, retains captions and exact retry bytes, resets to original',async()=>{
  let urls=0
  vi.stubGlobal('URL',class extends URL {static createObjectURL=vi.fn(()=> 'blob:edit-qa-'+(++urls));static revokeObjectURL=vi.fn()})
  const bytes=new Uint8Array([255,216,255,192,0,17,8,0,4,0,6,3,1,17,0,2,17,0,3,17,0,255,218,0,12,3,1,0,2,17,3,17,0,63,0,1,255,217])
  const original=new File([bytes],'photo.jpg',{type:'image/jpeg'})
  Object.defineProperty(original,'arrayBuffer',{value:async()=>bytes.buffer})
  const decoder=vi.fn(async()=>({width:6,height:4,close:vi.fn()}))
  vi.stubGlobal('createImageBitmap',decoder)
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue({translate:vi.fn(),rotate:vi.fn(),drawImage:vi.fn()} as never)
  const encode=vi.spyOn(HTMLCanvasElement.prototype,'toBlob').mockImplementation(callback=>callback(new Blob(['actual edited image'],{type:'image/jpeg'})))
  const share=vi.fn(),view=render(<MomentComposer {...props} onShare={share}/>)
  fireEvent.change(view.container.querySelector('input[type="file"]')!,{target:{files:[original]}})
  fireEvent.change(screen.getByLabelText('Caption (optional)'),{target:{value:'My photo'}})
  fireEvent.click(screen.getByRole('button',{name:'Rotate right'}))
  expect(screen.getByRole('button',{name:'Share Moment'})).toBeDisabled()
  await waitFor(()=>expect(screen.getByRole('button',{name:'Share Moment'})).toBeEnabled())
  expect(share).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'Square'}))
  await waitFor(()=>expect(screen.getByRole('button',{name:'Square'})).toHaveAttribute('aria-pressed','true'))
  expect(decoder).toHaveBeenNthCalledWith(2,original,{imageOrientation:'from-image'})
  expect(encode).toHaveBeenCalledTimes(2)
  fireEvent.click(screen.getByRole('button',{name:'Share Moment'}))
  const edited=share.mock.calls[0][0];expect(edited).not.toBe(original);expect(edited.type).toBe('image/jpeg')
  expect(share).toHaveBeenCalledWith(edited,'My photo')
  view.rerender(<MomentComposer {...props} onShare={share} notice="Retry requested"/>)
  fireEvent.click(screen.getByRole('button',{name:'Share Moment'}))
  expect(share).toHaveBeenLastCalledWith(edited,'My photo')
  fireEvent.click(screen.getByRole('button',{name:'Reset'}))
  await waitFor(()=>expect(screen.getByRole('button',{name:'Full photo'})).toHaveAttribute('aria-pressed','true'))
  fireEvent.click(screen.getByRole('button',{name:'Share Moment'}))
  expect(share).toHaveBeenLastCalledWith(original,'My photo')
  expect(encode).toHaveBeenCalledTimes(2)
 })
 it('applies zoom and edge framing only on explicit request, retains the exact preview, and discards pending changes',async()=>{
  let urls=0
  vi.stubGlobal('URL',class extends URL {static createObjectURL=vi.fn(()=> 'blob:framing-qa-'+(++urls));static revokeObjectURL=vi.fn()})
  const bytes=new Uint8Array([255,216,255,192,0,17,8,0,4,0,6,3,1,17,0,2,17,0,3,17,0,255,218,0,12,3,1,0,2,17,3,17,0,63,0,1,255,217])
  const original=new File([bytes],'photo.jpg',{type:'image/jpeg'})
  Object.defineProperty(original,'arrayBuffer',{value:async()=>bytes.buffer})
  const decoder=vi.fn(async()=>({width:6,height:4,close:vi.fn()}))
  vi.stubGlobal('createImageBitmap',decoder)
  const ctx={translate:vi.fn(),rotate:vi.fn(),drawImage:vi.fn()}
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(ctx as never)
  vi.spyOn(HTMLCanvasElement.prototype,'toBlob').mockImplementation(callback=>callback(new Blob(['framed JPEG'],{type:'image/jpeg'})))
  const share=vi.fn(),view=render(<MomentComposer {...props} onShare={share}/>)
  fireEvent.change(view.container.querySelector('input[type="file"]')!,{target:{files:[original]}})
  fireEvent.click(screen.getByText('Adjust framing',{exact:true}))
  fireEvent.change(screen.getByRole('slider',{name:'Zoom'}),{target:{value:'200'}})
  fireEvent.change(screen.getByRole('slider',{name:'Horizontal position'}),{target:{value:'100'}})
  fireEvent.change(screen.getByRole('slider',{name:'Vertical position'}),{target:{value:'0'}})
  expect(screen.getByRole('button',{name:'Share Moment'})).toBeDisabled()
  expect(screen.getByRole('button',{name:'Rotate left'})).toBeDisabled()
  expect(decoder).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'Apply framing'}))
  await waitFor(()=>expect(screen.getByRole('button',{name:'Share Moment'})).toBeEnabled())
  expect(decoder).toHaveBeenCalledWith(original,{imageOrientation:'from-image'})
  expect(ctx.translate).toHaveBeenCalledWith(0,2)
  expect(share).not.toHaveBeenCalled()
  fireEvent.change(screen.getByRole('slider',{name:'Zoom'}),{target:{value:'250'}})
  expect(screen.getByRole('button',{name:'Share Moment'})).toBeDisabled()
  fireEvent.click(screen.getByRole('button',{name:'Discard changes'}))
  expect(screen.getByRole('slider',{name:'Zoom'})).toHaveValue('200')
  fireEvent.change(screen.getByLabelText('Caption (optional)'),{target:{value:'Framed'}})
  fireEvent.click(screen.getByRole('button',{name:'Share Moment'}))
  const framed=share.mock.calls[0][0]
  expect(framed).not.toBe(original);expect(share).toHaveBeenCalledWith(framed,'Framed')
  expect(decoder).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByRole('button',{name:'Reset'}))
  await waitFor(()=>expect(screen.getByRole('slider',{name:'Zoom'})).toHaveValue('100'))
  expect(screen.getByRole('slider',{name:'Horizontal position'})).toHaveValue('50')
  fireEvent.click(screen.getByRole('button',{name:'Share Moment'}))
  expect(share).toHaveBeenLastCalledWith(original,'Framed')
 })
 it('fits the entire selected photo into vertical stories and keeps crop framing independent',async()=>{
  vi.stubGlobal('URL',class extends URL {static createObjectURL=vi.fn(()=> 'blob:fit-story');static revokeObjectURL=vi.fn()})
  const bytes=new Uint8Array([255,216,255,192,0,17,8,0,4,0,6,3,1,17,0,2,17,0,3,17,0,255,218,0,12,3,1,0,2,17,3,17,0,63,0,1,255,217])
  const original=new File([bytes],'photo.jpg',{type:'image/jpeg'})
  Object.defineProperty(original,'arrayBuffer',{value:async()=>bytes.buffer})
  const decoder=vi.fn(async()=>({width:600,height:400,close:vi.fn()}))
  vi.stubGlobal('createImageBitmap',decoder)
  const ctx={translate:vi.fn(),rotate:vi.fn(),drawImage:vi.fn(),setTransform:vi.fn(),fillRect:vi.fn()}
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(ctx as never)
  const encode=vi.spyOn(HTMLCanvasElement.prototype,'toBlob').mockImplementation(callback=>callback(new Blob(['story JPEG'],{type:'image/jpeg'})))
  const share=vi.fn(),view=render(<MomentComposer {...props} onShare={share}/>)
  fireEvent.change(view.container.querySelector('input[type="file"]')!,{target:{files:[original]}})
  fireEvent.change(screen.getByLabelText('Caption (optional)'),{target:{value:'Full campus photo'}})
  fireEvent.click(screen.getByRole('button',{name:'Fit · Dark border'}))
  expect(screen.getByRole('button',{name:'Share Moment'})).toBeDisabled()
  await waitFor(()=>expect(screen.getByRole('button',{name:'Fit · Dark border'})).toHaveAttribute('aria-pressed','true'))
  expect(screen.getByRole('slider',{name:'Zoom'})).toBeDisabled()
  expect(screen.getByRole('slider',{name:'Horizontal position'})).toBeDisabled()
  expect(screen.getByRole('slider',{name:'Vertical position'})).toBeDisabled()
  expect(share).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'Fit · Light border'}))
  await waitFor(()=>expect(screen.getByRole('button',{name:'Fit · Light border'})).toHaveAttribute('aria-pressed','true'))
  fireEvent.click(screen.getByRole('button',{name:'Rotate right'}))
  await waitFor(()=>expect(screen.getByRole('button',{name:'Share Moment'})).toBeEnabled())
  expect(decoder).toHaveBeenNthCalledWith(3,original,{imageOrientation:'from-image'})
  fireEvent.click(screen.getByRole('button',{name:'Share Moment'}))
  const edited=share.mock.calls[0][0]
  expect(edited).not.toBe(original)
  expect(share).toHaveBeenCalledWith(edited,'Full campus photo')
  view.rerender(<MomentComposer {...props} notice="Retry requested" onShare={share}/>)
  fireEvent.click(screen.getByRole('button',{name:'Share Moment'}))
  expect(share).toHaveBeenLastCalledWith(edited,'Full campus photo')
  fireEvent.click(screen.getByRole('button',{name:'Story crop 9:16'}))
  await waitFor(()=>expect(screen.getByRole('button',{name:'Story crop 9:16'})).toHaveAttribute('aria-pressed','true'))
  expect(screen.getByRole('slider',{name:'Zoom'})).toBeEnabled()
  fireEvent.change(screen.getByRole('slider',{name:'Zoom'}),{target:{value:'200'}})
  expect(screen.getByRole('button',{name:'Fit · Dark border'})).toBeDisabled()
  expect(screen.getByRole('button',{name:'Share Moment'})).toBeDisabled()
  fireEvent.click(screen.getByRole('button',{name:'Reset'}))
  await waitFor(()=>expect(screen.getByRole('button',{name:'Full photo'})).toHaveAttribute('aria-pressed','true'))
  fireEvent.click(screen.getByRole('button',{name:'Share Moment'}))
  expect(share).toHaveBeenLastCalledWith(original,'Full campus photo')
  expect(encode).toHaveBeenCalledTimes(4)
 })
 it('applies exact photo colour bytes only after explicit preview, preserves framing and caption, and resets safely',async()=>{
  vi.stubGlobal('URL',class extends URL {static createObjectURL=vi.fn(()=> 'blob:colour-qa');static revokeObjectURL=vi.fn()})
  const bytes=new Uint8Array([255,216,255,192,0,17,8,0,4,0,6,3,1,17,0,2,17,0,3,17,0,255,218,0,12,3,1,0,2,17,3,17,0,63,0,1,255,217])
  const original=new File([bytes],'photo.jpg',{type:'image/jpeg'})
  Object.defineProperty(original,'arrayBuffer',{value:async()=>bytes.buffer})
  const decoder=vi.fn(async()=>({width:6,height:4,close:vi.fn()}))
  vi.stubGlobal('createImageBitmap',decoder)
  const pixel=()=>({data:new Uint8ClampedArray([200,100,50,255])})
  const ctx={translate:vi.fn(),rotate:vi.fn(),drawImage:vi.fn(),getImageData:vi.fn(pixel),putImageData:vi.fn<(image:{data:Uint8ClampedArray},x:number,y:number)=>void>()}
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(ctx as never)
  vi.spyOn(HTMLCanvasElement.prototype,'toBlob').mockImplementation(callback=>callback(new Blob(['adjusted JPEG'],{type:'image/jpeg'})))
  const share=vi.fn(),view=render(<MomentComposer {...props} onShare={share}/>)
  fireEvent.change(view.container.querySelector('input[type="file"]')!,{target:{files:[original]}})
  fireEvent.click(screen.getByRole('button',{name:'Square'}))
  await waitFor(()=>expect(screen.getByRole('button',{name:'Square'})).toHaveAttribute('aria-pressed','true'))
  fireEvent.click(screen.getByText('Adjust colour',{exact:true}))
  fireEvent.click(screen.getByRole('button',{name:'Black and white'}))
  expect(screen.getByRole('slider',{name:'Saturation'})).toHaveValue('-100')
  expect(screen.getByRole('slider',{name:'Zoom'})).toBeDisabled()
  expect(screen.getByRole('button',{name:'Share Moment'})).toBeDisabled()
  expect(ctx.getImageData).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'Apply colour'}))
  await waitFor(()=>expect(screen.getByRole('button',{name:'Share Moment'})).toBeEnabled())
  expect(ctx.getImageData).toHaveBeenCalledWith(0,0,4,4)
  const output=ctx.putImageData.mock.calls[0][0].data
  expect(output[0]).toEqual(output[1]);expect(output[1]).toEqual(output[2])
  expect(decoder).toHaveBeenNthCalledWith(2,original,{imageOrientation:'from-image'})
  expect(screen.getByRole('button',{name:'Square'})).toHaveAttribute('aria-pressed','true')
  expect(share).not.toHaveBeenCalled()
  fireEvent.change(screen.getByRole('slider',{name:'Brightness'}),{target:{value:'25'}})
  expect(screen.getByRole('button',{name:'Share Moment'})).toBeDisabled()
  fireEvent.click(screen.getByRole('button',{name:'Discard colour changes'}))
  expect(screen.getByRole('slider',{name:'Brightness'})).toHaveValue('0')
  fireEvent.change(screen.getByLabelText('Caption (optional)'),{target:{value:'Monochrome'}})
  fireEvent.click(screen.getByRole('button',{name:'Share Moment'}))
  const edited=share.mock.calls[0][0];expect(edited).not.toBe(original)
  expect(share).toHaveBeenCalledWith(edited,'Monochrome')
  view.rerender(<MomentComposer {...props} notice="Retry requested" onShare={share}/>)
  fireEvent.click(screen.getByRole('button',{name:'Share Moment'}))
  expect(share).toHaveBeenLastCalledWith(edited,'Monochrome')
  fireEvent.click(screen.getByRole('button',{name:'Reset'}))
  await waitFor(()=>expect(screen.getByRole('slider',{name:'Saturation'})).toHaveValue('0'))
  fireEvent.click(screen.getByRole('button',{name:'Share Moment'}))
  expect(share).toHaveBeenLastCalledWith(original,'Monochrome')
 })
 it('rasterizes photo text only on Apply, shares exact preview, retains other edits and can remove text',async()=>{
  vi.stubGlobal('URL',class extends URL {static createObjectURL=vi.fn(()=> 'blob:text-overlay-qa');static revokeObjectURL=vi.fn()})
  const bytes=new Uint8Array([255,216,255,192,0,17,8,0,4,0,6,3,1,17,0,2,17,0,3,17,0,255,218,0,12,3,1,0,2,17,3,17,0,63,0,1,255,217])
  const original=new File([bytes],'photo.jpg',{type:'image/jpeg'})
  Object.defineProperty(original,'arrayBuffer',{value:async()=>bytes.buffer})
  const decoder=vi.fn(async()=>({width:600,height:400,close:vi.fn()}))
  vi.stubGlobal('createImageBitmap',decoder)
  const ctx={translate:vi.fn(),rotate:vi.fn(),drawImage:vi.fn(),setTransform:vi.fn(),fillRect:vi.fn(),fillText:vi.fn(),measureText:vi.fn((value:string)=>({width:value.length*10}))}
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(ctx as never)
  vi.spyOn(HTMLCanvasElement.prototype,'toBlob').mockImplementation(callback=>callback(new Blob(['raster JPEG'],{type:'image/jpeg'})))
  const share=vi.fn(),view=render(<MomentComposer {...props} onShare={share}/>)
  fireEvent.change(view.container.querySelector('input[type="file"]')!,{target:{files:[original]}})
  fireEvent.click(screen.getByText('Add text to photo',{exact:true}))
  fireEvent.change(screen.getByLabelText('Photo text'),{target:{value:'Welcome to FUTO'}})
  fireEvent.click(screen.getByRole('button',{name:'Top'}))
  fireEvent.click(screen.getByRole('button',{name:'Light panel'}))
  expect(ctx.fillText).not.toHaveBeenCalled()
  expect(screen.getByRole('button',{name:'Share Moment'})).toBeDisabled()
  expect(screen.getByRole('slider',{name:'Zoom'})).toBeDisabled()
  fireEvent.click(screen.getByRole('button',{name:'Apply text'}))
  await waitFor(()=>expect(screen.getByRole('button',{name:'Share Moment'})).toBeEnabled())
  expect(ctx.fillText).toHaveBeenCalledWith('Welcome to FUTO',300,expect.any(Number))
  expect(ctx.setTransform).toHaveBeenCalledWith(1,0,0,1,0,0)
  expect(share).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'Square'}))
  await waitFor(()=>expect(screen.getByRole('button',{name:'Square'})).toHaveAttribute('aria-pressed','true'))
  expect(decoder).toHaveBeenNthCalledWith(2,original,{imageOrientation:'from-image'})
  expect(ctx.fillText).toHaveBeenLastCalledWith('Welcome to FUTO',200,expect.any(Number))
  fireEvent.change(screen.getByLabelText('Photo text'),{target:{value:'Unapplied'}})
  expect(screen.getByRole('button',{name:'Share Moment'})).toBeDisabled()
  fireEvent.click(screen.getByRole('button',{name:'Discard text changes'}))
  expect(screen.getByLabelText('Photo text')).toHaveValue('Welcome to FUTO')
  fireEvent.change(screen.getByLabelText('Caption (optional)'),{target:{value:'Welcome to FUTO'}})
  fireEvent.click(screen.getByRole('button',{name:'Share Moment'}))
  const edited=share.mock.calls[0][0]
  expect(edited).not.toBe(original);expect(share).toHaveBeenCalledWith(edited,'Welcome to FUTO')
  view.rerender(<MomentComposer {...props} notice="Retry requested" onShare={share}/>)
  fireEvent.click(screen.getByRole('button',{name:'Share Moment'}))
  expect(share).toHaveBeenLastCalledWith(edited,'Welcome to FUTO')
  fireEvent.change(screen.getByLabelText('Photo text'),{target:{value:''}})
  fireEvent.click(screen.getByRole('button',{name:'Apply text'}))
  await waitFor(()=>expect(screen.getByRole('button',{name:'Share Moment'})).toBeEnabled())
  expect(ctx.fillText).toHaveBeenCalledTimes(2)
  expect(screen.getByRole('button',{name:'Square'})).toHaveAttribute('aria-pressed','true')
  fireEvent.click(screen.getByRole('button',{name:'Reset'}))
  await waitFor(()=>expect(screen.getByRole('button',{name:'Full photo'})).toHaveAttribute('aria-pressed','true'))
  fireEvent.click(screen.getByRole('button',{name:'Share Moment'}))
  expect(share).toHaveBeenLastCalledWith(original,'Welcome to FUTO')
 })
 it('cancels local photo edits before upload and never changes a newer selection',async()=>{
  let n=0;vi.stubGlobal('URL',class extends URL {static createObjectURL=vi.fn(()=> 'blob:cancel-'+(++n));static revokeObjectURL=vi.fn()})
  const bytes=new Uint8Array([255,216,255,192,0,17,8,0,4,0,6,3,1,17,0,2,17,0,3,17,0,255,218,0,12,3,1,0,2,17,3,17,0,63,0,1,255,217])
  const original=new File([bytes],'photo.jpg',{type:'image/jpeg'})
  Object.defineProperty(original,'arrayBuffer',{value:async()=>bytes.buffer})
  let resolve!:(value:unknown)=>void
  const bitmap={width:6,height:4,close:vi.fn()}
  const decoder=vi.fn(()=>new Promise(r=>{resolve=r}));vi.stubGlobal('createImageBitmap',decoder)
  const share=vi.fn(),view=render(<MomentComposer {...props} onShare={share}/>)
  const input=view.container.querySelector('input[type="file"]')!
  fireEvent.change(input,{target:{files:[original]}})
  fireEvent.click(screen.getByRole('button',{name:'Rotate left'}))
  await waitFor(()=>expect(decoder).toHaveBeenCalled())
  fireEvent.click(screen.getByRole('button',{name:'Cancel edit'}))
  const newer=new File(['video'],'video.mp4',{type:'video/mp4'})
  fireEvent.change(input,{target:{files:[newer]}})
  await act(async()=>{resolve(bitmap);await Promise.resolve()})
  expect(bitmap.close).toHaveBeenCalledTimes(1)
  expect(screen.queryByRole('button',{name:'Rotate left'})).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Share Moment'}))
  expect(share).toHaveBeenCalledTimes(1);expect(share).toHaveBeenCalledWith(newer,'')
 })
 it('records an audio Moment only after permission, keeps preview local and shares exactly the chosen file',async()=>{
  const stop=vi.fn(), getUserMedia=vi.fn(async()=>({getTracks:()=>[{stop}]})), share=vi.fn(),revoke=vi.fn()
  class Recorder {
   static isTypeSupported(type:string){return type.startsWith('audio/webm')}
   mimeType='audio/webm;codecs=opus';state='inactive'
   ondataavailable?:(e:{data:Blob})=>void;onstop?:()=>void
   start(){this.state='recording'}
   stop(){this.state='inactive';this.ondataavailable?.({data:new Blob(['voice fixture'],{type:'audio/webm'})});this.onstop?.()}
  }
  const originalMedia=Object.getOwnPropertyDescriptor(navigator,'mediaDevices')
  Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia}})
  vi.stubGlobal('MediaRecorder',Recorder)
  let count=0
  vi.stubGlobal('URL',class extends URL {static createObjectURL=vi.fn(()=> 'blob:voice-qa-'+(++count));static revokeObjectURL=revoke})
  try{
   const view=render(<MomentComposer {...props} onShare={share}/>)
   fireEvent.click(screen.getByRole('button',{name:'Voice'}))
   const start=await screen.findByRole('button',{name:'Start recording'})
   expect(getUserMedia).not.toHaveBeenCalled()
   fireEvent.click(start)
   await screen.findByRole('button',{name:'Finish to preview'})
   expect(screen.getByRole('button',{name:'Use recording'})).toBeDisabled()
   fireEvent.click(screen.getByRole('button',{name:'Finish to preview'}))
   const use=await screen.findByRole('button',{name:'Use recording'})
   expect(use).toBeEnabled();expect(stop).toHaveBeenCalledTimes(1)
   expect(share).not.toHaveBeenCalled()
   fireEvent.click(use)
   expect(screen.getByLabelText('Preview audio Moment')).toHaveAttribute('controls')
   expect(share).not.toHaveBeenCalled()
   fireEvent.change(screen.getByLabelText('Caption (optional)'),{target:{value:'Voice caption'}})
   fireEvent.click(screen.getByRole('button',{name:'Share Moment'}))
   const selected=share.mock.calls[0][0]
   expect(selected).toBeInstanceOf(File);expect(selected.type).toBe('audio/webm')
   expect(share).toHaveBeenCalledWith(selected,'Voice caption')
   view.rerender(<MomentComposer {...props} onShare={share} busy stage="Uploading to storage… 42%"/>)
   expect(screen.getAllByText('Sharing… 42%',{exact:true})).toHaveLength(1)
   expect(screen.getByRole('button',{name:'Record again'})).toBeDisabled()
   view.rerender(<MomentComposer {...props} onShare={share} notice="Retry requested"/>)
   fireEvent.click(screen.getByRole('button',{name:'Share Moment'}))
   expect(share.mock.calls[1][0]).toBe(selected)
   view.unmount();expect(revoke).toHaveBeenCalledWith('blob:voice-qa-2')
  }finally{if(originalMedia)Object.defineProperty(navigator,'mediaDevices',originalMedia);else Reflect.deleteProperty(navigator,'mediaDevices')}
 })
 it('accepts only supported audio in Music, previews locally, and keeps gallery drafts separate',()=>{
  const share=vi.fn()
  vi.stubGlobal('URL',class extends URL {static createObjectURL=vi.fn(()=> 'blob:selected-qa');static revokeObjectURL=vi.fn()})
  const view=render(<MomentComposer {...props} onShare={share}/>)
  const gallery=view.container.querySelector('input[type="file"]')!
  const image=new File(['image'],'photo.jpg',{type:'image/jpeg'})
  fireEvent.change(gallery,{target:{files:[image]}})
  fireEvent.change(screen.getByLabelText('Caption (optional)'),{target:{value:'Photo caption'}})
  fireEvent.click(screen.getByRole('button',{name:'Music'}))
  const input=screen.getByLabelText('Choose audio file')
  fireEvent.change(input,{target:{files:[image]}})
  expect(screen.getByRole('alert')).toHaveTextContent('Choose a supported audio file.')
  expect(screen.queryByRole('button',{name:'Share Moment'})).not.toBeInTheDocument()
  const audio=new File(['audio'],'own-audio.mp3',{type:'audio/mpeg'})
  fireEvent.change(input,{target:{files:[audio]}})
  expect(screen.getByLabelText('Preview audio Moment')).toBeInTheDocument()
  expect(share).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText('Caption (optional)'),{target:{value:'Audio caption'}})
  fireEvent.click(screen.getByRole('button',{name:'Share Moment'}))
  expect(share).toHaveBeenCalledWith(audio,'Audio caption')
  fireEvent.click(screen.getByRole('button',{name:'Back'}))
  expect(screen.getByLabelText('Caption (optional)')).toHaveValue('Photo caption')
  fireEvent.click(screen.getByRole('button',{name:'Share Moment'}))
  expect(share).toHaveBeenLastCalledWith(image,'Photo caption')
 })
 it('opens the photo-and-audio editor only after selecting audio, then returns to the same audio draft',()=>{
  vi.stubGlobal('URL',class extends URL {static createObjectURL=vi.fn(()=> 'blob:photo-music-qa');static revokeObjectURL=vi.fn()})
  const share=vi.fn(),view=render(<MomentComposer {...props} onShare={share}/>)
  fireEvent.click(screen.getByRole('button',{name:'Music'}))
  expect(screen.queryByRole('button',{name:'Add photo to audio'})).not.toBeInTheDocument()
  const audio=new File(['audio'],'sound.wav',{type:'audio/wav'})
  fireEvent.change(screen.getByLabelText('Choose audio file'),{target:{files:[audio]}})
  fireEvent.change(screen.getByLabelText('Caption (optional)'),{target:{value:'Audio draft'}})
  fireEvent.click(screen.getByRole('button',{name:'Add photo to audio'}))
  expect(screen.getAllByText('Photo with audio',{exact:true}).length).toBeGreaterThan(0)
  expect(share).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'Back'}))
  expect(screen.getByLabelText('Caption (optional)')).toHaveValue('Audio draft')
  fireEvent.click(screen.getByRole('button',{name:'Share Moment'}))
  expect(share).toHaveBeenCalledWith(audio,'Audio draft')
  view.unmount()
 })
 it('previews a gallery audio selection with playable controls instead of a broken image',()=>{
  vi.stubGlobal('URL',class extends URL {static createObjectURL=vi.fn(()=> 'blob:gallery-audio');static revokeObjectURL=vi.fn()})
  const share=vi.fn(),view=render(<MomentComposer {...props} onShare={share}/>)
  const audio=new File(['voice'],'recording.webm',{type:'audio/webm'})
  fireEvent.change(view.container.querySelector('input[type="file"]')!,{target:{files:[audio]}})
  expect(screen.getByLabelText('Preview audio Moment')).toHaveAttribute('src','blob:gallery-audio')
  expect(screen.queryByAltText('Selected Moment')).not.toBeInTheDocument()
  expect(share).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'Share Moment'}))
  expect(share).toHaveBeenCalledWith(audio,'')
 })
 it('previews the exact locally prepared text PNG, invalidates on style changes, and reuses the final preview on sharing',async()=>{
  const share=vi.fn()
  const ctx={fillRect:vi.fn(),fillText:vi.fn(),measureText:(value:string)=>({width:value.length*30}),font:'',textAlign:'',fillStyle:''}
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(ctx as never)
  const encoder=vi.spyOn(HTMLCanvasElement.prototype,'toBlob').mockImplementation(cb=>cb(textMomentPng()))
  const url=vi.fn<(file:Blob)=>string>(()=> 'blob:text-preview')
  vi.stubGlobal('URL',class extends URL {static createObjectURL=url;static revokeObjectURL=vi.fn()})
  const view=render(<MomentComposer {...props} onShare={share}/>)
  try{
   fireEvent.click(screen.getByRole('button',{name:'Text'}))
   fireEvent.change(screen.getByPlaceholderText('Type a Moment'),{target:{value:'First\nLast'}})
   fireEvent.click(screen.getByRole('button',{name:'Align right'}))
   fireEvent.click(screen.getByRole('button',{name:'Preview design'}))
   expect(await screen.findByAltText('Final text Moment preview')).toHaveAttribute('src','blob:text-preview')
   const first=url.mock.calls[0][0]
   expect(share).not.toHaveBeenCalled()
   fireEvent.click(screen.getByRole('button',{name:'Align left'}))
   expect(screen.queryByAltText('Final text Moment preview')).toBeNull()
   fireEvent.click(screen.getByRole('button',{name:'Preview design'}))
   await screen.findByAltText('Final text Moment preview')
   const second=url.mock.calls[1][0]
   expect(first).not.toBe(second)
   fireEvent.click(screen.getByRole('button',{name:'Share Moment'}))
   expect(share).toHaveBeenCalledWith(second,'');expect(await readMomentTextMetadata(second)).toBe('First\nLast')
   expect(encoder).toHaveBeenCalledTimes(2)
  }finally{view.unmount();vi.restoreAllMocks();vi.unstubAllGlobals()}
 })
 it('uses the identical single sharing label when publishing a text Moment',()=>{
  const view=render(<MomentComposer {...props}/>)
  fireEvent.click(screen.getByRole('button',{name:'Text'}))
  fireEvent.change(screen.getByPlaceholderText('Type a Moment'),{target:{value:'Synthetic text'}})
  view.rerender(<MomentComposer {...props} busy stage="Optimizing photo…"/>)
  expect(screen.getAllByText('Sharing…',{exact:true})).toHaveLength(1)
  view.rerender(<MomentComposer {...props} busy stage="Uploading to storage… 99%"/>)
  expect(screen.getAllByText('Sharing… 99%',{exact:true})).toHaveLength(1)
  expect(screen.queryByText(/Uploading to storage/)).not.toBeInTheDocument()
 })
})

it('keeps incoming and missed-call controls exclusively in Chat settings Notifications, not Calls',async()=>{
 const user={uid:'settings-call-user',email:'tester@example.com',emailVerified:true,photoURL:null,displayName:'Synthetic Tester',getIdToken:vi.fn(async()=> 'TEST_TOKEN')}
 vi.mocked(onAuthStateChanged).mockImplementation((_auth,cb)=>{if(typeof cb==='function')cb(user as never);return vi.fn()})
 openApp()
 fireEvent.click(screen.getAllByRole('button',{name:'Calls'})[0])
 expect(screen.getByRole('heading',{name:'Recent'})).toBeInTheDocument()
 expect(screen.queryByRole('region',{name:'Incoming call notifications'})).not.toBeInTheDocument()
 expect(screen.queryByText('Show missed-call alerts while Chater is open')).not.toBeInTheDocument()
 fireEvent.click(screen.getAllByRole('button',{name:'You'})[0])
 fireEvent.click(screen.getByRole('button',{name:'Chat settings'}))
 fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Notifications'}))
 expect(screen.getAllByRole('region',{name:'Incoming call notifications'})).toHaveLength(1)
 expect(screen.getByRole('checkbox',{name:'Show missed-call alerts while Chater is open'})).toBeInTheDocument()
 await waitFor(()=>expect(screen.getByRole('heading',{name:'Notifications'})).toBeInTheDocument())
})

it('keeps the single share action truthful during delayed confirmation and offline recovery',()=>{
 const props={busy:false,stage:null,allowStop:false,onStop:vi.fn(),notice:'',onClose:vi.fn(),onShare:vi.fn()}
 const view=render(<MomentComposer {...props}/>)
 fireEvent.click(screen.getByRole('button',{name:'Text'}))
 fireEvent.change(screen.getByPlaceholderText('Type a Moment'),{target:{value:'Synthetic text'}})
 view.rerender(<MomentComposer {...props} busy stage="Confirming Moment…" online={false}/>)
 expect(screen.getAllByText('Sharing… waiting for connection')).toHaveLength(1)
 expect(screen.getByRole('button',{name:'Sharing… waiting for connection'})).toBeDisabled()
 expect(screen.queryByRole('button',{name:'Stop upload'})).not.toBeInTheDocument()
 expect(screen.getByRole('button',{name:'Close'})).toBeDisabled()
 view.rerender(<MomentComposer {...props} busy stage="Waiting for confirmation…" online/>)
 expect(screen.getAllByText('Sharing… waiting for confirmation')).toHaveLength(1)
 expect(screen.getByRole('button',{name:'Sharing… waiting for confirmation'})).toBeDisabled()
 expect(screen.queryByText('Sharing… waiting for connection')).not.toBeInTheDocument()
})
it('excludes locally pending Moments until the metadata-only acknowledgement arrives',async()=>{
 const user={uid:'pending-moment-user',email:'tester@example.com',emailVerified:true,photoURL:null,displayName:'Synthetic Tester',getIdToken:vi.fn(async()=> 'TEST_TOKEN')}
 vi.mocked(onAuthStateChanged).mockImplementation((_auth,cb)=>{if(typeof cb==='function')cb(user as never);return vi.fn()})
 const row={id:'one-moment',metadata:{hasPendingWrites:true},data:()=>({uid:user.uid,displayName:'Synthetic Tester',mediaUrl:'https://media.example/photo.jpg',mediaType:'image',caption:'test',createdAt:{toMillis:()=>1000},expiresAt:Date.now()+86400000})}
 let publish!:(snapshot:unknown)=>void
 let metadataOptions:unknown,ownQuery:unknown
 vi.mocked(onSnapshot).mockImplementation(((reference:unknown,optionsOrNext:unknown,onNext?:(snapshot:unknown)=>void)=>{
  const next=(typeof optionsOrNext==='function'?optionsOrNext:onNext) as (snapshot:unknown)=>void
  const isOwnMoments=JSON.stringify(reference).includes('moments')&&JSON.stringify(reference).includes(user.uid)&&JSON.stringify(reference).includes('==')
  if(isOwnMoments){publish=next;metadataOptions=optionsOrNext;ownQuery=reference;next({docs:[row]})}
  else next?.({docs:[],empty:true,metadata:{fromCache:false}})
  return vi.fn()
 }) as never)
 openApp()
 vi.useFakeTimers()
 fireEvent.click(screen.getAllByRole('button',{name:'Moments'})[0])
 expect(metadataOptions).toEqual({includeMetadataChanges:true})
 expect(JSON.stringify(ownQuery)).toContain('expiresAt');expect(JSON.stringify(ownQuery)).toContain('">"')
 expect(screen.getByRole('button',{name:/My Moments/})).toHaveTextContent('Share a Moment')
 act(()=>publish({docs:[{...row,metadata:{hasPendingWrites:false}}]}))
 expect(screen.getByRole('button',{name:/My Moments/})).toHaveTextContent('1 Moment')
 const expiry=Date.now()+1000,expiring={...row,metadata:{hasPendingWrites:false},data:()=>({...row.data(),expiresAt:expiry})}
 const expired={...row,id:'expired',metadata:{hasPendingWrites:false},data:()=>({...row.data(),expiresAt:Date.now()-1})}
 act(()=>publish({docs:[expiring,expired]}))
 expect(screen.getByRole('button',{name:/My Moments/})).toHaveTextContent('1 Moment')
 // The existing local expiry interval removes the row while the tab
 // remains open, without a fresh server snapshot or resubscription.
 const subscriptions=vi.mocked(onSnapshot).mock.calls.filter(call=>JSON.stringify(call[0]).includes('moments')&&JSON.stringify(call[0]).includes(user.uid)).length
 act(()=>vi.advanceTimersByTime(15000))
 expect(screen.getByRole('button',{name:/My Moments/})).toHaveTextContent('Share a Moment')
 expect(vi.mocked(onSnapshot).mock.calls.filter(call=>JSON.stringify(call[0]).includes('moments')&&JSON.stringify(call[0]).includes(user.uid))).toHaveLength(subscriptions)
 vi.useRealTimers()
})

it('makes a loaded private text Moment readable, pauses for reading, restores focus, and keeps the next photo separate',async()=>{
 const text='First line\n\nSecond 😊'
 const blob=await addMomentTextMetadata(textMomentPng(),text)
 const url='https://chater-media.henrymeraldcompany.workers.dev/moment-media/alice/text1/12345678-1234-1234-1234-123456789abc.png'
 const original={id:'text1',uid:'alice',displayName:'Synthetic Alice',mediaUrl:url,mediaType:'image' as const,caption:'',createdAt:1000,expiresAt:Date.now()+3600000}
 const next={...original,id:'photo2',mediaUrl:'https://example.test/legacy.jpg',caption:'Ordinary photo'}
 const props={groups:[{uid:'alice',displayName:'Synthetic Alice',photoURL:'',previewURL:'',moments:[original,next]}],initialGroupIndex:0,viewerUid:'bob',viewerUser:{uid:'bob',getIdToken:vi.fn(async()=> 'TEST_TOKEN')},onClose:vi.fn(),onSeen:vi.fn(),onToggleMute:vi.fn(async()=>{}),mutedOwners:[],dataSaver:true}
 const fetch=vi.fn(async()=>({ok:true,headers:new Headers({'content-type':'image/png'}),blob:async()=>blob} as Response))
 vi.stubGlobal('fetch',fetch);vi.stubGlobal('URL',class extends URL {static createObjectURL=vi.fn(()=> 'blob:text');static revokeObjectURL=vi.fn()})
 const view=render(<MomentViewer {...props}/>)
 try{
  expect(fetch).not.toHaveBeenCalled();expect(screen.queryByRole('button',{name:'Read text'})).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'Load photo'}))
  const img=await waitFor(()=>{const img=view.container.querySelector<HTMLImageElement>('img[src="blob:text"]');expect(img).not.toBeNull();return img!})
  expect(img.getAttribute('alt')).toBe(text)
  fireEvent.load(img)
  const read=screen.getByRole('button',{name:'Read text'})
  fireEvent.click(screen.getByRole('button',{name:'Pause Moment'}))
  fireEvent.click(read)
  expect(screen.getByRole('button',{name:'Done reading'})).toBeInTheDocument()
  expect(screen.getByRole('heading',{name:'Moment text'})).toHaveFocus()
  expect(screen.getByRole('dialog').getAttribute('data-paused')).toBe('true')
  expect(view.container.querySelector('.moment-readable-text p')?.textContent).toBe(text)
  expect(screen.getByRole('button',{name:'Next Moment'})).toBeDisabled()
  vi.useFakeTimers();act(()=>vi.advanceTimersByTime(50000));vi.useRealTimers()
  expect(screen.getByText('1 of 2')).toBeInTheDocument()
  fireEvent.keyDown(window,{key:'Escape'})
  expect(screen.queryByRole('heading',{name:'Moment text'})).toBeNull()
  expect(read).toHaveFocus()
  expect(screen.getByRole('dialog')).toHaveAttribute('data-paused','true')
  fireEvent.click(read)
  const back=new Event('chater:android-back',{cancelable:true})
  act(()=>window.dispatchEvent(back));expect(back.defaultPrevented).toBe(true)
  expect(screen.queryByRole('heading',{name:'Moment text'})).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'Next Moment'}))
  expect(screen.getByText('2 of 2')).toBeInTheDocument()
  expect(screen.queryByRole('button',{name:'Read text'})).toBeNull()
  expect(view.container.textContent).not.toContain('First line')
  expect(fetch).toHaveBeenCalledTimes(1)
 }finally{view.unmount();vi.unstubAllGlobals()}
})

describe('French Moments interface',()=>{
 it('localizes the rail and Data Saver controls without changing names, captions or view tracking',()=>{
  const item={id:'photo-1',uid:'friend',displayName:'English Name',mediaType:'image' as const,mediaUrl:'https://media.example/photo',caption:'Keep this exact English caption',createdAt:0,expiresAt:Date.now()+86400000}
  const groups=[{uid:'friend',displayName:'English Name',photoURL:'',previewURL:item.mediaUrl,moments:[item]}]
  const onView=vi.fn(),onSeen=vi.fn()
  const rail=render(<InterfaceLanguageContext.Provider value="fr"><MomentsScreen groups={groups} userId="me" photoURL="" displayName="Me" onAdd={vi.fn()} onView={onView} seenIds={[]} mutedCount={1} showingMuted={false} onShowMuted={vi.fn()} onPrivacy={vi.fn()} dataSaver/></InterfaceLanguageContext.Provider>)
  expect(screen.getByRole('button',{name:'Confidentialité'})).toBeInTheDocument()
  expect(screen.getByText('Économie de données · 24 heures')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:/English Name/}))
  expect(onView).toHaveBeenCalledWith(0)
  rail.unmount()
  const props={groups,initialGroupIndex:0,viewerUid:'me',onClose:vi.fn(),onSeen,onToggleMute:vi.fn(async()=>{}),mutedOwners:[],dataSaver:true}
  const view=render(<InterfaceLanguageContext.Provider value="fr"><MomentViewer {...props}/></InterfaceLanguageContext.Provider>)
  expect(screen.getByRole('dialog',{name:'Moment de English Name'})).toBeInTheDocument()
  expect(screen.getByText('Keep this exact English caption')).toBeInTheDocument()
  expect(screen.getByRole('button',{name:'Charger la photo'})).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Mettre le Moment en pause'}))
  expect(screen.getByRole('button',{name:'Reprendre le Moment'})).toBeInTheDocument()
  expect(screen.getByRole('button',{name:'Aimer le Moment'})).toBeDisabled()
  expect(onSeen).not.toHaveBeenCalled()
  expect(view.container.querySelector('img[src*="media.example"]')).toBeNull()
  view.rerender(<InterfaceLanguageContext.Provider value="en"><MomentViewer {...props}/></InterfaceLanguageContext.Provider>)
  expect(screen.getByRole('button',{name:'Load photo'})).toBeInTheDocument()
  expect(screen.getByText('Keep this exact English caption')).toBeInTheDocument()
  expect(onSeen).not.toHaveBeenCalled()
 })
 it('translates the text composer and its sharing status without altering the draft or publishing',()=>{
  const onShare=vi.fn(),props={busy:false,stage:null,allowStop:false,onStop:vi.fn(),notice:'',onClose:vi.fn(),onShare}
  const view=render(<InterfaceLanguageContext.Provider value="fr"><MomentComposer {...props}/></InterfaceLanguageContext.Provider>)
  expect(screen.getByRole('button',{name:'Texte'})).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Texte'}))
  fireEvent.change(screen.getByRole('textbox',{name:'Moment texte'}),{target:{value:'Unchanged personal draft'}})
  expect(screen.getByRole('button',{name:'Prévisualiser le design'})).toBeEnabled()
  expect(screen.getByRole('button',{name:'Partager le Moment'})).toBeEnabled()
  view.rerender(<InterfaceLanguageContext.Provider value="fr"><MomentComposer {...props} busy stage="Uploading to storage… 42%"/></InterfaceLanguageContext.Provider>)
  expect(screen.getByText('Partage… 42%')).toBeInTheDocument()
  view.rerender(<InterfaceLanguageContext.Provider value="en"><MomentComposer {...props}/></InterfaceLanguageContext.Provider>)
  expect(screen.getByRole('textbox',{name:'Text Moment'})).toHaveValue('Unchanged personal draft')
  expect(screen.getByRole('button',{name:'Share Moment'})).toBeEnabled()
  expect(onShare).not.toHaveBeenCalled()
 })
})

describe('owner-only Moment caption editing',()=>{
 const time=Date.now()
 const item={id:'caption-moment',uid:'me',displayName:'Synthetic owner',mediaType:'image' as const,mediaUrl:'https://example.test/photo.jpg',caption:'Original caption',createdAt:time-5000,expiresAt:time+3600000}
 const group={uid:'me',displayName:'Synthetic owner',photoURL:'',previewURL:'',moments:[item]}
 const props={groups:[group],initialGroupIndex:0,viewerUid:'me',onClose:vi.fn(),onSeen:vi.fn(),onToggleMute:vi.fn(async()=>{}),mutedOwners:[],dataSaver:true}
 const serverRow=(caption=item.caption)=>({...item,caption,createdAt:Timestamp.fromMillis(item.createdAt)})
 it('edits only the caption after confirmed exact server read, preserves Data Saver and manual pause, and waits for confirmed feed',async()=>{
  const update=vi.fn()
  vi.mocked(runTransaction).mockImplementationOnce(async(_db,cb)=>cb({get:async()=>({exists:()=>true,data:()=>serverRow()}),update} as never))
  const view=render(<MomentViewer {...props}/>)
  fireEvent.click(screen.getByRole('button',{name:'Pause Moment'}))
  fireEvent.click(screen.getByRole('button',{name:'Edit caption'}))
  const input=screen.getByRole('textbox',{name:'Caption (optional)'})
  expect(input).toHaveFocus();expect(screen.getByRole('button',{name:'Save edit'})).toBeDisabled()
  expect(screen.getByRole('button',{name:'Next Moment'})).toBeDisabled()
  expect(view.container.querySelector('img[src*="example.test"]')).toBeNull()
  fireEvent.change(input,{target:{value:'Changed caption'}})
  fireEvent.click(screen.getByRole('button',{name:'Save edit'}))
  expect(await screen.findByText('Caption saved.')).toBeInTheDocument()
  expect(update).toHaveBeenCalledTimes(1)
  expect(update).toHaveBeenCalledWith(expect.objectContaining({parts:[expect.anything(),'moments',item.id]}),{caption:'Changed caption'})
  expect(screen.getByText('Original caption')).toBeInTheDocument()
  expect(screen.getByRole('dialog')).toHaveAttribute('data-paused','true')
  expect(view.container.querySelector('img[src*="example.test"]')).toBeNull()
  view.rerender(<MomentViewer {...props} groups={[{...group,moments:[{...item,caption:'Changed caption'}]}]}/>)
  expect(screen.getByText('Changed caption')).toBeInTheDocument()
  expect(setDoc).not.toHaveBeenCalled()
 })
 it('does not overwrite a concurrent caption edit; retains draft, cancel and existing playback state',async()=>{
  const update=vi.fn()
  vi.mocked(runTransaction).mockImplementationOnce(async(_db,cb)=>cb({get:async()=>({exists:()=>true,data:()=>serverRow('Other device')}),update} as never))
  render(<MomentViewer {...props}/>)
  fireEvent.click(screen.getByRole('button',{name:'Edit caption'}))
  fireEvent.change(screen.getByRole('textbox',{name:'Caption (optional)'}),{target:{value:'My draft'}})
  fireEvent.click(screen.getByRole('button',{name:'Save edit'}))
  expect(await screen.findByRole('alert')).toHaveTextContent('latest version')
  expect(update).not.toHaveBeenCalled()
  expect(screen.getByRole('textbox',{name:'Caption (optional)'})).toHaveValue('My draft')
  fireEvent.keyDown(window,{key:'Escape'})
  expect(screen.queryByRole('textbox',{name:'Caption (optional)'})).toBeNull()
  expect(screen.getByRole('button',{name:'Edit caption'})).toBeEnabled()
  expect(screen.getByRole('dialog')).toHaveAttribute('data-paused','false')
 })
 it('hides edits for peers or expired windows and disables an open editor when the window ends',()=>{
  vi.useFakeTimers();vi.setSystemTime(time)
  const fresh={...item,createdAt:time-15*60000+500}
  const view=render(<MomentViewer {...props} groups={[{...group,moments:[fresh]}]}/>)
  fireEvent.click(screen.getByRole('button',{name:'Edit caption'}))
  fireEvent.change(screen.getByRole('textbox',{name:'Caption (optional)'}),{target:{value:'Too late'}})
  act(()=>vi.advanceTimersByTime(501))
  expect(screen.getByRole('alert')).toHaveTextContent('editing window has ended')
  expect(screen.getByRole('button',{name:'Save edit'})).toBeDisabled()
  fireEvent.click(screen.getByRole('button',{name:'Cancel'}))
  expect(screen.queryByRole('button',{name:'Edit caption'})).toBeNull()
  view.unmount()
  render(<MomentViewer {...props} viewerUid="peer"/>)
  expect(screen.queryByRole('button',{name:'Edit caption'})).toBeNull()
  expect(runTransaction).not.toHaveBeenCalled()
  vi.useRealTimers()
 })
})
