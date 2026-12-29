import {act,cleanup,renderHook,waitFor} from '@testing-library/react'
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest'
import {useState} from 'react'
import {onSnapshot,runTransaction} from 'firebase/firestore'
import {hiddenMessageIds,hiddenStateKey,locallyHiddenMessage,syncHiddenMessage,useHiddenMessageRows,useHiddenMessageSync} from './hiddenMessageSync'
vi.mock('firebase/firestore',()=>({doc:(_db:unknown,...p:string[])=>p.join('/'),collection:(_db:unknown,...p:string[])=>p.join('/'),onSnapshot:vi.fn(),runTransaction:vi.fn(),serverTimestamp:()=> 'server'}))
const db={} as never
const meta={fromCache:false,hasPendingWrites:false}
describe('Private hidden-message sync',()=>{
 beforeEach(()=>{localStorage.clear();vi.resetAllMocks();vi.mocked(onSnapshot).mockReturnValue(vi.fn())})
 afterEach(cleanup)
 it('appends exact owner-private IDs transactionally and deduplicates retry',async()=>{
  let data:Record<string,unknown>|undefined
  const set=vi.fn((_ref:unknown,value:Record<string,unknown>)=>{data=value})
  vi.mocked(runTransaction).mockImplementation(async(_db,cb)=>cb({get:async()=>({exists:()=>!!data,data:()=>data}),set} as never))
  await syncHiddenMessage(db,'alice','direct','alice__bob','x')
  await syncHiddenMessage(db,'alice','direct','alice__bob','y')
  await syncHiddenMessage(db,'alice','direct','alice__bob','x')
  expect(set).toHaveBeenCalledTimes(2)
  expect(set).toHaveBeenLastCalledWith('users/alice/hiddenMessageStates/direct_alice__bob',{scope:'direct',threadId:'alice__bob',ids:['x','y'],lastHiddenId:'y',updatedAt:'server'})
  expect(hiddenMessageIds(['x','x'])).toEqual([])
  expect(hiddenMessageIds(Array.from({length:1001},(_,i)=>String(i)))).toEqual([])
 })
 it('merges only confirmed remote IDs and keeps a failed hide locally for explicit retry',async()=>{
  let emit:(row:unknown)=>void=()=>undefined
  vi.mocked(onSnapshot).mockImplementation(((_ref:unknown,_options:unknown,next:(s:unknown)=>void)=>{emit=next;return vi.fn()}) as never)
  vi.mocked(runTransaction).mockRejectedValueOnce(Error('offline')).mockResolvedValueOnce(undefined)
  const {result}=renderHook(()=>{const [ids,setIds]=useState(['legacy']);return {ids,sync:useHiddenMessageSync(db,'alice','group','g',true,setIds)}})
  const snapshot=(ids:string[],pending=false)=>({exists:()=>true,metadata:{...meta,hasPendingWrites:pending},data:()=>({scope:'group',threadId:'g',ids})})
  act(()=>emit(snapshot(['remote'],true)));expect(result.current.ids).toEqual(['legacy'])
  act(()=>emit(snapshot(['remote'])));expect(result.current.ids).toEqual(['legacy','remote'])
  act(()=>result.current.sync.hide('new',true))
  expect(result.current.ids).toEqual(['legacy','remote','new'])
  await waitFor(()=>expect(result.current.sync.notice).toContain('Retry to sync'))
  expect(result.current.sync.pending).toEqual(['new'])
  await act(async()=>result.current.sync.retry())
  expect(result.current.sync.pending).toEqual([])
  expect(result.current.sync.notice).toContain('synced')
 })
 it('scopes saved local markers to the account, and excludes mismatched snapshot rows',()=>{
  localStorage.setItem('chater:message-actions:alice:alice__bob',JSON.stringify({hidden:['x']}))
  expect(locallyHiddenMessage('alice','direct','alice__bob','x')).toBe(true)
  expect(locallyHiddenMessage('bob','direct','alice__bob','x')).toBe(false)
  let emit:(s:unknown)=>void=()=>undefined
  vi.mocked(onSnapshot).mockImplementation(((_ref:unknown,_opts:unknown,next:(s:unknown)=>void)=>{emit=next;return vi.fn()}) as never)
  const {result,rerender}=renderHook(({uid})=>useHiddenMessageRows(db,uid),{initialProps:{uid:'alice'}})
  act(()=>emit({metadata:meta,docs:[{id:hiddenStateKey('group','g'),data:()=>({scope:'group',threadId:'g',ids:['x']})},{id:'forged',data:()=>({scope:'group',threadId:'other',ids:['secret']})}]}))
  expect(result.current).toEqual({group_g:['x']})
  rerender({uid:'bob'})
  expect(result.current).toEqual({})
 })
})
