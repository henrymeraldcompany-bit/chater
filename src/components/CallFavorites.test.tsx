import {InterfaceLanguageContext} from "../lib/interfaceLanguage"
import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {getDocFromServer,limit,startAfter,where} from 'firebase/firestore'
import CallFavorites from './CallFavorites'

const f=vi.hoisted(()=>({emit:null as null|((s:unknown)=>void),fail:null as null|(()=>void),set:vi.fn(),get:vi.fn(async()=>({exists:()=>true,data:()=>({favorite:true,pinned:true})}))}))
vi.mock('../lib/firebase',()=>({firestoreDb:{}}))
vi.mock('firebase/firestore',()=>({
 collection:vi.fn((...p:unknown[])=>p),doc:vi.fn((...p:unknown[])=>p),query:vi.fn((...p:unknown[])=>p),where:vi.fn((...p:unknown[])=>p),orderBy:vi.fn((...p:unknown[])=>p),documentId:()=> '__name__',startAfter:vi.fn((...p:unknown[])=>p),limit:vi.fn((...p:unknown[])=>p),
 onSnapshot:vi.fn((_ref,_opt,next,fail)=>{f.emit=next;f.fail=fail;return vi.fn()}),
 getDocFromServer:vi.fn(async(path:unknown[])=>{
  const id=String(path.at(-1))
  if(path.includes('conversations'))return {exists:()=>!id.includes('nochat'),data:()=>({participants:id.split('__')})}
  return {exists:()=>true,data:()=>({displayName:'Friend '+id,username:id,photoURL:''})}
 }),
 runTransaction:vi.fn(async(_db,fn)=>fn({get:f.get,set:f.set})),serverTimestamp:()=> 'SERVER_TIME'
}))
const snap=(ids:string[],fromCache=false,hasPendingWrites=false)=>({docs:ids.map(id=>({id,data:()=>({favorite:true})})),metadata:{fromCache,hasPendingWrites}})
const emit=(ids:string[],cache=false,pending=false)=>act(()=>f.emit?.(snap(ids,cache,pending)))
const base=()=>({uid:'alice',blocked:[],blocksReady:true,onCall:vi.fn(),onManage:vi.fn()})
beforeEach(()=>{vi.clearAllMocks();f.emit=null;f.fail=null})
afterEach(cleanup)

it('loads real remote favorites, excludes blocked and unestablished peers, requires explicit call action',async()=>{
 const props=base()
 render(<CallFavorites {...props} blocked={['blocked']}/>)
 emit(['bob','blocked','nochat'],true)
 expect(screen.queryByText('No favorite contacts yet')).not.toBeInTheDocument()
 expect(getDocFromServer).not.toHaveBeenCalled()
 emit(['bob','blocked','nochat'])
 await screen.findByText('Friend bob')
 expect(screen.queryByText('Friend blocked')).not.toBeInTheDocument()
 expect(screen.queryByText('Friend nochat')).not.toBeInTheDocument()
 expect(getDocFromServer).toHaveBeenCalledWith([{},'conversations','alice__bob'])
 expect(getDocFromServer).not.toHaveBeenCalledWith([{},'users','blocked'])
 expect(props.onCall).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('button',{name:'Video call Friend bob'}))
 expect(props.onCall).toHaveBeenCalledWith(expect.objectContaining({uid:'bob'}),'video')
 fireEvent.click(screen.getByRole('button',{name:'Choose favorites in Chats'}))
 expect(props.onManage).toHaveBeenCalledTimes(1)
 expect(where).toHaveBeenCalledWith('favorite','==',true)
})

it('removes only the favorite flag through a server transaction, preserving pin/archive fields',async()=>{
 render(<CallFavorites {...base()}/>)
 emit(['bob'])
 await screen.findByText('Friend bob')
 fireEvent.click(screen.getByRole('button',{name:'Remove Friend bob from favorites'}))
 await screen.findByText('Removed from favorites.')
 expect(f.set).toHaveBeenCalledTimes(1)
 expect(f.set).toHaveBeenCalledWith([{},'users','alice','inboxPreferences','bob'],{favorite:false,updatedAt:'SERVER_TIME'},{merge:true})
 emit([],false,true)
 expect(screen.queryByText('No favorite contacts yet')).not.toBeInTheDocument()
 emit([])
 expect(await screen.findByText('No favorite contacts yet')).toBeInTheDocument()
})

it('bounds favorite pages, waits for confirmed blocks, ignores late old-page snapshots and account changes',async()=>{
 const props=base()
 const {rerender}=render(<CallFavorites {...props} blocksReady={false}/>)
 const ids=Array.from({length:21},(_,i)=>'peer'+String(i).padStart(2,'0'))
 emit(ids)
 expect(getDocFromServer).not.toHaveBeenCalled()
 rerender(<CallFavorites {...props}/>)
 await screen.findByText('Friend peer00')
 expect(screen.getAllByRole('button',{name:/Voice call Friend/})).toHaveLength(20)
 expect(limit).toHaveBeenCalledWith(21)
 const previous=f.emit!
 fireEvent.click(screen.getByRole('button',{name:'More favorites'}))
 expect(startAfter).toHaveBeenCalledWith('peer19')
 act(()=>previous(snap(ids)))
 expect(screen.queryByText('Friend peer00')).not.toBeInTheDocument()
 emit(['peer20'])
 await screen.findByText('Friend peer20')
 rerender(<CallFavorites {...props} uid="charlie"/>)
 expect(screen.queryByText('Friend peer20')).not.toBeInTheDocument()
 emit(['zane'])
 await screen.findByText('Friend zane')
 expect(props.onCall).not.toHaveBeenCalled()
})

it('removes stale choices whenever block or connection confirmation changes',async()=>{
 const props=base()
 const {rerender}=render(<CallFavorites {...props}/>)
 emit(['bob'])
 await screen.findByText('Friend bob')
 rerender(<CallFavorites {...props} blocked={['bob']}/>)
 expect(screen.queryByRole('button',{name:'Voice call Friend bob'})).not.toBeInTheDocument()
 rerender(<CallFavorites {...props}/>)
 await screen.findByText('Friend bob')
 emit(['bob'],true)
 expect(screen.queryByRole('button',{name:'Voice call Friend bob'})).not.toBeInTheDocument()
 await waitFor(()=>expect(screen.getByText('Waiting for server confirmation…')).toBeInTheDocument())
})

it('uses French accessible call and management labels but never translates contact names',async()=>{
 const props=base()
 render(<InterfaceLanguageContext.Provider value="fr"><CallFavorites {...props}/></InterfaceLanguageContext.Provider>)
 emit(['bob'])
 await screen.findByText('Friend bob')
 expect(props.onCall).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('button',{name:'Appel vidéo avec Friend bob'}))
 expect(props.onCall).toHaveBeenCalledWith(expect.objectContaining({uid:'bob',displayName:'Friend bob'}),'video')
 fireEvent.click(screen.getByRole('button',{name:'Choisir les favoris dans Discussions'}))
 expect(props.onManage).toHaveBeenCalledTimes(1)
})
