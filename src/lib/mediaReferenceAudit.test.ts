import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest'
import {getAuth} from 'firebase/auth'
import {getDocFromServer,getDocsFromServer,limit,where} from 'firebase/firestore'
import {checkMediaReferences,classifyMediaReference,MEDIA_REFERENCE_LIMIT} from './mediaReferenceAudit'
import {CHATER_MEDIA_BASE_URL as base} from './media'
vi.mock('./firebase',()=>({firebaseApp:{}}))
vi.mock('firebase/auth',()=>({getAuth:vi.fn()}))
vi.mock('firebase/firestore',()=>({collection:vi.fn((...parts)=>parts.slice(1).join('/')),doc:vi.fn((...parts)=>parts.slice(1).join('/')),query:vi.fn((...parts)=>parts),limit:vi.fn(n=>n),where:vi.fn((...parts)=>parts),getDocFromServer:vi.fn(),getDocsFromServer:vi.fn()}))
const uid='member',db={} as never
const meta={fromCache:false,hasPendingWrites:false}
const doc=(id:string,data:Record<string,unknown>,metadata=meta)=>({id,metadata,exists:()=>true,data:()=>data})
const snap=(docs:ReturnType<typeof doc>[],metadata=meta)=>({docs,metadata})
const url=(p:string)=>base+'/media/users/'+uid+'/'+p
const future=Date.now()+3600000
const privateMoment=base+'/moment-media/'+uid+'/m/12345678-1234-1234-1234-123456789abc.jpg'
const legacy='https://res.cloudinary.com/amzak6nf/image/upload/v123/chater/profiles/member/avatar.jpg'
const user={uid,emailVerified:true},auth={currentUser:user as typeof user|null}
beforeEach(()=>{
 vi.clearAllMocks();auth.currentUser=user;vi.mocked(getAuth).mockReturnValue(auth as never)
 vi.mocked(getDocFromServer).mockResolvedValue(doc(uid,{uid,photoURL:legacy,preferences:{wallpaperImageUrl:url('wallpapers/general/bg.jpg')}}) as never)
 vi.mocked(getDocsFromServer).mockImplementation(async ref=>(JSON.stringify(ref).includes('chatPreferences')?snap([doc('thread',{imageUrl:url('wallpapers/chats/thread/bg.jpg')})]):snap([doc('m',{uid,mediaUrl:privateMoment,expiresAt:future}),doc('old',{uid,mediaUrl:url('moments/legacy-old.jpg'),expiresAt:future})])) as never)
})
afterEach(()=>vi.unstubAllGlobals())
describe('owner-only media reference classification',()=>{
 it('distinguishes present R2 references, mapped historic IDs and public older Moments without hitting any URL',()=>{
  const network=vi.fn();vi.stubGlobal('fetch',network)
  expect(classifyMediaReference(legacy,uid,'profile')).toBe('mapped')
  expect(classifyMediaReference(url('profile/avatar.jpg'),uid,'profile')).toBe('current')
  expect(classifyMediaReference('https://chater-r2-test.henrymeraldcompany.workers.dev/media/users/member/profile/p.jpg',uid,'profile')).toBe('mapped')
  expect(classifyMediaReference(privateMoment,uid,'moment','m')).toBe('current')
  expect(classifyMediaReference(privateMoment,uid,'moment','other')).toBe('review')
  expect(classifyMediaReference(url('moments/legacy-old.jpg'),uid,'moment','old')).toBe('publicMoment')
  expect(classifyMediaReference('https://res.cloudinary.com/amzak6nf/image/upload/v123/chater/moments/member/m.jpg',uid,'moment','old')).toBe('publicMoment')
  expect(network).not.toHaveBeenCalled()
 })
 it('rejects unexpected owner, location, protocol, encoded separator and credentials',()=>{
  for(const v of [base+'/media/users/other/profile/p.jpg',url('wallpapers/general/p.jpg'),url('profile/p%2Fq.jpg'),url('profile/%2e%2e/p.jpg'),url('profile/p.jpg')+'?token=x','https://other.test/p.jpg','https://user:pass@'+new URL(base).host+'/media/users/member/profile/p.jpg','javascript:alert(1)',42])expect(classifyMediaReference(v,uid,'profile')).toBe('review')
  expect(classifyMediaReference(url('wallpapers/chats/other/bg.jpg'),uid,'chat','thread')).toBe('review')
  expect(classifyMediaReference('',uid,'profile')).toBeNull()
  expect(classifyMediaReference('',uid,'moment','m')).toBe('review')
 })
 it('scans only own exact queries and produces aggregate counts, no personal data or URLs',async()=>{
  const result=await checkMediaReferences(db,uid,()=>true)
  expect(getDocFromServer).toHaveBeenCalledWith('users/member')
  expect(getDocsFromServer).toHaveBeenCalledTimes(2)
  expect(where).toHaveBeenCalledWith('uid','==',uid)
  expect(where).toHaveBeenCalledWith('expiresAt','>',expect.any(Number))
  expect(result.momentScope).toBe('active');expect(result.momentCutoff).toBeGreaterThan(0)
  expect(limit).toHaveBeenNthCalledWith(1,MEDIA_REFERENCE_LIMIT+1)
  expect(limit).toHaveBeenNthCalledWith(2,MEDIA_REFERENCE_LIMIT+1)
  expect(result.profile.counts.mapped).toBe(1)
  expect(result.wallpaper.counts.current).toBe(1)
  expect(result.chats.counts.current).toBe(1)
  expect(result.moments.counts).toEqual({current:1,mapped:0,publicMoment:1,review:0})
  expect(JSON.stringify(result)).not.toMatch(/https:|member|thread|avatar.jpg/)
 })
 it('checks only 50 entries and labels a partial listing',async()=>{
  vi.mocked(getDocsFromServer).mockResolvedValueOnce(snap(Array.from({length:51},(_,i)=>doc('x'+i,{imageUrl:'https://other.test/p'}))) as never)
  const result=await checkMediaReferences(db,uid,()=>true)
  expect(result.chats.scanned).toBe(50);expect(result.chats.partial).toBe(true);expect(result.chats.counts.review).toBe(50)
 })
 it('keeps the active query cutoff and separately allows an explicitly historical sample',async()=>{
  const cutoff=Date.now()
  const expired=Array.from({length:50},(_,i)=>doc('a'+i,{uid,mediaUrl:url('moments/old.jpg'),expiresAt:cutoff-1}))
  const current=doc('z',{uid,mediaUrl:url('moments/legacy-old.jpg'),expiresAt:future})
  vi.mocked(getDocsFromServer).mockResolvedValueOnce(snap([]) as never).mockResolvedValueOnce(snap([current]) as never)
  const active=await checkMediaReferences(db,uid,()=>true,'active')
  expect(active.moments.scanned).toBe(1);expect(active.moments.counts.publicMoment).toBe(1)
  vi.mocked(where).mockClear()
  vi.mocked(getDocsFromServer).mockResolvedValueOnce(snap([]) as never).mockResolvedValueOnce(snap([...expired,current]) as never)
  const history=await checkMediaReferences(db,uid,()=>true,'historical')
  expect(history.momentScope).toBe('historical');expect(history.momentCutoff).toBeNull()
  expect(history.moments.scanned).toBe(50);expect(history.moments.partial).toBe(true)
  expect(where).not.toHaveBeenCalledWith('expiresAt','>',expect.any(Number))
  vi.mocked(getDocsFromServer).mockResolvedValueOnce(snap([]) as never).mockResolvedValueOnce(snap([expired[0]]) as never)
  await expect(checkMediaReferences(db,uid,()=>true,'active')).rejects.toThrow('Moments could not be confirmed.')
 })
 it('fails closed when owner, profile, server confirmation or Moment identity is wrong',async()=>{
  await expect(checkMediaReferences(db,'other',()=>true)).rejects.toThrow()
  expect(getDocFromServer).not.toHaveBeenCalled()
  vi.mocked(getDocFromServer).mockResolvedValueOnce(doc(uid,{uid:'other'}) as never)
  await expect(checkMediaReferences(db,uid,()=>true)).rejects.toThrow()
  expect(getDocsFromServer).not.toHaveBeenCalled()
  vi.mocked(getDocsFromServer).mockResolvedValueOnce(snap([],{...meta,fromCache:true}) as never)
  await expect(checkMediaReferences(db,uid,()=>true)).rejects.toThrow()
  vi.mocked(getDocsFromServer).mockResolvedValueOnce(snap([]) as never).mockResolvedValueOnce(snap([doc('m',{uid:'other',mediaUrl:privateMoment})]) as never)
  await expect(checkMediaReferences(db,uid,()=>true)).rejects.toThrow()
 })
 it('does not continue reads after account switch or cancellation',async()=>{
  vi.mocked(getDocFromServer).mockImplementationOnce(async()=>{auth.currentUser={uid:'other',emailVerified:true};return doc(uid,{uid}) as never})
  await expect(checkMediaReferences(db,uid,()=>true)).rejects.toThrow()
  expect(getDocsFromServer).not.toHaveBeenCalled()
  auth.currentUser=user
  let running=true
  vi.mocked(getDocsFromServer).mockImplementationOnce(async()=>{running=false;return snap([]) as never})
  await expect(checkMediaReferences(db,uid,()=>running)).rejects.toThrow()
  expect(getDocsFromServer).toHaveBeenCalledTimes(1)
 })
})
