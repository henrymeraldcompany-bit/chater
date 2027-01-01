import {InterfaceLanguageContext} from '../lib/interfaceLanguage'
import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest'
import type {User} from 'firebase/auth'
import type {Firestore} from 'firebase/firestore'
import {doc,onSnapshot,runTransaction} from 'firebase/firestore'
import {readSignInRecord,recordSignIn,useSignInActivity} from '../lib/signInActivity'
import SignInActivity,{SignInAlert} from './SignInActivity'
const mock=vi.hoisted(()=>({
 streams:new Map<string,{next:(snapshot:unknown)=>void;error:()=>void;stop:()=>void}>(),
 read:vi.fn(),write:vi.fn()
}))
vi.mock('firebase/firestore',()=>({
 doc:vi.fn((...parts:unknown[])=>parts.slice(1).join('/')),
 onSnapshot:vi.fn((ref:string,_options:unknown,next:(snapshot:unknown)=>void,error:()=>void)=>{const stop=vi.fn();mock.streams.set(ref,{next,error,stop});return stop}),
 runTransaction:vi.fn(async(_db:unknown,fn:(tx:unknown)=>Promise<void>)=>fn({get:mock.read,set:mock.write})),
 serverTimestamp:()=> 'server'
}))
const db={} as Firestore
const user=(uid='alice',authTime=1000)=>({uid,emailVerified:true,getIdTokenResult:vi.fn(async()=>({claims:{sub:uid,auth_time:authTime}}))}) as unknown as User
const record=(latest=1000,previous=0)=>({latestAuthTime:latest,previousAuthTime:previous,recordedAt:latest*1000+1000})
const snap=(data:Record<string,unknown>|null,fromCache=false,pending=false)=>({exists:()=>data!==null,data:()=>data,metadata:{fromCache,hasPendingWrites:pending}})
const path=(uid='alice')=>'users/'+uid+'/settings/signInActivity'
function Harness({person,enabled=true,onReview}:{person:User;enabled?:boolean;onReview:()=>void}){
 const activity=useSignInActivity(db,person,enabled)
 return <><SignInAlert activity={activity} onReview={onReview}/><SignInActivity activity={activity}/></>
}
describe('Private sign-in activity',()=>{
 beforeEach(()=>{vi.clearAllMocks();mock.streams.clear();mock.read.mockResolvedValue(snap(null))})
 afterEach(cleanup)
 it('validates exact monotonic recorded times and rejects malformed records',()=>{
  expect(readSignInRecord(record())).toEqual(record())
  for(const data of [{...record(),latestAuthTime:'123'},{...record(),previousAuthTime:1001},{...record(),recordedAt:1},{...record(),latestAuthTime:1.2},{...record(),recordedAt:undefined}])expect(readSignInRecord(data)).toBeNull()
 })
 it('initializes a single server-bound baseline; refresh and older sessions never rewind',async()=>{
  await recordSignIn(db,'alice',1000,()=>true)
  expect(doc).toHaveBeenCalledWith(db,'users','alice','settings','signInActivity')
  expect(mock.write).toHaveBeenCalledWith(path(),{latestAuthTime:1000,previousAuthTime:0,recordedAt:'server'})
  mock.write.mockClear()
  mock.read.mockResolvedValue(snap(record(1000,0)))
  await recordSignIn(db,'alice',1000,()=>true);await recordSignIn(db,'alice',999,()=>true)
  expect(mock.write).not.toHaveBeenCalled()
  await recordSignIn(db,'alice',1200,()=>true)
  expect(mock.write).toHaveBeenCalledWith(path(),{latestAuthTime:1200,previousAuthTime:1000,recordedAt:'server'})
 })
 it('does not write after cancellation or an account change during transaction read',async()=>{
  let active=true,finish=(value:unknown)=>{void value}
  mock.read.mockImplementationOnce(()=>new Promise(r=>{finish=r}))
  const pending=recordSignIn(db,'alice',1000,()=>active)
  active=false;finish(snap(null));await pending
  expect(mock.write).not.toHaveBeenCalled()
 })
 it('ignores cache and pending snapshots, records once, then displays a confirmed newer sign-in only',async()=>{
  const review=vi.fn()
  render(<Harness person={user()} onReview={review}/>)
  await waitFor(()=>expect(mock.streams.has(path())).toBe(true))
  const listener=mock.streams.get(path())!
  act(()=>listener.next(snap(record(2000,1000),true)))
  expect(screen.queryByText('Newer sign-in recorded')).not.toBeInTheDocument()
  act(()=>listener.next(snap(null,false,true)))
  expect(runTransaction).not.toHaveBeenCalled()
  await act(async()=>listener.next(snap(null)))
  await act(async()=>listener.next(snap(null)))
  expect(runTransaction).toHaveBeenCalledTimes(1)
  act(()=>listener.next(snap(record())))
  expect(screen.getByText('Most recent recorded sign-in')).toBeInTheDocument()
  expect(screen.queryByText('Newer sign-in recorded')).not.toBeInTheDocument()
  act(()=>listener.next(snap(record(2000,1000),false,true)))
  expect(screen.queryByText('Newer sign-in recorded')).not.toBeInTheDocument()
  act(()=>listener.next(snap(record(2000,1000))))
  fireEvent.click(screen.getByRole('button',{name:'Review'}));expect(review).toHaveBeenCalled()
  expect(screen.getByText('Previous recorded sign-in')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Dismiss sign-in alert'}))
  expect(screen.queryByText('Newer sign-in recorded')).not.toBeInTheDocument()
  expect(screen.getByText(/A newer sign-in was recorded/)).toBeInTheDocument()
  act(()=>listener.next(snap(record(3000,2000))))
  expect(screen.getByText('Newer sign-in recorded')).toBeInTheDocument()
 })
 it('immediately drops previous account data, ignores delayed callbacks and disconnects the listener',async()=>{
  const a=user(),b=user('bob',1500)
  const {rerender}=render(<Harness person={a} onReview={vi.fn()}/>)
  await waitFor(()=>expect(mock.streams.has(path())).toBe(true))
  const old=mock.streams.get(path())!
  act(()=>old.next(snap(record(2000,1000))))
  expect(screen.getByText('Newer sign-in recorded')).toBeInTheDocument()
  rerender(<Harness person={b} onReview={vi.fn()}/>)
  expect(screen.queryByText('Newer sign-in recorded')).not.toBeInTheDocument()
  expect(old.stop).toHaveBeenCalled()
  act(()=>old.next(snap(record(3000,2000))))
  await waitFor(()=>expect(mock.streams.has(path('bob'))).toBe(true))
  act(()=>mock.streams.get(path('bob'))!.next(snap(record(1500,0))))
  expect(screen.queryByText('Newer sign-in recorded')).not.toBeInTheDocument()
  expect(screen.queryByText('Previous recorded sign-in')).not.toBeInTheDocument()
  rerender(<Harness person={b} enabled={false} onReview={vi.fn()}/>)
  expect(screen.queryByText('Most recent recorded sign-in')).not.toBeInTheDocument()
 })
 it('does not disguise a permission/network failure as no activity; explicit retry rechecks',async()=>{
  render(<Harness person={user()} onReview={vi.fn()}/>)
  await waitFor(()=>expect(mock.streams.has(path())).toBe(true))
  act(()=>mock.streams.get(path())!.error())
  expect(screen.getByText('Sign-in activity could not be confirmed.')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Check again'}))
  await waitFor(()=>expect(onSnapshot).toHaveBeenCalledTimes(2))
  expect(runTransaction).not.toHaveBeenCalled()
 })
 it('renders French security alert and verified times without modifying records or device identity',async()=>{
  const review=vi.fn()
  render(<InterfaceLanguageContext.Provider value="fr"><Harness person={user()} onReview={review}/></InterfaceLanguageContext.Provider>)
  await waitFor(()=>expect(mock.streams.has(path())).toBe(true))
  act(()=>mock.streams.get(path())!.next(snap(record(2000,1000))))
  expect(screen.getByText('Connexion plus récente enregistrée')).toBeInTheDocument()
  expect(screen.getByText('Dernière connexion enregistrée')).toBeInTheDocument()
  expect(screen.getByText('Connexion précédente enregistrée')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Consulter'}));expect(review).toHaveBeenCalledOnce()
  fireEvent.click(screen.getByRole('button',{name:'Ignorer l’alerte de connexion'}))
  expect(screen.queryByText('Connexion plus récente enregistrée')).not.toBeInTheDocument()
 })
 it('rejects mismatched identity claims without attaching a listener',async()=>{
  const p=user();vi.mocked(p.getIdTokenResult).mockResolvedValue({claims:{auth_time:1000,sub:'other'}} as never)
  render(<Harness person={p} onReview={vi.fn()}/>)
  await screen.findByText('Sign-in activity could not be confirmed.')
  expect(onSnapshot).not.toHaveBeenCalled()
 })
})
