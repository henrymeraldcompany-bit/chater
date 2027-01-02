import {textMomentPng} from '../test/textMomentPng'
import {addMomentTextMetadata,readMomentTextMetadata} from './momentTextMetadata'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import type {Firestore} from 'firebase/firestore'
import {doc,getDocFromServer,setDoc} from 'firebase/firestore'
import {createMomentPublish,prepareMomentFile,validateMomentFile,MOMENT_LIMIT,MOMENT_CONFIRMATION_NOTICE_MS} from './momentPublish'
import {uploadChaterMedia,privateMomentParts} from './media'
import {canMakeSmallerPhoto,makeSmallerPhoto,isEditedMomentPhoto} from './photoCompression'
vi.mock('./firebase',()=>({firebaseApp:null,firestoreDb:null}))
vi.mock('firebase/firestore',()=>({doc:vi.fn((_db,_collection,id)=>({id})),getDocFromServer:vi.fn(),setDoc:vi.fn(),serverTimestamp:()=> 'SERVER_TIME'}))
vi.mock('./photoCompression',()=>({canMakeSmallerPhoto:vi.fn(),makeSmallerPhoto:vi.fn(),isEditedMomentPhoto:vi.fn(()=>false)}))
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
 vi.mocked(isEditedMomentPhoto).mockReturnValue(false)
 vi.mocked(getDocFromServer).mockResolvedValue({exists:()=>false} as never)
 vi.mocked(setDoc).mockResolvedValue(undefined)
 vi.mocked(uploadChaterMedia).mockImplementation(async(_user,_file,opts)=>{
  const url='https://media.test/moment-media/alice/'+opts.momentId+'/file.jpg'
  vi.mocked(privateMomentParts).mockReturnValue({owner:'alice',id:opts.momentId!,file:'file.jpg'})
  return url
 })
})
afterEach(()=>{vi.useRealTimers();vi.restoreAllMocks()})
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

it('keeps one unresolved write and upload while server acknowledgement is delayed',async()=>{
 vi.useFakeTimers()
 let acknowledge!:()=>void
 vi.mocked(setDoc).mockImplementationOnce(()=>new Promise<void>(resolve=>{acknowledge=resolve}))
 const session=createMomentPublish(db,user,video,'caption'),complete=vi.fn()
 const pending=session.publish(signal(),active,status).then(complete)
 await vi.advanceTimersByTimeAsync(0)
 expect(setDoc).toHaveBeenCalledTimes(1)
 expect(session.hasCommitAttempted()).toBe(true)
 await vi.advanceTimersByTimeAsync(MOMENT_CONFIRMATION_NOTICE_MS)
 expect(status).toHaveBeenLastCalledWith('Waiting for confirmation…')
 expect(complete).not.toHaveBeenCalled()
 await expect(session.publish(signal(),active,status)).rejects.toThrow(/already being shared/)
 expect(uploadChaterMedia).toHaveBeenCalledTimes(1)
 expect(setDoc).toHaveBeenCalledTimes(1)
 await vi.advanceTimersByTimeAsync(60000)
 expect(complete).not.toHaveBeenCalled()
 acknowledge();await pending
 expect(complete).toHaveBeenCalledTimes(1)
 expect(vi.getTimerCount()).toBe(0)
})
it('keeps the uploaded file for an actual delayed write failure and retries the same row',async()=>{
 vi.useFakeTimers()
 let reject!: (error:Error)=>void
 vi.mocked(setDoc).mockImplementationOnce(()=>new Promise<void>((_resolve,r)=>{reject=r}))
 const session=createMomentPublish(db,user,video,'caption')
 const pending=session.publish(signal(),active,status)
 const result=expect(pending).rejects.toThrow(/Permission denied/)
 await vi.advanceTimersByTimeAsync(MOMENT_CONFIRMATION_NOTICE_MS)
 expect(status).toHaveBeenLastCalledWith('Waiting for confirmation…')
 reject(Error('Permission denied'))
 await result;expect(vi.getTimerCount()).toBe(0)
 await session.publish(signal(),active,status)
 expect(uploadChaterMedia).toHaveBeenCalledTimes(1)
 expect(setDoc).toHaveBeenCalledTimes(2)
 expect(setDoc).toHaveBeenNthCalledWith(2,...vi.mocked(setDoc).mock.calls[0])
})
it('suppresses late waiting updates when the account changes, without racing the queued write',async()=>{
 vi.useFakeTimers()
 let acknowledge!:()=>void
 vi.mocked(setDoc).mockImplementationOnce(()=>new Promise<void>(resolve=>{acknowledge=resolve}))
 const controller=new AbortController()
 let current=true
 const session=createMomentPublish(db,user,video,'caption')
 const pending=session.publish(controller.signal,()=>current,status)
 const result=expect(pending).rejects.toThrow()
 await vi.advanceTimersByTimeAsync(0)
 current=false;controller.abort()
 await vi.advanceTimersByTimeAsync(MOMENT_CONFIRMATION_NOTICE_MS)
 expect(status).not.toHaveBeenCalledWith('Waiting for confirmation…')
 expect(setDoc).toHaveBeenCalledTimes(1)
 expect(vi.getTimerCount()).toBe(0)
 acknowledge();await result
})

it('publishes an audio Moment with unmodified bytes, correct media type and same-id retry',async()=>{
 const audio=new File(['synthetic voice'],'voice.webm',{type:'audio/webm'})
 vi.mocked(setDoc).mockRejectedValueOnce(Error('Interrupted'))
 const session=createMomentPublish(db,user,audio,' Voice caption ')
 await expect(session.publish(signal(),active,status)).rejects.toThrow('Interrupted')
 expect(makeSmallerPhoto).not.toHaveBeenCalled()
 const [,file,options]=vi.mocked(uploadChaterMedia).mock.calls[0]
 expect(file).toBe(audio);expect(options.category).toBe('moment')
 expect(setDoc).toHaveBeenCalledWith({id:options.momentId},expect.objectContaining({uid:'alice',mediaType:'audio',caption:'Voice caption',expiresAt:options.expiresAt}))
 await session.publish(signal(),active,status)
 expect(uploadChaterMedia).toHaveBeenCalledTimes(1)
 expect(setDoc).toHaveBeenNthCalledWith(2,...vi.mocked(setDoc).mock.calls[0])
})

it('uploads the exact already edited preview without a second lossy conversion',async()=>{
 vi.mocked(isEditedMomentPhoto).mockImplementation(file=>file===compact)
 expect(await prepareMomentFile(compact,signal())).toBe(compact)
 await createMomentPublish(db,user,compact,'edited').publish(signal(),active,status)
 expect(makeSmallerPhoto).not.toHaveBeenCalled()
 expect(uploadChaterMedia).toHaveBeenCalledWith(user,compact,expect.anything())
 expect(status.mock.calls.flat()).toEqual(['Uploading to storage…','Confirming Moment…'])
})

it('sends an accessible text PNG unchanged and exposes no extra text database field',async()=>{
 const text='Synthetic UTF-8 😊\n\nSecond line'
 const png=new File([await addMomentTextMetadata(textMomentPng(),text)],'chater-text-moment.png',{type:'image/png'})
 const session=createMomentPublish(db,user,png,'')
 await session.publish(signal(),active,status)
 const uploaded=vi.mocked(uploadChaterMedia).mock.calls[0][1]
 expect(uploaded).toBe(png);expect(await readMomentTextMetadata(uploaded)).toBe(text)
 expect(makeSmallerPhoto).not.toHaveBeenCalled()
 const record=vi.mocked(setDoc).mock.calls[0][1]
 expect(Object.keys(record).sort()).toEqual(['caption','createdAt','displayName','expiresAt','mediaType','mediaUrl','uid'])
 expect(record).toHaveProperty('caption','');expect(JSON.stringify(record)).not.toContain(text)
})

it('shares the exact locally lossless PNG without changing the media type, and retains the source when the PNG is already efficient',async()=>{
 const image=new File([new Uint8Array(800000)],'screen.png',{type:'image/png'})
 const packed=new File([new Uint8Array(400000)],'screen.png',{type:'image/png'})
 vi.mocked(canMakeSmallerPhoto).mockReturnValue(true)
 vi.mocked(makeSmallerPhoto).mockResolvedValueOnce(packed)
 const s=createMomentPublish(db,user,image,'Screenshot')
 await s.publish(signal(),active,status)
 expect(vi.mocked(uploadChaterMedia).mock.calls[0][1]).toBe(packed)
 expect(setDoc).toHaveBeenCalledWith(expect.anything(),expect.objectContaining({mediaType:'image',caption:'Screenshot'}))
 vi.mocked(makeSmallerPhoto).mockRejectedValueOnce(Error('PNG is already efficiently compressed.'))
 expect(await prepareMomentFile(image,signal())).toBe(image)
})
