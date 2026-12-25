import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,describe,expect,it,vi} from 'vitest'
import GroupAnnouncements from './GroupAnnouncements'
const f=vi.hoisted(()=>({create:vi.fn(async()=>undefined),update:vi.fn(async()=>undefined),next:null as null|((s:unknown)=>void),deny:null as null|(()=>void),docs:[] as {id:string;data:()=>unknown}[],startAfter:vi.fn((doc:unknown)=>doc)}))
vi.mock('../lib/firebase',()=>({firestoreDb:{}}))
vi.mock('firebase/firestore',()=>({addDoc:f.create,updateDoc:f.update,collection:vi.fn((...p:unknown[])=>p),doc:vi.fn((...p:unknown[])=>p),query:vi.fn(),orderBy:vi.fn(),limit:vi.fn(),startAfter:f.startAfter,serverTimestamp:()=> 'SERVER_TIME',onSnapshot:vi.fn((_q:unknown,_o:unknown,next:(s:unknown)=>void,deny:()=>void)=>{f.next=next;f.deny=deny;next({docs:f.docs,metadata:{fromCache:false,hasPendingWrites:false}});return vi.fn()})}))
const props={groupId:'group',uid:'bob',memberIds:['alice','bob'],adminIds:['alice'],memberName:(id:string)=>id,onClose:vi.fn()}
const row=(id='one',archived=false)=>({id,data:()=>({title:'Important '+id,body:'Meeting tomorrow',createdBy:'alice',createdAt:1000,archived,archivedBy:archived?'alice':undefined})})
describe('group announcements',()=>{
 afterEach(()=>{cleanup();vi.clearAllMocks();f.docs=[];f.next=null;f.deny=null})
 it('confirmed members read; only admins can publish, with explicit validated title and body',async()=>{
  f.docs=[row()]
  const {rerender}=render(<GroupAnnouncements {...props}/>)
  expect(screen.getByText('Meeting tomorrow')).toBeInTheDocument()
  expect(screen.queryByRole('button',{name:'New announcement'})).not.toBeInTheDocument()
  expect(screen.queryByRole('button',{name:'Archive announcement'})).not.toBeInTheDocument()
  rerender(<GroupAnnouncements {...props} uid="alice"/>)
  fireEvent.click(screen.getByRole('button',{name:'New announcement'}))
  expect(screen.getByRole('button',{name:'Publish announcement'})).toBeDisabled()
  fireEvent.change(screen.getByLabelText('Announcement title'),{target:{value:'  Update  '}})
  fireEvent.change(screen.getByLabelText('Announcement message'),{target:{value:'  New room  '}})
  fireEvent.click(screen.getByRole('button',{name:'Publish announcement'}))
  await waitFor(()=>expect(f.create).toHaveBeenCalledWith([expect.anything(),'groups','group','announcements'],{title:'Update',body:'New room',createdBy:'alice',createdAt:'SERVER_TIME',archived:false}))
 })
 it('archives only after confirmation, preserves content and blocks unconfirmed writes',async()=>{
  f.docs=[row()]
  render(<GroupAnnouncements {...props} uid="alice"/>)
  fireEvent.click(screen.getByRole('button',{name:'Archive announcement'}))
  expect(f.update).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'Confirm archive'}))
  await waitFor(()=>expect(f.update).toHaveBeenCalledWith([expect.anything(),'groups','group','announcements','one'],{archived:true,archivedAt:'SERVER_TIME',archivedBy:'alice'}))
  act(()=>f.next?.({docs:[row('one',true)],metadata:{fromCache:false,hasPendingWrites:false}}))
  expect(screen.getByText('Archived')).toBeInTheDocument()
  expect(screen.getByText('Meeting tomorrow')).toBeInTheDocument()
  expect(screen.queryByRole('button',{name:'Archive announcement'})).not.toBeInTheDocument()
  act(()=>f.next?.({docs:[row()],metadata:{fromCache:true,hasPendingWrites:false}}))
  expect(screen.getByRole('button',{name:'New announcement'})).toBeDisabled()
  act(()=>f.deny?.())
  expect(screen.queryByText('Meeting tomorrow')).not.toBeInTheDocument()
 })
 it('uses bounded cursor pages, and hides everything on membership removal',()=>{
  f.docs=Array.from({length:20},(_,i)=>row(String(i)))
  const {rerender}=render(<GroupAnnouncements {...props}/>)
  const cursor=f.docs.at(-1)
  f.docs=[row('older')]
  fireEvent.click(screen.getByRole('button',{name:'Older announcements'}))
  expect(f.startAfter).toHaveBeenCalledWith(cursor)
  expect(screen.getByText('Important older')).toBeInTheDocument()
  expect(screen.queryByText('Important 0')).not.toBeInTheDocument()
  expect(screen.getByRole('button',{name:'Newer announcements'})).toBeInTheDocument()
  rerender(<GroupAnnouncements {...props} memberIds={['alice']}/>)
  expect(screen.queryByText('Important older')).not.toBeInTheDocument()
 })
})
