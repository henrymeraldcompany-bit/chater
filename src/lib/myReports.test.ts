import {beforeEach,describe,expect,it,vi} from 'vitest'
import {getDocFromServer,getDocsFromServer,Timestamp} from 'firebase/firestore'
import {fetchMyReports} from './myReports'
vi.mock('firebase/firestore',async original=>({
 Timestamp:(await original<typeof import('firebase/firestore')>()).Timestamp,
 collection:vi.fn((...a:unknown[])=>a),doc:vi.fn((...a:unknown[])=>a),
 query:vi.fn((...a:unknown[])=>a),where:vi.fn((...a:unknown[])=>a),
 documentId:()=>'$id',orderBy:vi.fn((...a:unknown[])=>a),limit:vi.fn(n=>['limit',n]),startAfter:vi.fn(x=>['after',x]),getDocFromServer:vi.fn(),getDocsFromServer:vi.fn()
}))
const db={} as never,metadata={fromCache:false,hasPendingWrites:false}
const row=(id:string,data:unknown,meta=metadata)=>({id,metadata:meta,data:()=>data})
const page=(docs:unknown[],meta=metadata)=>({docs,metadata:meta}) as never
const direct={reporterUid:'alice',reportedUid:'bob',reason:'spam',conversationId:'SECRET_THREAD',createdAt:Timestamp.fromMillis(1000)}
const group={reporterUid:'alice',reportedUid:'bob',messageId:'m1',reason:'Other',createdAt:Timestamp.fromMillis(1000),status:'reviewed',reviewedAt:Timestamp.fromMillis(2000),reviewedBy:'admin'}
let members=['alice','bob']
beforeEach(()=>{
 vi.clearAllMocks();members=['alice','bob']
 vi.mocked(getDocFromServer).mockImplementation(async()=>({exists:()=>true,metadata,data:()=>({memberIds:members})}) as never)
 vi.mocked(getDocsFromServer).mockResolvedValue(page([]))
})
describe('private report receipts',()=>{
 it('requests only the verified owner page and maps legacy reports to submitted, not review status',async()=>{
  vi.mocked(getDocsFromServer).mockResolvedValueOnce(page([row('a',{...direct,status:'reviewed',privateBody:'SECRET'})]))
  const result=await fetchMyReports(db,'alice',undefined,null,()=>true)
  expect(getDocsFromServer).toHaveBeenCalledWith([[db,'reports'],['reporterUid','==','alice'],['$id'],['limit',20]])
  expect(result).toEqual({rows:[{id:'a',reason:'Spam or scam',at:1000,status:'submitted'}],next:null})
  expect(JSON.stringify(result)).not.toMatch(/SECRET|bob/)
  expect(getDocFromServer).not.toHaveBeenCalled()
 })
 it('paginates by document ID and returns at most twenty rows with per-page date order',async()=>{
  vi.mocked(getDocsFromServer).mockResolvedValueOnce(page(Array.from({length:20},(_,i)=>row('a'+i,{...direct,createdAt:Timestamp.fromMillis(1000+i)}))))
  const p=await fetchMyReports(db,'alice',undefined,'old',()=>true)
  expect(p.rows[0].id).toBe('a19');expect(p.next).toBe('a19')
  expect(getDocsFromServer).toHaveBeenCalledWith([[db,'reports'],['reporterUid','==','alice'],['$id'],['after','old'],['limit',20]])
 })
 it('shows the real group decision only after membership is confirmed twice',async()=>{
  vi.mocked(getDocsFromServer).mockResolvedValueOnce(page([row('m1__alice',group)]))
  expect(await fetchMyReports(db,'alice','g',null,()=>true)).toEqual({rows:[{id:'m1__alice',reason:'Other',at:1000,status:'reviewed',reviewedAt:2000}],next:null})
  expect(getDocFromServer).toHaveBeenCalledTimes(2)
  expect(getDocsFromServer).toHaveBeenCalledWith([[db,'groups','g','reports'],['reporterUid','==','alice'],['$id'],['limit',20]])
 })
 it('rejects outsiders before queries and in-flight membership loss after the query',async()=>{
  members=['bob']
  await expect(fetchMyReports(db,'alice','g',null,()=>true)).rejects.toThrow('membership')
  expect(getDocsFromServer).not.toHaveBeenCalled()
  members=['alice','bob']
  vi.mocked(getDocsFromServer).mockImplementationOnce(async()=>{members=['bob'];return page([row('m1__alice',group)])})
  await expect(fetchMyReports(db,'alice','g',null,()=>true)).rejects.toThrow('membership')
 })
 it('rejects unconfirmed snapshots, wrong reporter and forged decisions',async()=>{
  for(const p of [page([],{...metadata,fromCache:true}),page([row('a',direct,{...metadata,hasPendingWrites:true})]),page([row('a',{...direct,reporterUid:'bob'})])]){
   vi.mocked(getDocsFromServer).mockResolvedValueOnce(p)
   await expect(fetchMyReports(db,'alice',undefined,null,()=>true)).rejects.toThrow()
  }
  vi.mocked(getDocsFromServer).mockResolvedValueOnce(page([row('m1__alice',{...group,reviewedAt:undefined})]))
  await expect(fetchMyReports(db,'alice','g',null,()=>true)).rejects.toThrow('decision')
 })
 it('discards output if account or panel changes in flight',async()=>{
  let active=true
  vi.mocked(getDocsFromServer).mockImplementationOnce(async()=>{active=false;return page([row('a',direct)])})
  await expect(fetchMyReports(db,'alice',undefined,null,()=>active)).rejects.toThrow('cancelled')
 })
})

it('reads Moment receipts only from the current owner collection, without content lookups',async()=>{
 vi.mocked(getDocsFromServer).mockResolvedValueOnce(page([row('moment1',{reason:'hateful',createdAt:Timestamp.fromMillis(1000)})]))
 expect(await fetchMyReports(db,'alice',undefined,null,()=>true,true)).toEqual({rows:[{id:'moment1',reason:'Hateful or abusive content',at:1000,status:'submitted'}],next:null})
 expect(getDocsFromServer).toHaveBeenCalledWith([[db,'users','alice','momentReportReceipts'],['$id'],['limit',20]])
 expect(getDocFromServer).not.toHaveBeenCalled()
})
it('rejects receipt metadata that contains content, forged decisions or unknown reasons',async()=>{
 for(const fields of [{caption:'secret'},{status:'reviewed'},{reason:'invalid'}]){
  vi.mocked(getDocsFromServer).mockResolvedValueOnce(page([row('moment1',{reason:'spam',createdAt:Timestamp.fromMillis(1000),...fields})]))
  await expect(fetchMyReports(db,'alice',undefined,null,()=>true,true)).rejects.toThrow('invalid')
 }
 await expect(fetchMyReports(db,'alice','g',null,()=>true,true)).rejects.toThrow('scope')
})
