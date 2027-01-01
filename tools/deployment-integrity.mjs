// Verify the public GitHub Pages deployment against the local build artifact.
// No auth, private data, Firebase requests, redirects, or remote-discovered URLs.
import {createHash} from 'node:crypto'
import {appendFile,lstat,readdir,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'

const SITE='https://henrymeraldcompany-bit.github.io/chater/'
const MAX_FILES=40, MAX_FILE=4*1024*1024, MAX_TOTAL=12*1024*1024
const REQUIRED=['index.html','manifest.webmanifest','sw.js','call-push.js','icons/chater-180.png','icons/chater-192.png','icons/chater-512.png','icons/chater-maskable-512.png','icons/chater.svg']
const ASSET=/^assets\/[A-Za-z0-9_-]+-[A-Za-z0-9_-]{5,80}\.(js|css)$/
const WORKBOX=/^workbox-[a-f0-9]{8,64}\.js$/
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
const allowed=path=>REQUIRED.includes(path)||ASSET.test(path)||WORKBOX.test(path)
const types=path=>path.endsWith('.js')?['application/javascript','text/javascript']:path.endsWith('.css')?['text/css']:path.endsWith('.html')?['text/html']:path.endsWith('.webmanifest')?['application/manifest+json','application/json']:path.endsWith('.svg')?['image/svg+xml']:['image/png']
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))
class IntegrityError extends Error{}
const fail=reason=>{throw new IntegrityError(reason)}
async function directory(path){if(!(await lstat(path)).isDirectory())fail('Expected a local build directory')}
export async function collectReleaseArtifacts(root='dist'){
 await directory(root);await directory(join(root,'assets'));await directory(join(root,'icons'))
 const entries=await readdir(join(root,'assets'),{withFileTypes:true})
 // Refuse unsupported generated files instead of quietly omitting them.
 if(entries.some(e=>!e.isFile()||!ASSET.test('assets/'+e.name)))fail('Unexpected generated asset')
 const js=entries.filter(e=>/^index-[\w-]+\.js$/.test(e.name))
 const css=entries.filter(e=>/^index-[\w-]+\.css$/.test(e.name))
 if(js.length!==1||css.length!==1)fail('Expected a single JavaScript and CSS entry')
 const box=(await readdir(root,{withFileTypes:true})).filter(e=>WORKBOX.test(e.name))
 if(box.length!==1||!box[0].isFile())fail('Expected a local Workbox runtime')
 const paths=[...REQUIRED,...entries.map(e=>'assets/'+e.name).sort(),box[0].name]
 if(paths.length>MAX_FILES)fail('Too many release files')
 let total=0
 const files=[]
 for(const path of paths){
  const local=join(root,path),info=await lstat(local)
  if(!info.isFile()||info.size<1||info.size>MAX_FILE)fail('Invalid release file')
  total+=info.size;if(total>MAX_TOTAL)fail('Release byte budget exceeded')
  const bytes=await readFile(local)
  if(bytes.length!==info.size)fail('Local release file changed')
  files.push({path,size:bytes.length,sha256:hash(bytes)})
 }
 const html=await readFile(join(root,'index.html'),'utf8')
 if(!html.includes('/chater/assets/'+js[0].name)||!html.includes('/chater/assets/'+css[0].name))fail('Local shell does not reference its generated entries')
 return files
}
function validateFiles(files){
 if(!Array.isArray(files)||files.length>MAX_FILES||new Set(files.map(f=>f?.path)).size!==files.length||REQUIRED.some(p=>!files.some(f=>f?.path===p))||files.some(f=>!f||typeof f.path!=='string'||!allowed(f.path)||!Number.isInteger(f.size)||f.size<1||f.size>MAX_FILE||!(/^[a-f0-9]{64}$/).test(f.sha256))||files.reduce((n,f)=>n+f.size,0)>MAX_TOTAL)fail('Invalid release file list')
}
async function compare(fetcher,file,attempt){
 const url=new URL(file.path==='index.html'?'./':file.path,SITE)
 url.searchParams.set('chater-release',file.sha256.slice(0,16))
 url.searchParams.set('attempt',String(attempt))
 const response=await fetcher(url.href,{method:'GET',redirect:'error',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(12000)})
 const discard=()=>void response.body?.cancel().catch(()=>{})
 if(!response.ok){discard();fail('HTTP '+response.status)}
 const type=(response.headers.get('content-type')||'').split(';')[0].trim().toLowerCase()
 if(!types(file.path).includes(type)){discard();fail('unexpected content type')}
 // A transfer can be compressed, so compare actual decoded bytes, not advertised wire length.
 const length=response.headers.get('content-length')
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)>MAX_FILE)){discard();fail('response too large')}
 const reader=response.body?.getReader()
 if(!reader)fail('response body missing')
 const digest=createHash('sha256')
 let bytes=0
 try{
  while(true){
   const {value,done}=await reader.read()
   if(done)break
   bytes+=value.byteLength
   if(bytes>file.size)fail('byte length differs')
   digest.update(value)
  }
  if(bytes!==file.size)fail('byte length differs')
  if(digest.digest('hex')!==file.sha256)fail('SHA-256 differs')
 }finally{void reader.cancel().catch(()=>{})}
}
export async function verifyDeployment(files,{fetcher=fetch,delay=pause}={}){
 validateFiles(files)
 const results=new Map()
 let pending=files
 for(let attempt=1;attempt<=3;attempt++){
  if(attempt>1)await delay(attempt===2?10000:20000)
  for(let i=0;i<pending.length;i+=6){
   await Promise.all(pending.slice(i,i+6).map(async file=>{
    try{await compare(fetcher,file,attempt);results.set(file.path,{path:file.path,status:attempt===1?'verified':'recovered',attempts:attempt})}
    catch(e){results.set(file.path,{path:file.path,status:'unconfirmed',attempts:attempt,reason:e instanceof IntegrityError?e.message:'request failed or timed out'})}
   }))
  }
  pending=files.filter(f=>results.get(f.path)?.status==='unconfirmed')
  if(!pending.length)break
 }
 return files.map(file=>results.get(file.path))
}
export function deploymentSummary(results){
 const good=results.filter(r=>r.status!=='unconfirmed').length
 return ['## Chater deployed artifact integrity','',good+' of '+results.length+' public files match their local build bytes.','',
 '| Build file | Result | Attempts |','|---|---|---:|',
 ...results.map(r=>'| '+r.path+' | '+(r.status==='verified'?'Verified':r.status==='recovered'?'Verified on retry':'Unconfirmed: '+r.reason)+' | '+r.attempts+' |'),
 '', 'Exact public file bytes only. Does not prove authenticated functions, calls, push, or installation on physical devices.'].join('\n')
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const files=await collectReleaseArtifacts()
  const results=await verifyDeployment(files),summary=deploymentSummary(results)
  console.log(summary)
  if(process.env.GITHUB_STEP_SUMMARY)await appendFile(process.env.GITHUB_STEP_SUMMARY,summary+'\n')
  if(results.some(r=>r.status==='unconfirmed'))process.exitCode=1
 }catch(e){
  // Never print local filesystem internals, request bodies or arbitrary exceptions.
  const summary='Chater deployment integrity could not be verified: '+(e instanceof IntegrityError?e.message:'local build or probe error')
  console.error(summary)
  if(process.env.GITHUB_STEP_SUMMARY)await appendFile(process.env.GITHUB_STEP_SUMMARY,summary+'\n')
  process.exitCode=1
 }
}
