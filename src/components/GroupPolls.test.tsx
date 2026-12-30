import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,describe,expect,it,vi} from 'vitest'
import GroupPolls from './GroupPolls'
const f=vi.hoisted(()=>({create:vi.fn(async()=>undefined),update:vi.fn(async()=>undefined),next:null as null|((snapshot:unknown)=>void),polls:[] as Array<{id:string;data:()=>unknown}>}))
vi.mock('../lib/firebase',()=>({firestoreDb:{}}))
vi.mock('firebase/firestore',()=>({
 addDoc:f.create,updateDoc:f.update,collection:vi.fn((...path:unknown[])=>path),doc:vi.fn((...path:unknown[])=>path),query:vi.fn(),orderBy:vi.fn(),limit:vi.fn(),serverTimestamp:()=> 'SERVER_TIME',deleteField:()=> 'DELETE',
 FieldPath:class {segments:string[];constructor(...segments:string[]){this.segments=segments}},
 onSnapshot:vi.fn((_query:unknown,_opts:unknown,next:(snapshot:unknown)=>void)=>{f.next=next;next({docs:f.polls,metadata:{fromCache:false,hasPendingWrites:false}});return vi.fn()})
}))
const props={groupId:'g',uid:'bob',memberIds:['alice','bob'],adminIds:['alice'],adminOnly:false,memberName:(id:string)=>id,onClose:vi.fn()}
const poll=(votes:Record<string,number>={},closed=false)=>[{id:'p',data:()=>({question:'Which day?',options:['Monday','Tuesday'],createdBy:'alice',createdAt:1,closed,votes})}]
describe('group polls',()=>{
 afterEach(()=>{cleanup();vi.clearAllMocks();f.polls=[];f.next=null})
 it('creates a real group-scoped poll with two distinct options',async()=>{
  render(<GroupPolls {...props}/>)
  fireEvent.click(screen.getByRole('button',{name:'Create poll'}))
  fireEvent.change(screen.getByLabelText('Poll question'),{target:{value:'Which day?'}})
  fireEvent.change(screen.getByLabelText('Poll option 1'),{target:{value:'Monday'}})
  fireEvent.change(screen.getByLabelText('Poll option 2'),{target:{value:'Monday'}})
  expect(screen.getByRole('button',{name:'Publish poll'})).toBeDisabled()
  fireEvent.change(screen.getByLabelText('Poll option 2'),{target:{value:'Tuesday'}})
  fireEvent.click(screen.getByRole('button',{name:'Publish poll'}))
  await waitFor(()=>expect(f.create).toHaveBeenCalledWith([expect.anything(),'groups','g','polls'],{question:'Which day?',options:['Monday','Tuesday'],createdBy:'bob',createdAt:'SERVER_TIME',closed:false,votes:{}}))
 })
 it('writes only own choice, reflects confirmed results, and permits removing a vote',async()=>{
  f.polls=poll({alice:0})
  render(<GroupPolls {...props}/>)
  expect(screen.getByText('By alice · 1 vote')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Tuesday 0'}))
  await waitFor(()=>expect(f.update).toHaveBeenCalledWith([expect.anything(),'groups','g','polls','p'],expect.objectContaining({segments:['votes','bob']}),1))
  act(()=>f.next?.({docs:poll({alice:0,bob:1}),metadata:{fromCache:false,hasPendingWrites:false}}))
  expect(screen.getByText('By alice · 2 votes')).toBeInTheDocument()
  expect(screen.getByRole('button',{name:'Tuesday 1'})).toHaveAttribute('aria-pressed','true')
  fireEvent.click(screen.getByRole('button',{name:'View voters'}))
  expect(screen.getByText('bob')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Remove vote'}))
  await waitFor(()=>expect(f.update).toHaveBeenCalledWith(expect.anything(),expect.objectContaining({segments:['votes','bob']}),'DELETE'))
  expect(screen.queryByRole('button',{name:'Close poll'})).not.toBeInTheDocument()
 })
 it('admin can explicitly close; closed and unconfirmed polls cannot be voted on',async()=>{
  f.polls=poll({alice:0})
  render(<GroupPolls {...props} uid="alice"/>)
  fireEvent.click(screen.getByRole('button',{name:'Close poll'}))
  expect(f.update).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'Confirm close'}))
  await waitFor(()=>expect(f.update).toHaveBeenCalledWith(expect.anything(),{closed:true,closedAt:'SERVER_TIME'}))
  act(()=>f.next?.({docs:poll({},true),metadata:{fromCache:false,hasPendingWrites:false}}))
  expect(screen.getByRole('button',{name:'Monday 0'})).toBeDisabled()
  act(()=>f.next?.({docs:poll({},false),metadata:{fromCache:true,hasPendingWrites:false}}))
  expect(screen.getByRole('button',{name:'Create poll'})).toBeDisabled()
 })
 it('removes a member creation form when the owner revokes poll creation, but preserves voting and admin creation',()=>{
  f.polls=poll()
  const view=render(<GroupPolls {...props}/>)
  fireEvent.click(screen.getByRole('button',{name:'Create poll'}))
  view.rerender(<GroupPolls {...props} memberCanCreate={false}/>)
  expect(screen.queryByRole('button',{name:'Publish poll'})).not.toBeInTheDocument()
  expect(screen.getByRole('button',{name:'Monday 0'})).toBeEnabled()
  expect(f.create).not.toHaveBeenCalled()
  view.rerender(<GroupPolls {...props} uid="alice" memberCanCreate={false}/>)
  expect(screen.getByRole('button',{name:'Publish poll'})).toBeInTheDocument()
 })
 it('admin-only posting disables poll creation but still permits voting',()=>{
  f.polls=poll()
  render(<GroupPolls {...props} adminOnly/>)
  expect(screen.queryByRole('button',{name:'Create poll'})).not.toBeInTheDocument()
  expect(screen.getByRole('button',{name:'Monday 0'})).toBeEnabled()
 })
})
