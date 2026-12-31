import {act,cleanup,fireEvent,render,screen} from '@testing-library/react'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {getDocFromServer,getDocsFromServer,runTransaction} from 'firebase/firestore'
import {InterfaceLanguageContext} from '../lib/interfaceLanguage'
import MomentAudienceSettings from './MomentAudienceSettings'
const txSet=vi.hoisted(()=>vi.fn())
const getCurrent=vi.hoisted(()=>vi.fn())
vi.mock('../lib/firebase',()=>({firestoreDb:{}}))
vi.mock('firebase/firestore',()=>({
 doc:vi.fn((...parts:unknown[])=>parts),collection:vi.fn((...parts:unknown[])=>parts),
 where:vi.fn((...parts:unknown[])=>parts),query:vi.fn((...parts:unknown[])=>parts),limit:vi.fn((...parts:unknown[])=>parts),documentId:()=> '__name__',orderBy:vi.fn((...parts:unknown[])=>parts),startAfter:vi.fn((...parts:unknown[])=>parts),
 getDocFromServer:vi.fn(),getDocsFromServer:vi.fn(),serverTimestamp:()=> 'SERVER_TIME',
 runTransaction:vi.fn(async(_db,fn)=>fn({get:getCurrent,set:txSet})),
}))
const snapshot=(data?:unknown)=>({exists:()=>data!==undefined,data:()=>data}) as never
const chats=(ids:string[])=>({docs:ids.map(id=>({id:'chat-'+id,data:()=>({participants:['alice',id]})}))}) as never
beforeEach(()=>{
 vi.clearAllMocks()
 vi.mocked(getDocFromServer).mockImplementation(async ref=>{
  const parts=ref as unknown as string[]
  return parts.at(-1)==='momentAudience'?snapshot():snapshot({displayName:'Peer '+parts.at(-1),username:parts.at(-1)})
 })
 vi.mocked(getDocsFromServer).mockResolvedValue(chats(['bob','charlie']))
 getCurrent.mockResolvedValue(snapshot())
})
afterEach(cleanup)
it('loads only confirmed privacy, previews selection, and saves only on explicit action',async()=>{
 render(<MomentAudienceSettings uid="alice" onClose={vi.fn()}/>)
 expect(await screen.findByRole('radio',{name:/All my chats/})).toBeChecked()
 expect(screen.getByRole('button',{name:'Save privacy'})).toBeDisabled()
 fireEvent.click(screen.getByRole('radio',{name:/Only share with/}))
 expect(await screen.findByText('Only you will be able to view your Moments.')).toBeInTheDocument()
 const bob=await screen.findByRole('checkbox',{name:'Select Peer bob'})
 fireEvent.click(bob)
 expect(screen.getByText('1 selected')).toBeInTheDocument()
 expect(runTransaction).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('button',{name:'Save privacy'}))
 expect(await screen.findByText('Moment privacy saved.')).toBeInTheDocument()
 expect(txSet).toHaveBeenCalledWith([{},'users','alice','settings','momentAudience'],{mode:'only',peerUids:['bob'],updatedAt:'SERVER_TIME'})
 expect(screen.getByRole('button',{name:'Save privacy'})).toBeDisabled()
})
it('preserves previously selected chats outside the loaded page and rejects a concurrent change',async()=>{
 vi.mocked(getDocFromServer).mockImplementation(async ref=>{
  const parts=ref as unknown as string[]
  return parts.at(-1)==='momentAudience'?snapshot({mode:'except',peerUids:['not-loaded']}):snapshot({displayName:'Peer '+parts.at(-1),username:parts.at(-1)})
 })
 getCurrent.mockResolvedValue(snapshot({mode:'only',peerUids:[]}))
 render(<MomentAudienceSettings uid="alice" onClose={vi.fn()}/>)
 expect(await screen.findByText(/1 previously selected chat is not in the loaded list/)).toBeInTheDocument()
 fireEvent.click(screen.getByRole('button',{name:'Load chats'}))
 fireEvent.click(await screen.findByRole('checkbox',{name:'Select Peer bob'}))
 expect(screen.getByText('2 selected')).toBeInTheDocument()
 fireEvent.click(screen.getByRole('button',{name:'Save privacy'}))
 expect(await screen.findByText(/Privacy was changed on another device/)).toBeInTheDocument()
 expect(txSet).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('radio',{name:/Only share with/}))
 expect(screen.getByText('0 selected')).toBeInTheDocument()
 expect(screen.getByText('Only you will be able to view your Moments.')).toBeInTheDocument()
})
it('does not assume all chats when privacy is offline or malformed',async()=>{
 vi.mocked(getDocFromServer).mockRejectedValueOnce(Error('offline'))
 render(<MomentAudienceSettings uid="alice" onClose={vi.fn()}/>)
 expect(await screen.findByText(/Could not confirm your current Moment privacy/)).toBeInTheDocument()
 expect(screen.queryByRole('button',{name:'Save privacy'})).not.toBeInTheDocument()
 fireEvent.click(screen.getByRole('button',{name:'Retry'}))
 expect(await screen.findByRole('radio',{name:/All my chats/})).toBeChecked()
 expect(runTransaction).not.toHaveBeenCalled()
})
it('loads contacts in bounded pages and keeps selections through page fetches',async()=>{
 vi.mocked(getDocsFromServer).mockResolvedValueOnce(chats(Array.from({length:41},(_,i)=>'p'+i))).mockResolvedValueOnce(chats(['p40']))
 render(<MomentAudienceSettings uid="alice" onClose={vi.fn()}/>)
 await screen.findByRole('radio',{name:/All my chats/})
 fireEvent.click(screen.getByRole('radio',{name:/My chats except/}))
 fireEvent.click(await screen.findByRole('checkbox',{name:'Select Peer p0'}))
 expect(screen.queryByRole('checkbox',{name:'Select Peer p40'})).not.toBeInTheDocument()
 fireEvent.click(screen.getByRole('button',{name:'Load more chats'}))
 expect(await screen.findByRole('checkbox',{name:'Select Peer p40'})).toBeInTheDocument()
 expect(screen.getByRole('checkbox',{name:'Select Peer p0'})).toBeChecked()
 expect(screen.queryByRole('button',{name:'Load more chats'})).not.toBeInTheDocument()
})
it('ignores late privacy reads after closing',async()=>{
 let finish:(value:never)=>void=()=>undefined
 vi.mocked(getDocFromServer).mockReturnValueOnce(new Promise(resolve=>{finish=resolve}))
 const view=render(<MomentAudienceSettings uid="alice" onClose={vi.fn()}/>)
 view.unmount()
 await act(async()=>{finish(snapshot({mode:'only',peerUids:['bob']}))})
 expect(runTransaction).not.toHaveBeenCalled()
})

it('focuses and wraps the privacy dialog without saving when Escape closes it',async()=>{
 const onClose=vi.fn()
 render(<MomentAudienceSettings uid="alice" onClose={onClose}/>)
 const close=screen.getByRole('button',{name:'Close Moment privacy'})
 expect(close).toHaveFocus()
 await screen.findByRole('radio',{name:/All my chats/})
 fireEvent.keyDown(window,{key:'Tab',shiftKey:true})
 expect(screen.getByRole('button',{name:'Refresh saved choice'})).toHaveFocus()
 fireEvent.keyDown(window,{key:'Tab'})
 expect(close).toHaveFocus()
 fireEvent.keyDown(window,{key:'Escape'})
 expect(onClose).toHaveBeenCalledTimes(1)
 expect(runTransaction).not.toHaveBeenCalled()
})

it('keeps French privacy choices and keyboard focus independent of stored audience identifiers',async()=>{
 const close=vi.fn()
 const view=render(<InterfaceLanguageContext.Provider value="fr"><MomentAudienceSettings uid="alice" onClose={close}/></InterfaceLanguageContext.Provider>)
 expect(await screen.findByRole('radio',{name:/Toutes mes discussions/})).toBeChecked()
 expect(screen.getByRole('button',{name:'Fermer la confidentialité des Moments'})).toHaveFocus()
 fireEvent.click(screen.getByRole('radio',{name:/Partager uniquement avec/}))
 fireEvent.click(await screen.findByRole('checkbox',{name:'Sélectionner Peer bob'}))
 expect(screen.getByRole('button',{name:'Enregistrer la confidentialité'})).toBeEnabled()
 expect(runTransaction).not.toHaveBeenCalled()
 view.rerender(<InterfaceLanguageContext.Provider value="en"><MomentAudienceSettings uid="alice" onClose={close}/></InterfaceLanguageContext.Provider>)
 expect(screen.getByRole('checkbox',{name:'Select Peer bob'})).toBeChecked()
 expect(screen.getByRole('radio',{name:/Only share with/})).toBeChecked()
 fireEvent.keyDown(document.activeElement||document.body,{key:'Escape'})
 expect(close).toHaveBeenCalledOnce()
 expect(runTransaction).not.toHaveBeenCalled()
})
