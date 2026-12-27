import {act,cleanup,renderHook} from '@testing-library/react'
import {afterEach,describe,expect,it,vi} from 'vitest'
import {usePeerAvailability} from './availability'
const f=vi.hoisted(()=>({snap:null as null|((s:unknown)=>void),error:null as null|((e:unknown)=>void),stop:vi.fn()}))
vi.mock('./firebase',()=>({firestoreDb:{}}))
vi.mock('firebase/firestore',()=>({collection:vi.fn((...parts:unknown[])=>parts),query:vi.fn((ref:unknown)=>ref),orderBy:vi.fn(),limit:vi.fn(),onSnapshot:vi.fn((_ref:unknown,_opts:unknown,next:(s:unknown)=>void,error:(e:unknown)=>void)=>{f.snap=next;f.error=error;return f.stop})}))
const snapshot=(now:number,fromCache=false,pending=false)=>({metadata:{fromCache,hasPendingWrites:pending},docs:[{metadata:{hasPendingWrites:false},data:()=>({online:true,lastSeenAt:now})}]})
afterEach(()=>{cleanup();vi.clearAllMocks()})
describe('contact availability authorization boundaries',()=>{
 it('withholds cache and pending signals and clears on denied access',()=>{
  const now=Date.now(),{result}=renderHook(()=>usePeerAvailability('bob',true,'alice'))
  act(()=>f.snap?.(snapshot(now)))
  expect(result.current?.online).toBe(true)
  act(()=>f.snap?.(snapshot(now,true)))
  expect(result.current).toBeNull()
  act(()=>f.snap?.(snapshot(now,false,true)))
  expect(result.current).toBeNull()
  act(()=>f.snap?.(snapshot(now)))
  expect(result.current?.online).toBe(true)
  act(()=>f.error?.(Error('denied')))
  expect(result.current).toBeNull()
 })
 it('does not leak an old peer or viewer status during account changes or block',()=>{
  const now=Date.now(),{result,rerender}=renderHook(p=>usePeerAvailability(p.peer,p.enabled,p.viewer),{initialProps:{peer:'bob',enabled:true,viewer:'alice'}})
  const old=f.snap
  act(()=>old?.(snapshot(now)))
  expect(result.current?.online).toBe(true)
  rerender({peer:'bob',enabled:true,viewer:'cara'})
  expect(result.current).toBeNull()
  act(()=>old?.(snapshot(now)))
  expect(result.current).toBeNull()
  act(()=>f.snap?.(snapshot(now)))
  expect(result.current?.online).toBe(true)
  rerender({peer:'bob',enabled:false,viewer:'cara'})
  expect(result.current).toBeNull()
  rerender({peer:'dan',enabled:true,viewer:'cara'})
  expect(result.current).toBeNull()
 })
})
