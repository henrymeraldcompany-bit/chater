// Public, read-only production probes. No authentication, customer data,
// Firebase queries, push sends, object writes, redirects or arbitrary URLs.
import {appendFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'

const SITE='https://henrymeraldcompany-bit.github.io/chater/'
const BODY_LIMIT=4096
const TIMEOUT_MS=8000
const specs=[
 {name:'Moment media',url:'https://chater-media.henrymeraldcompany.workers.dev/health',identity:{storage:'cloudflare-r2'},flags:['bucketConfigured']},
 {name:'Private attachments',url:'https://chater-account-deletion.henrymeraldcompany.workers.dev/health',identity:{service:'chater-account-deletion',storage:'cloudflare-r2'},flags:['privateAttachments','groupAttachments','resumableAttachments','attachmentMetadataCheck']},
 {name:'Message notifications',url:'https://chater-call-push.henrymeraldcompany.workers.dev/health',identity:{service:'chater-call-push'},flags:['messagePush','mentionPush','missedCallPush']}
]
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)
class ProbeError extends Error{}
function fail(reason){throw new ProbeError(reason)}
function mediaType(response){return (response.headers.get('content-type')||'').split(';')[0].trim().toLowerCase()}
async function boundedBody(response,max=BODY_LIMIT){
 const length=response.headers.get('content-length')
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)>max)){void response.body?.cancel().catch(()=>{});fail('response too large')}
 const reader=response.body?.getReader()
 if(!reader)fail('response body missing')
 const decoder=new TextDecoder('utf-8',{fatal:true})
 let text='',bytes=0
 try{
  while(true){
   const {value,done}=await reader.read()
   if(done)break
   bytes+=value.byteLength
   if(bytes>max)fail('response too large')
   text+=decoder.decode(value,{stream:true})
  }
  return text+decoder.decode()
 }finally{void reader.cancel().catch(()=>{})}
}
async function request(fetcher,url,method,media,read){
 const signal=AbortSignal.timeout(TIMEOUT_MS)
 const response=await fetcher(url,{method,redirect:'error',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',signal})
 if(!response.ok){void response.body?.cancel().catch(()=>{});fail('HTTP '+response.status)}
 if(!media.includes(mediaType(response))){void response.body?.cancel().catch(()=>{});fail('unexpected content type')}
 if(!read){void response.body?.cancel().catch(()=>{});return}
 return boundedBody(response)
}
async function json(fetcher,url,types=['application/json']){
 const text=await request(fetcher,url,'GET',types,true)
 try{return JSON.parse(text)}catch{fail('invalid JSON')}
}
async function worker(fetcher,spec){
 const data=await json(fetcher,spec.url)
 if(!record(data)||data.ok!==true||!Object.entries(spec.identity).every(([key,value])=>data[key]===value)||!spec.flags.every(key=>data[key]===true))fail('required health signals not confirmed')
}
// Never follow URLs from the HTML. Only generated, same-origin Vite
// entry-point filenames of the exact expected shape can be probed.
function shellAssets(html){
 if(!/<div\s+id=["']root["']\s*>/.test(html)||!/<title>Chater[^<]*<\/title>/.test(html)||!/<link\b[^>]*\brel=["']manifest["'][^>]*\bhref=["']\/chater\/manifest\.webmanifest["']/.test(html))fail('Chater shell or manifest link missing')
 if(!/<link\b[^>]*\brel=["']apple-touch-icon["'][^>]*\bsizes=["']180x180["'][^>]*\bhref=["'](?:\.\/|\/chater\/)icons\/chater-180\.png["']/.test(html))fail('Apple touch icon link missing')
 const js=html.match(/<script\b[^>]*\bsrc=["'](\/chater\/assets\/index-[\w-]{5,80}\.js)["'][^>]*>/)?.[1]
 const css=html.match(/<link\b[^>]*\bhref=["'](\/chater\/assets\/index-[\w-]{5,80}\.css)["'][^>]*>/)?.[1]
 if(!js||!css)fail('generated entry-point assets missing')
 return [new URL(js,SITE).href,new URL(css,SITE).href]
}
async function manifest(fetcher){
 const m=await json(fetcher,SITE+'manifest.webmanifest',['application/manifest+json','application/json'])
 if(!record(m)||m.name!=='Chater'||m.display!=='standalone'||m.scope!=='./'||m.start_url!=='./'||!Array.isArray(m.icons)||!m.icons.some(i=>record(i)&&i.src==='icons/chater-192.png'&&i.sizes==='192x192')||!m.icons.some(i=>record(i)&&i.src==='icons/chater-512.png'&&i.sizes==='512x512')||!m.icons.some(i=>record(i)&&i.src==='icons/chater-maskable-512.png'&&i.sizes==='512x512'&&i.purpose==='maskable'))fail('install manifest signals missing')
}
async function shell(fetcher){
 const html=await request(fetcher,SITE,'GET',['text/html'],true)
 const [js,css]=shellAssets(html)
 // HEAD is sufficient to check asset existence/type without downloading
 // the large bundled application. It does not execute the application.
 await Promise.all([
  request(fetcher,js,'HEAD',['application/javascript','text/javascript'],false),
  request(fetcher,css,'HEAD',['text/css'],false),
  request(fetcher,SITE+'sw.js','HEAD',['application/javascript','text/javascript'],false),
  request(fetcher,SITE+'call-push.js','HEAD',['application/javascript','text/javascript'],false),
  request(fetcher,SITE+'icons/chater-180.png','HEAD',['image/png'],false),
  request(fetcher,SITE+'icons/chater-maskable-512.png','HEAD',['image/png'],false),
  request(fetcher,SITE+'icons/chater-192.png','HEAD',['image/png'],false),
  request(fetcher,SITE+'icons/chater-512.png','HEAD',['image/png'],false),
  manifest(fetcher)
 ])
}
const errorReason=e=>e instanceof ProbeError?e.message:'request failed or timed out'
export async function productionHealth({fetcher=fetch,delay=pause}={}){
 const checks=[{name:'Web shell and PWA assets',run:()=>shell(fetcher)},...specs.map(spec=>({name:spec.name,run:()=>worker(fetcher,spec)}))]
 return Promise.all(checks.map(async({name,run})=>{
  let reason=''
  for(let attempt=1;attempt<=2;attempt++){
   try{await run();return {name,status:attempt===1?'healthy':'recovered',attempts:attempt}}
   catch(e){reason=errorReason(e)}
   if(attempt===1)await delay(5000)
  }
  return {name,status:'unconfirmed',attempts:2,reason}
 }))
}
export function healthSummary(results){
 return [
  '## Chater public production health',
  '',
  '| Check | Result | Attempts |',
  '|---|---|---:|',
  ...results.map(r=>'| '+r.name+' | '+(r.status==='healthy'?'Healthy':r.status==='recovered'?'Recovered on retry':'Unconfirmed: '+r.reason)+' | '+r.attempts+' |'),
  '',
  'Read-only availability and configuration signals. Does not verify Firebase account operations, actual media transfer, push delivery, active calls or physical devices.'
 ].join('\n')
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const results=await productionHealth()
 const summary=healthSummary(results)
 console.log(summary)
 if(process.env.GITHUB_STEP_SUMMARY)await appendFile(process.env.GITHUB_STEP_SUMMARY,summary+'\n')
 if(results.some(r=>r.status==='unconfirmed'))process.exitCode=1
}
