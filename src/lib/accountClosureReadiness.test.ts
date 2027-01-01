import {beforeEach,describe,expect,it,vi} from 'vitest'
import {getDocFromServer,getDocsFromServer,limit,where} from 'firebase/firestore'
import {checkAccountClosureReadiness,classifyClosureGroups} from './accountClosureReadiness'
vi.mock('firebase/firestore',()=>({collection:vi.fn((...p)=>p.slice(1)),doc:vi.fn((...p)=>p.slice(1)),query:vi.fn((...p)=>p),where:vi.fn((...p)=>p),limit:vi.fn(n=>n),getDocFromServer:vi.fn(),getDocsFromServer:vi.fn()}))
const meta={fromCache:false,hasPendingWrites:false}
const db={} as never,uid='alice'
const group=(id:string,ownerId='alice',memberIds=['alice','bob'],metadata=meta)=>({id,metadata,data:()=>({name:'Group '+id,ownerId,memberIds})})
const snap=(docs:ReturnType<typeof group>[],metadata=meta)=>({docs,metadata}) as never
const closure=(exists=false,metadata=meta)=>({exists:()=>exists,metadata}) as never
beforeEach(()=>{vi.clearAllMocks();vi.mocked(getDocFromServer).mockResolvedValue(closure());vi.mocked(getDocsFromServer).mockResolvedValue(snap([]))})
describe('account closure readiness',()=>{
 it('uses only own closure marker and bounded membership reads, and categorizes actual blockers',async()=>{
  vi.mocked(getDocsFromServer).mockResolvedValue(snap([group('shared'),group('empty','alice',['alice']),group('member','bob')]))
  const result=await checkAccountClosureReadiness(db,uid,()=>true)
  expect(result).toMatchObject({closing:false,checked:3,partial:false,transferNames:['Group shared'],transferCount:1,soleOwnerCount:1,memberCount:1})
  expect(getDocFromServer).toHaveBeenCalledWith(expect.anything())
  expect(where).toHaveBeenCalledWith('memberIds','array-contains',uid)
  expect(limit).toHaveBeenCalledWith(101)
 })
 it('marks a bounded sample incomplete and limits names to ten',async()=>{
  vi.mocked(getDocsFromServer).mockResolvedValue(snap(Array.from({length:101},(_,i)=>group('g'+i))))
  const result=await checkAccountClosureReadiness(db,uid,()=>true)
  expect(result).toMatchObject({checked:100,partial:true,transferCount:100})
  expect(result.transferNames).toHaveLength(10)
 })
 it('checks the durable closure stage without reading group membership',async()=>{
  vi.mocked(getDocFromServer).mockResolvedValue(closure(true))
  expect(await checkAccountClosureReadiness(db,uid,()=>true)).toMatchObject({closing:true,checked:0})
  expect(getDocsFromServer).not.toHaveBeenCalled()
 })
 it('rejects stale markers, local pending membership, strangers or malformed groups',async()=>{
  vi.mocked(getDocFromServer).mockResolvedValueOnce(closure(false,{...meta,fromCache:true}))
  await expect(checkAccountClosureReadiness(db,uid,()=>true)).rejects.toThrow()
  expect(getDocsFromServer).not.toHaveBeenCalled()
  for(const invalid of [snap([],{...meta,fromCache:true}),snap([],{...meta,hasPendingWrites:true}),snap([group('pending','alice',['alice'],{...meta,hasPendingWrites:true})]),snap([group('other','bob',['bob'])]),snap([group('bad','bob',['alice'])]),snap([group('dup','alice',['alice','alice'])]),snap([group('same'),group('same')])]){
   expect(()=>classifyClosureGroups(invalid,uid)).toThrow('Group membership could not be confirmed.')
  }
 })
 it('never continues or returns a late result on cancellation or account change',async()=>{
  let current=true
  vi.mocked(getDocFromServer).mockImplementationOnce(async()=>{current=false;return closure()})
  await expect(checkAccountClosureReadiness(db,uid,()=>current)).rejects.toThrow()
  expect(getDocsFromServer).not.toHaveBeenCalled()
  current=true
  vi.mocked(getDocsFromServer).mockImplementationOnce(async()=>{current=false;return snap([])})
  await expect(checkAccountClosureReadiness(db,uid,()=>current)).rejects.toThrow()
 })
})
