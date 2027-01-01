// Actual isolated Chromium CacheStorage/service worker and origin estimates.
// All writes/deletes are confined to the disposable local fixture, never Chater.
import {createServer} from 'node:http'
import {spawn} from 'node:child_process'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {build} from 'esbuild'
import assert from 'node:assert/strict'
const html='<!doctype html><html><head><script type="module" src="/chater/assets/index-test.js"></script><link rel="stylesheet" href="/chater/assets/index-test.css"></head><body>Local fixture</body></html>'
const worker=`self.addEventListener('install',e=>e.waitUntil((async()=>{const c=await caches.open('workbox-precache-v2-'+self.registration.scope);await c.addAll(['/chater/index.html?__WB_REVISION__=fixture','/chater/assets/index-test.js','/chater/assets/index-test.css']);await self.skipWaiting()})()));self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()))`
const bundle=(await build({stdin:{resolveDir:process.cwd(),loader:'ts',contents:`
import {checkDeviceStorage} from './src/lib/deviceStorage'
let result
try{
 await navigator.serviceWorker.register('/chater/sw.js',{scope:'/chater/'})
 await navigator.serviceWorker.ready
 if(!navigator.serviceWorker.controller)await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('control timeout')),6000);navigator.serviceWorker.addEventListener('controllerchange',()=>{clearTimeout(timer);resolve()},{once:true})})
 const first=await checkDeviceStorage()
 const c=await caches.open('workbox-precache-v2-'+location.origin+'/chater/')
 const url='/chater/assets/index-test.css',copy=await c.match(url)
 await c.delete(url)
 const missing=await checkDeviceStorage()
 await c.put(url,copy)
 const index='/chater/index.html?__WB_REVISION__=fixture'
 await c.put(index,new Response('<script type="module" src="/chater/assets/index-old.js"></script><link rel="stylesheet" href="/chater/assets/index-test.css">',{headers:{'content-type':'text/html'}}))
 const stale=await checkDeviceStorage()
 result={first,missing:missing.shell,stale:stale.shell}
}catch(e){result={error:String(e)}}
await fetch('/result',{method:'POST',body:JSON.stringify(result)})
`},bundle:true,format:'esm',write:false,define:{'import.meta.env.BASE_URL':'"/chater/"'}})).outputFiles[0].text
let settle,rejectResult,timer,child
const finished=new Promise((resolve,reject)=>{settle=resolve;rejectResult=reject})
const profile=await mkdtemp(join(tmpdir(),'chater-device-storage-'))
const server=createServer((req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname
 if(path==='/chater/'||path==='/chater/index.html'){res.setHeader('content-type','text/html');res.end(html)}
 else if(path==='/chater/assets/index-test.js'){res.setHeader('content-type','application/javascript');res.end(bundle)}
 else if(path==='/chater/assets/index-test.css'){res.setHeader('content-type','text/css');res.end('body{color:black}')}
 else if(path==='/chater/sw.js'){res.setHeader('content-type','application/javascript');res.end(worker)}
 else if(path==='/result'&&req.method==='POST'){let data='';req.on('data',v=>{data+=v;if(data.length>4096)req.destroy()});req.on('end',()=>{res.end('ok');try{settle(JSON.parse(data))}catch(e){rejectResult(e)}})}
 else{res.statusCode=404;res.end()}
})
try{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 child=spawn(process.env.CHROMIUM_BIN||'chromium',['--headless','--no-sandbox','--disable-gpu','--disable-background-networking','--disable-sync','--no-first-run','--no-proxy-server','--user-data-dir='+profile,'http://127.0.0.1:'+server.address().port+'/chater/'],{stdio:'ignore'})
 child.once('error',rejectResult);child.once('exit',code=>rejectResult(Error('Chromium exited '+code)))
 timer=setTimeout(()=>rejectResult(Error('Chromium storage fixture timed out')),30000)
 const r=await finished;assert.equal(r.error,undefined)
 assert.equal(r.first.shell,'matched');assert.ok(r.first.estimate?.quota>0);assert.ok(r.first.estimate?.usage>=0)
 assert.equal(r.missing,'missing');assert.equal(r.stale,'different-version')
 console.log('Real Chromium verified exact local shell cache, missing resource, stale version and storage estimate.',r)
}finally{clearTimeout(timer);child?.kill();server.close();await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200})}
