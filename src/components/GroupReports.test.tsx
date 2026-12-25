import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,describe,expect,it,vi} from 'vitest'
import {GroupReportDialog,GroupReports} from './GroupReports'
const f=vi.hoisted(()=>({set:vi.fn(async()=>undefined),update:vi.fn(async()=>undefined),get:vi.fn(async()=>({exists:()=>true,data:()=>({text:'Current message'})})),next:null as null|((s:unknown)=>void),docs:[] as {id:string;data:()=>unknown}[]}))
vi.mock('../lib/firebase',()=>({firestoreDb:{}}))
vi.mock('firebase/firestore',()=>({setDoc:f.set,updateDoc:f.update,getDocFromServer:f.get,collection:vi.fn((...p:unknown[])=>p),doc:vi.fn((...p:unknown[])=>p),query:vi.fn(),where:vi.fn(),orderBy:vi.fn(),limit:vi.fn(),startAfter:vi.fn(),serverTimestamp:()=> 'SERVER_TIME',onSnapshot:vi.fn((_q:unknown,_o:unknown,next:(s:unknown)=>void)=>{f.next=next;next({docs:f.docs,metadata:{fromCache:false,hasPendingWrites:false}});return vi.fn()})}))
const props={groupId:'g',uid:'alice',memberIds:['alice','bob'],adminIds:['alice'],memberName:(id:string)=>id,onClose:vi.fn(),onJump:vi.fn(),loadedIds:['message']}
const report=(status='pending')=>({id:'message__bob',data:()=>({messageId:'message',reporterUid:'bob',reportedUid:'alice',reason:'Spam or scam',status,createdAt:1000,reviewedBy:status==='pending'?'':'alice'})})
describe('group report workflow',()=>{
 afterEach(()=>{cleanup();vi.clearAllMocks();f.docs=[];f.next=null})
 it('submits a private report only on explicit confirmation, using a deterministic reference',async()=>{
  const onReported=vi.fn()
  render(<GroupReportDialog groupId="g" uid="bob" target={{id:'message',senderId:'alice'}} onClose={vi.fn()} onReported={onReported}/>)
  expect(screen.getByRole('button',{name:'Submit report'})).toBeDisabled()
  fireEvent.change(screen.getByLabelText('Report reason'),{target:{value:'Spam or scam'}})
  expect(f.set).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'Submit report'}))
  await waitFor(()=>expect(f.set).toHaveBeenCalledWith([expect.anything(),'groups','g','reports','message__bob'],{messageId:'message',reporterUid:'bob',reportedUid:'alice',reason:'Spam or scam',status:'pending',createdAt:'SERVER_TIME'}))
  expect(onReported).toHaveBeenCalledWith('Report sent privately to group administrators.')
 })
 it('shows reports to current admins, allows explicit current-message preview, and records review without changing a message',async()=>{
  f.docs=[report()]
  render(<GroupReports {...props}/>)
  expect(screen.getByText('Spam or scam')).toBeInTheDocument()
  expect(f.get).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'View current message'}))
  expect(await screen.findByText('Current message')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Open in chat'}))
  expect(props.onJump).toHaveBeenCalledWith('message')
  fireEvent.click(screen.getByRole('button',{name:'Mark reviewed'}))
  expect(f.update).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'Confirm decision'}))
  await waitFor(()=>expect(f.update).toHaveBeenCalledWith([expect.anything(),'groups','g','reports','message__bob'],{status:'reviewed',reviewedBy:'alice',reviewedAt:'SERVER_TIME'}))
  act(()=>f.next?.({docs:[report('reviewed')],metadata:{fromCache:false,hasPendingWrites:false}}))
  expect(screen.queryByRole('button',{name:'Mark reviewed'})).not.toBeInTheDocument()
 })
 it('disables unconfirmed review and removes report content if admin role is lost',()=>{
  f.docs=[report()]
  const {rerender}=render(<GroupReports {...props}/>)
  act(()=>f.next?.({docs:f.docs,metadata:{fromCache:true,hasPendingWrites:false}}))
  expect(screen.getByRole('button',{name:'Mark reviewed'})).toBeDisabled()
  rerender(<GroupReports {...props} adminIds={['bob']}/>)
  expect(screen.queryByText('Spam or scam')).not.toBeInTheDocument()
  expect(screen.queryByRole('button',{name:'View current message'})).not.toBeInTheDocument()
 })
})
