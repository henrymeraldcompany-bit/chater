// @vitest-environment node
import {webcrypto} from 'node:crypto'
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest'
import {Timestamp,getDocsFromServer} from 'firebase/firestore'
import {prepareSavedTextArchive} from './savedTextArchive'
import {decryptChatArchive} from './chatArchive'
import {exportDateBounds} from './exportDateRange'
const {user}=vi.hoisted(()=>({user:{uid:'owner',emailVerified:true}}))
vi.mock('./firebase',()=>({firebaseApp:{}}))
vi.mock('firebase/auth',()=>({getAuth:()=>({currentUser:user})}))
vi.mock('firebase/firestore',async original=>({
 Timestamp:(await original<typeof import('firebase/firestore')>()).Timestamp,
 collection:vi.fn((...parts:unknown[])=>parts),getDocsFromServer:vi.fn(),
 query:vi.fn((...parts:unknown[])=>parts),where:vi.fn((...parts:unknown[])=>parts),
 orderBy:vi.fn((...parts:unknown[])=>parts),documentId:()=> '__name__',limit:vi.fn(n=>['limit',n])
}))
const db={} as never,secret='a distinct secure archive password'
const meta={fromCache:false,hasPendingWrites:false}
const row=(i:number,extra:object={},metadata=meta)=>({id:'note'+i,metadata,data:()=>({text:'Note '+i,createdAt:Timestamp.fromMillis(1000+i*1000),...extra})})
const rows=(docs:unknown[],metadata=meta)=>({docs,metadata}) as never
const run=(range?:{from:string;through:string})=>prepareSavedTextArchive(db,'owner',secret,new AbortController().signal,()=>true,range)
beforeEach(()=>{vi.clearAllMocks();vi.stubGlobal('crypto',webcrypto);vi.stubGlobal('navigator',{onLine:true});user.uid='owner';user.emailVerified=true})
afterEach(()=>vi.unstubAllGlobals())
describe('encrypted Saved Messages text archive',()=>{
 it('uses bounded owner-only server reads, encrypts exact text/captions and excludes media metadata',async()=>{
  vi.mocked(getDocsFromServer).mockResolvedValue(rows([row(3,{text:'Caption 🌍\nSecond line',attachment:{ticketId:'note3',name:'private-secret.jpg',url:'https://secret.invalid'}}),row(2,{text:'',attachment:{ticketId:'note2',name:'blank.pdf'}}),row(1)]))
  const sealed=await run()
  const decoded=await decryptChatArchive(sealed,secret)
  expect(decoded).toContain('2 confirmed text notes or captions')
  expect(decoded).toContain('Note: Note 1')
  expect(decoded).toContain('File caption: Caption 🌍\n    Second line')
  expect(decoded).not.toMatch(/private-secret|blank.pdf|secret.invalid|note3/)
  expect(decoded.indexOf('Note: Note 1')).toBeLessThan(decoded.indexOf('File caption:'))
  expect(getDocsFromServer).toHaveBeenCalledTimes(2)
  expect(getDocsFromServer).toHaveBeenCalledWith([[db,'users','owner','notes'],['createdAt','desc'],['__name__','desc'],['limit',301]])
  await expect(decryptChatArchive(sealed,'different wrong passphrase')).rejects.toThrow()
 })
 it('marks newest 300 scanned records partial and does not include the sentinel',async()=>{
  vi.mocked(getDocsFromServer).mockResolvedValue(rows(Array.from({length:301},(_,i)=>row(300-i))))
  const text=await decryptChatArchive(await run(),secret)
  expect(text).toContain('300 confirmed text notes or captions')
  expect(text).toContain('Partial: older notes')
  expect(text).not.toContain('Note: Note 0\n')
 })
 it('uses exact local date boundaries, rejects out-of-range records',async()=>{
  const range={from:'2026-12-01',through:'2026-12-03'},bounds=exportDateBounds(range)!
  vi.mocked(getDocsFromServer).mockResolvedValue(rows([row(1,{createdAt:bounds.start})]))
  const text=await decryptChatArchive(await run(range),secret)
  expect(text).toContain('2026-12-01 through 2026-12-03')
  expect(getDocsFromServer).toHaveBeenCalledWith([[db,'users','owner','notes'],['createdAt','>=',bounds.start],['createdAt','<',bounds.end],['createdAt','desc'],['__name__','desc'],['limit',301]])
  vi.mocked(getDocsFromServer).mockResolvedValue(rows([row(1,{createdAt:bounds.end})]))
  await expect(run(range)).rejects.toThrow('could not be confirmed')
 })
 it.each([
  rows([row(1)],{...meta,fromCache:true}),
  rows([row(1,{}, {...meta,hasPendingWrites:true})]),
  rows([row(1,{attachment:{ticketId:'wrong'}})]),
  rows([row(1,{deletedAt:Timestamp.now()})]),
  rows([row(1),row(1)])
 ])('rejects invalid/unconfirmed snapshots before a second read',async snapshot=>{
  vi.mocked(getDocsFromServer).mockResolvedValue(snapshot)
  await expect(run()).rejects.toThrow()
  expect(getDocsFromServer).toHaveBeenCalledTimes(1)
 })
 it('refuses empty selections, changed contents and removed notes during encryption',async()=>{
  vi.mocked(getDocsFromServer).mockResolvedValueOnce(rows([row(1,{text:'',attachment:{ticketId:'note1'}})]))
  await expect(run()).rejects.toThrow('No confirmed saved text')
  vi.mocked(getDocsFromServer).mockResolvedValueOnce(rows([row(1)])).mockResolvedValueOnce(rows([]))
  await expect(run()).rejects.toThrow('Saved notes changed')
  vi.mocked(getDocsFromServer).mockResolvedValueOnce(rows([row(1)])).mockResolvedValueOnce(rows([row(1,{text:'new content'})]))
  await expect(run()).rejects.toThrow('Saved notes changed')
 })
 it('rejects identity changes and cancellation before further reads',async()=>{
  user.emailVerified=false
  await expect(run()).rejects.toThrow('cancelled')
  expect(getDocsFromServer).not.toHaveBeenCalled()
  user.emailVerified=true
  vi.mocked(getDocsFromServer).mockImplementationOnce(async()=>{user.uid='other';return rows([row(1)])})
  await expect(run()).rejects.toThrow('cancelled')
  user.uid='owner'
  const abort=new AbortController()
  vi.mocked(getDocsFromServer).mockImplementationOnce(async()=>{abort.abort();return rows([row(1)])})
  await expect(prepareSavedTextArchive(db,'owner',secret,abort.signal,()=>true)).rejects.toThrow('cancelled')
  expect(getDocsFromServer).toHaveBeenCalledTimes(2)
 })
})
