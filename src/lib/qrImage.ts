import {validateStillJpeg} from './photoCompression'

export const QR_IMAGE_LIMIT=10*1024*1024
const MAX_PIXELS=16_000_000
const canonicalBase='https://henrymeraldcompany-bit.github.io/chater/'
const username=/^[a-z0-9_]{3,20}$/
// Gallery codes can only resolve a Chater identity or the existing invitation
// preview. Never retain arbitrary decoded text, foreign URLs or query fields.
export function galleryQRValue(raw:string,inviteOnly:boolean,currentBase:string){
 if(typeof raw!=='string'||!raw||raw.length>1024||/[^\x20-\x7e]/.test(raw))return null
 try{
  const url=new URL(raw),path=(u:URL)=>u.pathname.replace(/\/+$/,'')||'/'
  if(url.username||url.password||![new URL(currentBase),new URL(canonicalBase)].some(base=>base.origin===url.origin&&path(base)===path(url)))return null
  const invitation=url.hash.match(/^#invite=([a-f0-9]{48})$/)
  if(invitation&&!url.search)return {kind:'invite' as const,value:canonicalBase+'#invite='+invitation[1]}
  const name=url.searchParams.get('chater_user')
  if(!inviteOnly&&!url.hash&&name&&username.test(name)&&Array.from(url.searchParams.keys()).length===1)return {kind:'profile' as const,value:'@'+name}
 }catch{/* Unrecognized data is not displayed or opened. */}
 return null
}
export function inspectQRImage(bytes:Uint8Array,mime:string){
 let size:{width:number;height:number},type:string
 if(bytes.length>=33&&[137,80,78,71,13,10,26,10].every((value,i)=>bytes[i]===value)){
  type='image/png'
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  const label=(at:number)=>String.fromCharCode(...bytes.subarray(at,at+4))
  if(v.getUint32(8)!==13||label(12)!=='IHDR')throw Error('Choose a still PNG or JPEG image.')
  size={width:v.getUint32(16),height:v.getUint32(20)}
  let final=false,data=false
  for(let at=8;at+12<=bytes.length;){
   const length=v.getUint32(at),name=label(at+4),next=at+12+length
   if(next>bytes.length||name==='acTL'||name==='fcTL'||name==='fdAT')throw Error('Choose a still PNG or JPEG image.')
   if(name==='IDAT')data=true
   if(name==='IEND'){final=length===0&&next===bytes.length;break}
   at=next
  }
  if(!final||!data)throw Error('Choose a still PNG or JPEG image.')
 }else{
  type='image/jpeg'
  try{size=validateStillJpeg(bytes)}catch{throw Error('Choose a still PNG or JPEG image.')}
 }
 if(mime&&mime.toLowerCase()!==type)throw Error('Choose a still PNG or JPEG image.')
 if(!size.width||!size.height||size.width*size.height>MAX_PIXELS||Math.max(size.width,size.height)>8192)throw Error('Image is too large. Crop around the QR code and try again.')
 return {...size,type}
}
function readLocalImage(file:Blob,signal:AbortSignal){
 signal.throwIfAborted()
 return new Promise<{image:HTMLImageElement;release:()=>void}>((resolve,reject)=>{
  const image=new Image(),url=URL.createObjectURL(file)
  const release=()=>{image.removeAttribute('src');URL.revokeObjectURL(url)}
  const clean=()=>{clearTimeout(timer);signal.removeEventListener('abort',abort);image.onload=null;image.onerror=null}
  const fail=(error:Error)=>{clean();release();reject(error)}
  const abort=()=>fail(new DOMException('Cancelled','AbortError'))
  const timer=setTimeout(()=>fail(Error('Could not open this image.')),10000)
  signal.addEventListener('abort',abort,{once:true})
  image.onload=()=>{clean();resolve({image,release})}
  image.onerror=()=>fail(Error('Could not open this image.'))
  image.src=url
 })
}
/** Bounded local-only scan of a user-selected screenshot/photo. No network,
 * camera access, image metadata retention, or implicit profile/invite lookup. */
export async function scanQRImage(file:File,signal:AbortSignal):Promise<string>{
 signal.throwIfAborted()
 if(!file.size||file.size>QR_IMAGE_LIMIT)throw Error('Choose a PNG or JPEG image up to 10 MB.')
 const bytes=new Uint8Array(await file.arrayBuffer())
 signal.throwIfAborted()
 const info=inspectQRImage(bytes,file.type)
 const {default:decode}=await import('jsqr')
 signal.throwIfAborted()
 const decoded=await readLocalImage(new Blob([bytes],{type:info.type}),signal)
 const canvas=document.createElement('canvas')
 try{
  signal.throwIfAborted()
  const {naturalWidth:w,naturalHeight:h}=decoded.image
  if(!w||!h||w*h>MAX_PIXELS||Math.max(w,h)>8192)throw Error('Image is too large. Crop around the QR code and try again.')
  const scale=Math.min(1,1280/Math.max(w,h))
  canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale))
  const ctx=canvas.getContext('2d',{willReadFrequently:true})
  if(!ctx)throw Error('Could not open this image.')
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.drawImage(decoded.image,0,0,canvas.width,canvas.height)
  const frame=ctx.getImageData(0,0,canvas.width,canvas.height)
  const value=decode(frame.data,canvas.width,canvas.height,{inversionAttempts:'attemptBoth'})?.data||''
  signal.throwIfAborted()
  return value
 }finally{decoded.release();canvas.width=0;canvas.height=0}
}
