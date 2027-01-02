import {beforeEach,describe,expect,it,vi} from 'vitest'
import {getDocFromServer,getDocsFromServer,Timestamp} from 'firebase/firestore'
import {fetchGroupAdminActivity} from './groupAdminActivity'
vi.mock('firebase/firestore',async original=>({
 Timestamp:(await original<typeof import('firebase/firestore')>()).Timestamp,
 collection:vi.fn((...parts:unknown[])=>parts),doc:vi.fn((...parts:unknown[])=>parts),
 query:vi.fn((...parts:unknown[])=>parts),orderBy:vi.fn((...parts:unknown[])=>parts),limit:vi.fn(n=>['limit',n]),
 getDocFromServer:vi.fn(),getDocsFromServer:vi.fn()
}))
const db={} as never,metadata={fromCache:false,hasPendingWrites:false}
const snap=(data:unknown,meta=metadata)=>({metadata:meta,exists:()=>true,data:()=>data}) as never
const row=(id:string,data:unknown,meta=metadata)=>({id,metadata:meta,data:()=>data})
const rows=(docs:unknown[],meta=metadata)=>({docs,metadata:meta}) as never
const stamp=(ms:number)=>Timestamp.fromMillis(ms)
let memberIds=['owner','admin','peer'],adminIds=['owner','admin']
beforeEach(()=>{
 vi.clearAllMocks();memberIds=['owner','admin','peer'];adminIds=['owner','admin']
 vi.mocked(getDocFromServer).mockImplementation(async()=>snap({memberIds,adminIds}))
 vi.mocked(getDocsFromServer).mockResolvedValue(rows([]))
})
describe('group admin activity from existing records',()=>{
 it('merges actual server-stamped actions and excludes content, codes, withdrawn requests and former identities',async()=>{
  vi.mocked(getDocsFromServer).mockResolvedValueOnce(rows([
   row('peer',{status:'approved',requesterId:'peer',respondedAt:stamp(5000),respondedBy:'admin',code:'SECRET_CODE'}),
   row('stranger',{status:'declined',requesterId:'stranger',respondedAt:stamp(3000),respondedBy:'former'}),
   row('another',{status:'withdrawn',requesterId:'another',respondedAt:stamp(6000),respondedBy:'another'})
  ])).mockResolvedValueOnce(rows([
   row('m__reporter',{status:'reviewed',reviewedAt:stamp(4000),reviewedBy:'owner',reason:'PRIVATE_REASON',reporterUid:'reporter',messageId:'PRIVATE_MESSAGE'}),
   row('m2__reporter',{status:'dismissed',reviewedAt:stamp(2000),reviewedBy:'admin'})
  ])).mockResolvedValueOnce(rows([row('a',{createdAt:stamp(1000),createdBy:'owner',title:'PRIVATE_TITLE',body:'PRIVATE_BODY'})]))
  .mockResolvedValueOnce(rows([row('a',{archived:true,archivedAt:stamp(7000),archivedBy:'admin',body:'PRIVATE_BODY'})]))
  .mockResolvedValueOnce(rows([row('12345678-1234-1234-1234-123456789abc',{kind:'adminPromoted',actorId:'owner',subjectId:'peer',createdAt:stamp(8000)}),row('12345678-1234-1234-1234-123456789abd',{kind:'ownershipTransferred',actorId:'former',subjectId:'stranger',createdAt:stamp(9000)})]))
  vi.mocked(getDocsFromServer).mockResolvedValueOnce(rows([row('12345678-1234-1234-1234-123456789abe',{permission:'memberInvitePeople',actorId:'owner',before:false,after:true,createdAt:stamp(9500)})]))
  vi.mocked(getDocsFromServer).mockResolvedValueOnce(rows([row('12345678-1234-1234-1234-123456789abf',{actorId:'admin',before:false,after:true,createdAt:stamp(9600)})]))
  const result=await fetchGroupAdminActivity(db,'admin','grp',()=>true)
  expect(result.rows.map(r=>r.kind)).toEqual(['postingChanged','permissionChanged','ownershipTransferred','adminPromoted','announcementArchived','joinApproved','reportReviewed','joinDeclined','reportDismissed','announcementPublished'])
  expect(result.rows.find(r=>r.kind==='joinApproved')).toMatchObject({actorId:'admin',subjectId:'peer',at:5000})
  expect(result.rows.find(r=>r.kind==='joinDeclined')).toMatchObject({actorId:''})
  expect(result.rows.find(r=>r.kind==='joinDeclined')).not.toHaveProperty('subjectId')
  expect(JSON.stringify(result)).not.toMatch(/SECRET_CODE|PRIVATE_REASON|PRIVATE_MESSAGE|PRIVATE_TITLE|PRIVATE_BODY|stranger|former/)
  expect(result.possiblyMore).toBe(false)
  expect(getDocFromServer).toHaveBeenCalledTimes(2)
  expect(getDocsFromServer).toHaveBeenCalledTimes(10)
  expect(getDocsFromServer).toHaveBeenNthCalledWith(1,[[db,'groups','grp','joinRequests'],['respondedAt','desc'],['limit',20]])
  expect(getDocsFromServer).toHaveBeenNthCalledWith(2,[[db,'groups','grp','reports'],['reviewedAt','desc'],['limit',20]])
  expect(getDocsFromServer).toHaveBeenNthCalledWith(3,[[db,'groups','grp','announcements'],['createdAt','desc'],['limit',20]])
  expect(getDocsFromServer).toHaveBeenNthCalledWith(4,[[db,'groups','grp','announcements'],['archivedAt','desc'],['limit',20]])
  expect(getDocsFromServer).toHaveBeenNthCalledWith(5,[[db,'groups','grp','roleHistory'],['createdAt','desc'],['limit',20]])
  expect(getDocsFromServer).toHaveBeenNthCalledWith(6,[[db,'groups','grp','permissionHistory'],['createdAt','desc'],['limit',20]])
  expect(getDocsFromServer).toHaveBeenNthCalledWith(7,[[db,'groups','grp','postingHistory'],['createdAt','desc'],['limit',20]])
  expect(getDocsFromServer).toHaveBeenNthCalledWith(9,[[db,'groups','grp','infoHistory'],['createdAt','desc'],['limit',20]])
  expect(getDocsFromServer).toHaveBeenNthCalledWith(10,[[db,'groups','grp','avatarHistory'],['createdAt','desc'],['limit',20]])
  expect(getDocsFromServer).toHaveBeenNthCalledWith(8,[[db,'groups','grp','departureHistory'],['createdAt','desc'],['limit',20]])
  expect(result.rows[3]).toMatchObject({kind:'adminPromoted',actorId:'owner',subjectId:'peer'})
  expect(result.rows[2]).not.toHaveProperty('subjectId')
  expect(result.rows[1]).toMatchObject({kind:'permissionChanged',actorId:'owner',permissionChange:{field:'memberInvitePeople',before:false,after:true}})
  expect(result.rows[0]).toMatchObject({kind:'postingChanged',actorId:'admin',postingChange:{before:false,after:true}})
 })
 it('reports possible additional records when any capped collection has 20 rows',async()=>{
  vi.mocked(getDocsFromServer).mockResolvedValueOnce(rows(Array.from({length:20},(_,i)=>row('m'+i,{status:'withdrawn'}))))
  expect(await fetchGroupAdminActivity(db,'owner','grp',()=>true)).toEqual({rows:[],possiblyMore:true})
 })
 it('rejects nonadmins before querying and role loss during read',async()=>{
  await expect(fetchGroupAdminActivity(db,'peer','grp',()=>true)).rejects.toThrow('Administrator')
  expect(getDocsFromServer).not.toHaveBeenCalled()
  vi.mocked(getDocsFromServer).mockImplementationOnce(async()=>{adminIds=['owner'];return rows([])})
  await expect(fetchGroupAdminActivity(db,'admin','grp',()=>true)).rejects.toThrow('Administrator')
 })
 it('rejects cached or pending results and invalid decision records',async()=>{
  vi.mocked(getDocsFromServer).mockResolvedValueOnce(rows([],{...metadata,fromCache:true}))
  await expect(fetchGroupAdminActivity(db,'admin','grp',()=>true)).rejects.toThrow('not confirmed')
  vi.mocked(getDocsFromServer).mockResolvedValueOnce(rows([row('peer',{status:'approved',requesterId:'peer',respondedAt:1000,respondedBy:'admin'})]))
  await expect(fetchGroupAdminActivity(db,'admin','grp',()=>true)).rejects.toThrow('invalid')
  vi.mocked(getDocsFromServer).mockResolvedValueOnce(rows([row('peer',{status:'approved',requesterId:'different',respondedAt:stamp(1000),respondedBy:'admin'})]))
  await expect(fetchGroupAdminActivity(db,'admin','grp',()=>true)).rejects.toThrow('invalid')
 })
 it('rejects malformed permission history instead of displaying a claimed change',async()=>{
  for(let i=0;i<5;i++)vi.mocked(getDocsFromServer).mockResolvedValueOnce(rows([]))
  vi.mocked(getDocsFromServer).mockResolvedValueOnce(rows([row('12345678-1234-1234-1234-123456789abe',{permission:'adminOnly',actorId:'owner',before:false,after:true,createdAt:stamp(9500)})]))
  await expect(fetchGroupAdminActivity(db,'admin','grp',()=>true)).rejects.toThrow('Permission activity is invalid')
 })
 it('does not perform further confirmation after the panel or account changes',async()=>{
  let active=true
  vi.mocked(getDocsFromServer).mockImplementationOnce(async()=>{active=false;return rows([])})
  await expect(fetchGroupAdminActivity(db,'admin','grp',()=>active)).rejects.toThrow('cancelled')
  expect(getDocFromServer).toHaveBeenCalledTimes(1)
 })
})

it('rejects an impossible posting history no-op',async()=>{
 for(let i=0;i<6;i++)vi.mocked(getDocsFromServer).mockResolvedValueOnce(rows([]))
 vi.mocked(getDocsFromServer).mockResolvedValueOnce(rows([row('12345678-1234-1234-1234-123456789abf',{actorId:'admin',before:true,after:true,createdAt:stamp(9600)})]))
 await expect(fetchGroupAdminActivity(db,'admin','grp',()=>true)).rejects.toThrow('Posting activity is invalid')
})

it('anonymizes former members, preserves the precise departure kind and prior role, and rejects a forged kind',async()=>{
 for(let i=0;i<7;i++)vi.mocked(getDocsFromServer).mockResolvedValueOnce(rows([]))
 vi.mocked(getDocsFromServer).mockResolvedValueOnce(rows([row('12345678-1234-1234-1234-123456789abf',{kind:'memberRemoved',actorId:'admin',subjectId:'former-person',wasAdmin:false,createdAt:stamp(9000)}),row('12345678-1234-1234-1234-123456789abe',{kind:'memberLeft',actorId:'former-admin',subjectId:'former-admin',wasAdmin:true,createdAt:stamp(9500)})]))
 const result=await fetchGroupAdminActivity(db,'admin','grp',()=>true)
 expect(result.rows).toMatchObject([{kind:'memberLeft',actorId:'',departureWasAdmin:true},{kind:'memberRemoved',actorId:'admin',departureWasAdmin:false}])
 expect(result.rows.every(r=>!r.subjectId)).toBe(true)
 expect(JSON.stringify(result)).not.toMatch(/former-person|former-admin/)
 for(let i=0;i<7;i++)vi.mocked(getDocsFromServer).mockResolvedValueOnce(rows([]))
 vi.mocked(getDocsFromServer).mockResolvedValueOnce(rows([row('12345678-1234-1234-1234-123456789abf',{kind:'memberLeft',actorId:'admin',subjectId:'peer',wasAdmin:false,createdAt:stamp(9600)})]))
 await expect(fetchGroupAdminActivity(db,'admin','grp',()=>true)).rejects.toThrow('Departure activity is invalid')
})

it('shows only verified information-change flags and rejects a no-op record',async()=>{
 for(let i=0;i<8;i++)vi.mocked(getDocsFromServer).mockResolvedValueOnce(rows([]))
 vi.mocked(getDocsFromServer).mockResolvedValueOnce(rows([row('12345678-1234-1234-1234-123456789abc',{actorId:'former',nameChanged:true,descriptionChanged:false,createdAt:stamp(10000),privateText:'DO_NOT_COPY'})]))
 const result=await fetchGroupAdminActivity(db,'admin','grp',()=>true)
 expect(result.rows).toMatchObject([{kind:'infoChanged',actorId:'',infoChange:{nameChanged:true,descriptionChanged:false}}])
 expect(JSON.stringify(result)).not.toMatch(/DO_NOT_COPY|former/)
 for(let i=0;i<8;i++)vi.mocked(getDocsFromServer).mockResolvedValueOnce(rows([]))
 vi.mocked(getDocsFromServer).mockResolvedValueOnce(rows([row('12345678-1234-1234-1234-123456789abc',{actorId:'admin',nameChanged:false,descriptionChanged:false,createdAt:stamp(10000)})]))
 await expect(fetchGroupAdminActivity(db,'admin','grp',()=>true)).rejects.toThrow('Group information activity is invalid')
})

it('shows only server-confirmed private photo transitions, anonymizes prior members, and rejects false kinds',async()=>{
 for(let i=0;i<9;i++)vi.mocked(getDocsFromServer).mockResolvedValueOnce(rows([]))
 vi.mocked(getDocsFromServer).mockResolvedValueOnce(rows([row('12345678-1234-1234-1234-123456789abc',{actorId:'former',kind:'avatarRemoved',createdAt:stamp(10000),oldKey:'PRIVATE_PATH'}),row('12345678-1234-1234-1234-123456789abd',{actorId:'admin',kind:'avatarAdded',createdAt:stamp(9000)})]))
 const result=await fetchGroupAdminActivity(db,'admin','grp',()=>true)
 expect(result.rows).toMatchObject([{kind:'avatarRemoved',actorId:''},{kind:'avatarAdded',actorId:'admin'}])
 expect(JSON.stringify(result)).not.toMatch(/PRIVATE_PATH|former/)
 for(let i=0;i<9;i++)vi.mocked(getDocsFromServer).mockResolvedValueOnce(rows([]))
 vi.mocked(getDocsFromServer).mockResolvedValueOnce(rows([row('12345678-1234-1234-1234-123456789abc',{actorId:'admin',kind:'avatarUnchanged',createdAt:stamp(10000)})]))
 await expect(fetchGroupAdminActivity(db,'admin','grp',()=>true)).rejects.toThrow('Photo activity is invalid')
})
