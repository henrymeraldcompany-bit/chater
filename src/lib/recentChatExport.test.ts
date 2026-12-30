import {exportDateBounds} from './exportDateRange'
import {beforeEach,describe,expect,it,vi} from 'vitest'
import {Timestamp,getDocFromServer,getDocsFromServer} from 'firebase/firestore'
import {fetchRecentChatExport} from './recentChatExport'
import {buildVisibleChatExport} from './chatExport'
vi.mock('firebase/firestore',async original=>({
 Timestamp:(await original<typeof import('firebase/firestore')>()).Timestamp,
 collection:vi.fn((...parts:unknown[])=>parts),doc:vi.fn((...parts:unknown[])=>parts),
 getDocFromServer:vi.fn(),getDocsFromServer:vi.fn(),query:vi.fn((...parts:unknown[])=>parts),
 where:vi.fn((...parts:unknown[])=>parts),orderBy:vi.fn((...parts:unknown[])=>parts),documentId:()=> '__name__',startAfter:vi.fn((...parts:unknown[])=>['after',...parts]),limit:vi.fn(n=>['limit',n])
}))
const db={} as never
const metadata={fromCache:false,hasPendingWrites:false}
const snapshot=(data?:unknown)=>({metadata,exists:()=>data!==undefined,data:()=>data}) as never
const row=(i:number,extra:object={})=>({id:'m'+i,metadata,data:()=>({senderId:'a',recipientId:'b',text:'Body '+i,createdAt:Timestamp.fromMillis(1000+i*1000),...extra})})
const rows=(docs:unknown[],meta=metadata)=>({docs,metadata:meta}) as never
beforeEach(()=>{
 vi.clearAllMocks()
 vi.mocked(getDocsFromServer).mockResolvedValue(rows([]))
 vi.mocked(getDocFromServer).mockImplementation(async ref=>{
  const parts=ref as unknown as string[]
  return parts.includes('conversations')?snapshot({participants:['a','b']}):parts.includes('hiddenMessageStates')?snapshot({scope:'direct',threadId:'a__b',ids:['m299']}):snapshot({clearedThrough:Timestamp.fromMillis(3000)})
 })
})
describe('recent explicit export',()=>{
 it('uses one capped ordered server query, checks private visibility, and labels the partial history',async()=>{
  vi.mocked(getDocsFromServer).mockResolvedValue(rows(Array.from({length:301},(_,i)=>row(300-i,i===3?{deletedAt:Timestamp.now(),text:'RETRACTED'}:i===4?{recipientId:'c',text:'FOREIGN'}:{}))))
  const result=await fetchRecentChatExport(db,'a','b',()=>true)
  expect(getDocsFromServer).toHaveBeenCalledTimes(1)
  expect(getDocsFromServer).toHaveBeenCalledWith([[db,'conversations','a__b','messages'],['createdAt','desc'],['__name__','desc'],['limit',301]])
  expect(result.limited).toBe(true)
  expect(result.messages.map(m=>m.id)).not.toContain('m0')
  const file=buildVisibleChatExport({messages:result.messages,hidden:new Set(result.hiddenIds),clearBefore:result.clearBefore,serverConfirmed:true,currentUserId:'a',peerId:'b',peerName:'B',peerUsername:'b',recentLimit:{limit:300,truncated:result.limited}})
  expect(file.status).toBe('ready')
  if(file.status==='ready'){
   expect(file.text).toContain('Partial history: older messages beyond the newest 300')
   expect(file.text).not.toMatch(/Body 299\b|Body 1\b|Body 2\b|RETRACTED|FOREIGN/)
   expect(file.text.indexOf('Body 3\n')).toBeLessThan(file.text.indexOf('Body 300\n'))
  }
 })
 it('rejects unconfirmed or pending history, invalid hide state and changed access',async()=>{
  vi.mocked(getDocsFromServer).mockResolvedValueOnce(rows([row(3)],{...metadata,fromCache:true}))
  await expect(fetchRecentChatExport(db,'a','b',()=>true)).rejects.toThrow('History is not confirmed')
  expect(getDocFromServer).not.toHaveBeenCalled()
  vi.mocked(getDocsFromServer).mockResolvedValue(rows([row(3)]))
  vi.mocked(getDocFromServer).mockResolvedValueOnce(snapshot({scope:'direct',threadId:'wrong',ids:['m3']}))
  await expect(fetchRecentChatExport(db,'a','b',()=>true)).rejects.toThrow('Hidden messages are not confirmed')
  vi.mocked(getDocFromServer).mockImplementation(async ref=>(ref as unknown as string[]).includes('conversations')?snapshot({participants:['a','c']}):snapshot())
  await expect(fetchRecentChatExport(db,'a','b',()=>true)).rejects.toThrow('Chat access is not confirmed')
 })
 it('stops before any further reads after a thread or account change',async()=>{
  let active=true
  vi.mocked(getDocsFromServer).mockImplementationOnce(async()=>{active=false;return rows([row(3)])})
  await expect(fetchRecentChatExport(db,'a','b',()=>active)).rejects.toThrow('cancelled')
  expect(getDocFromServer).not.toHaveBeenCalled()
 })
 it('labels short confirmed exports accurately, excludes private attachment tickets and does not claim a cap was reached',async()=>{
  vi.mocked(getDocsFromServer).mockResolvedValueOnce(rows([row(4,{attachment:{ticketId:'PRIVATE_TICKET',name:'photo.jpg',mime:'image/jpeg',size:10}})]))
  const result=await fetchRecentChatExport(db,'a','b',()=>true)
  expect(result.limited).toBe(false)
  const file=buildVisibleChatExport({messages:result.messages,hidden:new Set(result.hiddenIds),clearBefore:result.clearBefore,serverConfirmed:true,currentUserId:'a',peerId:'b',peerName:'B',peerUsername:'b',recentLimit:{limit:300,truncated:result.limited}})
  expect(file.status).toBe('ready')
  if(file.status==='ready'){expect(file.text).toContain('photo.jpg');expect(file.text).not.toMatch(/Partial history|PRIVATE_TICKET/)}
 })
})

it('queries only a selected calendar range, labels its capped output and rejects out-of-range rows',async()=>{
 const range={from:'2026-11-01',through:'2026-11-02'}
 const bounds=exportDateBounds(range)!
 const inside=Timestamp.fromMillis(bounds.start.toMillis()+1000)
 vi.mocked(getDocsFromServer).mockResolvedValueOnce(rows(Array.from({length:301},(_,i)=>row(300-i,{createdAt:inside}))))
 const result=await fetchRecentChatExport(db,'a','b',()=>true,range)
 expect(getDocsFromServer).toHaveBeenCalledWith([[db,'conversations','a__b','messages'],['createdAt','>=',bounds.start],['createdAt','<',bounds.end],['createdAt','desc'],['__name__','desc'],['limit',301]])
 expect(result.limited).toBe(true)
 const output=buildVisibleChatExport({messages:result.messages,hidden:new Set(result.hiddenIds),clearBefore:result.clearBefore,serverConfirmed:true,currentUserId:'a',peerId:'b',peerName:'B',peerUsername:'b',recentLimit:{limit:300,truncated:result.limited,range}})
 expect(output.status).toBe('ready')
 if(output.status==='ready'){expect(output.text).toContain('Partial range');expect(output.text).toContain('2026-11-01 through 2026-11-02');expect(output.filename).toContain('2026-11-01-2026-11-02')}
 vi.mocked(getDocsFromServer).mockResolvedValueOnce(rows([row(3,{createdAt:bounds.end})]))
 await expect(fetchRecentChatExport(db,'a','b',()=>true,range)).rejects.toThrow(/history is not confirmed/i)
 const count=vi.mocked(getDocsFromServer).mock.calls.length
 await expect(fetchRecentChatExport(db,'a','b',()=>true,{from:'2026-01-01',through:'2026-02-01'})).rejects.toThrow('31 days')
 expect(getDocsFromServer).toHaveBeenCalledTimes(count)
})

it('continues exactly after the last scanned row with its full timestamp even if hidden or deleted',async()=>{
 const stamp=new Timestamp(1780000000,123456789)
 vi.mocked(getDocsFromServer).mockResolvedValueOnce(rows(Array.from({length:301},(_,i)=>row(300-i,{createdAt:stamp,...(i===299?{deletedAt:stamp}:{})}))))
 const first=await fetchRecentChatExport(db,'a','b',()=>true)
 expect(first.next).toEqual({id:'m1',stamp})
 expect(first.messages.some(m=>m.id==='m1')).toBe(false)
 vi.mocked(getDocsFromServer).mockResolvedValueOnce(rows([row(0,{createdAt:stamp})]))
 const second=await fetchRecentChatExport(db,'a','b',()=>true,undefined,first.next)
 expect(getDocsFromServer).toHaveBeenLastCalledWith([[db,'conversations','a__b','messages'],['createdAt','desc'],['__name__','desc'],['after',stamp,'m1'],['limit',301]])
 expect(second.next).toBeUndefined()
 expect(second.messages.map(m=>m.id)).toEqual(['m0'])
 expect(getDocFromServer).toHaveBeenCalledTimes(6)
 const out=buildVisibleChatExport({messages:second.messages,hidden:new Set(),clearBefore:0,serverConfirmed:true,currentUserId:'a',peerId:'b',peerName:'B',peerUsername:'b',recentLimit:{limit:300,truncated:false,page:2}})
 expect(out.status).toBe('ready')
 if(out.status==='ready'){expect(out.filename).toContain('part-2');expect(out.text).toContain('History part 2');expect(out.text).toContain('All dates.')}
})
