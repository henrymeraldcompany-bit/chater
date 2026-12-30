import {beforeEach,describe,expect,it,vi} from 'vitest'
import {Timestamp,getDocFromServer,getDocsFromServer} from 'firebase/firestore'
import {checkUnreadCount,UNREAD_SCAN_LIMIT} from './unreadCount'
vi.mock('firebase/firestore',async original=>({
 Timestamp:(await original<typeof import('firebase/firestore')>()).Timestamp,
 collection:vi.fn((...parts:unknown[])=>parts),doc:vi.fn((...parts:unknown[])=>parts),
 getDocFromServer:vi.fn(),getDocsFromServer:vi.fn(),query:vi.fn((...parts:unknown[])=>parts),
 orderBy:vi.fn((...parts:unknown[])=>parts),where:vi.fn((...parts:unknown[])=>parts),limit:vi.fn(n=>['limit',n])
}))
const db={} as never, metadata={fromCache:false,hasPendingWrites:false}
const snap=(data?:unknown,meta=metadata)=>({metadata:meta,exists:()=>data!==undefined,data:()=>data}) as never
const row=(id:string,stamp:number,extra:object={})=>({id,metadata,data:()=>({senderId:'b',recipientId:'a',text:'message',createdAt:Timestamp.fromMillis(stamp),...extra})})
const rows=(docs:unknown[],meta=metadata)=>({docs,metadata:meta}) as never
const direct={scope:'direct',id:'b',name:'B'} as const,group={scope:'group',id:'g',name:'G'} as const
let parent:Record<string,unknown>,pref:Record<string,unknown>|undefined,hide:Record<string,unknown>|undefined
beforeEach(()=>{
 vi.clearAllMocks();localStorage.clear()
 parent={participants:['a','b'],memberIds:['a','b'],lastMessageAt:Timestamp.fromMillis(9000),lastMessageId:'latest'}
 pref={readAt:1000,forceUnread:false};hide=undefined
 vi.mocked(getDocsFromServer).mockResolvedValue(rows([]))
 vi.mocked(getDocFromServer).mockImplementation(async ref=>{
  const parts=ref as unknown as string[]
  return parts.includes('conversations')||parts.includes('groups')?snap(parent):parts.includes('hiddenMessageStates')?snap(hide):snap(pref)
 })
})
describe('bounded explicit unread check',()=>{
 it('counts inbound messages even when the latest message is mine, and excludes old, hidden, deleted and wrong-recipient rows',async()=>{
  hide={scope:'direct',threadId:'a__b',ids:['remote-hidden']}
  pref={readAt:1000,forceUnread:false,clearedThrough:Timestamp.fromMillis(2000)}
  localStorage.setItem('chater:message-actions:a:a__b',JSON.stringify({hidden:['local-hidden']}))
  localStorage.setItem('chater:hidden-pending:a:direct_a__b',JSON.stringify(['pending-hide']))
  vi.mocked(getDocsFromServer).mockResolvedValue(rows([
   row('latest',9000,{senderId:'a',recipientId:'b'}),row('incoming',8000),row('file',7000,{text:'',attachment:{ticketId:'private'}}),
   row('remote-hidden',6000),row('pending-hide',5500),row('local-hidden',5000),row('deleted',4000,{deletedAt:Timestamp.now()}),
   row('foreign',3000,{recipientId:'c'}),row('cleared',2000),row('old',1000)
  ]))
  expect(await checkUnreadCount(db,'a',direct,()=>true)).toEqual({count:2,limited:false,manualUnread:false})
  expect(getDocsFromServer).toHaveBeenCalledTimes(1)
  expect(getDocsFromServer).toHaveBeenCalledWith([[db,'conversations','a__b','messages'],['createdAt','>',Timestamp.fromMillis(2000)],['createdAt','desc'],['limit',101]])
  expect(getDocFromServer).toHaveBeenCalledTimes(6)
 })
 it('reports only a lower bound once the scan cap is reached, preserving manual unread separately',async()=>{
  pref={readAt:1000,forceUnread:true}
  vi.mocked(getDocsFromServer).mockResolvedValue(rows(Array.from({length:101},(_,i)=>row('m'+i,9000-i))))
  expect(await checkUnreadCount(db,'a',direct,()=>true)).toEqual({count:UNREAD_SCAN_LIMIT,limited:true,manualUnread:true})
 })
 it('does not count group history for a different recipient or from before joining, and flags unknown legacy recipients',async()=>{
  vi.mocked(getDocsFromServer).mockResolvedValue(rows([
   row('new',8000,{recipientIds:['a','c']}),row('historical',7000,{recipientIds:['c']}),row('legacy',6000),
   row('mine',5000,{senderId:'a',recipientIds:['b']}),row('deleted',4000,{recipientIds:['a'],deletedAt:Timestamp.now()})
  ]))
  expect(await checkUnreadCount(db,'a',group,()=>true)).toEqual({count:1,limited:true,manualUnread:false})
 })
 it('rejects membership changes, unconfirmed data, changed read state and malformed hide state',async()=>{
  vi.mocked(getDocsFromServer).mockImplementationOnce(async()=>{parent={memberIds:['b']};return rows([])})
  await expect(checkUnreadCount(db,'a',group,()=>true)).rejects.toThrow('Chat access')
  parent={participants:['a','b']}
  vi.mocked(getDocsFromServer).mockResolvedValueOnce(rows([],{...metadata,fromCache:true}))
  await expect(checkUnreadCount(db,'a',direct,()=>true)).rejects.toThrow('not confirmed')
  vi.mocked(getDocsFromServer).mockImplementationOnce(async()=>{pref={readAt:3000,forceUnread:false};return rows([])})
  await expect(checkUnreadCount(db,'a',direct,()=>true)).rejects.toThrow('changed')
  pref={readAt:1000,forceUnread:false}
  vi.mocked(getDocsFromServer).mockImplementationOnce(async()=>{hide={scope:'direct',threadId:'a__b',ids:['m']};return rows([])})
  await expect(checkUnreadCount(db,'a',direct,()=>true)).rejects.toThrow('changed')
  hide={scope:'direct',threadId:'wrong',ids:['m']}
  await expect(checkUnreadCount(db,'a',direct,()=>true)).rejects.toThrow('Hidden history')
 })
 it('stops further network checks when the panel is closed or account changes',async()=>{
  let active=true
  vi.mocked(getDocsFromServer).mockImplementationOnce(async()=>{active=false;return rows([])})
  await expect(checkUnreadCount(db,'a',direct,()=>active)).rejects.toThrow('cancelled')
  expect(getDocFromServer).toHaveBeenCalledTimes(3)
 })
 it('applies the newer personal local read position without modifying any read state',async()=>{
  localStorage.setItem('chater:inbox:a',JSON.stringify({b:{readAt:5000,forceUnread:true}}))
  vi.mocked(getDocsFromServer).mockResolvedValue(rows([row('new',6000),row('old',4000)]))
  expect(await checkUnreadCount(db,'a',direct,()=>true)).toEqual({count:1,limited:false,manualUnread:true})
  expect(JSON.parse(localStorage.getItem('chater:inbox:a')||'{}')).toEqual({b:{readAt:5000,forceUnread:true}})
 })
})
