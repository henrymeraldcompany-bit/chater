import {afterEach,describe,it,expect,vi} from 'vitest'
import {INTERFACE_LANGUAGE_KEY,normalizeInterfaceLanguage,translateInterface,translateSystemNotice,readInterfaceLanguage,writeInterfaceLanguage} from './interfaceLanguage'
afterEach(()=>{vi.restoreAllMocks();localStorage.clear()})
describe('device interface preference',()=>{
 it('defaults to English and accepts only the two supported languages',()=>{
  expect(readInterfaceLanguage()).toBe('en')
  for(const value of [null,'FR','fr-FR','ar','<script>',{},true])expect(normalizeInterfaceLanguage(value)).toBe('en')
  expect(normalizeInterfaceLanguage('fr')).toBe('fr')
  expect(translateInterface('en','Chats')).toBe('Chats')
  expect(translateInterface('fr','Chats')).toBe('Discussions')
 })
 it('stores only the selected device language and restores it',()=>{
  expect(writeInterfaceLanguage('fr')).toBe(true)
  expect(localStorage.getItem(INTERFACE_LANGUAGE_KEY)).toBe('fr')
  expect(readInterfaceLanguage()).toBe('fr')
  localStorage.setItem(INTERFACE_LANGUAGE_KEY,'unknown')
  expect(readInterfaceLanguage()).toBe('en')
 })
 it('fails safely when storage is blocked',()=>{
  vi.spyOn(Storage.prototype,'getItem').mockImplementation(()=>{throw Error('disabled')})
  vi.spyOn(Storage.prototype,'setItem').mockImplementation(()=>{throw Error('disabled')})
  expect(readInterfaceLanguage()).toBe('en')
  expect(writeInterfaceLanguage('fr')).toBe(false)
 })
})

it('translates only known exact system notices and preserves unknown browser strings',()=>{
 expect(translateSystemNotice('fr','Call declined.')).toBe('Appel refusé.')
 expect(translateSystemNotice('en','Call declined.')).toBe('Call declined.')
 expect(translateSystemNotice('fr','constructor')).toBe('constructor')
 expect(translateSystemNotice('fr','Unrecognized browser error')).toBe('Unrecognized browser error')
})
