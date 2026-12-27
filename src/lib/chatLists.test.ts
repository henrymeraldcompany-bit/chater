import {describe,expect,it,vi} from 'vitest'
import {readChatList,validChatListDraft,saveChatList,removeChatList} from './chatLists'
import {runTransaction} from 'firebase/firestore'
vi.mock('firebase/firestore',()=>({doc:vi.fn((...p:unknown[])=>p.slice(1)),runTransaction:vi.fn(),serverTimestamp:()=> 'now'}))
const row={id:'0',key:'key1',revision:1,name:'School',peerUids:['bob']}
const db={} as never
function txFixture(current:unknown){
 const set=vi.fn(),del=vi.fn()
 vi.mocked(runTransaction).mockImplementation(async(_db,callback)=>callback({get:async()=>({exists:()=>!!current,data:()=>current}),set,delete:del} as never))
 return {set,del}
}
describe('private chat lists',()=>{
 it('validates bounded name and all unique peer ids, no self or invalid slots',()=>{
  expect(readChatList('0',row,'alice')).toEqual(row)
  expect(readChatList('10',row,'alice')).toBeNull()
  expect(readChatList('0',{...row,peerUids:['bob','bob']},'alice')).toBeNull()
  expect(readChatList('0',{...row,peerUids:['alice']},'alice')).toBeNull()
  expect(readChatList('0',{...row,peerUids:['bad/id']},'alice')).toBeNull()
  expect(validChatListDraft({name:' ',peerUids:[]},'alice')).toBe(false)
  expect(validChatListDraft({name:'a'.repeat(41),peerUids:[]},'alice')).toBe(false)
  expect(validChatListDraft({name:'School',peerUids:Array.from({length:31},(_,i)=>'p'+i)},'alice')).toBe(false)
 })
 it('creates with a fresh key and updates only the exact observed revision',async()=>{
  let t=txFixture(null)
  await saveChatList(db,'alice','0',null,{name:' School ',peerUids:['bob']},()=>true)
  expect(t.set).toHaveBeenCalledWith(['users','alice','chatLists','0'],{name:'School',peerUids:['bob'],groupIds:[],key:expect.any(String),revision:1,updatedAt:'now'})
  t=txFixture(row)
  await saveChatList(db,'alice','0',row,{name:'Friends',peerUids:['bob','cara']},()=>true)
  expect(t.set).toHaveBeenCalledWith(['users','alice','chatLists','0'],{name:'Friends',peerUids:['bob','cara'],groupIds:[],key:row.key,revision:2,updatedAt:'now'})
 })
 it('validates combined typed selections and keeps current schema when last group is removed',async()=>{
  expect(readChatList('0',{...row,groupIds:['g1']},'alice')).toEqual({...row,groupIds:['g1']})
  expect(readChatList('0',{...row,groupIds:null},'alice')).toBeNull()
  expect(readChatList('0',{...row,groupIds:['g1','g1']},'alice')).toBeNull()
  expect(readChatList('0',{...row,groupIds:['bad/id']},'alice')).toBeNull()
  expect(validChatListDraft({name:'School',peerUids:Array.from({length:30},(_,i)=>'p'+i),groupIds:['g1']},'alice')).toBe(false)
  const current={...row,groupIds:['g1']}
  const t=txFixture(current)
  await saveChatList(db,'alice','0',current,{name:'School',peerUids:['bob'],groupIds:[]},()=>true)
  expect(t.set).toHaveBeenCalledWith(['users','alice','chatLists','0'],{name:'School',peerUids:['bob'],groupIds:[],key:row.key,revision:2,updatedAt:'now'})
 })
 it('rejects conflicts, reused slots and account changes without writing',async()=>{
  const t=txFixture({...row,revision:2})
  await expect(saveChatList(db,'alice','0',row,row,()=>true)).rejects.toThrow('List changed')
  await expect(removeChatList(db,'alice',row,()=>true)).rejects.toThrow('List changed')
  await expect(saveChatList(db,'alice','0',null,row,()=>true)).rejects.toThrow('List changed')
  const exact=txFixture(row)
  await expect(saveChatList(db,'alice','0',row,row,()=>false)).rejects.toThrow('Account')
  await expect(removeChatList(db,'alice',row,()=>false)).rejects.toThrow('Account')
  expect(t.set).not.toHaveBeenCalled();expect(t.del).not.toHaveBeenCalled()
  expect(exact.set).not.toHaveBeenCalled();expect(exact.del).not.toHaveBeenCalled()
  await removeChatList(db,'alice',row,()=>true)
  expect(exact.del).toHaveBeenCalledWith(['users','alice','chatLists','0'])
 })
})
