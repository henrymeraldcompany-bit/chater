import { afterEach, describe, expect, it, vi } from 'vitest'
import mediaWorker from './worker.js'

describe('Chater R2 Moment expiry worker', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('deletes only Moment objects whose 24-hour expiry has passed', async () => {
    const now = Date.now()
    const media = {
      list: vi.fn(async () => ({
        objects: [
          {
            key: 'users/member_1/moments/expired.png',
            uploaded: new Date(now - 25 * 60 * 60 * 1000),
            customMetadata: {},
          },
          {
            key: 'users/member_1/moments/active.png',
            uploaded: new Date(now - 23 * 60 * 60 * 1000),
            customMetadata: {},
          },
          {
            key: 'users/member_1/moments/expiry-extended.png',
            uploaded: new Date(now - 26 * 60 * 60 * 1000),
            customMetadata: { expiresAt: String(now + 60_000) },
          },
          {
            key: 'users/member_1/profile/avatar.png',
            uploaded: new Date(now - 30 * 24 * 60 * 60 * 1000),
            customMetadata: {},
          },
          {
            key: 'users/member_2/wallpapers/general/photo.png',
            uploaded: new Date(now - 30 * 24 * 60 * 60 * 1000),
            customMetadata: {},
          },
        ],
        truncated: false,
      })),
      delete: vi.fn(async () => undefined),
    }
    let scheduledWork: Promise<unknown> | undefined
    const context = {
      waitUntil: (promise: Promise<unknown>) => { scheduledWork = promise },
    }

    await mediaWorker.scheduled({}, { MEDIA: media }, context)
    await scheduledWork

    expect(media.list).toHaveBeenCalledWith({
      prefix: 'users/',
      cursor: undefined,
      limit: 1000,
      include: ['customMetadata'],
    })
    expect(media.delete).toHaveBeenCalledTimes(1)
    expect(media.delete).toHaveBeenCalledWith(['users/member_1/moments/expired.png'])
  })

  it('uses the R2 upload time as a fallback for older Moment files without expiry metadata', async () => {
    const now = Date.now()
    const media = {
      list: vi.fn(async () => ({
        objects: [{
          key: 'users/member_3/moments/legacy.mp4',
          uploaded: new Date(now - 25 * 60 * 60 * 1000),
          customMetadata: { category: 'moment' },
        }],
        truncated: false,
      })),
      delete: vi.fn(async () => undefined),
    }
    let scheduledWork: Promise<unknown> | undefined

    await mediaWorker.scheduled({}, { MEDIA: media }, {
      waitUntil: (promise: Promise<unknown>) => { scheduledWork = promise },
    })
    await scheduledWork

    expect(media.delete).toHaveBeenCalledWith(['users/member_3/moments/legacy.mp4'])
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

  it('continues Moment expiry cleanup through every R2 list page', async () => {
    const now = Date.now()
    const media = {
      list: vi.fn()
        .mockResolvedValueOnce({
          objects: [{
            key: 'users/member_1/moments/expired-first.png',
            uploaded: new Date(now - 25 * 60 * 60 * 1000),
            customMetadata: {}
          }],
          truncated: true,
          cursor: 'next-page'
        })
        .mockResolvedValueOnce({
          objects: [
            {
              key: 'users/member_2/moments/expired-second.mp4',
              uploaded: new Date(now - 26 * 60 * 60 * 1000),
              customMetadata: {}
            },
            {
              key: 'users/member_2/moments/still-active.mp4',
              uploaded: new Date(now - 23 * 60 * 60 * 1000),
              customMetadata: {}
            }
          ],
          truncated: false
        }),
      delete: vi.fn(async () => undefined)
    }
    let scheduledWork: Promise<unknown> | undefined
    await mediaWorker.scheduled({}, { MEDIA: media }, {
      waitUntil: (promise: Promise<unknown>) => { scheduledWork = promise }
    })
    await scheduledWork

    expect(media.list).toHaveBeenCalledTimes(2)
    expect(media.list).toHaveBeenNthCalledWith(2, {
      prefix: 'users/',
      cursor: 'next-page',
      limit: 1000,
      include: ['customMetadata']
    })
    expect(media.delete).toHaveBeenCalledTimes(2)
    expect(media.delete).toHaveBeenNthCalledWith(1, ['users/member_1/moments/expired-first.png'])
    expect(media.delete).toHaveBeenNthCalledWith(2, ['users/member_2/moments/expired-second.mp4'])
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

it('protects newly uploaded Moment media with exact current audience/document binding, token and expiry',async()=>{
 try{
  const keys=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify'])
  const jwk=await crypto.subtle.exportKey('jwk',keys.publicKey);Object.assign(jwk,{kid:'r2-moment-private-qa'})
  const enc=(s:string)=>btoa(s).replace(/=+$/,'').replace(/\+/g,'-').replace(/\//g,'_')
  const token=async(uid:string,verified=true)=>{
   const now=Math.floor(Date.now()/1000)
   const first=enc(JSON.stringify({alg:'RS256',kid:'r2-moment-private-qa'}))+'.'+enc(JSON.stringify({aud:'chater-8f834',iss:'https://securetoken.google.com/chater-8f834',sub:uid,exp:now+60,iat:now,auth_time:now,email_verified:verified}))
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
   return Response.json({fields:{uid:{stringValue:'alice'},mediaUrl:{stringValue:pointer},mediaType:{stringValue:'image'},expiresAt:{integerValue:String(recordExpiry)}}})
  })
  vi.stubGlobal('fetch',fetchMock)
  const bytes=new Uint8Array([137,80,78,71,13,10,26,10,1,2,3])
  const media={put:vi.fn(async()=>({})),get:vi.fn(async()=>({body:bytes,httpMetadata:{contentType:'image/png'},customMetadata:{owner:'alice',category:'private-moment',momentId:'moment1',expiresAt:String(objectExpiry)},writeHttpMetadata:(h:Headers)=>h.set('content-type','image/png')}))}
  const env={MEDIA:media}
  const upload=(bearer:string,id?:string)=>new Request('https://chater-media.henrymeraldcompany.workers.dev/upload',{method:'POST',body:bytes,headers:{authorization:'Bearer '+bearer,'content-type':'image/png','content-length':String(bytes.length),'x-chater-media-category':'moment','x-chater-moment-expires-at':String(expires),...(id?{'x-chater-moment-id':id}:{})}})
  expect((await mediaWorker.fetch(upload(owner),env)).status).toBe(400)
  expect((await mediaWorker.fetch(upload(unverified,'moment1'),env)).status).toBe(401)
  const uploaded=await mediaWorker.fetch(upload(owner,'moment1'),env);expect(uploaded.status).toBe(201)
  const {url,objectKey}=await uploaded.json()
  expect(objectKey).toMatch(/^users\/alice\/private-moments\/moment1\//)
  expect(url).toMatch(/^https:\/\/chater-media\.henrymeraldcompany\.workers\.dev\/moment-media\/alice\/moment1\//)
  expect(media.put).toHaveBeenCalledWith(objectKey,expect.anything(),expect.objectContaining({httpMetadata:{contentType:'image/png',cacheControl:'private, no-store'},customMetadata:expect.objectContaining({momentId:'moment1',category:'private-moment',owner:'alice'})}))
  const get=(bearer?:string,target=url,method='GET')=>mediaWorker.fetch(new Request(target,{method,headers:bearer?{authorization:'Bearer '+bearer}:{}}),env)
  expect((await get(peer)).status).toBe(404) // not published
  pointer=url
  expect((await get()).status).toBe(401)
  expect((await get(unverified)).status).toBe(401)
  expect((await get(outsider)).status).toBe(404)
  expect((await get(peer,'https://chater-media.henrymeraldcompany.workers.dev/media/'+objectKey)).status).toBe(404)
  expect((await get(peer,url.replace('/alice/','/cathy/'))).status).toBe(404)
  expect(media.get).not.toHaveBeenCalled()
  const result=await get(peer);expect(result.status).toBe(200);expect(result.headers.get('cache-control')).toBe('private, no-store');expect(new Uint8Array(await result.arrayBuffer())).toEqual(bytes)
  expect((await get(owner,url,'HEAD')).status).toBe(200)
  allowedPeer=false;expect((await get(peer)).status).toBe(404)
  allowedPeer=true;recordExpiry=Date.now()-1;expect((await get(peer)).status).toBe(404)
  recordExpiry=expires;objectExpiry=Date.now()-1;expect((await get(peer)).status).toBe(404)
  objectExpiry=expires;pointer='';expect((await get(peer)).status).toBe(404)
 }finally{vi.unstubAllGlobals()}
})

it('also expires private Moment files without touching other user objects',async()=>{
 const now=Date.now(),expired='users/alice/private-moments/moment1/old.jpg'
 const media={list:vi.fn(async()=>({objects:[{key:expired,uploaded:new Date(now-86400000),customMetadata:{expiresAt:String(now-1)}},{key:'users/alice/private-moments/moment2/new.jpg',uploaded:new Date(),customMetadata:{expiresAt:String(now+10000)}},{key:'users/alice/profile/avatar.jpg',uploaded:new Date(now-90000000)}],truncated:false})),delete:vi.fn(async()=>undefined)}
 let work:Promise<unknown>|undefined
 await mediaWorker.scheduled({}, {MEDIA:media},{waitUntil:(promise:Promise<unknown>)=>{work=promise}})
 await work
 expect(media.delete).toHaveBeenCalledWith([expired])
})
