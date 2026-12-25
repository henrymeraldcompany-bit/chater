const MAX_ORIGINAL=30*1024*1024
export const MAX_WALLPAPER_BYTES=400*1024
const MAX_EDGE=1600
const IMAGE_MIME=/^image\/(jpeg|png|webp)$/
const LOCAL_DATA=/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/
export type PendingWallpaper={dataUrl:string;remoteUrl?:string}
const pendingKey=(uid:string,scope:string)=>'chater:pending-wallpaper:'+uid+':'+scope
export function readPendingWallpaper(uid:string,scope:string):PendingWallpaper|null{
 try{const p=JSON.parse(localStorage.getItem(pendingKey(uid,scope))||'null')
  if(!p||typeof p.dataUrl!=='string'||p.dataUrl.length>600000||!LOCAL_DATA.test(p.dataUrl))return null
  return {dataUrl:p.dataUrl,remoteUrl:typeof p.remoteUrl==='string'&&/^https:\/\/res\.cloudinary\.com\//i.test(p.remoteUrl)?p.remoteUrl:undefined}
 }catch{return null}
}
export function storePendingWallpaper(uid:string,scope:string,pending:PendingWallpaper|null){
 try{if(pending)localStorage.setItem(pendingKey(uid,scope),JSON.stringify(pending));else localStorage.removeItem(pendingKey(uid,scope));return true}catch{return false}
}
export function fileFromWallpaperData(dataUrl:string):File{
 if(!LOCAL_DATA.test(dataUrl)||dataUrl.length>600000)throw Error('Choose your wallpaper image again.')
 const split=dataUrl.indexOf(','),type=dataUrl.slice(5,dataUrl.indexOf(';'))
 const bytes=Uint8Array.from(atob(dataUrl.slice(split+1)),c=>c.charCodeAt(0))
 return new File([bytes],'wallpaper.'+(type==='image/jpeg'?'jpg':type.split('/')[1]),{type})
}
function dataURL(file:Blob):Promise<string>{
 return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>typeof reader.result==='string'?resolve(reader.result):reject(Error('Could not preview this image.'));reader.onerror=()=>reject(Error('Could not read this image.'));reader.readAsDataURL(file)})
}
function loadImage(file:File):Promise<{image:CanvasImageSource;width:number;height:number;release:()=>void}>{
 if(typeof createImageBitmap==='function')return createImageBitmap(file).then(bitmap=>({image:bitmap,width:bitmap.width,height:bitmap.height,release:()=>bitmap.close()})).catch(()=>loadImageElement(file))
 return loadImageElement(file)
}
function loadImageElement(file:File):Promise<{image:CanvasImageSource;width:number;height:number;release:()=>void}>{
 return new Promise((resolve,reject)=>{
  const url=URL.createObjectURL(file),img=new Image()
  const release=()=>URL.revokeObjectURL(url)
  const timer=setTimeout(()=>{release();reject(Error('This image could not be opened. Try a JPG, PNG or WebP.'))},10000)
  img.onload=()=>{clearTimeout(timer);resolve({image:img,width:img.naturalWidth,height:img.naturalHeight,release})}
  img.onerror=()=>{clearTimeout(timer);release();reject(Error('This image could not be opened. Try a JPG, PNG or WebP.'))}
  img.src=url
 })
}
const jpegBlob=(canvas:HTMLCanvasElement,quality:number)=>new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('Could not resize the wallpaper.')),'image/jpeg',quality))
export async function prepareWallpaper(file:File):Promise<{file:File;dataUrl:string}>{
 if(!file.type.startsWith('image/')||!file.size)throw Error('Choose an image for your wallpaper.')
 if(file.size>MAX_ORIGINAL)throw Error('Choose an image smaller than 30 MB.')
 // Small, supported originals need no expensive decode/re-encode.
 if(IMAGE_MIME.test(file.type)&&file.size<=MAX_WALLPAPER_BYTES)return {file,dataUrl:await dataURL(file)}
 const source=await loadImage(file)
 try{
  if(!source.width||!source.height)throw Error('This image is empty.')
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')
  if(!ctx)throw Error('Image resizing is unavailable in this browser.')
  const scale=Math.min(1,MAX_EDGE/Math.max(source.width,source.height))
  for(const shrink of [1,.8,.64,.5]){
   canvas.width=Math.max(1,Math.round(source.width*scale*shrink));canvas.height=Math.max(1,Math.round(source.height*scale*shrink))
   ctx.fillStyle='#13171c';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(source.image,0,0,canvas.width,canvas.height)
   for(const quality of [.84,.7,.55]){
    const blob=await jpegBlob(canvas,quality)
    if(blob.size<=MAX_WALLPAPER_BYTES){
     const optimized=new File([blob],'wallpaper.jpg',{type:'image/jpeg'})
     return {file:optimized,dataUrl:await dataURL(optimized)}
    }
   }
  }
  throw Error('This image could not be compressed. Choose a smaller picture.')
 }finally{source.release()}
}
/** The account-deletion worker expects this public-id prefix. Both parameters
 * are explicitly permitted for unsigned Cloudinary uploads. */
export function wallpaperForm(file:File,preset:string,folder:string,id:string=crypto.randomUUID()){
 const data=new FormData()
 data.append('file',file);data.append('upload_preset',preset)
 data.append('public_id',folder+'/'+id);data.append('asset_folder',folder)
 return data
}
export function clearAccountPendingWallpapers(uid:string){
 try{const prefix='chater:pending-wallpaper:'+uid+':';const keys=Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)).filter((k):k is string=>typeof k==='string'&&k.startsWith(prefix));keys.forEach(k=>localStorage.removeItem(k))}catch{/* optional local images */}
}
