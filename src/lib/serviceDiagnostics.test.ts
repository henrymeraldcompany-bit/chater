import {beforeEach,afterEach,describe,expect,it,vi} from 'vitest'
import {getDocFromServer} from 'firebase/firestore'
import {checkChaterServices,DIAGNOSTIC_TIMEOUT_MS} from './serviceDiagnostics'
vi.mock('firebase/firestore',()=>({doc:vi.fn((...parts:unknown[])=>parts),getDocFromServer:vi.fn()}))
const metadata={fromCache:false,hasPendingWrites:false}
const response=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json'}})
const health=(url:string)=>{
 if(url.includes('account-deletion'))return {ok:true,service:'chater-account-deletion',storage:'cloudflare-r2',privateAttachments:true,groupAttachments:true}
 if(url.includes('call-push'))return {ok:true,service:'chater-call-push',messagePush:true,mentionPush:true}
 return {ok:true,storage:'cloudflare-r2',bucketConfigured:true}
}
const goodFetcher=()=>vi.fn<typeof fetch>().mockImplementation(async url=>response(health(String(url))))
beforeEach(()=>{vi.clearAllMocks();vi.mocked(getDocFromServer).mockResolvedValue({metadata,exists:()=>true} as never)})
afterEach(()=>vi.useRealTimers())
describe('bounded service diagnostics',()=>{
 it('uses exactly one own-profile read and three credential-free health requests with no bodies or tracking',async()=>{
  const db={} as never,fetcher=goodFetcher(),signal=new AbortController().signal
  const result=await checkChaterServices(db,'owner',signal,fetcher)
  expect(result).toEqual(['account','media','attachments','notifications'].map(service=>({service,status:'reachable'})))
  expect(getDocFromServer).toHaveBeenCalledWith([db,'users','owner'])
  expect(getDocFromServer).toHaveBeenCalledTimes(1)
  expect(fetcher).toHaveBeenCalledTimes(3)
  for(const [url,options] of fetcher.mock.calls){
   expect(String(url)).toMatch(/^https:\/\/chater-(media|account-deletion|call-push)\.henrymeraldcompany\.workers\.dev\/health$/)
   expect(options).toMatchObject({method:'GET',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'})
   expect(options?.headers).toBeUndefined();expect(options?.body).toBeUndefined();expect(String(url)).not.toContain('owner')
  }
 })
 it('distinguishes false configuration from an unavailable or invalid response; skips account when signed out',async()=>{
  const fetcher=vi.fn<typeof fetch>().mockImplementation(async url=>{
   if(String(url).includes('media.'))return response({...health(String(url)),bucketConfigured:false})
   if(String(url).includes('account-deletion'))return response({ok:true,service:'other',privateAttachments:true,groupAttachments:true})
   return response({ok:false},503)
  })
  const result=await checkChaterServices({} as never,'',new AbortController().signal,fetcher)
  expect(result).toEqual([{service:'account',status:'skipped'},{service:'media',status:'incomplete'},{service:'attachments',status:'unconfirmed'},{service:'notifications',status:'unconfirmed'}])
  expect(getDocFromServer).not.toHaveBeenCalled()
 })
 it('rejects cached/pending account data and malformed or oversized health bodies',async()=>{
  vi.mocked(getDocFromServer).mockResolvedValue({metadata:{...metadata,fromCache:true},exists:()=>true} as never)
  const fetcher=vi.fn<typeof fetch>().mockImplementation(async url=>String(url).includes('media.')?new Response('<html>hello</html>',{headers:{'content-type':'text/html'}}):String(url).includes('account-deletion')?response({...health(String(url)),padding:'x'.repeat(5000)}):new Response('{bad-json',{headers:{'content-type':'application/json'}}))
  expect((await checkChaterServices({} as never,'owner',new AbortController().signal,fetcher)).every(row=>row.status==='unconfirmed')).toBe(true)
 })
 it('marks a confirmed missing profile incomplete rather than claiming database outage',async()=>{
  vi.mocked(getDocFromServer).mockResolvedValue({metadata,exists:()=>false} as never)
  expect((await checkChaterServices({} as never,'owner',new AbortController().signal,goodFetcher()))[0]).toEqual({service:'account',status:'incomplete'})
 })
 it('bounds nonsettling SDK and fetch requests; reuses unresolved SDK request on repeat and aborts all health probes',async()=>{
  vi.useFakeTimers()
  let finish:((v:unknown)=>void)|undefined
  vi.mocked(getDocFromServer).mockImplementation(()=>new Promise(resolve=>{finish=resolve as (v:unknown)=>void}))
  const fetcher=vi.fn<typeof fetch>().mockImplementation(()=>new Promise(()=>{}))
  const db={} as never
  const first=checkChaterServices(db,'owner',new AbortController().signal,fetcher)
  await vi.advanceTimersByTimeAsync(DIAGNOSTIC_TIMEOUT_MS)
  expect((await first).every(row=>row.status==='unconfirmed')).toBe(true)
  expect(fetcher.mock.calls.every(([,options])=>options?.signal?.aborted)).toBe(true)
  const second=checkChaterServices(db,'owner',new AbortController().signal,fetcher)
  await vi.advanceTimersByTimeAsync(0)
  expect(getDocFromServer).toHaveBeenCalledTimes(1)
  finish?.({metadata,exists:()=>true})
  await vi.advanceTimersByTimeAsync(DIAGNOSTIC_TIMEOUT_MS)
  expect((await second)[0].status).toBe('reachable')
 })
 it('does nothing if already aborted, and cancels promptly if closed mid-check',async()=>{
  const controller=new AbortController();controller.abort()
  const fetcher=goodFetcher()
  await checkChaterServices({} as never,'owner',controller.signal,fetcher)
  expect(fetcher).not.toHaveBeenCalled();expect(getDocFromServer).not.toHaveBeenCalled()
  const live=new AbortController(),slow=vi.fn<typeof fetch>().mockImplementation(()=>new Promise(()=>{}))
  const pending=checkChaterServices({} as never,'owner',live.signal,slow)
  await Promise.resolve()
  live.abort()
  expect((await pending).every(row=>row.status==='unconfirmed')).toBe(true)
  expect(slow.mock.calls.every(([,options])=>options?.signal?.aborted)).toBe(true)
 })
})
