import {afterEach,describe,it,expect,vi} from 'vitest'
import {getAuth} from 'firebase/auth'
import {fetchAccountStorageUsage,parseAccountStorageUsage,storageBytes} from './accountStorageUsage'
vi.mock('firebase/auth',()=>({getAuth:vi.fn()}))
vi.mock('./firebase',()=>({firebaseApp:{}}))
const counts={attachments:{count:2,bytes:4096},moments:{count:1,bytes:2048},profile:{count:0,bytes:0},wallpapers:{count:0,bytes:0},groupAvatars:{count:0,bytes:0},other:{count:0,bytes:0}}
const valid={ok:true,scope:'account-r2-prefix',count:3,bytes:6144,categories:counts,partial:false,checkedAt:Date.now()}
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals()})
describe('private account storage summary',()=>{
 it('validates exact aggregate, cap and partial status; rounds display down',()=>{
  expect(parseAccountStorageUsage(valid)).toMatchObject({count:3,bytes:6144,partial:false})
  expect(parseAccountStorageUsage({...valid,partial:true}).partial).toBe(true)
  expect(storageBytes(1125)).toBe('1 KiB')
  for(const bad of [{...valid,bytes:10},{...valid,count:1001},{...valid,partial:'yes'},{...valid,checkedAt:Infinity},{...valid,categories:{...counts,profile:{count:0,bytes:4}}}]){
   expect(()=>parseAccountStorageUsage(bad)).toThrow()
  }
 })
 it('requires confirmed bounded extended scans and rejects an inconsistent page count',()=>{
  const scan={...valid,count:1001,bytes:1001,categories:{...counts,attachments:{count:1001,bytes:1001},moments:{count:0,bytes:0}},pages:2,maxPages:5,startedAt:valid.checkedAt-10}
  expect(parseAccountStorageUsage(scan,true)).toMatchObject({count:1001,pages:2,maxPages:5})
  for(const bad of [scan,{...scan,pages:1},{...scan,pages:6},{...scan,partial:true},{...scan,startedAt:valid.checkedAt+1}])expect(()=>parseAccountStorageUsage(bad,bad!==scan)).toThrow()
  expect(()=>parseAccountStorageUsage(valid,true)).toThrow()
 })
 it('requests only a signed verified account and discards late results when account changes',async()=>{
  const user={uid:'alice',emailVerified:true,getIdToken:vi.fn(async()=> 'tester-token')},auth={currentUser:user}
  vi.mocked(getAuth).mockReturnValue(auth as never)
  let finish!:(response:Response)=>void
  const fetch=vi.fn(()=>new Promise<Response>(resolve=>{finish=resolve}));vi.stubGlobal('fetch',fetch)
  const request=fetchAccountStorageUsage('alice',new AbortController().signal)
  await vi.waitFor(()=>expect(fetch).toHaveBeenCalledTimes(1))
  expect(fetch).toHaveBeenCalledWith(expect.stringMatching(/\/storage-usage$/),{headers:{Authorization:'Bearer tester-token'},cache:'no-store',signal:expect.any(AbortSignal)})
  auth.currentUser={...user,uid:'bob'};finish(Response.json(valid))
  await expect(request).rejects.toThrow('could not be confirmed')
  await expect(fetchAccountStorageUsage('alice',new AbortController().signal)).rejects.toThrow('Sign in')
  expect(fetch).toHaveBeenCalledTimes(1)
 })
})
