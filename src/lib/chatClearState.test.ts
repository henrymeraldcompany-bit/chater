import {afterEach,describe,expect,it,vi} from 'vitest'
import {getDocFromServer,runTransaction} from 'firebase/firestore'
import {clearChatForAccount,clearKey,readChatClearBefore,rememberChatClear} from './chatClearState'
vi.mock('firebase/firestore',()=>({doc:(_db:unknown,...parts:string[])=>parts.join('/'),serverTimestamp:()=> 'server-time',getDocFromServer:vi.fn(),runTransaction:vi.fn()}))
describe('Private chat clear cutoff',()=>{
 afterEach(()=>{localStorage.clear();vi.resetAllMocks()})
 it('isolates newly confirmed clear cutoffs for accounts sharing a device, while preserving ambiguous legacy floor locally',()=>{
  localStorage.setItem('chater:chat-cleared-at:alice__bob','5')
  rememberChatClear('alice','bob',20)
  rememberChatClear('alice','bob',10)
  expect(readChatClearBefore('alice','alice__bob')).toBe(20)
  expect(readChatClearBefore('bob','alice__bob')).toBe(5)
  expect(localStorage.getItem(clearKey('bob','alice__bob'))).toBeNull()
 })
 it('uses a server transaction and remembers only confirmed server timestamp, not the client clock',async()=>{
  const set=vi.fn(),get=vi.fn(async()=>({exists:()=>true}))
  vi.mocked(runTransaction).mockImplementation(async(_db,cb)=>cb({get,set} as never))
  vi.mocked(getDocFromServer).mockResolvedValue({exists:()=>true,data:()=>({clearedThrough:{toMillis:()=>42}}),metadata:{fromCache:false,hasPendingWrites:false}} as never)
  expect(await clearChatForAccount({} as never,'alice','bob')).toBe(42)
  expect(set).toHaveBeenCalledWith('users/alice/inboxPreferences/bob',{clearedThrough:'server-time',updatedAt:'server-time'},{merge:true})
  expect(readChatClearBefore('alice','alice__bob')).toBe(42)
  expect(readChatClearBefore('bob','alice__bob')).toBe(0)
 })
 it('retains local floor on a failed transaction or unconfirmed record',async()=>{
  rememberChatClear('alice','bob',20)
  vi.mocked(runTransaction).mockRejectedValueOnce(Error('offline')).mockResolvedValueOnce(undefined)
  await expect(clearChatForAccount({} as never,'alice','bob')).rejects.toThrow('offline')
  vi.mocked(getDocFromServer).mockResolvedValue({exists:()=>true,data:()=>({clearedThrough:80}),metadata:{fromCache:true,hasPendingWrites:false}} as never)
  await expect(clearChatForAccount({} as never,'alice','bob')).rejects.toThrow('could not be confirmed')
  expect(readChatClearBefore('alice','alice__bob')).toBe(20)
 })
})
