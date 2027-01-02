import {afterEach,describe,expect,it,vi} from 'vitest'
import {changeGroupAvatar,fetchGroupAvatar,isGroupAvatarKey} from './groupAvatar'
const mock=vi.hoisted(()=>({group:{memberIds:['alice','bob'],adminIds:['alice'],avatarKey:''},update:vi.fn(),set:vi.fn(),fetch:vi.fn(),user:{uid:'alice',emailVerified:true,getIdToken:vi.fn(async()=> 'verified-test')}}))
vi.mock('firebase/auth',()=>({getAuth:()=>({currentUser:mock.user})}))
vi.mock('./firebase',()=>({firebaseApp:{},firestoreDb:{}}))
vi.mock('./wallpaperUpload',()=>({prepareWallpaper:async(file:File)=>({file,dataUrl:''})}))
vi.mock('firebase/firestore',()=>({doc:vi.fn((_db,...path)=>path),serverTimestamp:()=> 'server-time',runTransaction:async(_db:unknown,fn:(tx:unknown)=>Promise<unknown>)=>fn({get:async()=>({data:()=>mock.group}),update:mock.update,set:mock.set})}))
const newKey='12345678-1234-1234-1234-123456789abc.png'
const oldKey='22345678-1234-1234-1234-123456789abc.png'
describe('private group avatar client',()=>{
 afterEach(()=>{vi.unstubAllGlobals();vi.clearAllMocks();mock.group={memberIds:['alice','bob'],adminIds:['alice'],avatarKey:''}})
 it('publishes a real upload reference transactionally and cleans up only the replaced photo',async()=>{
  mock.group.avatarKey=oldKey
  mock.fetch.mockResolvedValueOnce(Response.json({success:true,avatarKey:newKey})).mockResolvedValueOnce(Response.json({success:true}))
  vi.stubGlobal('fetch',mock.fetch)
  const file=new File(['sample'],'group.png',{type:'image/png'})
  await changeGroupAvatar('alice','group1',file,oldKey)
  expect(mock.fetch).toHaveBeenNthCalledWith(1,expect.stringMatching(/\/group-avatar\/group1$/),expect.objectContaining({method:'POST',body:file,headers:{Authorization:'Bearer verified-test','Content-Type':'image/png'}}))
  expect(mock.update).toHaveBeenCalledWith(['groups','group1'],{avatarKey:newKey,lastAvatarEventId:expect.stringMatching(/^[a-f0-9-]{36}$/),updatedAt:'server-time'})
  const id=mock.update.mock.calls[0][1].lastAvatarEventId
  expect(mock.set).toHaveBeenCalledWith(['groups','group1','avatarHistory',id],{actorId:'alice',kind:'avatarReplaced',createdAt:'server-time'})
  expect(mock.fetch).toHaveBeenNthCalledWith(2,expect.stringMatching(newKey.replace('12345678','22345678')+'$'),expect.objectContaining({method:'DELETE'}))
 })
 it('cannot overwrite a newer photo or publish an arbitrary URL; cleans unused upload',async()=>{
  mock.group.avatarKey=oldKey
  mock.fetch.mockResolvedValueOnce(Response.json({success:true,avatarKey:newKey})).mockResolvedValueOnce(Response.json({success:true}))
  vi.stubGlobal('fetch',mock.fetch)
  await expect(changeGroupAvatar('alice','group1',new File(['sample'],'group.png',{type:'image/png'}),'')).rejects.toThrow('changed')
  expect(mock.update).not.toHaveBeenCalled()
  expect(mock.fetch).toHaveBeenLastCalledWith(expect.stringMatching(newKey+'$'),expect.objectContaining({method:'DELETE'}))
  expect(isGroupAvatarKey('https://example.com/avatar.png')).toBe(false)
 })
 it('downloads only authenticated image blobs and rejects an account mismatch',async()=>{
  mock.fetch.mockResolvedValueOnce(new Response('sample',{headers:{'content-type':'image/png'}}))
  vi.stubGlobal('fetch',mock.fetch)
  await expect(fetchGroupAvatar('alice','group1',newKey)).resolves.toMatchObject({type:'image/png',size:6})
  expect(mock.fetch).toHaveBeenCalledWith(expect.stringMatching(/\/group-avatar\/group1\//),expect.objectContaining({cache:'no-store',headers:{Authorization:'Bearer verified-test'}}))
  await expect(fetchGroupAvatar('bob','group1',newKey)).rejects.toThrow('Sign in')
 })
})
