import {act,cleanup,renderHook,waitFor} from '@testing-library/react'
import {afterEach,describe,expect,it,vi} from 'vitest'
import {CHATER_MEDIA_BASE_URL,loadPrivateMoment,privateMomentParts,uploadChaterMedia} from './media'
import {usePrivateMoment} from './usePrivateMoment'
const url=CHATER_MEDIA_BASE_URL+'/moment-media/alice/moment1/12345678-1234-1234-1234-123456789abc.jpg'
const user={uid:'bob',getIdToken:vi.fn(async()=> 'TEST_TOKEN')}
const entry={id:'moment1',uid:'alice',mediaUrl:url,expiresAt:Date.now()+3600000}
describe('private Moment viewer',()=>{
 afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.restoreAllMocks()})
 it('does not fetch before requested, uses only token-header authenticated no-store reads, revokes on close or change',async()=>{
  const mockFetch=vi.fn(async()=>new Response('picture',{headers:{'content-type':'image/jpeg'}}))
  vi.stubGlobal('fetch',mockFetch);vi.stubGlobal('URL',class extends URL {static createObjectURL=vi.fn(()=> 'blob:private-test');static revokeObjectURL=vi.fn()})
  const {result,rerender,unmount}=renderHook(({requested})=>usePrivateMoment(user,'bob',entry,requested),{initialProps:{requested:false}})
  expect(mockFetch).not.toHaveBeenCalled()
  rerender({requested:true});await waitFor(()=>expect(result.current.url).toBe('blob:private-test'))
  expect(mockFetch).toHaveBeenCalledWith(url,expect.objectContaining({headers:{Authorization:'Bearer TEST_TOKEN'},cache:'no-store',redirect:'error',signal:expect.any(AbortSignal)}))
  rerender({requested:false});expect(result.current.url).toBe('')
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:private-test');unmount()
 })
 it('rejects wrong document, foreign host, query and owner without sending token',async()=>{
  const fetch=vi.fn();vi.stubGlobal('fetch',fetch)
  for(const candidate of [url.replace('moment1','wrong'),url.replace('alice','cathy'),url.replace(CHATER_MEDIA_BASE_URL,'https://evil.test'),url+'?token=x']){
   await expect(loadPrivateMoment(user,candidate,'alice','moment1',new AbortController().signal)).rejects.toThrow()
  }
  expect(fetch).not.toHaveBeenCalled()
  expect(privateMomentParts(url)?.id).toBe('moment1')
 })
 it('cancels pending bytes on account switch and ignores late grants',async()=>{
  let resolve!:(v:Response)=>void
  vi.stubGlobal('fetch',vi.fn(()=>new Promise<Response>(r=>{resolve=r})))
  const create=vi.fn(()=> 'blob:late');vi.stubGlobal('URL',class extends URL {static createObjectURL=create;static revokeObjectURL=vi.fn()})
  const {result,rerender}=renderHook(({uid})=>usePrivateMoment(user,uid,entry,true),{initialProps:{uid:'bob'}})
  await waitFor(()=>expect(resolve).toBeTypeOf('function'))
  rerender({uid:'cathy'})
  await act(async()=>resolve(new Response('picture',{headers:{'content-type':'image/jpeg'}})))
  expect(create).not.toHaveBeenCalled();expect(result.current.url).toBe('');expect(result.current.error).toBe(true)
 })
 it('uses a preassigned Moment id and accepts only matching private upload result',async()=>{
  const file=new File(['file'],'photo.jpg',{type:'image/jpeg'})
  const fetch=vi.fn(async()=>Response.json({success:true,url}));vi.stubGlobal('fetch',fetch)
  await expect(uploadChaterMedia({...user,uid:'alice'},file,{category:'moment',momentId:'moment1',expiresAt:entry.expiresAt})).resolves.toBe(url)
  expect(fetch).toHaveBeenCalledWith(CHATER_MEDIA_BASE_URL+'/upload',expect.objectContaining({headers:expect.objectContaining({'X-Chater-Moment-Id':'moment1','X-Chater-Media-Category':'moment'})}))
  await expect(uploadChaterMedia({...user,uid:'alice'},file,{category:'moment',momentId:'wrong',expiresAt:entry.expiresAt})).rejects.toThrow()
 })
})

it('only exposes protected text with its authorized image, removes it on expiry, and ignores stale grants',async()=>{
 const {addMomentTextMetadata}=await import('./momentTextMetadata')
 const {textMomentPng}=await import('../test/textMomentPng')
 const blob=await addMomentTextMetadata(textMomentPng(),'First\n\nLast 😊')
 const pngEntry={...entry,mediaUrl:url.replace('.jpg','.png'),expiresAt:Date.now()+60000}
 const fetch=vi.fn(async()=>({ok:true,headers:new Headers({'content-type':'image/png'}),blob:async()=>blob} as Response))
 vi.stubGlobal('fetch',fetch);vi.stubGlobal('URL',class extends URL {static createObjectURL=vi.fn(()=> 'blob:private-text');static revokeObjectURL=vi.fn()})
 const {result,rerender,unmount}=renderHook(({requested,viewer,expiresAt})=>usePrivateMoment(viewer,'bob',{...pngEntry,expiresAt},requested),{initialProps:{requested:false,viewer:user,expiresAt:pngEntry.expiresAt}})
 try{
  expect(result.current.text).toBe('');expect(fetch).not.toHaveBeenCalled()
  rerender({requested:true,viewer:user,expiresAt:pngEntry.expiresAt})
  await waitFor(()=>expect(result.current.text).toBe('First\n\nLast 😊'))
  expect(result.current.url).toBe('blob:private-text')
  rerender({requested:true,viewer:{...user,uid:'cathy'},expiresAt:pngEntry.expiresAt})
  expect(result.current.text).toBe('');expect(result.current.url).toBe('')
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:private-text')
  rerender({requested:true,viewer:user,expiresAt:Date.now()-1})
  expect(result.current.text).toBe('');expect(result.current.url).toBe('')
 }finally{unmount();vi.unstubAllGlobals()}
})
