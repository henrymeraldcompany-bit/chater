import {expect,it,vi} from 'vitest'
import {inspectOfflineShell,normalizeStorageEstimate,requestStorageProtection,storageMode} from './deviceStorage'
const scope=new URL('https://fixture.github.io/chater/')
const entry='/chater/assets/index-a1.js',css='/chater/assets/index-b2.css'
const html=(script=entry)=>`<script type="module" src="${script}"></script><link rel="stylesheet" href="${css}">`
const response=(body:string,type:string)=>new Response(body,{headers:{'content-type':type}})
function fixture(cachedHtml=html()){
 const page=document.implementation.createHTMLDocument('Fixture');page.head.innerHTML=html()
 const worker={scriptURL:new URL('sw.js',scope).href} as ServiceWorker
 const serviceWorker={controller:worker,getRegistration:vi.fn(async()=>({scope:scope.href,active:worker} as ServiceWorkerRegistration))}
 const cacheStorage={match:vi.fn(async(url:RequestInfo|URL)=>{
  if(String(url).endsWith('index.html'))return response(cachedHtml,'text/html')
  if(String(url).endsWith('.css'))return response('/* fixture */','text/css')
  return response('export {}','application/javascript')
 })}
 return {page,serviceWorker,cacheStorage,scope}
}
it('checks only the exact Chater precache, matching live entry and styles, with no cache creation or fetch',async()=>{
 const f=fixture()
 expect(await inspectOfflineShell(f)).toBe('matched')
 const cacheName='workbox-precache-v2-'+scope.href
 expect(f.cacheStorage.match.mock.calls).toEqual([[scope.href+'index.html',{cacheName,ignoreSearch:true}],[new URL(entry,scope).href,{cacheName}],[new URL(css,scope).href,{cacheName}]])
})
it('distinguishes unrelated worker, stale version, missing cache, and wrong file content type',async()=>{
 const f=fixture();f.serviceWorker.controller={scriptURL:'https://fixture.github.io/sw.js'} as ServiceWorker
 expect(await inspectOfflineShell(f)).toBe('not-controlled');expect(f.cacheStorage.match).not.toHaveBeenCalled()
 expect(await inspectOfflineShell(fixture(html('/chater/assets/index-old.js')))).toBe('different-version')
 const missing=fixture();missing.cacheStorage.match.mockResolvedValueOnce(undefined as never)
 expect(await inspectOfflineShell(missing)).toBe('missing')
 const wrong=fixture();wrong.cacheStorage.match.mockResolvedValueOnce(response(html(),'text/html')).mockResolvedValueOnce(response('<html>error</html>','text/html'))
 expect(await inspectOfflineShell(wrong)).toBe('missing')
 const oversized=fixture('x'.repeat(65537));expect(await inspectOfflineShell(oversized)).toBe('missing')
})
it('does not mistake a different scope or controller change for current cache readiness',async()=>{
 const f=fixture();f.serviceWorker.getRegistration.mockResolvedValueOnce({scope:'https://fixture.github.io/',active:f.serviceWorker.controller} as ServiceWorkerRegistration)
 expect(await inspectOfflineShell(f)).toBe('not-controlled')
 const g=fixture();g.cacheStorage.match.mockImplementationOnce(async()=>{g.serviceWorker.controller={scriptURL:g.serviceWorker.controller.scriptURL} as ServiceWorker;return response(html(),'text/html')})
 expect(await inspectOfflineShell(g)).toBe('not-controlled')
})
it('returns only valid approximate estimates, and persistence must be confirmed by readback',async()=>{
 expect(normalizeStorageEstimate({usage:0,quota:100})).toEqual({usage:0,quota:100})
 expect(normalizeStorageEstimate({usage:0,quota:0})).toBeNull()
 expect(normalizeStorageEstimate({usage:NaN,quota:100})).toBeNull()
 expect(normalizeStorageEstimate({quota:100})).toBeNull()
 const storage={persist:vi.fn(async()=>true),persisted:vi.fn(async()=>false)} as unknown as StorageManager
 expect(await storageMode(storage)).toBe('best-effort');expect(storage.persist).not.toHaveBeenCalled()
 expect(await requestStorageProtection(storage)).toBe('best-effort')
 vi.mocked(storage.persisted).mockResolvedValueOnce(true);expect(await requestStorageProtection(storage)).toBe('persistent')
 expect(await requestStorageProtection(undefined)).toBe('unavailable')
})
