import {act,cleanup,fireEvent,render,renderHook,screen} from '@testing-library/react'
import {afterEach,describe,expect,it,vi} from 'vitest'
import {canManageGroupPin,changeSharedPin,sameSharedPin,useSharedPin,visiblePinnedMessage,type SharedPin} from './sharedPin'
import PinnedMessageBanner from '../components/PinnedMessageBanner'
import type {Firestore} from 'firebase/firestore'
const f=vi.hoisted(()=>({snapshot:null as ((v:unknown)=>void)|null,denied:null as (()=>void)|null,stop:vi.fn(),get:vi.fn(),set:vi.fn(),del:vi.fn()}))
vi.mock('./firebase',()=>({firestoreDb:{}}))
vi.mock('firebase/firestore',()=>({
 doc:vi.fn((_db:unknown,...path:string[])=>path.join('/')),
 serverTimestamp:()=> 'SERVER',
 onSnapshot:vi.fn((_ref:unknown,_opts:unknown,next:(value:unknown)=>void,error:()=>void)=>{f.snapshot=next;f.denied=error;return f.stop}),
 runTransaction:vi.fn(async(_db:unknown,callback:(tx:unknown)=>Promise<void>)=>callback({get:f.get,set:f.set,delete:f.del}))
}))
const db={} as Firestore
const pin:SharedPin={messageId:'first',pinnedBy:'alice',pinnedAt:1700000000000}
const snapshot=(value:SharedPin|null,cache=false,pending=false)=>({metadata:{fromCache:cache,hasPendingWrites:pending},exists:()=>!!value,data:()=>value})
describe('Shared chat pins',()=>{
 afterEach(()=>{cleanup();vi.clearAllMocks()})
 it('publishes only server-confirmed scoped pins and clears on denial or account/chat change',()=>{
  const {result,rerender}=renderHook(({id,enabled})=>useSharedPin('direct',id,enabled),{initialProps:{id:'a',enabled:true}})
  act(()=>f.snapshot!(snapshot(pin,true)))
  expect(result.current.ready).toBe(false)
  act(()=>f.snapshot!(snapshot(pin,false,true)))
  expect(result.current.pin).toBeNull()
  act(()=>f.snapshot!(snapshot(pin)))
  expect(result.current.pin).toEqual(pin)
  expect(result.current.ready).toBe(true)
  const late=f.snapshot!
  rerender({id:'b',enabled:true})
  expect(result.current.pin).toBeNull()
  act(()=>late(snapshot(pin)))
  expect(result.current.pin).toBeNull()
  act(()=>f.snapshot!(snapshot(null)))
  expect(result.current.ready).toBe(true)
  act(()=>f.denied!())
  expect(result.current.ready).toBe(false)
  rerender({id:'b',enabled:false})
  expect(result.current.pin).toBeNull()
 })
 it('changes only the expected shared pointer and refuses stale unpin or replacement',async()=>{
  f.get.mockImplementation((path:string)=>Promise.resolve(path==='groups/group-a'?snapshot({memberIds:['alice'],adminIds:['alice']} as unknown as SharedPin):snapshot(pin)))
  await changeSharedPin(db,'group','group-a','alice',pin,'next')
  expect(f.set).toHaveBeenCalledWith('groups/group-a/pins/current',{messageId:'next',pinnedBy:'alice',pinnedAt:'SERVER'})
  f.get.mockImplementation((path:string)=>Promise.resolve(path==='groups/group-a'?snapshot({memberIds:['alice'],adminIds:['alice']} as unknown as SharedPin):snapshot({...pin,messageId:'some-new-pin'})))
  await expect(changeSharedPin(db,'group','group-a','alice',pin,null)).rejects.toThrow('changed')
  expect(f.del).not.toHaveBeenCalled()
  f.get.mockResolvedValue(snapshot(pin))
  await changeSharedPin(db,'direct','direct-a','bob',pin,null)
  expect(f.del).toHaveBeenCalledWith('conversations/direct-a/pins/current')
  expect(sameSharedPin(pin,{...pin,pinnedAt:1700000001000})).toBe(false)
 })
 it('requires active membership and literal owner-enabled pin rights, including transaction recheck',async()=>{
  const members={memberIds:['alice','bob'],adminIds:['alice']}
  expect(canManageGroupPin(members,'alice')).toBe(true)
  expect(canManageGroupPin(members,'bob')).toBe(false)
  expect(canManageGroupPin({...members,memberPinMessages:'true'},'bob')).toBe(false)
  expect(canManageGroupPin({...members,memberPinMessages:true},'bob')).toBe(true)
  expect(canManageGroupPin({...members,memberPinMessages:true},'outsider')).toBe(false)
  f.get.mockImplementation((path:string)=>Promise.resolve(path==='groups/group-a'?snapshot({...members,memberPinMessages:true} as unknown as SharedPin):snapshot(pin)))
  await changeSharedPin(db,'group','group-a','bob',pin,null)
  expect(f.del).toHaveBeenCalledWith('groups/group-a/pins/current')
  f.del.mockClear()
  f.get.mockResolvedValue(snapshot(members as unknown as SharedPin))
  await expect(changeSharedPin(db,'group','group-a','bob',pin,null)).rejects.toThrow('permission')
  expect(f.del).not.toHaveBeenCalled()
 })
 it('does not display a deleted, pending, locally hidden or unavailable pin and jumps explicitly',()=>{
  const m={id:'first',text:'Important'}
  expect(visiblePinnedMessage(pin,[m],()=>true)).toEqual(m)
  expect(visiblePinnedMessage(pin,[{...m,deletedAt:42}],()=>true)).toBeNull()
  expect(visiblePinnedMessage(pin,[{...m,pending:true}],()=>true)).toBeNull()
  expect(visiblePinnedMessage(pin,[m],()=>false)).toBeNull()
  expect(visiblePinnedMessage(pin,[],()=>true)).toBeNull()
  const jump=vi.fn(),unpin=vi.fn()
  const {rerender}=render(<PinnedMessageBanner text="Important" by="Alice" onJump={jump}/>)
  expect(screen.queryByRole('button',{name:'Unpin shared message'})).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Go to pinned message'}))
  expect(jump).toHaveBeenCalledOnce()
  rerender(<PinnedMessageBanner text="Important" by="Alice" onJump={jump} onUnpin={unpin}/>)
  fireEvent.click(screen.getByRole('button',{name:'Unpin shared message'}))
  expect(unpin).toHaveBeenCalledOnce()
 })
})
