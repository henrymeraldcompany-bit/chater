import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import type {Firestore} from 'firebase/firestore'
import {doc,getDocFromServer,setDoc} from 'firebase/firestore'
import {createMomentPublish,prepareMomentFile,validateMomentFile,MOMENT_LIMIT} from './momentPublish'
import {uploadChaterMedia,privateMomentParts} from './media'
import {canMakeSmallerPhoto,makeSmallerPhoto} from './photoCompression'
vi.mock('./firebase',()=>({firebaseApp:null,firestoreDb:null}))
vi.mock('firebase/firestore',()=>({doc:vi.fn((_db,_collection,id)=>({id})),getDocFromServer:vi.fn(),setDoc:vi.fn(),serverTimestamp:()=> 'SERVER_TIME'}))
vi.mock('./photoCompression',()=>({canMakeSmallerPhoto:vi.fn(),makeSmallerPhoto:vi.fn()}))
vi.mock('./media',()=>({uploadChaterMedia:vi.fn(),privateMomentParts:vi.fn()}))
const db={} as Firestore
const user={uid:'alice',displayName:'Alice',getIdToken:vi.fn(async()=> 'TOKEN')}
const original=new File([new Uint8Array(2*1024*1024)],'photo.jpg',{type:'image/jpeg'})
const compact=new File([new Uint8Array(350000)],'photo.jpg',{type:'image/jpeg'})
const video=new File(['video'],'clip.mp4',{type:'video/mp4'})
const active=()=>true
const signal=()=>new AbortController().signal
const status=vi.fn()
beforeEach(()=>{
 vi.resetAllMocks()
 vi.mocked(doc).mockImplementation(((_db:unknown,_collection:string,id:string)=>({id})) as never)
 vi.mocked(canMakeSmallerPhoto).mockImplementation(item=>item.file.type==='image/jpeg')
 vi.mocked(makeSmallerPhoto).mockResolvedValue(compact)
 vi.mocked(getDocFromServer).mockResolvedValue({exists:()=>false} as never)
 vi.mocked(setDoc).mockResolvedValue(undefined)
 vi.mocked(uploadChaterMedia).mockImplementation(async(_user,_file,opts)=>{
  const url='https://media.test/moment-media/alice/'+opts.momentId+'/file.jpg'
  vi.mocked(privateMomentParts).mockReturnValue({owner:'alice',id:opts.momentId!,file:'file.jpg'})
  return url
 })
})
afterEach(()=>vi.restoreAllMocks())
it('validates supported content and size before any network use',()=>{
 expect(()=>validateMomentFile(new File([],'empty.jpg',{type:'image/jpeg'}))).toThrow(/50 MB/)
 expect(()=>validateMomentFile(new File(['text'],'wrong.txt',{type:'text/plain'}))).toThrow(/supported/)
 expect(()=>validateMomentFile(new File([new Uint8Array(MOMENT_LIMIT+1)],'big.mp4',{type:'video/mp4'}))).toThrow(/50 MB/)
 expect(uploadChaterMedia).not.toHaveBeenCalled()
})
it('uploads an automatically optimized photo and confirms the fresh Moment with no extra server read',async()=>{
 const s=createMomentPublish(db,user,original,' Caption ')
 await s.publish(signal(),active,status)
 expect(makeSmallerPhoto).toHaveBeenCalledWith(original,expect.any(AbortSignal))
 expect(uploadChaterMedia).toHaveBeenCalledTimes(1)
 const [owner,file,options]=vi.mocked(uploadChaterMedia).mock.calls[0]
 expect(owner).toEqual(user);expect(file).toBe(compact);expect(options.category).toBe('moment')
 expect(setDoc).toHaveBeenCalledWith({id:options.momentId},expect.objectContaining({uid:'alice',mediaType:'image',caption:'Caption',expiresAt:options.expiresAt}))
 expect(getDocFromServer).not.toHaveBeenCalled()
 expect(status.mock.calls.flat()).toEqual(['Optimizing photo…','Uploading to storage…','Confirming Moment…'])
})
it('retains unsupported/motion JPEG or unavailable encoding and never compresses video',async()=>{
 vi.mocked(makeSmallerPhoto).mockRejectedValueOnce(Error('Motion photo'))
 expect(await prepareMomentFile(original,signal())).toBe(original)
 expect(await prepareMomentFile(video,signal())).toBe(video)
 expect(makeSmallerPhoto).toHaveBeenCalledTimes(1)
})
it('retries the exact same prepared file and Moment ID after failed Firestore confirmation',async()=>{
 vi.mocked(setDoc).mockRejectedValueOnce(Error('Network interrupted'))
 const s=createMomentPublish(db,user,original,'caption')
 await expect(s.publish(signal(),active,status)).rejects.toThrow(/Network/)
 expect(s.hasUploaded()).toBe(true)
 expect(s.hasCommitAttempted()).toBe(true)
 expect(s.matches('alice',original,'caption')).toBe(true)
 expect(s.matches('bob',original,'caption')).toBe(false)
 expect(s.matches('alice',video,'caption')).toBe(false)
 await s.publish(signal(),active,status)
 expect(uploadChaterMedia).toHaveBeenCalledTimes(1)
 expect(setDoc).toHaveBeenCalledTimes(2)
 expect(setDoc).toHaveBeenNthCalledWith(2,...vi.mocked(setDoc).mock.calls[0])
})
it('recognizes the exact committed Moment after a lost acknowledgement instead of sending twice',async()=>{
 vi.mocked(setDoc).mockRejectedValueOnce(Error('Lost acknowledgement'))
 const s=createMomentPublish(db,user,video,'caption')
 await expect(s.publish(signal(),active,status)).rejects.toThrow(/Lost/)
 const row=vi.mocked(setDoc).mock.calls[0][1]
 vi.mocked(getDocFromServer).mockResolvedValueOnce({exists:()=>true,data:()=>row,metadata:{fromCache:false,hasPendingWrites:false}} as never)
 await s.publish(signal(),active,status)
 expect(uploadChaterMedia).toHaveBeenCalledTimes(1)
 expect(setDoc).toHaveBeenCalledTimes(1)
})
it('rejects a changed account after upload and never writes to Firestore',async()=>{
 let current=true
 vi.mocked(uploadChaterMedia).mockImplementationOnce(async(_user,_file,opts)=>{
  current=false;vi.mocked(privateMomentParts).mockReturnValue({owner:'alice',id:opts.momentId!,file:'file.jpg'})
  return 'https://media.test/moment-media/alice/'+opts.momentId+'/file.jpg'
 })
 const s=createMomentPublish(db,user,video,'caption')
 await expect(s.publish(signal(),()=>current,status)).rejects.toThrow(/Account changed/)
 expect(setDoc).not.toHaveBeenCalled()
})
it('stops an unfinished optimization without sending the original or writing a Moment',async()=>{
 const controller=new AbortController()
 vi.mocked(makeSmallerPhoto).mockImplementationOnce(async()=>{controller.abort();throw new DOMException('Aborted','AbortError')})
 await expect(createMomentPublish(db,user,original,'caption').publish(controller.signal,active,status)).rejects.toMatchObject({name:'AbortError'})
 expect(uploadChaterMedia).not.toHaveBeenCalled();expect(setDoc).not.toHaveBeenCalled()
})
it('shows actual storage upload progress before final database confirmation',async()=>{
 vi.mocked(uploadChaterMedia).mockImplementationOnce(async(_user,_file,opts)=>{
  opts.onProgress?.(18);opts.onProgress?.(99)
  expect(setDoc).not.toHaveBeenCalled()
  vi.mocked(privateMomentParts).mockReturnValue({owner:'alice',id:opts.momentId!,file:'file.jpg'})
  return 'https://media.test/moment-media/alice/'+opts.momentId+'/file.jpg'
 })
 await createMomentPublish(db,user,video,'caption').publish(signal(),active,status)
 expect(status.mock.calls.flat()).toEqual(['Uploading to storage…','Uploading to storage… 18%','Uploading to storage… 99%','Confirming Moment…'])
})
