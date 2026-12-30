import {exportDateBounds} from './exportDateRange'
import {beforeEach,describe,expect,it,vi} from 'vitest'
import {Timestamp,getDocFromServer,getDocsFromServer} from 'firebase/firestore'
import {fetchRecentGroupExport,fetchGroupExportPrivacy} from './recentGroupExport'
import {buildVisibleGroupExport} from './chatExport'
vi.mock('firebase/firestore',async original=>({
 Timestamp:(await original<typeof import('firebase/firestore')>()).Timestamp,
 collection:vi.fn((...parts:unknown[])=>parts),doc:vi.fn((...parts:unknown[])=>parts),
 getDocFromServer:vi.fn(),getDocsFromServer:vi.fn(),query:vi.fn((...parts:unknown[])=>parts),
 where:vi.fn((...parts:unknown[])=>parts),orderBy:vi.fn((...parts:unknown[])=>parts),documentId:()=> '__name__',startAfter:vi.fn((...parts:unknown[])=>['after',...parts]),limit:vi.fn(n=>['limit',n])
}))
const db={} as never
const metadata={fromCache:false,hasPendingWrites:false}
const snapshot=(data?:unknown,meta=metadata)=>({metadata:meta,exists:()=>data!==undefined,data:()=>data}) as never
const row=(i:number,extra:object={})=>({id:'m'+i,metadata,data:()=>({senderId:'b',text:'Group text '+i,createdAt:Timestamp.fromMillis(1000+i*1000),...extra})})
const rows=(docs:unknown[],meta=metadata)=>({docs,metadata:meta}) as never
beforeEach(()=>{
 vi.clearAllMocks()
 vi.mocked(getDocsFromServer).mockResolvedValue(rows([]))
 vi.mocked(getDocFromServer).mockImplementation(async ref=>{
  const parts=ref as unknown as string[]
  return parts.includes('groups')?snapshot({name:'Study group',memberIds:['a','b']}):snapshot({scope:'group',threadId:'g',ids:['m299']})
 })
})
describe('recent group history export',()=>{
 it('fetches just one capped ordered group query, checks privacy and includes older unloaded text without media details',async()=>{
  vi.mocked(getDocsFromServer).mockResolvedValue(rows(Array.from({length:301},(_,i)=>row(300-i,i===3?{deletedAt:Timestamp.now(),text:'RETRACTED'}:i===4?{senderId:'former',text:'Former message',attachment:{ticketId:'SECRET_TICKET',name:'SECRET_NAME',size:5,mime:'image/jpeg'}}:{}))))
  const result=await fetchRecentGroupExport(db,'a','g',()=>true)
  expect(getDocsFromServer).toHaveBeenCalledTimes(1)
  expect(getDocsFromServer).toHaveBeenCalledWith([[db,'groups','g','messages'],['createdAt','desc'],['__name__','desc'],['limit',301]])
  expect(getDocFromServer).toHaveBeenCalledWith([db,'users','a','hiddenMessageStates','group_g'])
  expect(getDocFromServer).toHaveBeenCalledWith([db,'groups','g'])
  expect(result.limited).toBe(true)
  expect(result.messages.map(m=>m.id)).not.toContain('m0')
  const file=buildVisibleGroupExport({messages:result.messages,hidden:new Set(result.hiddenIds),serverConfirmed:true,owner:'a',groupName:result.groupName,memberIds:result.memberIds,memberNames:new Map([['b','B'],['former','PRIVATE_OLD_NAME']]),mayHaveOlder:false,recentLimit:{limit:300,truncated:result.limited}})
  expect(file.status).toBe('ready')
  if(file.status==='ready'){
   expect(file.filename).toBe('chater-recent-group-chat.txt')
   expect(file.text).toContain('Partial history: older messages beyond the newest 300')
   expect(file.text).toContain('Former or unknown member: Former message [Attachment omitted]')
   expect(file.text).not.toMatch(/Group text 299\b|Group text 0\b|RETRACTED|SECRET_TICKET|SECRET_NAME|PRIVATE_OLD_NAME/)
   expect(file.text.indexOf('Group text 1\n')).toBeLessThan(file.text.indexOf('Group text 300\n'))
  }
 })
 it('rejects a cached or pending server query before reading any more documents',async()=>{
  for(const meta of [{...metadata,fromCache:true},{...metadata,hasPendingWrites:true}]){
   vi.mocked(getDocsFromServer).mockResolvedValueOnce(rows([row(3)],meta))
   await expect(fetchRecentGroupExport(db,'a','g',()=>true)).rejects.toThrow('Group history is not confirmed')
  }
  expect(getDocFromServer).not.toHaveBeenCalled()
 })
 it('requires confirmed current membership and valid private hidden state, including for loaded exports',async()=>{
  vi.mocked(getDocFromServer).mockResolvedValueOnce(snapshot({scope:'group',threadId:'other',ids:['m3']}))
  await expect(fetchGroupExportPrivacy(db,'a','g',()=>true)).rejects.toThrow('Hidden messages')
  vi.mocked(getDocFromServer).mockImplementationOnce(async()=>snapshot(undefined)).mockImplementationOnce(async()=>snapshot({name:'Group',memberIds:['b']}))
  await expect(fetchGroupExportPrivacy(db,'a','g',()=>true)).rejects.toThrow('Group access')
  vi.mocked(getDocFromServer).mockResolvedValueOnce(snapshot(undefined,{...metadata,fromCache:true}))
  await expect(fetchGroupExportPrivacy(db,'a','g',()=>true)).rejects.toThrow('Group privacy')
 })
 it('stops without privacy reads if account or group changes before the query completes',async()=>{
  let active=true
  vi.mocked(getDocsFromServer).mockImplementationOnce(async()=>{active=false;return rows([row(3)])})
  await expect(fetchRecentGroupExport(db,'a','g',()=>active)).rejects.toThrow('cancelled')
  expect(getDocFromServer).not.toHaveBeenCalled()
 })
 it('returns a short accurate snapshot and allows an absent server hide record',async()=>{
  vi.mocked(getDocsFromServer).mockResolvedValueOnce(rows([row(3)]))
  vi.mocked(getDocFromServer).mockResolvedValueOnce(snapshot(undefined))
  const result=await fetchRecentGroupExport(db,'a','g',()=>true)
  expect(result).toMatchObject({limited:false,hiddenIds:[],memberIds:['a','b']})
 })
})

it('queries only a selected calendar range, labels its capped output and rejects out-of-range rows',async()=>{
 const range={from:'2026-11-01',through:'2026-11-02'}
 const bounds=exportDateBounds(range)!
 const inside=Timestamp.fromMillis(bounds.start.toMillis()+1000)
 vi.mocked(getDocsFromServer).mockResolvedValueOnce(rows(Array.from({length:301},(_,i)=>row(300-i,{createdAt:inside}))))
 const result=await fetchRecentGroupExport(db,'a','g',()=>true,range)
 expect(getDocsFromServer).toHaveBeenCalledWith([[db,'groups','g','messages'],['createdAt','>=',bounds.start],['createdAt','<',bounds.end],['createdAt','desc'],['__name__','desc'],['limit',301]])
 expect(result.limited).toBe(true)
 const output=buildVisibleGroupExport({messages:result.messages,hidden:new Set(result.hiddenIds),serverConfirmed:true,owner:'a',groupName:result.groupName,memberIds:result.memberIds,memberNames:new Map(),mayHaveOlder:false,recentLimit:{limit:300,truncated:result.limited,range}})
 expect(output.status).toBe('ready')
 if(output.status==='ready'){expect(output.text).toContain('Partial range');expect(output.text).toContain('2026-11-01 through 2026-11-02');expect(output.filename).toContain('2026-11-01-2026-11-02')}
 vi.mocked(getDocsFromServer).mockResolvedValueOnce(rows([row(3,{createdAt:bounds.end})]))
 await expect(fetchRecentGroupExport(db,'a','g',()=>true,range)).rejects.toThrow(/history is not confirmed/i)
 const count=vi.mocked(getDocsFromServer).mock.calls.length
 await expect(fetchRecentGroupExport(db,'a','g',()=>true,{from:'2026-01-01',through:'2026-02-01'})).rejects.toThrow('31 days')
 expect(getDocsFromServer).toHaveBeenCalledTimes(count)
})

it('pages even if the last scanned group row is deleted and fails closed on removed membership',async()=>{
 const stamp=new Timestamp(1780000000,123456789)
 vi.mocked(getDocsFromServer).mockResolvedValueOnce(rows(Array.from({length:301},(_,i)=>row(300-i,{createdAt:stamp,deletedAt:stamp}))))
 const first=await fetchRecentGroupExport(db,'a','g',()=>true)
 expect(first.messages).toEqual([])
 expect(first.next).toEqual({id:'m1',stamp})
 vi.mocked(getDocsFromServer).mockResolvedValueOnce(rows([row(0,{createdAt:stamp})]))
 vi.mocked(getDocFromServer).mockImplementation(async ref=>(ref as unknown as string[]).includes('groups')?snapshot({memberIds:['b']}):snapshot())
 await expect(fetchRecentGroupExport(db,'a','g',()=>true,undefined,first.next)).rejects.toThrow('Group access')
 expect(getDocsFromServer).toHaveBeenLastCalledWith([[db,'groups','g','messages'],['createdAt','desc'],['__name__','desc'],['after',stamp,'m1'],['limit',301]])
})
