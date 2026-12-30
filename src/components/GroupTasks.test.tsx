import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,describe,expect,it,vi} from 'vitest'
import GroupTasks from './GroupTasks'
import {query} from 'firebase/firestore'
import {prepareGroupTask,readGroupTask} from '../lib/groupTasks'
const f=vi.hoisted(()=>({create:vi.fn(async()=>undefined),update:vi.fn(async()=>undefined),next:null as null|((s:unknown)=>void),rows:[] as {id:string;data:()=>unknown}[]}))
vi.mock('../lib/firebase',()=>({firestoreDb:{}}))
vi.mock('firebase/firestore',()=>({
 addDoc:f.create,updateDoc:f.update,collection:(...p:unknown[])=>p,doc:(...p:unknown[])=>p,query:vi.fn((...p:unknown[])=>p),orderBy:(...p:unknown[])=>['orderBy',...p],limit:(n:number)=>['limit',n],startAfter:(d:unknown)=>['startAfter',d],serverTimestamp:()=> 'SERVER_TIME',
 onSnapshot:vi.fn((_q:unknown,_o:unknown,next:(s:unknown)=>void)=>{f.next=next;next({docs:f.rows,metadata:{fromCache:false,hasPendingWrites:false}});return vi.fn()})
}))
const props={groupId:'g',uid:'bob',memberIds:['alice','bob','carol'],adminIds:['alice'],adminOnly:false,confirmed:true,choices:[{id:'alice',label:'Alice'},{id:'carol',label:'Carol'}],memberName:(id:string)=>id,onClose:vi.fn()}
const row=(assigneeId='bob',status='open',id='task')=>({id,data:()=>({title:'Collect notes',description:'Before lecture',createdBy:'alice',assigneeId,status})})
const emit=(rows:typeof f.rows,cache=false,pending=false)=>act(()=>f.next?.({docs:rows,metadata:{fromCache:cache,hasPendingWrites:pending}}))
describe('group task list',()=>{
 afterEach(()=>{cleanup();vi.clearAllMocks();f.rows=[];f.next=null})
 it('validates content and current assignee',()=>{
  expect(prepareGroupTask('  Notes  ',' x ','bob',props.memberIds)).toEqual({title:'Notes',description:'x',assigneeId:'bob'})
  expect(prepareGroupTask(' ','','bob',props.memberIds)).toBeNull()
  expect(prepareGroupTask('Notes','','former',props.memberIds)).toBeNull()
  expect(readGroupTask('x',{...row().data(),status:'unknown'})).toBeNull()
 })
 it('creates an assigned task with explicit member selection',async()=>{
  render(<GroupTasks {...props}/>)
  fireEvent.click(screen.getByRole('button',{name:'Create task'}))
  fireEvent.change(screen.getByLabelText('Task title'),{target:{value:'Notes'}})
  fireEvent.change(screen.getByLabelText('Assign to'),{target:{value:'carol'}})
  fireEvent.click(screen.getByRole('button',{name:'Publish task'}))
  await waitFor(()=>expect(f.create).toHaveBeenCalledWith([expect.anything(),'groups','g','tasks'],{title:'Notes',description:'',assigneeId:'carol',createdBy:'bob',createdAt:'SERVER_TIME',status:'open'}))
 })
 it('only assigned member completes after confirmation, even in admin-only group',async()=>{
  f.rows=[row()]
  render(<GroupTasks {...props} adminOnly/>)
  expect(screen.queryByRole('button',{name:'Create task'})).not.toBeInTheDocument()
  expect(screen.queryByRole('button',{name:'Cancel task'})).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Mark complete'}))
  expect(f.update).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'Confirm completion'}))
  await waitFor(()=>expect(f.update).toHaveBeenCalledWith([expect.anything(),'groups','g','tasks','task'],{status:'completed',closedBy:'bob',closedAt:'SERVER_TIME'}))
  emit([row('bob','completed')])
  expect(screen.queryByRole('button',{name:'Mark complete'})).not.toBeInTheDocument()
 })
 it('independent task creation permission still allows the assignee to complete existing tasks',()=>{
  f.rows=[row()]
  render(<GroupTasks {...props} memberCanCreate={false}/>)
  expect(screen.queryByRole('button',{name:'Create task'})).not.toBeInTheDocument()
  expect(screen.getByRole('button',{name:'Mark complete'})).toBeEnabled()
 })
 it('manager reassigns and cancels, not completing on behalf of assignee',async()=>{
  f.rows=[row()]
  render(<GroupTasks {...props} uid="alice"/>)
  expect(screen.queryByRole('button',{name:'Mark complete'})).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Reassign'}))
  fireEvent.change(screen.getByLabelText('New assignee'),{target:{value:'carol'}})
  fireEvent.click(screen.getByRole('button',{name:'Confirm reassignment'}))
  await waitFor(()=>expect(f.update).toHaveBeenCalledWith(expect.anything(),{assigneeId:'carol'}))
  emit([row('carol')])
  fireEvent.click(screen.getByRole('button',{name:'Cancel task'}))
  fireEvent.click(screen.getByRole('button',{name:'Confirm cancellation'}))
  await waitFor(()=>expect(f.update).toHaveBeenCalledWith(expect.anything(),{status:'cancelled',closedBy:'alice',closedAt:'SERVER_TIME'}))
 })
 it('bounded cursor page, cache/pending and membership loss hide details',()=>{
  f.rows=Array.from({length:20},(_,i)=>row('bob','open',String(i)))
  const {rerender}=render(<GroupTasks {...props}/>)
  expect(query).toHaveBeenLastCalledWith(expect.anything(),['orderBy','createdAt','desc'],['limit',20])
  expect(screen.getAllByText('Collect notes')).toHaveLength(20)
  const end=f.rows[19];f.rows=[row()]
  fireEvent.click(screen.getByRole('button',{name:'Next page'}))
  expect(query).toHaveBeenLastCalledWith(expect.anything(),['orderBy','createdAt','desc'],['startAfter',end],['limit',20])
  emit(f.rows,true)
  expect(screen.queryByText('Collect notes')).not.toBeInTheDocument()
  emit(f.rows,false,true)
  expect(screen.queryByText('Collect notes')).not.toBeInTheDocument()
  emit(f.rows)
  expect(screen.getByText('Collect notes')).toBeInTheDocument()
  rerender(<GroupTasks {...props} confirmed={false}/>)
  expect(screen.queryByText('Collect notes')).not.toBeInTheDocument()
 })
})
