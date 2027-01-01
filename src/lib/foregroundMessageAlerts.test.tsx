import {act,cleanup,renderHook} from '@testing-library/react'
import {afterEach,describe,expect,it,vi} from 'vitest'
import {clearForegroundMessageMode,readForegroundMessageMode,setForegroundMessageMode,useForegroundMessageMode} from './foregroundMessageAlerts'
const key=(uid:string)=>'chater:foreground-message-alerts-v1:'+uid
afterEach(()=>{cleanup();vi.restoreAllMocks();localStorage.clear()})
describe('device-local foreground message preference',()=>{
 it('defaults existing accounts to named, preserves each account, and removes only the closed account choice',()=>{
  expect(readForegroundMessageMode('alice')).toBe('named')
  expect(setForegroundMessageMode('alice','private')).toBe(true)
  expect(setForegroundMessageMode('bob','off')).toBe(true)
  expect(readForegroundMessageMode('alice')).toBe('private')
  expect(readForegroundMessageMode('bob')).toBe('off')
  clearForegroundMessageMode('alice')
  expect(readForegroundMessageMode('alice')).toBe('named')
  expect(readForegroundMessageMode('bob')).toBe('off')
 })
 it('updates same-tab subscribers, tracks storage changes and does not borrow another account choice',()=>{
  const one=renderHook(({uid})=>useForegroundMessageMode(uid),{initialProps:{uid:'alice'}})
  const two=renderHook(()=>useForegroundMessageMode('alice'))
  expect(one.result.current).toBe('named')
  act(()=>{setForegroundMessageMode('alice','private')})
  expect(one.result.current).toBe('private');expect(two.result.current).toBe('private')
  act(()=>{localStorage.setItem(key('alice'),'off');window.dispatchEvent(new StorageEvent('storage',{key:key('alice'),newValue:'off'}))})
  expect(one.result.current).toBe('off');expect(two.result.current).toBe('off')
  one.rerender({uid:'bob'})
  expect(one.result.current).toBe('named');expect(two.result.current).toBe('off')
 })
 it('fails private when data is malformed or storage is not readable, and reports failed saves',()=>{
  localStorage.setItem(key('alice'),'not-a-mode')
  expect(readForegroundMessageMode('alice')).toBe('unavailable')
  expect(readForegroundMessageMode('')).toBe('unavailable')
  expect(setForegroundMessageMode('wrong/path','private')).toBe(false)
  vi.spyOn(Storage.prototype,'getItem').mockImplementation(()=>{throw Error('denied')})
  expect(readForegroundMessageMode('bob')).toBe('unavailable')
  expect(setForegroundMessageMode('bob','private')).toBe(false)
 })
 it('does not replace a persisted preference when an attempted write fails',()=>{
  setForegroundMessageMode('alice','private')
  vi.spyOn(Storage.prototype,'setItem').mockImplementation(()=>{throw Error('denied')})
  expect(setForegroundMessageMode('alice','named')).toBe(false)
  expect(readForegroundMessageMode('alice')).toBe('private')
 })
})
