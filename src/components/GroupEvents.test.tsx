import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,describe,expect,it,vi} from 'vitest'
import GroupEvents from './GroupEvents'
import {query} from 'firebase/firestore'
const f=vi.hoisted(()=>({prepare:vi.fn(),download:vi.fn(),create:vi.fn(async()=>undefined),update:vi.fn(async()=>undefined),next:null as null|((snapshot:unknown)=>void),events:[] as Array<{id:string;data:()=>unknown}>}))
vi.mock('../lib/firebase',()=>({firestoreDb:{},firebaseApp:{}}))
vi.mock('firebase/auth',()=>({getAuth:()=>({currentUser:{uid:'bob',emailVerified:true}})}))
vi.mock('../lib/groupEventCalendar',async original=>({...await original<typeof import('../lib/groupEventCalendar')>(),prepareVerifiedEventCalendar:f.prepare,downloadEventCalendar:f.download}))
vi.mock('firebase/firestore',()=>({
 addDoc:f.create,updateDoc:f.update,collection:vi.fn((...path:unknown[])=>path),doc:vi.fn((...path:unknown[])=>path),query:vi.fn((...args:unknown[])=>args),orderBy:vi.fn((...args:unknown[])=>['orderBy',...args]),where:vi.fn((...args:unknown[])=>['where',...args]),limit:vi.fn((n:number)=>['limit',n]),startAfter:vi.fn((doc:unknown)=>['startAfter',doc]),serverTimestamp:()=> 'SERVER_TIME',deleteField:()=> 'DELETE',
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
  expect(screen.queryByRole('button',{name:'Going 0'})).not.toBeInTheDocument()
  f.events=event({},true)
  fireEvent.click(screen.getByRole('button',{name:'Cancelled'}))
  expect(screen.getByRole('button',{name:'Going 0'})).toBeDisabled()
  f.events=event({},false,Date.now()-1000)
  fireEvent.click(screen.getByRole('button',{name:'Past'}))
  expect(screen.getByRole('button',{name:'Going 0'})).toBeDisabled()
 })
 it('requests nearest active events, uses bounded pagination and separate history queries',()=>{
  f.events=Array.from({length:20},(_,i)=>({id:String(i),data:()=>({title:'Event '+i,description:'',location:'',startAt:Date.now()+3600000+i*1000,createdBy:'alice',cancelled:false,rsvps:{}})}))
  render(<GroupEvents {...props}/>)
  expect(query).toHaveBeenLastCalledWith(expect.anything(),['where','cancelled','==',false],['where','startAt','>',expect.any(Number)],['orderBy','startAt','asc'],['limit',20])
  expect(screen.getAllByText(/local time/).length).toBeGreaterThan(0)
  const end=f.events[19]
  f.events=[]
  fireEvent.click(screen.getByRole('button',{name:'Next page'}))
  expect(query).toHaveBeenLastCalledWith(expect.anything(),['where','cancelled','==',false],['where','startAt','>',expect.any(Number)],['orderBy','startAt','asc'],['startAfter',end],['limit',20])
  fireEvent.click(screen.getByRole('button',{name:'Past'}))
  expect(query).toHaveBeenLastCalledWith(expect.anything(),['where','startAt','<=',expect.any(Number)],['orderBy','startAt','desc'],['limit',20])
  fireEvent.click(screen.getByRole('button',{name:'Cancelled'}))
  expect(query).toHaveBeenLastCalledWith(expect.anything(),['orderBy','cancelledAt','desc'],['limit',20])
 })
 it('offers personal reminder selection and explicit removal without modifying the group event',async()=>{
  const startAt=Date.now()+3600000,add=vi.fn(async()=>undefined),remove=vi.fn(async()=>undefined)
  f.events=event({},false,startAt)
  const reminders={ready:true,rows:[],add,remove}
  const {rerender}=render(<GroupEvents {...props} reminders={reminders}/>)
  fireEvent.click(screen.getByRole('button',{name:'Remind me 15 min before'}))
  await waitFor(()=>expect(add).toHaveBeenCalledWith('g','e',startAt))
  const row={groupId:'g',eventId:'e',startAt,remindAt:startAt-900000}
  rerender(<GroupEvents {...props} reminders={{...reminders,rows:[row]}}/>)
  fireEvent.click(screen.getByRole('button',{name:'Remove reminder'}))
  await waitFor(()=>expect(remove).toHaveBeenCalledWith(row))
  expect(f.update).not.toHaveBeenCalled()
 })
 it('downloads a calendar reminder only after explicit selection and verification, without changing the event',async()=>{
  const startAt=Date.now()+3600000
  f.events=event({},false,startAt)
  f.prepare.mockResolvedValueOnce('BEGIN:VCALENDAR')
  render(<GroupEvents {...props} confirmed/>)
  fireEvent.click(screen.getByRole('button',{name:'Calendar reminder'}))
  expect(screen.getByText(/calendar may sync the title/i)).toBeInTheDocument()
  expect(f.prepare).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText('Calendar reminder time'),{target:{value:'30'}})
  fireEvent.click(screen.getByRole('button',{name:'Download calendar file'}))
  await waitFor(()=>expect(f.download).toHaveBeenCalledWith('BEGIN:VCALENDAR'))
  expect(f.prepare).toHaveBeenCalledWith(expect.anything(),'bob','g',expect.objectContaining({id:'e',title:'Picnic',startAt}),30,expect.any(Function))
  expect(f.update).not.toHaveBeenCalled()
  expect(screen.getByText(/Calendar file prepared/)).toBeInTheDocument()
 })
 it('cancels late calendar output when closed, membership is lost, or the snapshot becomes unconfirmed',async()=>{
  f.events=event({},false,Date.now()+3600000)
  const view=render(<GroupEvents {...props} confirmed/>)
  let complete!:(value:string)=>void
  const pending=()=>f.prepare.mockImplementationOnce(()=>new Promise(resolve=>{complete=resolve}))
  const submit=()=>{fireEvent.click(screen.getByRole('button',{name:'Calendar reminder'}));pending();fireEvent.click(screen.getByRole('button',{name:'Download calendar file'}))}
  submit()
  fireEvent.click(screen.getByRole('button',{name:'Cancel'}))
  await act(async()=>complete('LATE'))
  expect(f.download).not.toHaveBeenCalled()
  submit()
  view.rerender(<GroupEvents {...props} confirmed={false}/>)
  await act(async()=>complete('LATE'))
  expect(f.download).not.toHaveBeenCalled()
  expect(screen.queryByRole('button',{name:'Calendar reminder'})).not.toBeInTheDocument()
  view.rerender(<GroupEvents {...props} confirmed/>)
  submit()
  act(()=>f.next?.({docs:f.events,metadata:{fromCache:true,hasPendingWrites:false}}))
  await act(async()=>complete('LATE'))
  expect(f.download).not.toHaveBeenCalled()
 })
 it('admin-only mode still allows members to RSVP but not create',()=>{
  f.events=event()
  render(<GroupEvents {...props} adminOnly/>)
  expect(screen.queryByRole('button',{name:'Create event'})).not.toBeInTheDocument()
  expect(screen.getByRole('button',{name:'Going 0'})).toBeEnabled()
 })
})
