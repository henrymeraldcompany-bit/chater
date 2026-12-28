import {act,cleanup,renderHook,waitFor} from '@testing-library/react'
import {afterEach,describe,expect,it,vi} from 'vitest'
import {commitGroupReadState,groupReadSummary,groupIsUnread,useGroupReadStates} from './groupReadState'
import type {Firestore} from 'firebase/firestore'
const f=vi.hoisted(()=>({get:vi.fn(),set:vi.fn(),listeners:[] as Array<(data:unknown)=>void>}))
vi.mock('firebase/firestore',()=>({
 collection:vi.fn((...args)=>args),doc:vi.fn((...args)=>args),serverTimestamp:()=> 'TIME',
 onSnapshot:vi.fn((_ref,_options,cb)=>{f.listeners.push(cb);return vi.fn()}),
 runTransaction:vi.fn((_db,fn)=>fn({get:f.get,set:f.set}))
}))
const db={} as Firestore
const sample=(extra:Record<string,unknown>={})=>groupReadSummary('g',{lastMessageId:'m',lastMessageAt:1000,lastMessageOrigin:{id:'m',senderId:'bob'},...extra})
afterEach(()=>{cleanup();vi.clearAllMocks();f.listeners=[]})
describe('private group read state',()=>{
 it('only marks verified inbound latest activity, never an own, missing, stale-origin or retracted preview',()=>{
  expect(groupIsUnread('alice',sample())).toBe(true)
  expect(groupIsUnread('bob',sample())).toBe(false)
  expect(groupIsUnread('alice',sample({lastMessageId:'next'}))).toBe(false)
  expect(groupIsUnread('alice',sample({lastMessageText:'Message deleted'}))).toBe(false)
  expect(groupIsUnread('alice',sample(),{readAt:1000,forceUnread:false})).toBe(false)
  expect(groupIsUnread('bob',sample(),{readAt:1000,forceUnread:true})).toBe(true)
 })
 it('does not replace a newer read marker with an older presented row',async()=>{
  f.get.mockResolvedValueOnce({data:()=>({readAt:1500,forceUnread:true})})
  expect(await commitGroupReadState(db,'alice','g',{readAt:1000,forceUnread:false})).toBe(false)
  expect(f.set).not.toHaveBeenCalled()
  f.get.mockResolvedValueOnce({data:()=>({readAt:1500,forceUnread:true})})
  expect(await commitGroupReadState(db,'alice','g',{readAt:1500,forceUnread:false})).toBe(true)
  expect(f.set).toHaveBeenCalledWith([db,'users','alice','groupReadStates','g'],{readAt:1500,forceUnread:false,updatedAt:'TIME'})
 })
 it('takes only confirmed owner snapshots and drops data during account changes',async()=>{
  const hook=renderHook(({uid})=>useGroupReadStates(db,uid),{initialProps:{uid:'alice'}})
  const snap=(forceUnread:boolean,fromCache=false,hasPendingWrites=false)=>({metadata:{fromCache,hasPendingWrites},docs:[{id:'g',data:()=>({readAt:1000,forceUnread})}]})
  act(()=>f.listeners[0](snap(true,true)))
  expect(hook.result.current.ready).toBe(false)
  act(()=>f.listeners[0](snap(true)))
  expect(hook.result.current.rows.g.forceUnread).toBe(true)
  act(()=>f.listeners[0](snap(false,false,true)))
  expect(hook.result.current.ready).toBe(false)
  act(()=>f.listeners[0](snap(false)))
  expect(hook.result.current.rows.g.forceUnread).toBe(false)
  hook.rerender({uid:'bob'})
  act(()=>f.listeners[0](snap(true)))
  await waitFor(()=>expect(hook.result.current.rows.g).toBeUndefined())
  expect(hook.result.current.ready).toBe(false)
 })
})
