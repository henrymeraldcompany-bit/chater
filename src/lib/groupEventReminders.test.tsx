import {act,cleanup,renderHook,waitFor} from '@testing-library/react'
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest'
import {useGroupEventReminders,verifyReminder} from './groupEventReminders'
import {type GroupReminder} from './groupReminderStore'
const f=vi.hoisted(()=>({user:{uid:'alice',emailVerified:true},get:vi.fn(),read:vi.fn(),add:vi.fn(),remove:vi.fn(),claim:vi.fn(),refresh:null as null|(()=>void)}))
vi.mock('./firebase',()=>({firebaseApp:{},firestoreDb:{}}))
vi.mock('firebase/auth',()=>({getAuth:()=>({currentUser:f.user})}))
vi.mock('firebase/firestore',()=>({doc:(_db:unknown,...p:string[])=>p,getDocFromServer:f.get}))
vi.mock('./groupReminderStore',async original=>({...await original<typeof import('./groupReminderStore')>(),readReminders:f.read,addReminder:f.add,removeReminder:f.remove,claimReminder:f.claim,subscribeReminderChanges:(callback:()=>void)=>{f.refresh=callback;return()=>{f.refresh=null}}}))
const snap=(data:unknown,cache=false,pending=false)=>({exists:()=>!!data,data:()=>data,metadata:{fromCache:cache,hasPendingWrites:pending}})
const due=():GroupReminder=>({groupId:'g',eventId:'e',startAt:Date.now()+300000,remindAt:Date.now()-600000})
const valid=(row:GroupReminder)=>f.get.mockImplementation(async(path:string[])=>path.length===2?snap({memberIds:['alice']}):snap({cancelled:false,startAt:row.startAt}))
describe('group reminder authorization',()=>{
 beforeEach(()=>{vi.clearAllMocks();f.user={uid:'alice',emailVerified:true};Object.defineProperty(document,'visibilityState',{configurable:true,value:'visible'});f.claim.mockResolvedValue(true);f.read.mockResolvedValue([]);f.remove.mockResolvedValue(undefined);f.add.mockResolvedValue(true)})
 afterEach(()=>{cleanup();Reflect.deleteProperty(document,'visibilityState');vi.useRealTimers()})
 it('requires exact server current membership and exact non-cancelled event',async()=>{
  const row=due();valid(row)
  expect(await verifyReminder('alice',row)).toBe('valid')
  expect(f.get.mock.calls.map(c=>c[0])).toEqual([['groups','g'],['groups','g','events','e']])
  f.get.mockImplementation(async(p:string[])=>p.length===2?snap({memberIds:['bob']}):snap({cancelled:false,startAt:row.startAt}))
  expect(await verifyReminder('alice',row)).toBe('invalid')
  f.get.mockImplementation(async(p:string[])=>p.length===2?snap({memberIds:['alice']}):snap({cancelled:true,startAt:row.startAt}))
  expect(await verifyReminder('alice',row)).toBe('invalid')
  f.get.mockImplementation(async()=>snap({},true))
  expect(await verifyReminder('alice',row)).toBe('uncertain')
  f.get.mockRejectedValue(Error('Denied'));expect(await verifyReminder('alice',row)).toBe('uncertain')
 })
 it('no server reads before due; explicit add confirms only two exact records',async()=>{
  const start=Date.now()+3600000
  f.read.mockResolvedValue([])
  const {result}=renderHook(()=>useGroupEventReminders('alice',true))
  await waitFor(()=>expect(result.current.ready).toBe(true));expect(f.get).not.toHaveBeenCalled()
  valid({groupId:'g',eventId:'e',startAt:start,remindAt:start-900000})
  await act(async()=>result.current.add('g','e',start))
  expect(f.get).toHaveBeenCalledTimes(2);expect(f.add).toHaveBeenCalledWith('alice',expect.objectContaining({groupId:'g',eventId:'e',startAt:start}),expect.any(Function))
 })
 it('foreground due reminder needs fresh read and atomic claim, then gives generic alert data',async()=>{
  const row=due();valid(row);f.read.mockResolvedValue([row])
  const {result}=renderHook(()=>useGroupEventReminders('alice',true))
  await waitFor(()=>expect(result.current.alert).toEqual(row))
  expect(f.claim).toHaveBeenCalledWith('alice',row,expect.any(Function));expect(f.get).toHaveBeenCalledTimes(2)
  act(()=>result.current.dismiss());expect(result.current.alert).toBeNull()
 })
 it('does not replace a currently displayed reminder when another due item remains',async()=>{
  const first=due(),second={...first,eventId:'second'}
  valid(first);f.read.mockResolvedValue([first,second])
  const {result}=renderHook(()=>useGroupEventReminders('alice',true))
  await waitFor(()=>expect(result.current.alert).toEqual(first))
  f.read.mockResolvedValue([second])
  act(()=>f.refresh?.())
  await waitFor(()=>expect(result.current.rows).toEqual([second]))
  expect(result.current.alert).toEqual(first)
  expect(f.claim).toHaveBeenCalledTimes(1)
 })
 it('no alert for cancelled event, denied or concurrent removal/other tab claim',async()=>{
  const row=due();f.read.mockResolvedValue([row]);f.get.mockImplementation(async(p:string[])=>p.length===2?snap({memberIds:['alice']}):snap({cancelled:true,startAt:row.startAt}))
  const first=renderHook(()=>useGroupEventReminders('alice',true))
  await waitFor(()=>expect(f.remove).toHaveBeenCalledWith('alice',row));expect(first.result.current.alert).toBeNull();expect(f.claim).not.toHaveBeenCalled();first.unmount()
  valid(row);f.claim.mockResolvedValue(false)
  const second=renderHook(()=>useGroupEventReminders('alice',true))
  await waitFor(()=>expect(f.claim).toHaveBeenCalled());expect(second.result.current.alert).toBeNull()
 })
 it('suppressed while hidden or account switched before verification resolves',async()=>{
  const row=due();let resolve:(s:unknown)=>void=()=>{}
  f.read.mockResolvedValue([row]);f.get.mockImplementation((p:string[])=>p.length===2?Promise.resolve(snap({memberIds:['alice']})):new Promise(r=>{resolve=r}))
  const {result,rerender}=renderHook(({uid,show})=>useGroupEventReminders(uid,show),{initialProps:{uid:'alice',show:false}})
  await waitFor(()=>expect(result.current.ready).toBe(true));expect(f.get).not.toHaveBeenCalled()
  rerender({uid:'alice',show:true});await waitFor(()=>expect(f.get).toHaveBeenCalledTimes(2))
  f.user={uid:'bob',emailVerified:true};f.read.mockResolvedValue([]);rerender({uid:'bob',show:true})
  await act(async()=>resolve(snap({cancelled:false,startAt:row.startAt})))
  expect(result.current.alert).toBeNull();expect(f.claim).not.toHaveBeenCalled()
 })
})
