import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,describe,expect,it,vi} from 'vitest'
import GroupEvents from './GroupEvents'
const f=vi.hoisted(()=>({create:vi.fn(async()=>undefined),update:vi.fn(async()=>undefined),next:null as null|((snapshot:unknown)=>void),events:[] as Array<{id:string;data:()=>unknown}>}))
vi.mock('../lib/firebase',()=>({firestoreDb:{}}))
vi.mock('firebase/firestore',()=>({
 addDoc:f.create,updateDoc:f.update,collection:vi.fn((...path:unknown[])=>path),doc:vi.fn((...path:unknown[])=>path),query:vi.fn(),orderBy:vi.fn(),limit:vi.fn(),serverTimestamp:()=> 'SERVER_TIME',deleteField:()=> 'DELETE',
 FieldPath:class {segments:string[];constructor(...segments:string[]){this.segments=segments}},
 onSnapshot:vi.fn((_query:unknown,_opts:unknown,next:(snapshot:unknown)=>void)=>{f.next=next;next({docs:f.events,metadata:{fromCache:false,hasPendingWrites:false}});return vi.fn()})
}))
const props={groupId:'g',uid:'bob',memberIds:['alice','bob'],adminIds:['alice'],adminOnly:false,memberName:(id:string)=>id,onClose:vi.fn()}
const event=(rsvps:Record<string,string>={},cancelled=false,startAt=Date.now()+3600000)=>[{id:'e',data:()=>({title:'Picnic',description:'Bring water',location:'Hall',startAt,createdBy:'alice',cancelled,rsvps})}]
describe('group event board',()=>{
 afterEach(()=>{cleanup();vi.clearAllMocks();f.events=[];f.next=null})
 it('creates a future group event with actual local time and location',async()=>{
  render(<GroupEvents {...props}/>)
  fireEvent.click(screen.getByRole('button',{name:'Create event'}))
  fireEvent.change(screen.getByLabelText('Event title'),{target:{value:'Picnic'}})
  const tomorrow=new Date(Date.now()+86400000)
  const local=new Date(tomorrow.getTime()-tomorrow.getTimezoneOffset()*60000).toISOString().slice(0,16)
  fireEvent.change(screen.getByLabelText('Start date and time'),{target:{value:local}})
  fireEvent.change(screen.getByLabelText('Event location'),{target:{value:'Hall'}})
  fireEvent.click(screen.getByRole('button',{name:'Publish event'}))
  await waitFor(()=>expect(f.create).toHaveBeenCalledWith([expect.anything(),'groups','g','events'],expect.objectContaining({title:'Picnic',location:'Hall',startAt:new Date(local).getTime(),createdBy:'bob',rsvps:{}})))
 })
 it('writes only own RSVP, shows confirmed member attendance, and permits withdrawing',async()=>{
  f.events=event({alice:'going',former:'going'})
  render(<GroupEvents {...props}/>)
  expect(screen.getByRole('button',{name:'Going 1'})).toBeEnabled()
  fireEvent.click(screen.getByRole('button',{name:'Maybe 0'}))
  await waitFor(()=>expect(f.update).toHaveBeenCalledWith([expect.anything(),'groups','g','events','e'],expect.objectContaining({segments:['rsvps','bob']}),'maybe'))
  act(()=>f.next?.({docs:event({alice:'going',bob:'maybe'}),metadata:{fromCache:false,hasPendingWrites:false}}))
  expect(screen.getByRole('button',{name:'Maybe 1'})).toHaveAttribute('aria-pressed','true')
  fireEvent.click(screen.getByRole('button',{name:'View attendance'}))
  expect(screen.getByText('bob')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Remove response'}))
  await waitFor(()=>expect(f.update).toHaveBeenCalledWith(expect.anything(),expect.objectContaining({segments:['rsvps','bob']}),'DELETE'))
  expect(screen.queryByRole('button',{name:'Cancel event'})).not.toBeInTheDocument()
 })
 it('admin cancellation needs confirmation; cancelled and past events are closed',async()=>{
  f.events=event()
  render(<GroupEvents {...props} uid="alice"/>)
  fireEvent.click(screen.getByRole('button',{name:'Cancel event'}))
  expect(f.update).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'Confirm cancellation'}))
  await waitFor(()=>expect(f.update).toHaveBeenCalledWith(expect.anything(),{cancelled:true,cancelledAt:'SERVER_TIME'}))
  act(()=>f.next?.({docs:event({},true),metadata:{fromCache:false,hasPendingWrites:false}}))
  expect(screen.getByRole('button',{name:'Going 0'})).toBeDisabled()
  act(()=>f.next?.({docs:event({},false,Date.now()-1000),metadata:{fromCache:false,hasPendingWrites:false}}))
  expect(screen.getByRole('button',{name:'Going 0'})).toBeDisabled()
 })
 it('admin-only mode still allows members to RSVP but not create',()=>{
  f.events=event()
  render(<GroupEvents {...props} adminOnly/>)
  expect(screen.queryByRole('button',{name:'Create event'})).not.toBeInTheDocument()
  expect(screen.getByRole('button',{name:'Going 0'})).toBeEnabled()
 })
})
