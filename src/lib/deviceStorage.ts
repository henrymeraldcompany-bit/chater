export type StorageMode='persistent'|'best-effort'|'unavailable'
export type ShellStatus='matched'|'not-controlled'|'missing'|'different-version'|'unavailable'
export type DeviceStorageCheck={estimate:{usage:number;quota:number}|null;mode:StorageMode;shell:ShellStatus;checkedAt:number}
const byteCount=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0
export function normalizeStorageEstimate(value:StorageEstimate){
 return byteCount(value.usage)&&byteCount(value.quota)&&value.quota>0?{usage:value.usage,quota:value.quota}:null
}
async function bounded<T>(task:Promise<T>,fallback:T,ms=7000):Promise<T>{
 let timer:ReturnType<typeof setTimeout>|undefined
 try{return await Promise.race([task.catch(()=>fallback),new Promise<T>(resolve=>{timer=setTimeout(()=>resolve(fallback),ms)})])}finally{clearTimeout(timer)}
}
export async function storageMode(storage:StorageManager|undefined):Promise<StorageMode>{
 if(typeof storage?.persisted!=='function')return 'unavailable'
 try{const value=await storage.persisted();return value===true?'persistent':value===false?'best-effort':'unavailable'}catch{return 'unavailable'}
}
export function mayRequestStorageProtection(storage:StorageManager|undefined=typeof navigator!=='undefined'?navigator.storage:undefined){
 return typeof storage?.persist==='function'&&typeof storage.persisted==='function'
}
// Called directly from a user's button click. Never request automatically.
export async function requestStorageProtection(storage:StorageManager|undefined):Promise<StorageMode>{
 if(!mayRequestStorageProtection(storage)||!storage)return 'unavailable'
 try{await storage.persist();return bounded(storageMode(storage),'unavailable')}catch{return 'unavailable'}
}
const htmlLimit=64*1024
async function boundedHtml(response:Response):Promise<string|null>{
 const type=response.headers.get('content-type')?.split(';')[0]?.toLowerCase()
 if(!response.ok||type!=='text/html'||!response.body)return null
 const declared=Number(response.headers.get('content-length')||0)
 if(declared>htmlLimit)return null
 const reader=response.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true})
 let size=0,text=''
 try{
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>htmlLimit){void reader.cancel();return null}text+=decoder.decode(value,{stream:true})}
  return text+decoder.decode()
 }catch{return null}finally{reader.releaseLock()}
}
function entryAssets(doc:ParentNode,scope:URL,includePreloads=false){
 const result=new Map<string,'js'|'css'>()
 for(const el of doc.querySelectorAll('script[type="module"][src],link[rel="stylesheet"][href]'+(includePreloads?',link[rel="modulepreload"][href]':''))){
  const raw=el.getAttribute('src')||el.getAttribute('href')||''
  const url=new URL(raw,scope)
  const prefix=scope.pathname+'assets/'
  const path=url.pathname.slice(prefix.length)
  if(url.origin!==scope.origin||!url.pathname.startsWith(prefix)||url.search||url.hash||!/^[-\w]+\.(js|css)$/.test(path))continue
  result.set(url.href,path.endsWith('.css')?'css':'js')
 }
 return result
}
type ShellInputs={scope:URL;page:Document;serviceWorker?:Pick<ServiceWorkerContainer,'controller'|'getRegistration'>;cacheStorage?:Pick<CacheStorage,'match'>}
export async function inspectOfflineShell({scope,page,serviceWorker,cacheStorage}:ShellInputs):Promise<ShellStatus>{
 if(!serviceWorker||!cacheStorage||!scope.pathname.endsWith('/'))return 'unavailable'
 try{
  const expectedWorker=new URL('sw.js',scope).href
  const controller=serviceWorker.controller
  if(controller?.scriptURL!==expectedWorker)return 'not-controlled'
  const registration=await serviceWorker.getRegistration(scope.href)
  if(registration?.scope!==scope.href||registration.active?.scriptURL!==expectedWorker)return 'not-controlled'
  // Exact Workbox precache for this app scope only; no keys enumeration or
  // opening/creating/deleting caches, even when other apps share the origin.
  const cacheName='workbox-precache-v2-'+scope.href
  const cached=await cacheStorage.match(new URL('index.html',scope).href,{cacheName,ignoreSearch:true})
  if(!cached)return 'missing'
  const text=await boundedHtml(cached)
  if(text===null)return 'missing'
  // Inert template content: do not insert or load anything from the cached HTML.
  const template=page.createElement('template');template.innerHTML=text
  const current=entryAssets(page,scope),cachedEntry=entryAssets(template.content,scope),entries=entryAssets(template.content,scope,true)
  const valid=(files:Map<string,string>)=>files.size>0&&files.size<=12&&[...files.values()].includes('js')
  if(!valid(current)||!valid(cachedEntry)||!valid(entries))return 'unavailable'
  if(current.size!==cachedEntry.size||[...current.keys()].some(key=>!cachedEntry.has(key)))return 'different-version'
  for(const [url,type] of entries){
   const response=await cacheStorage.match(url,{cacheName})
   const mime=response?.headers.get('content-type')?.split(';')[0]?.toLowerCase()
   if(!response?.ok||!(type==='css'?mime==='text/css':mime==='application/javascript'||mime==='text/javascript'||mime==='application/x-javascript'))return 'missing'
  }
  if(serviceWorker.controller!==controller)return 'not-controlled'
  return 'matched'
 }catch{return 'unavailable'}
}
export async function checkDeviceStorage():Promise<DeviceStorageCheck>{
 const storage=navigator.storage
 const scope=new URL(import.meta.env.BASE_URL,window.location.origin)
 const [estimate,mode,shell]=await Promise.all([
  bounded(Promise.resolve().then(async()=>typeof storage?.estimate==='function'?normalizeStorageEstimate(await storage.estimate()):null),null),
  bounded(storageMode(storage),'unavailable'),
  bounded(inspectOfflineShell({scope,page:document,serviceWorker:navigator.serviceWorker,cacheStorage:globalThis.caches}),'unavailable')
 ])
 return {estimate,mode,shell,checkedAt:Date.now()}
}
