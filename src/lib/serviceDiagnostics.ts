import {doc,getDocFromServer,type Firestore} from 'firebase/firestore'

export type DiagnosticStatus='reachable'|'incomplete'|'unconfirmed'|'skipped'
export type DiagnosticResult={service:'account'|'media'|'attachments'|'notifications';status:DiagnosticStatus}
export const DIAGNOSTIC_TIMEOUT_MS=8000
const MAX_HEALTH_BYTES=4096
type Service=Exclude<DiagnosticResult['service'],'account'>
const endpoints:ReadonlyArray<{service:Service;url:string;flags:readonly string[];identity:Readonly<Record<string,string>>}>=[
 {service:'media',url:'https://chater-media.henrymeraldcompany.workers.dev/health',flags:['bucketConfigured'],identity:{storage:'cloudflare-r2'}},
 {service:'attachments',url:'https://chater-account-deletion.henrymeraldcompany.workers.dev/health',flags:['privateAttachments','groupAttachments'],identity:{service:'chater-account-deletion',storage:'cloudflare-r2'}},
 {service:'notifications',url:'https://chater-call-push.henrymeraldcompany.workers.dev/health',flags:['messagePush','mentionPush'],identity:{service:'chater-call-push'}}
]

async function smallJson(response:Response):Promise<unknown>{
 if(!response.ok||!response.headers.get('content-type')?.toLowerCase().includes('application/json'))throw Error('Response not confirmed.')
 const length=response.headers.get('content-length')
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)>MAX_HEALTH_BYTES))throw Error('Response too large.')
 const reader=response.body?.getReader()
 if(!reader)throw Error('Missing response.')
 const decoder=new TextDecoder('utf-8',{fatal:true})
 let bytes=0,text=''
 try{
  while(true){
   const {done,value}=await reader.read()
   if(done)break
   bytes+=value.byteLength
   if(bytes>MAX_HEALTH_BYTES)throw Error('Response too large.')
   text+=decoder.decode(value,{stream:true})
  }
  return JSON.parse(text+decoder.decode())
 }finally{void reader.cancel().catch(()=>undefined)}
}
function statusFromHealth(data:unknown,spec:typeof endpoints[number]):DiagnosticStatus{
 if(!data||typeof data!=='object'||Array.isArray(data))return 'unconfirmed'
 const value=data as Record<string,unknown>
 if(value.ok!==true||!Object.entries(spec.identity).every(([key,expected])=>value[key]===expected)||!spec.flags.every(key=>typeof value[key]==='boolean'))return 'unconfirmed'
 return spec.flags.every(key=>value[key]===true)?'reachable':'incomplete'
}

/** getDocFromServer is not cancellable by its caller. Reuse an outstanding
 * own-profile check rather than starting another SDK request on each retry. */
const accountChecks=new WeakMap<Firestore,Map<string,Promise<DiagnosticStatus>>>()
function accountProbe(db:Firestore,uid:string){
 let checks=accountChecks.get(db)
 if(!checks){checks=new Map();accountChecks.set(db,checks)}
 const existing=checks.get(uid)
 if(existing)return existing
 const promise=Promise.resolve().then(()=>getDocFromServer(doc(db,'users',uid))).then((snap):DiagnosticStatus=>
  snap.metadata?.fromCache===false&&snap.metadata?.hasPendingWrites===false?(snap.exists()?'reachable':'incomplete'):'unconfirmed'
 ).catch(()=>'unconfirmed' as const)
 checks.set(uid,promise)
 void promise.then(()=>{if(checks?.get(uid)===promise)checks.delete(uid)})
 return promise
}

/** Explicit, bounded read-only check. No message content, media, token, cookie,
 * telemetry, raw error or response body is retained/sent to diagnostics. */
export async function checkChaterServices(db:Firestore|null,uid:string,signal:AbortSignal,fetcher:typeof fetch=fetch):Promise<DiagnosticResult[]>{
 const controller=new AbortController()
 const cancel=()=>controller.abort()
 if(signal.aborted)cancel()
 else signal.addEventListener('abort',cancel,{once:true})
 const timer=setTimeout(cancel,DIAGNOSTIC_TIMEOUT_MS)
 const safe=async(service:DiagnosticResult['service'],probe:()=>Promise<DiagnosticStatus>):Promise<DiagnosticResult>=>{
  if(controller.signal.aborted)return {service,status:'unconfirmed'}
  let notifyAbort:()=>void=()=>undefined
  const aborted=new Promise<DiagnosticStatus>(resolve=>{notifyAbort=()=>resolve('unconfirmed');controller.signal.addEventListener('abort',notifyAbort,{once:true})})
  try{
   const status=await Promise.race([Promise.resolve().then(()=>controller.signal.aborted?'unconfirmed' as const:probe()).catch(()=>'unconfirmed' as const),aborted])
   return {service,status:controller.signal.aborted?'unconfirmed':status}
  }finally{controller.signal.removeEventListener('abort',notifyAbort)}
 }
 try{
  const account:Promise<DiagnosticResult>=db&&uid?safe('account',()=>accountProbe(db,uid)):Promise.resolve({service:'account',status:'skipped'})
  const workers=endpoints.map(spec=>safe(spec.service,async()=>{
   const response=await fetcher(spec.url,{method:'GET',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:controller.signal})
   return statusFromHealth(await smallJson(response),spec)
  }))
  return await Promise.all([account,...workers])
 }finally{
  clearTimeout(timer);signal.removeEventListener('abort',cancel);controller.abort()
 }
}
