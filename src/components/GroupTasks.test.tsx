import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,describe,expect,it,vi} from 'vitest'
import GroupTasks from './GroupTasks'
import {query} from 'firebase/firestore'
import {localTaskDate,parseTaskDeadline,prepareGroupTask,readGroupTask} from '../lib/groupTasks'
const f=vi.hoisted(()=>({create:vi.fn(async()=>undefined),update:vi.fn(async()=>undefined),next:null as null|((s:unknown)=>void),rows:[] as {id:string;data:()=>unknown}[],auth:{currentUser:{uid:'bob',emailVerified:true}},calendar:vi.fn(),download:vi.fn(),transaction:vi.fn()}))
vi.mock('../lib/firebase',()=>({firestoreDb:{},firebaseApp:{}}))
vi.mock('firebase/auth',()=>({getAuth:()=>f.auth}))
vi.mock('../lib/groupEventCalendar',async importOriginal=>({...await importOriginal<typeof import('../lib/groupEventCalendar')>(),prepareVerifiedTaskCalendar:f.calendar,downloadEventCalendar:f.download}))
vi.mock('firebase/firestore',()=>({
 runTransaction:(_db:unknown,fn:(tx:unknown)=>Promise<void>)=>f.transaction(fn),
 addDoc:f.create,updateDoc:f.update,collection:(...p:unknown[])=>p,doc:(...p:unknown[])=>p,query:vi.fn((...p:unknown[])=>p),orderBy:(...p:unknown[])=>['orderBy',...p],limit:(n:number)=>['limit',n],startAfter:(d:unknown)=>['startAfter',d],serverTimestamp:()=> 'SERVER_TIME',
 onSnapshot:vi.fn((_q:unknown,_o:unknown,next:(s:unknown)=>void)=>{f.next=next;next({docs:f.rows,metadata:{fromCache:false,hasPendingWrites:false}});return vi.fn()})
}))
const props={groupId:'g',uid:'bob',memberIds:['alice','bob','carol'],adminIds:['alice'],adminOnly:false,confirmed:true,choices:[{id:'alice',label:'Alice'},{id:'carol',label:'Carol'}],memberName:(id:string)=>id,onClose:vi.fn()}
const row=(assigneeId='bob',status='open',id='task',dueAt?:number|null)=>({id,data:()=>({title:'Collect notes',description:'Before lecture',createdBy:'alice',assigneeId,status,...(dueAt===undefined?{}:{dueAt})})})
const emit=(rows:typeof f.rows,cache=false,pending=false)=>act(()=>f.next?.({docs:rows,metadata:{fromCache:cache,hasPendingWrites:pending}}))
describe('group task list',()=>{
 afterEach(()=>{cleanup();vi.clearAllMocks();f.rows=[];f.next=null;f.auth.currentUser.uid='bob'})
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
 it('supports optional future deadlines and rejects invalid or stale dates',async()=>{
  const now=Date.now(),date=localTaskDate(now+86400000),dueAt=parseTaskDeadline(date,now)
  expect(parseTaskDeadline('',now)).toBeNull()
  expect(parseTaskDeadline('2026-02-30T12:00',0)).toBeUndefined()
  expect(parseTaskDeadline(localTaskDate(now-60000),now)).toBeUndefined()
  expect(prepareGroupTask('Notes','','bob',props.memberIds,date,now)).toMatchObject({dueAt})
  render(<GroupTasks {...props}/>)
  fireEvent.click(screen.getByRole('button',{name:'Create task'}))
  fireEvent.change(screen.getByLabelText('Task title'),{target:{value:'Notes'}})
  fireEvent.change(screen.getByLabelText('Deadline (optional)'),{target:{value:date}})
  fireEvent.click(screen.getByRole('button',{name:'Publish task'}))
  await waitFor(()=>expect(f.create).toHaveBeenCalledWith(expect.anything(),expect.objectContaining({dueAt})))
 })
 it('allows only creator/admin to update or remove a deadline and rejects concurrent changes',async()=>{
  const date=localTaskDate(Date.now()+86400000),dueAt=parseTaskDeadline(date)!
  f.rows=[row('bob','open','task',dueAt)]
  f.auth.currentUser.uid='alice'
  const {rerender}=render(<GroupTasks {...props} uid="alice"/>)
  f.transaction.mockImplementation(async(fn)=>fn({get:async()=>({exists:()=>true,data:()=>row('bob','open','task',dueAt).data()}),update:f.update}))
  fireEvent.click(screen.getByRole('button',{name:'Change deadline'}))
  fireEvent.change(screen.getByLabelText('New deadline'),{target:{value:''}})
  fireEvent.click(screen.getByRole('button',{name:'Save deadline'}))
  await waitFor(()=>expect(f.update).toHaveBeenCalledWith(expect.anything(),{dueAt:null}))
  emit([row('bob','open','task',dueAt)])
  f.update.mockClear()
  fireEvent.click(screen.getByRole('button',{name:'Change deadline'}))
  emit([row('bob','open','task',dueAt+60000)])
  expect(screen.queryByRole('button',{name:'Save deadline'})).not.toBeInTheDocument()
  expect(f.update).not.toHaveBeenCalled()
  rerender(<GroupTasks {...props}/>)
  expect(screen.queryByRole('button',{name:'Change deadline'})).not.toBeInTheDocument()
 })
 it('confirms manual setup only for the assigned open task and invalidates it on reassignment',async()=>{
  const dueAt=Date.now()+3600000
  f.rows=[row('bob','open','task',dueAt)]
  f.calendar.mockResolvedValueOnce('verified')
  render(<GroupTasks {...props}/>)
  fireEvent.click(screen.getByRole('button',{name:'Calendar reminder'}))
  fireEvent.click(screen.getByRole('button',{name:'Show manual setup'}))
  const panel=await screen.findByRole('region',{name:'Manual calendar setup'})
  expect(panel).toHaveTextContent('Chater group task')
  expect(panel).not.toHaveTextContent(/Collect notes|Before lecture|alice|bob/i)
  expect(panel.querySelector('time')).toHaveAttribute('dateTime',new Date(dueAt).toISOString())
  expect(f.download).not.toHaveBeenCalled();expect(f.update).not.toHaveBeenCalled()
  emit([row('carol','open','task',dueAt)])
  expect(screen.queryByRole('region',{name:'Manual calendar setup'})).not.toBeInTheDocument()
  expect(screen.queryByRole('button',{name:'Calendar reminder'})).not.toBeInTheDocument()
 })
 it('exports only an explicitly selected upcoming assigned task and cancels on reassignment',async()=>{
  const dueAt=Date.now()+3600000
  f.rows=[row('bob','open','task',dueAt)]
  render(<GroupTasks {...props}/>)
  fireEvent.click(screen.getByRole('button',{name:'Calendar reminder'}))
  expect(screen.getByText(/do not update the downloaded file/)).toBeInTheDocument()
  f.calendar.mockResolvedValueOnce('calendar')
  fireEvent.click(screen.getByRole('button',{name:'Download calendar file'}))
  await waitFor(()=>expect(f.download).toHaveBeenCalledWith('calendar','task'))
  expect(f.update).not.toHaveBeenCalled()
  f.download.mockClear()
  let finish:(s:string)=>void=()=>{}
  f.calendar.mockImplementationOnce(()=>new Promise<string>(resolve=>{finish=resolve}))
  fireEvent.click(screen.getByRole('button',{name:'Calendar reminder'}))
  fireEvent.click(screen.getByRole('button',{name:'Download calendar file'}))
  emit([row('carol','open','task',dueAt)])
  await act(async()=>finish('late'))
  expect(f.download).not.toHaveBeenCalled()
  expect(screen.queryByRole('button',{name:'Calendar reminder'})).not.toBeInTheDocument()
 })

})
