import {beforeEach,describe,expect,it,vi} from 'vitest'
import {Timestamp,getDocFromServer,getDocsFromServer} from 'firebase/firestore'
import {fetchRecentGroupExport,fetchGroupExportPrivacy} from './recentGroupExport'
import {buildVisibleGroupExport} from './chatExport'
vi.mock('firebase/firestore',async original=>({
 Timestamp:(await original<typeof import('firebase/firestore')>()).Timestamp,
 collection:vi.fn((...parts:unknown[])=>parts),doc:vi.fn((...parts:unknown[])=>parts),
 getDocFromServer:vi.fn(),getDocsFromServer:vi.fn(),query:vi.fn((...parts:unknown[])=>parts),
 orderBy:vi.fn((...parts:unknown[])=>parts),documentId:()=> '__name__',limit:vi.fn(n=>['limit',n])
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
