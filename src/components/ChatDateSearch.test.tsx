import {act,cleanup,fireEvent,render,screen} from '@testing-library/react'
import {afterAll,afterEach,beforeEach,describe,expect,it,vi} from 'vitest'
import {initializeApp,deleteApp} from 'firebase/app'
import {getFirestore,onSnapshot,Timestamp,type QuerySnapshot} from 'firebase/firestore'
import ChatDateSearch from './ChatDateSearch'
import {localDayBounds} from '../lib/dateHistory'
vi.mock('firebase/firestore',async original=>({...await original<typeof import('firebase/firestore')>(),onSnapshot:vi.fn()}))
const app=initializeApp({projectId:'demo-date-panel'},'date-panel')
const db=getFirestore(app)
const bounds=localDayBounds('2026-12-24')!,stamp=new Timestamp(bounds.start.seconds+1,222222222)
const snap=(docs:unknown[],cached=false,pending=false)=>({metadata:{fromCache:cached,hasPendingWrites:pending},docs}) as QuerySnapshot
const row=(id:string,extra={})=>({id,metadata:{hasPendingWrites:false},data:()=>({senderId:'bob',createdAt:stamp,text:id,...extra})})
let notify:(s:QuerySnapshot)=>void,fail:(e:unknown)=>void,stop:ReturnType<typeof vi.fn>
const make=()=>({db,scope:'groups' as const,id:'g',uid:'alice',allowed:true,hiddenIds:['hidden'],hiddenKey:'fixture-hidden',clearBefore:0,clearKey:'fixture-clear',senderName:()=> 'Bob',onClose:vi.fn()})
beforeEach(()=>{localStorage.clear();vi.clearAllMocks();stop=vi.fn();vi.mocked(onSnapshot).mockImplementation(((_q:unknown,_opts:unknown,next:typeof notify,error:typeof fail)=>{notify=next;fail=error;return stop}) as never)})
afterEach(()=>{cleanup()})
describe('date result panel',()=>{
 const search=()=>{fireEvent.change(screen.getByLabelText('Message date'),{target:{value:'2026-12-24'}});fireEvent.click(screen.getByRole('button',{name:'Search date'}))}
 it('requests only on submit, filters locally, uses live replacement and suppresses deleted/hidden content',()=>{
  render(<ChatDateSearch {...make()}/>)
  expect(onSnapshot).not.toHaveBeenCalled()
  search();expect(onSnapshot).toHaveBeenCalledTimes(1)
  act(()=>notify(snap([row('hello'),row('hidden'),row('retracted',{text:'PRIVATE',deletedAt:stamp}),row('file',{text:'',attachment:{name:'notes.pdf',url:'https://private.invalid/'}})])))
  expect(screen.getByText('hello')).toBeInTheDocument()
  expect(screen.getByText('notes.pdf')).toBeInTheDocument()
  expect(screen.queryByText('hidden')).not.toBeInTheDocument()
  expect(screen.queryByText('PRIVATE')).not.toBeInTheDocument()
  expect(document.querySelector('a[href*="private.invalid"],img[src*="private.invalid"]')).toBeNull()
  fireEvent.change(screen.getByRole('searchbox',{name:'Search selected date page'}),{target:{value:'pdf'}})
  expect(screen.queryByText('hello')).not.toBeInTheDocument()
  expect(onSnapshot).toHaveBeenCalledTimes(1)
  act(()=>notify(snap([row('file',{text:'',attachment:{name:'notes.pdf'},deletedAt:stamp})])))
  expect(screen.queryByText('notes.pdf')).not.toBeInTheDocument()
 })
 it('replaces bounded pages and ignores late callbacks, pending cache, permission loss and changed date',()=>{
  const p=make(),view=render(<ChatDateSearch {...p}/>)
  search()
  const prior=notify
  act(()=>notify(snap(Array.from({length:60},(_,i)=>row('msg'+i)))))
  fireEvent.click(screen.getByRole('button',{name:'Earlier on this date'}))
  expect(stop).toHaveBeenCalled()
  expect(onSnapshot).toHaveBeenCalledTimes(2)
  act(()=>prior(snap([row('stale private')])))
  expect(screen.queryByText('stale private')).not.toBeInTheDocument()
  act(()=>notify(snap([row('older')])))
  expect(screen.getByText('older')).toBeInTheDocument()
  act(()=>notify(snap([row('older')],true)))
  expect(screen.queryByText('older')).not.toBeInTheDocument()
  act(()=>notify(snap([row('older')],false,true)))
  expect(screen.queryByText('older')).not.toBeInTheDocument()
  act(()=>notify(snap([row('older')])))
  act(()=>fail(Error('permission denied')))
  expect(screen.queryByText('older')).not.toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Message date'),{target:{value:'2026-12-25'}})
  expect(screen.queryByText('older')).not.toBeInTheDocument()
  expect(onSnapshot).toHaveBeenCalledTimes(2)
  view.rerender(<ChatDateSearch {...p} allowed={false}/>)
  expect(screen.getByRole('button',{name:'Search date'})).toBeDisabled()
 })
 it('honors newly hidden and cleared rows from another tab and closes on Escape',()=>{
  const p=make();render(<ChatDateSearch {...p}/>)
  search();act(()=>notify(snap([row('two'),row('three')])))
  expect(screen.getByText('two')).toBeInTheDocument()
  act(()=>{localStorage.setItem('fixture-hidden',JSON.stringify(['two']));window.dispatchEvent(new StorageEvent('storage',{key:'fixture-hidden'}))})
  expect(screen.queryByText('two')).not.toBeInTheDocument()
  act(()=>{localStorage.setItem('fixture-clear',String(stamp.toMillis()));window.dispatchEvent(new StorageEvent('storage',{key:'fixture-clear'}))})
  expect(screen.queryByText('three')).not.toBeInTheDocument()
  fireEvent.keyDown(window,{key:'Escape'})
  expect(p.onClose).toHaveBeenCalledTimes(1)
 })
})
afterAll(async()=>{await deleteApp(app)})
