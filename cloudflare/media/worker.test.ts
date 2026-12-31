import {textMomentPng} from '../../src/test/textMomentPng'
import {addMomentTextMetadata,readMomentTextMetadata} from '../../src/lib/momentTextMetadata'
import { afterEach, describe, expect, it, vi } from 'vitest'
import mediaWorker from './worker.js'

const cleanupStateKey = 'internal/private-moment-cleanup-v1.json'
const privateKey = (owner: string, id: string) => `users/${owner}/private-moments/${id}/12345678-1234-4234-8234-123456789abc.jpg`
const expiring = (owner: string, id: string, expiry: number) => ({
  key: privateKey(owner,id),
  customMetadata: { owner, momentId: id, category: 'private-moment', expiresAt: String(expiry) },
})
const cleanup = async (media: unknown) => {
  let work: Promise<unknown> | undefined
  await mediaWorker.scheduled({}, { MEDIA: media }, { waitUntil: (p: Promise<unknown>) => { work = p } })
  return work
}
const cleanupStore = () => {
  let state: string | undefined
  return {
    get: vi.fn(async () => state ? {size: state.length, json: async () => JSON.parse(state!)} : null),
    put: vi.fn(async (_key: string, body: string) => { state = body }),
    delete: vi.fn(async () => undefined),
    state: () => state ? JSON.parse(state) : null,
  }
}

describe('Chater R2 private Moment expiry worker', () => {
  afterEach(() => vi.restoreAllMocks())

  it('purges only matching explicit expired private objects, never legacy backups or malformed metadata', async () => {
    const now = Date.now()
    const expired = expiring('alice','expired',now-1)
    const mismatched = expiring('alice','wrong-owner',now-100)
    mismatched.customMetadata.owner = 'bob'
    const wrongId = expiring('alice','wrong-id',now-100)
    wrongId.customMetadata.momentId = 'different'
    const wrongCategory = expiring('alice','wrong-category',now-100)
    wrongCategory.customMetadata.category = 'moment'
    const media = {
      ...cleanupStore(),
      list: vi.fn(async () => ({ objects: [
        expired, expiring('alice','active',now+60_000), mismatched, wrongId, wrongCategory,
        {key: privateKey('alice','missing'), uploaded: new Date(now-90_000_000), customMetadata: {}},
        {key: 'users/alice/moments/legacy.jpg', uploaded: new Date(now-90_000_000), customMetadata: expired.customMetadata},
        {key: 'users/alice/profile/avatar.jpg', customMetadata: expired.customMetadata},
        {key: 'users/alice/private-moments/expired/legacy.jpg', customMetadata: expired.customMetadata},
        {...expiring('alice','invalid',now-1), customMetadata: {...expired.customMetadata, momentId:'invalid',expiresAt:'NaN'}},
      ], truncated: false })),
    }
    await cleanup(media)
    expect(media.list).toHaveBeenCalledWith({prefix:'users/',cursor:undefined,limit:250,include:['customMetadata']})
    expect(media.delete).toHaveBeenCalledTimes(1)
    expect(media.delete).toHaveBeenCalledWith([expired.key])
    expect(media.put).toHaveBeenCalledWith(cleanupStateKey,expect.any(String),expect.any(Object))
    expect(media.state()).toMatchObject({version:1,cursor:null,inspected:10,deleted:1})
  })

  it('limits each run to two pages, saves progress, and wraps the next complete sweep', async () => {
    const now = Date.now()
    const first = expiring('alice','first',now-1), second = expiring('bob','second',now-1), third = expiring('zoe','third',now-1)
    const media = {...cleanupStore(), list: vi.fn()
      .mockResolvedValueOnce({objects:[first],truncated:true,cursor:'page2'})
      .mockResolvedValueOnce({objects:[second],truncated:true,cursor:'page3'})
      .mockResolvedValueOnce({objects:[third],truncated:false})
      .mockResolvedValueOnce({objects:[],truncated:false})}
    await cleanup(media)
    expect(media.list).toHaveBeenCalledTimes(2)
    expect(media.state()).toMatchObject({cursor:'page3',deleted:2})
    await cleanup(media)
    expect(media.list).toHaveBeenNthCalledWith(3,expect.objectContaining({cursor:'page3'}))
    expect(media.delete).toHaveBeenNthCalledWith(3,[third.key])
    expect(media.state()).toMatchObject({cursor:null,deleted:1})
    await cleanup(media)
    expect(media.list).toHaveBeenNthCalledWith(4,expect.objectContaining({cursor:undefined}))
  })

  it('does not advance past a failed deletion or an invalid continuation', async () => {
    const expired = expiring('alice','expired',Date.now()-1)
    const media = {...cleanupStore(), list: vi.fn().mockResolvedValue({objects:[expired],truncated:true,cursor:'next'})}
    media.delete.mockRejectedValueOnce(new Error('storage unavailable'))
    await expect(cleanup(media)).rejects.toThrow('Private Moment expiry cleanup failed')
    expect(media.put).not.toHaveBeenCalled()
    media.list.mockResolvedValueOnce({objects:[expired],truncated:true})
    await expect(cleanup(media)).rejects.toThrow('Private Moment expiry cleanup failed')
    expect(media.delete).toHaveBeenCalledTimes(1)
    expect(media.put).not.toHaveBeenCalled()
  })
})

describe('Chater R2 service routes and pagination', () => {
  it('serves group avatar and group wallpaper objects from their allowed R2 key paths', async () => {
    const keys = [
      'users/member_123/groups/group_456/avatar/group-photo.png',
      'users/member_123/wallpapers/groups/group_456/theme.png'
    ]
    for (const key of keys) {
      const object = {
        body: new Uint8Array([1, 2, 3]),
        httpEtag: '"test-etag"',
        writeHttpMetadata: (headers: Headers) => headers.set('content-type', 'image/png')
      }
      const media = { get: vi.fn(async () => object) }
      const response = await mediaWorker.fetch(
        new Request('https://chater-r2-test.henrymeraldcompany.workers.dev/media/' + key),
        { MEDIA: media }
      )
      expect(response.status).toBe(200)
      expect(media.get).toHaveBeenCalledWith(key)
    }
  })
  it('allows hashed Cloudflare Pages preview deployments but rejects unrelated origins', async () => {
    const previewOrigin = 'https://a5652182.chater-r2-preview.pages.dev'
    const allowed = await mediaWorker.fetch(
      new Request('https://chater-r2-test.henrymeraldcompany.workers.dev/health', {
        headers: { origin: previewOrigin }
      }),
      { MEDIA: {} }
    )
    expect(allowed.status).toBe(200)
    expect(allowed.headers.get('access-control-allow-origin')).toBe(previewOrigin)

    const rejected = await mediaWorker.fetch(
      new Request('https://chater-r2-test.henrymeraldcompany.workers.dev/health', {
        headers: { origin: 'https://evil.example' }
      }),
      { MEDIA: {} }
    )
    expect(rejected.status).toBe(403)

    const insecure = await mediaWorker.fetch(
      new Request('https://chater-r2-test.henrymeraldcompany.workers.dev/health', {
        headers: { origin: 'http://a5652182.chater-r2-preview.pages.dev' }
      }),
      { MEDIA: {} }
    )
    expect(insecure.status).toBe(403)
  })

  it('allows the group upload scope header in CORS preflight requests', async () => {
    const previewOrigin = 'https://a84bc86d.chater-r2-preview.pages.dev'
    const response = await mediaWorker.fetch(
      new Request('https://chater-r2-test.henrymeraldcompany.workers.dev/upload', {
        method: 'OPTIONS',
        headers: {
          origin: previewOrigin,
          'access-control-request-method': 'POST',
          'access-control-request-headers': 'authorization,content-type,x-chater-media-category,x-chater-media-scope,x-chater-group-id'
        }
      }),
      { MEDIA: {} }
    )
    expect(response.status).toBe(204)
    expect(response.headers.get('access-control-allow-origin')).toBe(previewOrigin)
    expect(response.headers.get('access-control-allow-headers')).toContain('X-Chater-Group-Id')
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('reports R2 health without requiring a user token', async () => {
    const response = await mediaWorker.fetch(
      new Request('https://chater-r2-test.henrymeraldcompany.workers.dev/health', {
        headers: { origin: 'https://chater-r2-preview.pages.dev' }
      }),
      { MEDIA: {} }
    )
    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({
      ok: true,
      storage: 'cloudflare-r2',
      bucketConfigured: true
    })
    expect(response.headers.get('access-control-allow-origin')).toBe('https://chater-r2-preview.pages.dev')
  })


})

it('accepts real verified Firebase signatures for R2 image uploads and rejects unverified sessions and private public URLs',async()=>{
 try{
  const keys=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify'])
  const jwk=await crypto.subtle.exportKey('jwk',keys.publicKey)
  Object.assign(jwk,{kid:'r2-qa'})
  const enc=(text:string)=>btoa(text).replace(/=+$/,'').replace(/\+/g,'-').replace(/\//g,'_')
  const token=async(verified:boolean)=>{
   const now=Math.floor(Date.now()/1000)
   const first=enc(JSON.stringify({alg:'RS256',kid:'r2-qa'}))+'.'+enc(JSON.stringify({aud:'chater-8f834',iss:'https://securetoken.google.com/chater-8f834',sub:'test_member',exp:now+60,iat:now,auth_time:now,email_verified:verified}))
   return first+'.'+enc(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',keys.privateKey,new TextEncoder().encode(first)))))
  }
  vi.stubGlobal('fetch',vi.fn(async()=>Response.json({keys:[jwk]})))
  const media={put:vi.fn(async()=>({size:4})),get:vi.fn()}
  const make=(bearer:string)=>new Request('https://chater-media.example/upload',{method:'POST',body:'test',headers:{authorization:'Bearer '+bearer,'content-type':'image/png','content-length':'4','x-chater-media-category':'wallpaper','x-chater-media-scope':'chat','x-chater-conversation-id':'test_chat'}})
  const denied=await mediaWorker.fetch(make(await token(false)),{MEDIA:media})
  expect(denied.status).toBe(401)
  const response=await mediaWorker.fetch(make(await token(true)),{MEDIA:media})
  expect(response.status).toBe(201)
  const data=await response.json()
  expect(data.url).toMatch(/\/media\/users\/test_member\/wallpapers\/chats\/test_chat\//)
  expect(media.put).toHaveBeenCalledWith(expect.stringMatching(/^users\/test_member\/wallpapers\/chats\/test_chat\//),expect.anything(),expect.objectContaining({customMetadata:expect.objectContaining({owner:'test_member'})}))
  const result=await mediaWorker.fetch(new Request('https://chater-media.example/media/users/test_member/attachments/file.jpg'),{MEDIA:media})
  expect(result.status).toBe(404)
  expect(media.get).not.toHaveBeenCalled()
 }finally{vi.unstubAllGlobals()}
})

it('keeps new group photos privately bound to verified live membership and admin edits',async()=>{
 try{
  const keys=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify'])
  const jwk=await crypto.subtle.exportKey('jwk',keys.publicKey)
  Object.assign(jwk,{kid:'r2-group-qa'})
  const enc=(text:string)=>btoa(text).replace(/=+$/,'').replace(/\+/g,'-').replace(/\//g,'_')
  const token=async(uid:string,verified=true)=>{
   const now=Math.floor(Date.now()/1000)
   const first=enc(JSON.stringify({alg:'RS256',kid:'r2-group-qa'}))+'.'+enc(JSON.stringify({aud:'chater-8f834',iss:'https://securetoken.google.com/chater-8f834',sub:uid,exp:now+60,iat:now,auth_time:now,email_verified:verified}))
   return first+'.'+enc(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',keys.privateKey,new TextEncoder().encode(first)))))
  }
  const admin=await token('alice'),member=await token('bob'),outsider=await token('cathy'),unverified=await token('alice',false)
  let current='',members=['alice','bob']
  const values=(ids:string[])=>({arrayValue:{values:ids.map(stringValue=>({stringValue}))}})
  vi.stubGlobal('fetch',vi.fn(async(input:string,init?:RequestInit)=>{
   if(input.includes('www.googleapis.com'))return Response.json({keys:[jwk]})
   expect(input).toBe('https://firestore.googleapis.com/v1/projects/chater-8f834/databases/(default)/documents/groups/group1')
   const bearer=new Headers(init?.headers).get('authorization')
   if(bearer==='Bearer '+outsider||bearer==='Bearer '+member&&!members.includes('bob'))return new Response(null,{status:403})
   return Response.json({fields:{memberIds:values(members),adminIds:values(['alice']),avatarKey:{stringValue:current}}})
  }))
  const validPng=new Uint8Array([137,80,78,71,13,10,26,10,1,2,3])
  const object={body:validPng,writeHttpMetadata:(headers:Headers)=>headers.set('content-type','image/png')}
  const media={put:vi.fn(async()=>({})),get:vi.fn(async()=>object),delete:vi.fn(async()=>undefined)}
  const url='https://chater-media.example/group-avatar/group1'
  const req=(method:string,bearer?:string,key?:string,bytes:Uint8Array=validPng)=>new Request(url+(key?'/'+key:''),{method,headers:{...(bearer?{authorization:'Bearer '+bearer}:{}),...(method==='POST'?{'content-type':'image/png'}:{})},...(method==='POST'?{body:bytes as BodyInit}:{})})
  expect((await mediaWorker.fetch(req('POST',member),{MEDIA:media})).status).toBe(403)
  expect((await mediaWorker.fetch(req('POST',unverified),{MEDIA:media})).status).toBe(401)
  expect((await mediaWorker.fetch(req('POST',admin,undefined,new Uint8Array([1,2,3])),{MEDIA:media})).status).toBe(400)
  expect((await mediaWorker.fetch(req('POST',admin,undefined,new Uint8Array(400*1024+1)),{MEDIA:media})).status).toBe(400)
  expect(media.put).not.toHaveBeenCalled()
  const upload=await mediaWorker.fetch(req('POST',admin),{MEDIA:media})
  expect(upload.status).toBe(201)
  const key=(await upload.json()).avatarKey
  expect(media.put).toHaveBeenCalledWith('group-avatars/group1/'+key,validPng,expect.objectContaining({httpMetadata:{contentType:'image/png',cacheControl:'private, no-store'}}))
  expect((await mediaWorker.fetch(req('GET',member,key),{MEDIA:media})).status).toBe(404)
  current=key
  expect((await mediaWorker.fetch(req('GET',undefined,key),{MEDIA:media})).status).toBe(401)
  expect((await mediaWorker.fetch(req('GET',outsider,key),{MEDIA:media})).status).toBe(404)
  expect((await mediaWorker.fetch(new Request('https://chater-media.example/media/group-avatars/group1/'+key),{MEDIA:media})).status).toBe(404)
  expect(media.get).not.toHaveBeenCalled()
  const allowed=await mediaWorker.fetch(req('GET',member,key),{MEDIA:media})
  expect(allowed.status).toBe(200)
  expect(allowed.headers.get('cache-control')).toBe('private, no-store')
  expect(new Uint8Array(await allowed.arrayBuffer())).toEqual(validPng)
  members=['alice']
  expect((await mediaWorker.fetch(req('GET',member,key),{MEDIA:media})).status).toBe(404)
  expect((await mediaWorker.fetch(req('DELETE',admin,key),{MEDIA:media})).status).toBe(403)
  current=''
  expect((await mediaWorker.fetch(req('DELETE',admin,key),{MEDIA:media})).status).toBe(200)
  expect(media.delete).toHaveBeenCalledWith('group-avatars/group1/'+key)
 }finally{vi.unstubAllGlobals()}
})

it.each([
 {mime:'image/png',mediaType:'image',fixture:[137,80,78,71,13,10,26,10,1,2,3]},
 {mime:'audio/webm',mediaType:'audio',fixture:[26,69,223,163,159,1,2,3]}
])('protects $mime Moment media with exact current audience/document binding, token and expiry',async({mime,mediaType,fixture})=>{
 try{
  const keys=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify'])
  const jwk=await crypto.subtle.exportKey('jwk',keys.publicKey);Object.assign(jwk,{kid:'r2-moment-private-qa-'+mediaType})
  const enc=(s:string)=>btoa(s).replace(/=+$/,'').replace(/\+/g,'-').replace(/\//g,'_')
  const token=async(uid:string,verified=true)=>{
   const now=Math.floor(Date.now()/1000)
   const first=enc(JSON.stringify({alg:'RS256',kid:'r2-moment-private-qa-'+mediaType}))+'.'+enc(JSON.stringify({aud:'chater-8f834',iss:'https://securetoken.google.com/chater-8f834',sub:uid,exp:now+60,iat:now,auth_time:now,email_verified:verified}))
   return first+'.'+enc(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',keys.privateKey,new TextEncoder().encode(first)))))
  }
  const owner=await token('alice'),peer=await token('bob'),outsider=await token('cathy'),unverified=await token('alice',false)
  const expires=Date.now()+3600000
  let pointer='',allowedPeer=true,recordExpiry=expires,objectExpiry=expires
  const fetchMock=vi.fn(async(input:string,init?:RequestInit)=>{
   if(input.includes('www.googleapis.com'))return Response.json({keys:[jwk]})
   expect(input).toBe('https://firestore.googleapis.com/v1/projects/chater-8f834/databases/(default)/documents/moments/moment1')
   const bearer=new Headers(init?.headers).get('authorization')
   if(bearer!=='Bearer '+owner&&(bearer!=='Bearer '+peer||!allowedPeer))return new Response(null,{status:403})
   if(!pointer)return new Response(null,{status:404})
   return Response.json({fields:{uid:{stringValue:'alice'},mediaUrl:{stringValue:pointer},mediaType:{stringValue:mediaType},expiresAt:{integerValue:String(recordExpiry)}}})
  })
  vi.stubGlobal('fetch',fetchMock)
  // Exercise the original unmodified Worker with actual accessible PNG bytes.
  const text='Synthetic text\n\nUnicode 😊'
  const annotated=mime==='image/png'?await addMomentTextMetadata(textMomentPng(),text):null
  const bytes=annotated?await new Promise<Uint8Array>((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(new Uint8Array(r.result as ArrayBuffer));r.onerror=reject;r.readAsArrayBuffer(annotated)}):new Uint8Array(fixture)
  let storedBytes=new Uint8Array(0)
  const media={put:vi.fn(async(_key:string,body:ReadableStream)=>{storedBytes=new Uint8Array(await new Response(body).arrayBuffer());return {}}),get:vi.fn(async()=>({body:storedBytes,httpMetadata:{contentType:mime},customMetadata:{owner:'alice',category:'private-moment',momentId:'moment1',expiresAt:String(objectExpiry)},writeHttpMetadata:(h:Headers)=>h.set('content-type',mime)}))}
  const env={MEDIA:media}
  const upload=(bearer:string,id?:string)=>new Request('https://chater-media.henrymeraldcompany.workers.dev/upload',{method:'POST',body:bytes,headers:{authorization:'Bearer '+bearer,'content-type':mime,'content-length':String(bytes.length),'x-chater-media-category':'moment','x-chater-moment-expires-at':String(expires),...(id?{'x-chater-moment-id':id}:{})}})
  expect((await mediaWorker.fetch(upload(owner),env)).status).toBe(400)
  expect((await mediaWorker.fetch(upload(unverified,'moment1'),env)).status).toBe(401)
  const uploaded=await mediaWorker.fetch(upload(owner,'moment1'),env);expect(uploaded.status).toBe(201)
  const {url,objectKey}=await uploaded.json()
  expect(objectKey).toMatch(/^users\/alice\/private-moments\/moment1\//)
  expect(url).toMatch(/^https:\/\/chater-media\.henrymeraldcompany\.workers\.dev\/moment-media\/alice\/moment1\//)
  expect(media.put).toHaveBeenCalledWith(objectKey,expect.anything(),expect.objectContaining({httpMetadata:{contentType:mime,cacheControl:'private, no-store'},customMetadata:expect.objectContaining({momentId:'moment1',category:'private-moment',owner:'alice'})}))
  expect(storedBytes).toEqual(bytes)
  const get=(bearer?:string,target=url,method='GET')=>mediaWorker.fetch(new Request(target,{method,headers:bearer?{authorization:'Bearer '+bearer}:{}}),env)
  expect((await get(peer)).status).toBe(404) // not published
  pointer=url
  expect((await get()).status).toBe(401)
  expect((await get(unverified)).status).toBe(401)
  expect((await get(outsider)).status).toBe(404)
  expect((await get(peer,'https://chater-media.henrymeraldcompany.workers.dev/media/'+objectKey)).status).toBe(404)
  expect((await get(peer,url.replace('/alice/','/cathy/'))).status).toBe(404)
  expect(media.get).not.toHaveBeenCalled()
  const result=await get(peer);expect(result.status).toBe(200);expect(result.headers.get('content-type')).toBe(mime);expect(result.headers.get('cache-control')).toBe('private, no-store');const retrieved=new Uint8Array(await result.arrayBuffer());expect(retrieved).toEqual(bytes)
  if(annotated)expect(await readMomentTextMetadata(new Blob([retrieved],{type:mime}))).toBe(text)
  expect((await get(owner,url,'HEAD')).status).toBe(200)
  allowedPeer=false;expect((await get(peer)).status).toBe(404)
  allowedPeer=true;recordExpiry=Date.now()-1;expect((await get(peer)).status).toBe(404)
  recordExpiry=expires;objectExpiry=Date.now()-1;expect((await get(peer)).status).toBe(404)
  objectExpiry=expires;pointer='';expect((await get(peer)).status).toBe(404)
 }finally{vi.unstubAllGlobals()}
})
