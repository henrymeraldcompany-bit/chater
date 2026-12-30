import {test} from 'node:test'
import assert from 'node:assert/strict'
import {productionHealth,healthSummary} from '../tools/production-health.mjs'

const root='https://henrymeraldcompany-bit.github.io/chater/'
const media='https://chater-media.henrymeraldcompany.workers.dev/health'
const files='https://chater-account-deletion.henrymeraldcompany.workers.dev/health'
const notifications='https://chater-call-push.henrymeraldcompany.workers.dev/health'
const js=root+'assets/index-QA123.js',css=root+'assets/index-QA123.css'
const html='<html><head><title>Chater — Connect</title><script type="module" src="/chater/assets/index-QA123.js"></script><link rel="stylesheet" href="/chater/assets/index-QA123.css"><link rel="manifest" href="/chater/manifest.webmanifest"></head><body><div id="root"></div></body></html>'
const manifest={name:'Chater',display:'standalone',scope:'./',start_url:'./',icons:[{src:'icons/chater-192.png',sizes:'192x192'},{src:'icons/chater-512.png',sizes:'512x512'}]}
const json=(data,type='application/json')=>new Response(JSON.stringify(data),{headers:{'content-type':type}})
const response=(data,type)=>new Response(data,{headers:{'content-type':type}})
const defaults={
 [root]:()=>response(html,'text/html'),
 [js]:()=>response(null,'application/javascript'),
 [css]:()=>response(null,'text/css'),
 [root+'sw.js']:()=>response(null,'text/javascript'),
 [root+'icons/chater-192.png']:()=>response(null,'image/png'),
 [root+'icons/chater-512.png']:()=>response(null,'image/png'),
 [root+'manifest.webmanifest']:()=>json(manifest,'application/manifest+json'),
 [media]:()=>json({ok:true,storage:'cloudflare-r2',bucketConfigured:true}),
 [files]:()=>json({ok:true,service:'chater-account-deletion',storage:'cloudflare-r2',privateAttachments:true,groupAttachments:true}),
 [notifications]:()=>json({ok:true,service:'chater-call-push',messagePush:true,mentionPush:true,missedCallPush:true})
}
function fixture(overrides={}){
 const calls=[],waits=[]
 const fetcher=async(url,options)=>{
  calls.push({url,options})
  assert.ok(Object.hasOwn(defaults,url),'Unexpected outbound URL')
  assert.equal(options.credentials,'omit')
  assert.equal(options.redirect,'error')
  assert.equal(options.cache,'no-store')
  assert.equal(options.referrerPolicy,'no-referrer')
  assert.ok(options.signal instanceof AbortSignal)
  assert.equal(options.method,[js,css,root+'sw.js',root+'icons/chater-192.png',root+'icons/chater-512.png'].includes(url)?'HEAD':'GET')
  assert.equal(options.headers,undefined)
  return (overrides[url]||defaults[url])()
 }
 return {calls,waits,run:()=>productionHealth({fetcher,delay:async ms=>{waits.push(ms)}})}
}
test('healthy public shell and three Worker endpoints are checked once, without authentication or assets beyond the fixed scope',async()=>{
 const f=fixture(),results=await f.run()
 assert.equal(results.length,4)
 assert.ok(results.every(r=>r.status==='healthy'&&r.attempts===1))
 assert.deepEqual(f.calls.map(c=>c.url).sort(),Object.keys(defaults).sort())
 assert.deepEqual(f.waits,[])
 assert.match(healthSummary(results),/Does not verify Firebase account operations/)
})
test('retry only the failed probe, reporting recovered status and not failing a good run',async()=>{
 let n=0
 const f=fixture({[media]:()=>++n===1?new Response(null,{status:503}):defaults[media]()})
 const results=await f.run()
 assert.equal(results[1].status,'recovered')
 assert.equal(results[1].attempts,2)
 assert.deepEqual(f.waits,[5000])
 assert.equal(f.calls.filter(c=>c.url===media).length,2)
 assert.equal(f.calls.filter(c=>c.url===files).length,1)
 assert.equal(f.calls.filter(c=>c.url===root).length,1)
})
test('missing or false health capabilities and wrong service identity fail after two bounded attempts',async()=>{
 const f=fixture({[media]:()=>json({ok:true,storage:'cloudflare-r2',bucketConfigured:false}),[files]:()=>json({ok:true,service:'not-chater',storage:'cloudflare-r2',privateAttachments:true,groupAttachments:true}),[notifications]:()=>json({ok:true,service:'chater-call-push',messagePush:true})})
 const results=await f.run()
 assert.equal(results[0].status,'healthy')
 assert.ok(results.slice(1).every(r=>r.status==='unconfirmed'&&r.attempts===2))
 assert.equal(f.waits.length,3)
})
test('a wrong-origin or unexpected entry point is rejected without following it',async()=>{
 const f=fixture({[root]:()=>response(html.replace('/chater/assets/index-QA123.js','https://untrusted.invalid/evil.js'),'text/html')})
 const results=await f.run()
 assert.equal(results[0].status,'unconfirmed')
 assert.equal(f.calls.filter(c=>c.url===root).length,2)
 assert.ok(!f.calls.some(c=>c.url===js||c.url===css||c.url.includes('untrusted')))
})
test('HTML fallbacks, invalid install metadata, and oversized or malformed health data fail closed',async()=>{
 const f=fixture({
  [js]:()=>response(null,'text/html'),
  [root+'manifest.webmanifest']:()=>json({...manifest,display:'browser'}),
  [media]:()=>response('x'.repeat(4097),'application/json'),
  [files]:()=>response('<html>private data</html>','text/html'),
  [notifications]:()=>response('{"private":"DO_NOT_LOG"','application/json')
 })
 const results=await f.run()
 assert.ok(results.every(r=>r.status==='unconfirmed'&&r.attempts===2))
 assert.match(results[1].reason,/too large/)
 assert.match(results[2].reason,/content type/)
 assert.match(results[3].reason,/invalid JSON/)
 assert.doesNotMatch(healthSummary(results),/DO_NOT_LOG|private data/)
})
test('rejects oversized declared length without retaining body and redirection or connection failures without leaking error text',async()=>{
 const f=fixture({
  [media]:()=>new Response('secret',{headers:{'content-type':'application/json','content-length':'99999'}}),
  [files]:()=>new Response(null,{status:302,headers:{location:'https://untrusted.invalid/secret'}}),
  [notifications]:()=>{throw Error('private request details')}
 })
 const results=await f.run()
 assert.equal(results[1].reason,'response too large')
 assert.equal(results[2].reason,'HTTP 302')
 assert.equal(results[3].reason,'request failed or timed out')
 assert.doesNotMatch(healthSummary(results),/secret|private request details|untrusted/)
})
