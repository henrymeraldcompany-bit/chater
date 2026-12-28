export const CHATER_MEDIA_BASE_URL = (
  import.meta.env.VITE_CHATER_MEDIA_URL ||
  'https://chater-media.henrymeraldcompany.workers.dev'
).replace(/\/$/, '')

export type ChaterMediaCategory = 'profile' | 'moment' | 'wallpaper' | 'group'
export type ChaterWallpaperScope = 'general' | 'chat' | 'group'

type TokenUser = {
  uid: string
  getIdToken(forceRefresh?: boolean): Promise<string>
}

type ChaterMediaUploadOptions = {
  category: ChaterMediaCategory
  scope?: ChaterWallpaperScope
  conversationId?: string
  groupId?: string
  expiresAt?: number
  momentId?: string
  timeoutMs?: number
  signal?: AbortSignal
  onProgress?: (percent: number) => void
}

type ChaterMediaUploadResponse = {
  success?: boolean
  url?: string
  objectKey?: string
  error?: string
}

export function isChaterMediaUrl(value: unknown): value is string {
  if (typeof value !== 'string' || !value) return false
  try {
    const candidate = new URL(value)
    const configured = new URL(CHATER_MEDIA_BASE_URL)
    return candidate.protocol === 'https:' &&
      candidate.origin === configured.origin &&
      candidate.pathname.startsWith('/media/users/')
  } catch {
    return false
  }
}

/** Only this exact configured origin and private path may receive a token. */
export function privateMomentParts(value:unknown):{owner:string;id:string;file:string}|null {
 if(typeof value!=='string')return null
 try{
  const url=new URL(value),base=new URL(CHATER_MEDIA_BASE_URL)
  if(url.protocol!=='https:'||url.origin!==base.origin||url.search||url.hash||url.username||url.password)return null
  const match=url.pathname.match(/^\/moment-media\/([A-Za-z0-9_-]{1,128})\/([A-Za-z0-9_-]{1,128})\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.(?:jpg|png|webp|gif|mp4|webm|mov|mp3|m4a|aac|ogg|wav|weba))$/)
  return match?{owner:match[1],id:match[2],file:match[3]}:null
 }catch{return null}
}
export async function loadPrivateMoment(user:TokenUser,url:string,owner:string,id:string,signal:AbortSignal):Promise<Blob>{
 const parts=privateMomentParts(url)
 if(!parts||parts.owner!==owner||parts.id!==id||signal.aborted)throw Error('Moment media unavailable.')
 const token=await user.getIdToken()
 if(signal.aborted)throw new DOMException('Cancelled','AbortError')
 const response=await fetch(url,{headers:{Authorization:'Bearer '+token},cache:'no-store',redirect:'error',signal})
 const mime=response.headers.get('content-type')||''
 if(!response.ok||!/^(image|video|audio)\//.test(mime))throw Error('Moment media unavailable.')
 const blob=await response.blob()
 if(!blob.size||blob.size>50*1024*1024||signal.aborted)throw Error('Moment media unavailable.')
 return blob
}

export async function deleteChaterMedia(user: TokenUser, mediaUrl: string): Promise<void> {
  const privateParts=privateMomentParts(mediaUrl)
  if (!isChaterMediaUrl(mediaUrl)&&!privateParts) {
    throw new Error('This is not a Chater Cloudflare R2 media URL.')
  }

  let objectKey: string
  try {
    const url = new URL(mediaUrl)
    const rawKey = url.pathname.slice('/media/'.length)
    objectKey = privateParts?'users/'+privateParts.owner+'/private-moments/'+privateParts.id+'/'+privateParts.file:rawKey.split('/').map(decodeURIComponent).join('/')
  } catch {
    throw new Error('Chater could not identify this stored media file.')
  }

  const allowedKey = /^users\/[A-Za-z0-9_-]{1,128}\/(?:profile\/[A-Za-z0-9_.-]+|moments\/[A-Za-z0-9_.-]+|groups\/[A-Za-z0-9_-]{1,128}\/avatar\/[A-Za-z0-9_.-]+|wallpapers\/(?:general\/[A-Za-z0-9_.-]+|chats\/[A-Za-z0-9_%-]{1,512}\/[A-Za-z0-9_.-]+|groups\/[A-Za-z0-9_-]{1,128}\/[A-Za-z0-9_.-]+))$/
  if (
    !/^[A-Za-z0-9_-]{1,128}$/.test(user.uid) ||
    !objectKey.startsWith('users/' + user.uid + '/') ||
    (!privateParts&&!allowedKey.test(objectKey)) ||
    objectKey.includes('..') ||
    objectKey.length > 1200
  ) {
    throw new Error('You can only remove media uploaded to your own Chater account.')
  }

  const token = await user.getIdToken()
  const response = await fetch(CHATER_MEDIA_BASE_URL + '/object', {
    method: 'DELETE',
    headers: {
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ objectKey }),
  })
  const result = await response.json().catch(() => ({})) as { success?: boolean; error?: string }
  if (!response.ok || result.success !== true) {
    throw new Error(result.error || 'Chater could not delete this file from Cloudflare R2. Please try again.')
  }
}

// Use the browser's actual upload events for long Moment transfers. The
// progress ceiling is 99 until the storage service acknowledges the object.
// A stalled connection should return to the editor, not spin for ten minutes.
export function postMediaWithProgress(url:string,file:File,headers:Record<string,string>,signal:AbortSignal,timeoutMs:number,onProgress:(percent:number)=>void):Promise<{ok:boolean;result:ChaterMediaUploadResponse}> {
 return new Promise((resolve,reject)=>{
  if(signal.aborted){reject(new DOMException('Upload cancelled','AbortError'));return}
  const xhr=new XMLHttpRequest()
  let settled=false,lastBytes=0,lastPercent=-1,idleTimer:number|undefined
  const cleanup=()=>{window.clearTimeout(idleTimer);signal.removeEventListener('abort',abort)}
  const fail=(error:Error)=>{if(settled)return;settled=true;cleanup();reject(error)}
  const abort=()=>{fail(new DOMException('Upload cancelled','AbortError'));xhr.abort()}
  const resetIdle=()=>{
   window.clearTimeout(idleTimer)
   idleTimer=window.setTimeout(()=>{
    fail(Error('The upload stopped making progress. Check your connection and retry.'));
    xhr.abort()
   },90000)
  }
  try{
   xhr.open('POST',url)
   xhr.timeout=timeoutMs
   for(const [name,value] of Object.entries(headers))xhr.setRequestHeader(name,value)
   xhr.upload.onprogress=event=>{
    if(settled||!Number.isFinite(event.loaded)||event.loaded<=lastBytes)return
    lastBytes=event.loaded;resetIdle()
    if(event.lengthComputable&&event.total>0){
     const percent=Math.min(99,Math.max(0,Math.floor(event.loaded/event.total*100)))
     if(percent>lastPercent){lastPercent=percent;onProgress(percent)}
    }
   }
   xhr.onload=()=>{
    if(settled)return
    let result:ChaterMediaUploadResponse={}
    try{result=JSON.parse(xhr.responseText)??{}}catch{/* Invalid response is rejected by shared validation. */}
    settled=true;cleanup();resolve({ok:xhr.status>=200&&xhr.status<300,result})
   }
   xhr.onerror=()=>fail(Error('The upload could not connect. Check your connection and retry.'))
   xhr.ontimeout=()=>fail(Error('The upload took too long. Check your connection and retry.'))
   xhr.onabort=()=>fail(new DOMException('Upload cancelled','AbortError'))
   signal.addEventListener('abort',abort,{once:true})
   if(signal.aborted){abort();return}
   resetIdle();xhr.send(file)
  }catch(error){fail(error instanceof Error?error:Error('The upload could not start.'))}
 })
}

export async function uploadChaterMedia(
  user: TokenUser,
  file: File,
  options: ChaterMediaUploadOptions,
): Promise<string> {
  if(options.signal?.aborted)throw new DOMException('Upload cancelled','AbortError')
  const token = await user.getIdToken()
  if(options.signal?.aborted)throw new DOMException('Upload cancelled','AbortError')
  const headers: Record<string, string> = {
    Authorization: 'Bearer ' + token,
    'Content-Type': file.type,
    'X-Chater-Media-Category': options.category,
  }
  if (options.scope) headers['X-Chater-Media-Scope'] = options.scope
  if (options.conversationId) headers['X-Chater-Conversation-Id'] = options.conversationId
  if (options.groupId) headers['X-Chater-Group-Id'] = options.groupId
  if (options.category === 'moment') {
    if(!options.momentId||!/^[A-Za-z0-9_-]{1,128}$/.test(options.momentId)||!options.expiresAt)throw Error('Missing Moment upload identity.')
    headers['X-Chater-Moment-Expires-At'] = String(options.expiresAt)
    headers['X-Chater-Moment-Id']=options.momentId
  }

  const controller = new AbortController()
  const abort=()=>controller.abort()
  options.signal?.addEventListener('abort',abort,{once:true})
  if(options.signal?.aborted)abort()
  const timeout = window.setTimeout(abort, options.timeoutMs ?? 60_000)
  try {
    let ok:boolean,result:ChaterMediaUploadResponse
    if(options.category==='moment'&&options.onProgress&&typeof XMLHttpRequest==='function'){
      const response=await postMediaWithProgress(CHATER_MEDIA_BASE_URL+'/upload',file,headers,controller.signal,options.timeoutMs??60_000,options.onProgress)
      ok=response.ok;result=response.result
    }else{
      const response=await fetch(CHATER_MEDIA_BASE_URL+'/upload',{method:'POST',headers,body:file,signal:controller.signal})
      ok=response.ok
      result=await response.json().catch(()=>({})) as ChaterMediaUploadResponse
    }
    const privateParts=privateMomentParts(result.url)
    const valid=options.category==='moment'?privateParts?.owner===user.uid&&privateParts?.id===options.momentId:isChaterMediaUrl(result.url)&&new URL(result.url).pathname.startsWith('/media/users/'+encodeURIComponent(user.uid)+'/')
    if (!ok || !result.success || !valid || typeof result.url!=='string') {
      throw new Error(result.error || 'Chater could not upload this file to Cloudflare R2. Please try again.')
    }
    if(controller.signal.aborted)throw new DOMException('Upload cancelled','AbortError')
    return result.url
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('The upload took too long. Check your connection and try again.')
    }
    throw error
  } finally {
    window.clearTimeout(timeout)
    options.signal?.removeEventListener('abort',abort)
  }
}

/** Historical uploaded URLs remain valid references; new uploads are R2 only. */
export function migratedChaterMedia(value:unknown):string {
 if(typeof value!=='string'||!value)return ''
 if(isChaterMediaUrl(value))return value
 try{
  const url=new URL(value)
  if(url.origin==='https://chater-r2-test.henrymeraldcompany.workers.dev'&&url.pathname.startsWith('/media/users/'))return CHATER_MEDIA_BASE_URL+url.pathname
  if(url.origin!=='https://res.cloudinary.com'||!url.pathname.startsWith('/amzak6nf/'))return value
  const parts=url.pathname.split('/').filter(Boolean).map(decodeURIComponent)
  const base=parts.indexOf('chater')
  if(base<0||parts[2]!=='upload')return value
  const category=parts[base+1],uid=parts[base+2],tail=parts.slice(base+3)
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(uid)||!tail.every(part=>/^[A-Za-z0-9_.%-]+$/.test(part)&&!part.includes('..')))return value
  const kind=category==='profiles'?'profile':category==='moments'?'moments':category==='wallpapers'?'wallpapers':''
  if(!kind||!tail.length)return value
  tail[tail.length-1]='legacy-'+tail[tail.length-1]
  return CHATER_MEDIA_BASE_URL+'/media/'+['users',uid,kind,...tail].map(encodeURIComponent).join('/')
 }catch{return value}
}
// Every legacy Chater object and the four original preview bucket objects
// have been copied to the production R2 bucket and verified byte-for-byte.
// Only translate saved historic identifiers; no request is made to the old provider.
export const LEGACY_COPY_VERIFIED=true
export function resolveChaterMedia(value:unknown):string{return migratedChaterMedia(value)}
export function isStoredWallpaper(value:unknown):value is string {
 return typeof value==='string'&&(value===''||isChaterMediaUrl(value)||migratedChaterMedia(value)!==value)
}
