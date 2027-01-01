import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,writeFile,rm,symlink} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {collectReleaseArtifacts,verifyDeployment,deploymentSummary} from '../tools/deployment-integrity.mjs'

const all={
 'index.html':['<script src="/chater/assets/index-abc123.js"></script><link href="/chater/assets/index-abc123.css">','text/html'],
 'manifest.webmanifest':['{}','application/manifest+json'],
 'sw.js':['// service worker','application/javascript'],
 'call-push.js':['// call push','text/javascript'],
 'icons/chater-180.png':['180','image/png'],'icons/chater-192.png':['192','image/png'],'icons/chater-512.png':['512','image/png'],'icons/chater-maskable-512.png':['maskable','image/png'],'icons/chater.svg':['<svg/>','image/svg+xml'],
 'assets/index-abc123.js':['const x=1','text/javascript'],'assets/index-abc123.css':['body{}','text/css'],'assets/GroupsScreen-abc123.js':['const g=1','text/javascript'],
 'workbox-abc12345.js':['// workbox','application/javascript']
}
async function fixture(t){
 const root=await mkdtemp(join(tmpdir(),'chater-integrity-test-'))
 t.after(()=>rm(root,{recursive:true,force:true}))
 await mkdir(join(root,'assets'));await mkdir(join(root,'icons'))
 for(const [path,[body]] of Object.entries(all))await writeFile(join(root,path),body)
 const files=await collectReleaseArtifacts(root)
 const calls=[],waits=[]
 const run=(override={})=>verifyDeployment(files,{delay:async ms=>waits.push(ms),fetcher:async (address,options)=>{
  const url=new URL(address),path=url.pathname==='/chater/'?'index.html':url.pathname.slice('/chater/'.length)
  assert.equal(url.origin,'https://henrymeraldcompany-bit.github.io')
  assert.ok(Object.hasOwn(all,path));assert.match(url.searchParams.get('chater-release'),/^[a-f0-9]{16}$/)
  assert.equal(options.method,'GET');assert.equal(options.redirect,'error');assert.equal(options.credentials,'omit');assert.equal(options.cache,'no-store');assert.equal(options.referrerPolicy,'no-referrer');assert.ok(options.signal instanceof AbortSignal)
  calls.push(path)
  const [body,type]=all[path]
  return override[path]?override[path](Number(url.searchParams.get('attempt'))):new Response(body,{headers:{'content-type':type}})
 }})
 return {root,files,calls,waits,run}
}
test('verifies all fixed and generated files including lazy chunks, service workers and install icons exactly',async t=>{
 const f=await fixture(t),results=await f.run()
 assert.equal(results.length,Object.keys(all).length)
 assert.ok(results.every(r=>r.status==='verified'&&r.attempts===1))
 assert.deepEqual(f.calls.sort(),Object.keys(all).sort());assert.deepEqual(f.waits,[])
 assert.match(deploymentSummary(results),/13 of 13/)
})
test('retries only a mismatched file and accepts a transient stale same-length build',async t=>{
 const f=await fixture(t)
 const r=await f.run({'assets/GroupsScreen-abc123.js':attempt=>new Response(attempt===1?'const g=2':'const g=1',{headers:{'content-type':'text/javascript'}})})
 assert.deepEqual(r.find(x=>x.path.includes('GroupsScreen')),{path:'assets/GroupsScreen-abc123.js',status:'recovered',attempts:2})
 assert.deepEqual(f.waits,[10000]);assert.equal(f.calls.length,Object.keys(all).length+1)
})
test('fails closed on same-size corruption, oversized body, HTML fallback, HTTP errors and private exception text',async t=>{
 const f=await fixture(t)
 const results=await f.run({
  'sw.js':()=>new Response('// service workex',{headers:{'content-type':'text/javascript'}}),
  'call-push.js':()=>new Response('x'.repeat(100),{headers:{'content-type':'text/javascript'}}),
  'assets/index-abc123.js':()=>new Response('<html>secret</html>',{headers:{'content-type':'text/html'}}),
  'assets/index-abc123.css':()=>new Response(null,{status:404}),
  'icons/chater-512.png':()=>{throw Error('DO_NOT_LOG')}
 })
 assert.deepEqual(f.waits,[10000,20000])
 const failures=results.filter(r=>r.status==='unconfirmed')
 assert.equal(failures.length,5);assert.ok(failures.every(r=>r.attempts===3))
 assert.deepEqual(failures.map(r=>r.reason).sort(),['SHA-256 differs','byte length differs','unexpected content type','HTTP 404','request failed or timed out'].sort())
 assert.doesNotMatch(deploymentSummary(results),/DO_NOT_LOG|secret/)
})
test('rejects traversal, arbitrary origin, missing essential files, unexpected generated assets and symlinks before fetch',async t=>{
 const f=await fixture(t),fetcher=()=>{throw Error('unexpected fetch')}
 for(const file of [{...f.files[0],path:'https://untrusted.invalid/evil.js'},{...f.files[0],path:'assets/../private.js'}])await assert.rejects(verifyDeployment([...f.files,file],{fetcher}),/Invalid release file list/)
 await assert.rejects(verifyDeployment(f.files.slice(1),{fetcher}),/Invalid release file list/)
 await writeFile(join(f.root,'assets','unexpected.txt'),'not a release asset')
 await assert.rejects(collectReleaseArtifacts(f.root),/Unexpected generated asset/)
 await rm(join(f.root,'assets','unexpected.txt'))
 await rm(join(f.root,'sw.js'))
 await symlink(join(f.root,'call-push.js'),join(f.root,'sw.js'))
 await assert.rejects(collectReleaseArtifacts(f.root),/Invalid release file/)
})
test('rejects an html file that does not reference its exact local generated entry',async t=>{
 const f=await fixture(t);await writeFile(join(f.root,'index.html'),'<html>stale</html>')
 await assert.rejects(collectReleaseArtifacts(f.root),/Local shell/)
})
test('bounds local file count and received body length, without following redirect targets',async t=>{
 const f=await fixture(t)
 for(let i=0;i<30;i++)await writeFile(join(f.root,'assets','extra-'+String(i).padStart(6,'0')+'.js'),'// x')
 await assert.rejects(collectReleaseArtifacts(f.root),/Too many release files/)
 const results=await f.run({
  'manifest.webmanifest':()=>new Response(null,{status:302,headers:{location:'https://untrusted.invalid/private'}}),
  'call-push.js':()=>new Response('secret',{headers:{'content-type':'text/javascript','content-length':'99999999'}}),
  'icons/chater-180.png':()=>new Response('1',{headers:{'content-type':'image/png'}})
 })
 const byPath=path=>results.find(r=>r.path===path)
 assert.equal(byPath('manifest.webmanifest').reason,'HTTP 302')
 assert.equal(byPath('call-push.js').reason,'response too large')
 assert.equal(byPath('icons/chater-180.png').reason,'byte length differs')
 assert.doesNotMatch(deploymentSummary(results),/untrusted|private|secret/)
})
