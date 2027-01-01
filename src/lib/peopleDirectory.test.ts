import {beforeEach,describe,expect,it,vi} from 'vitest'
import {getDocsFromServer,getDocFromServer,type Firestore} from 'firebase/firestore'
import {canScanMorePeople,directoryProfile,mergePeopleResults,peopleSearchTerm,scanMorePeople,searchPeople,type DirectorySearch} from './peopleDirectory'
vi.mock('firebase/firestore',()=>({
 collection:vi.fn((_db,...p)=>p),doc:vi.fn((_db,...p)=>p),documentId:()=> '__name__',
 orderBy:vi.fn((...p)=>['order',...p]),where:vi.fn((...p)=>['where',...p]),limit:vi.fn(n=>['limit',n]),startAfter:vi.fn(id=>['after',id]),query:vi.fn((...p)=>p),
 getDocsFromServer:vi.fn(),getDocFromServer:vi.fn()
}))
const meta={fromCache:false,hasPendingWrites:false},db={} as Firestore,current=()=>true
const doc=(id:string,name:string,username='user_'+id)=>({id,metadata:meta,exists:()=>true,data:()=>({uid:id,displayName:name,username,photoURL:'https://example.invalid/photo.png',email:'not-exposed'})})
const page=(docs:unknown[]=[])=>({metadata:meta,docs} as never)
const missing={exists:()=>false,data:()=>undefined,metadata:meta} as never
const reads=vi.mocked(getDocsFromServer),exact=vi.mocked(getDocFromServer)
beforeEach(()=>{vi.clearAllMocks();reads.mockReset().mockResolvedValue(page());exact.mockReset().mockResolvedValue(missing)})
describe('bounded directory search',()=>{
 it('uses ranked indexed queries, not collection-only reads; deduplicates and strips private fields',async()=>{
  const member=doc('one','Ada Lovelace','ada_lovelace'),duplicate=doc('two','Adanna','adanna')
  reads.mockResolvedValueOnce(page([member,duplicate,...Array.from({length:19},(_,i)=>doc('more'+i,'Ada '+i))])).mockResolvedValueOnce(page([member,duplicate]))
  const result=await searchPeople(db,'self','ada',current)
  expect(reads).toHaveBeenCalledTimes(2)
  expect(reads.mock.calls.map(([q])=>q)).toEqual([
   [['users'],['where','displayNameLower','>=','ada'],['where','displayNameLower','<','adb'],['order','displayNameLower'],['limit',21]],
   [['users'],['where','usernameLower','>=','ada'],['where','usernameLower','<','adb'],['order','usernameLower'],['limit',21]]
  ])
  expect(result.prefixLimited).toBe(true);expect(result.pages).toBe(0)
  expect(result.results.filter(x=>x.uid==='one')).toHaveLength(1)
  expect(result.results.some(x=>'email' in x)).toBe(false)
  expect(canScanMorePeople(result)).toBe(true)
 })
 it('keeps legacy substring matching with one automatic bounded page, explicit cursor and sentinel',async()=>{
  const rows=Array.from({length:41},(_,i)=>doc(String(i).padStart(2,'0'),i===8?'Mee Maw':'Other'))
  reads.mockResolvedValueOnce(page()).mockResolvedValueOnce(page(rows))
  const first=await searchPeople(db,'self','e m',current)
  expect(first.results.map(x=>x.uid)).toEqual(['08']);expect(first.cursor).toBe('39');expect(first.pages).toBe(1)
  expect(reads.mock.calls[1][0]).toEqual([['users'],['order','__name__'],['limit',41]])
  reads.mockResolvedValueOnce(page([doc('40','More Maw'),doc('41','Free Member')]))
  const second=await scanMorePeople(db,'self',first,current)
  expect(reads.mock.calls[2][0]).toEqual([['users'],['order','__name__'],['after','39'],['limit',41]])
  expect(second.results.map(x=>x.uid).sort()).toEqual(['08','40','41'])
  expect(canScanMorePeople(second)).toBe(false)
 })
 it('exact username claim finds an older unindexed profile without scanning the directory',async()=>{
  exact.mockResolvedValueOnce({exists:()=>true,metadata:meta,data:()=>({uid:'legacy'})} as never).mockResolvedValueOnce(doc('legacy','Old Profile','legacy_one') as never)
  const result=await searchPeople(db,'self','legacy_one',current)
  expect(result.results[0]?.uid).toBe('legacy');expect(result.pages).toBe(0)
  expect(exact.mock.calls.map(([ref])=>ref)).toEqual([['usernames','legacy_one'],['users','legacy']]);expect(reads).toHaveBeenCalledTimes(2)
 })
 it('does not trust an index-matched malformed/foreign UID, handles Unicode and rejects unreadable input',()=>{
  expect(peopleSearchTerm('  @ＡＤＡ   Lovelace  ')).toBe('ada lovelace')
  expect(peopleSearchTerm('🧑🏽')).toBe('🧑🏽');expect(peopleSearchTerm('x\ud800')).toBe('');expect(peopleSearchTerm('x'.repeat(51))).toBe('')
  expect(directoryProfile('foreign',{uid:'wrong',username:'someone'},'self')).toBeNull()
  expect(directoryProfile('self',{uid:'self',username:'myself'},'self')).toBeNull()
  expect(directoryProfile('old',{username:' Old_User ',photoURL:'data:invalid'},'self')).toEqual({uid:'old',username:'old_user',displayName:'old_user',photoURL:''})
  expect(mergePeopleResults([],Array.from({length:110},(_,i)=>({uid:'u'+i,username:'ada_'+i,displayName:'Ada',photoURL:''})),'ada')).toHaveLength(100)
 })
 it('ends bounded scan after five pages; rejects wrong account, cached or cancelled reads without progressing',async()=>{
  const base:DirectorySearch={owner:'self',term:'a',results:[],cursor:'x',pages:4,exhausted:false,prefixLimited:false}
  reads.mockResolvedValueOnce(page(Array.from({length:41},(_,i)=>doc('z'+String(i).padStart(2,'0'),'Other'))))
  const next=await scanMorePeople(db,'self',base,current);expect(next.pages).toBe(5);expect(canScanMorePeople(next)).toBe(false)
  await expect(scanMorePeople(db,'self',next,current)).rejects.toThrow('No further')
  await expect(scanMorePeople(db,'another',base,current)).rejects.toThrow('No further')
  reads.mockResolvedValueOnce({metadata:{fromCache:true,hasPendingWrites:false},docs:[]} as never)
  await expect(scanMorePeople(db,'self',base,current)).rejects.toThrow('Unconfirmed')
  let live=true
  reads.mockImplementationOnce(async()=>{live=false;return page()})
  await expect(scanMorePeople(db,'self',base,()=>live)).rejects.toMatchObject({name:'AbortError'})
  expect(base.pages).toBe(4)
 })
})
