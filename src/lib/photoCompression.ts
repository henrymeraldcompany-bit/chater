import {compressStillPng,pngCompressionAvailable} from './pngCompression'
import {assertNotCancelled,type QueuedAttachment} from './attachmentQueue'
import {ATTACHMENT_LIMIT} from './attachments'
import {drawMomentPhotoText,EMPTY_MOMENT_PHOTO_TEXT,validateMomentPhotoText,type MomentPhotoText} from './momentPhotoText'

export const PHOTO_TARGET_BYTES=1024*1024
const MIN_BYTES=256*1024
const MAX_PIXELS=40_000_000
const MAX_EDGE=2048

// Ordinary JPEG uses high-quality resize; supported still PNG uses lossless
// scanline recompression. Never silently transform WebP/GIF or uploaded tickets.
export function canMakeSmallerPhoto(item:QueuedAttachment){
 const file=item.originalFile||item.file
 const mime=file.type.toLowerCase()
 const jpeg=/\.jpe?g$/i.test(file.name)&&(!mime||mime==='image/jpeg')
 const png=/\.png$/i.test(file.name)&&(!mime||mime==='image/png')&&pngCompressionAvailable()
 return !item.attachment&&(jpeg||png)&&file.size>=MIN_BYTES&&file.size<=ATTACHMENT_LIMIT
}
export function validateStillJpeg(bytes:Uint8Array){
 if(bytes.length<8||bytes[0]!==0xff||bytes[1]!==0xd8||bytes.at(-2)!==0xff||bytes.at(-1)!==0xd9)throw Error('This is not an ordinary still JPEG. Original retained.')
 let offset=2,width=0,height=0,scanStart=0
 while(offset+3<bytes.length){
  if(bytes[offset++]!==0xff)throw Error('JPEG header could not be verified.')
  while(bytes[offset]===0xff)offset++
  const marker=bytes[offset++]
  if(marker===0xda){const length=bytes[offset]*256+bytes[offset+1];if(length<2||offset+length>=bytes.length)throw Error('Invalid JPEG scan.');scanStart=offset+length;break}
  if(marker===0xd9)break
  if(marker===0x00||marker===0xd8||marker>=0xd0&&marker<=0xd7)throw Error('Unexpected JPEG header.')
  const len=bytes[offset]*256+bytes[offset+1]
  if(len<2||offset+len>bytes.length)throw Error('Invalid JPEG metadata.')
  const data=bytes.subarray(offset+2,offset+len)
  if(marker===0xe2&&data[0]===77&&data[1]===80&&data[2]===70&&data[3]===0)throw Error('Multi-picture JPEGs are kept original.')
  if(marker===0xe1){
   const metadata=new TextDecoder().decode(data)
   if(/motionphoto|microvideo|container:directory/i.test(metadata))throw Error('Motion photos are kept original.')
  }
  if([0xc0,0xc1,0xc2].includes(marker)){
   if(data.length<6||![1,3].includes(data[5]))throw Error('This JPEG format is kept original.')
   height=data[1]*256+data[2];width=data[3]*256+data[4]
  }
  offset+=len
 }
 if(!scanStart)throw Error('JPEG scan could not be verified.')
 for(let i=scanStart;i<bytes.length-2;i++)if(bytes[i]===0xff&&bytes[i+1]===0xd9)throw Error('Multi-picture or appended media is kept original.')
 if(!width||!height||width*height>MAX_PIXELS)throw Error('This photo is too large to resize safely on this device.')
 return {width,height}
}

type Decoded={image:CanvasImageSource;width:number;height:number;release:()=>void}
function decodeImageElement(file:File,signal:AbortSignal):Promise<Decoded>{
 assertNotCancelled(signal)
 return new Promise((resolve,reject)=>{
  const url=URL.createObjectURL(file),img=new Image()
  let released=false
  const release=()=>{if(!released){released=true;URL.revokeObjectURL(url);img.removeAttribute('src')}}
  const cleanup=()=>{clearTimeout(timer);signal.removeEventListener('abort',cancel);img.onload=null;img.onerror=null}
  const fail=(err:Error)=>{cleanup();release();reject(err)}
  const cancel=()=>fail(new DOMException('Photo conversion cancelled','AbortError'))
  const timer=setTimeout(()=>fail(Error('Photo could not be opened. Original retained.')),10000)
  signal.addEventListener('abort',cancel,{once:true})
  img.onload=()=>{cleanup();resolve({image:img,width:img.naturalWidth,height:img.naturalHeight,release})}
  img.onerror=()=>fail(Error('Photo could not be opened. Original retained.'))
  img.src=url
 })
}
async function decodePhoto(file:File,signal:AbortSignal):Promise<Decoded>{
 assertNotCancelled(signal)
 if(typeof createImageBitmap==='function'){
  try{
   const bitmap=await new Promise<ImageBitmap>((resolve,reject)=>{
    let done=false
    const cleanup=()=>{clearTimeout(timer);signal.removeEventListener('abort',cancel)}
    const fail=(error:unknown)=>{if(!done){done=true;cleanup();reject(error)}}
    const cancel=()=>fail(new DOMException('Photo conversion cancelled','AbortError'))
    const timer=setTimeout(()=>fail(Error('Photo could not be opened.')),10000)
    signal.addEventListener('abort',cancel,{once:true})
    void Promise.resolve().then(()=>createImageBitmap(file,{imageOrientation:'from-image'})).then(bitmap=>{
     if(done||signal.aborted){bitmap.close();fail(new DOMException('Photo conversion cancelled','AbortError'));return}
     done=true;cleanup();resolve(bitmap)
    },fail)
   })
   return {image:bitmap,width:bitmap.width,height:bitmap.height,release:()=>bitmap.close()}
  }catch(error){if(signal.aborted)throw error}
 }
 return decodeImageElement(file,signal)
}
function encodeJpeg(canvas:HTMLCanvasElement,quality:number,signal:AbortSignal):Promise<Blob>{
 assertNotCancelled(signal)
 return new Promise((resolve,reject)=>{
  let done=false
  const settle=(error:Error|null,blob?:Blob|null)=>{if(done)return;done=true;clearTimeout(timer);signal.removeEventListener('abort',cancel);if(error||!blob)reject(error||Error('JPEG encoding failed.'));else resolve(blob)}
  const cancel=()=>settle(new DOMException('Photo conversion cancelled','AbortError'))
  const timer=setTimeout(()=>settle(Error('Photo encoding timed out.')),10000)
  signal.addEventListener('abort',cancel,{once:true})
  try{canvas.toBlob(blob=>settle(null,blob),'image/jpeg',quality)}catch{settle(Error('JPEG encoding failed.'))}
 })
}
export async function makeSmallerPhoto(file:File,signal:AbortSignal):Promise<File>{
 assertNotCancelled(signal)
 if(!canMakeSmallerPhoto({id:'candidate',file}))throw Error('Choose a supported still JPEG or PNG photo.')
 if(/\.png$/i.test(file.name))return compressStillPng(file,signal)
 validateStillJpeg(new Uint8Array(await file.arrayBuffer()))
 assertNotCancelled(signal)
 const source=await decodePhoto(file,signal)
 let canvas:HTMLCanvasElement|undefined
 try{
  assertNotCancelled(signal)
  if(!source.width||!source.height||source.width*source.height>MAX_PIXELS)throw Error('This photo is too large to resize safely.')
  canvas=document.createElement('canvas')
  const ctx=canvas.getContext('2d')
  if(!ctx)throw Error('Photo resizing is unavailable in this browser.')
  const scale=Math.min(1,MAX_EDGE/Math.max(source.width,source.height))
  // Prefer high-quality full-detail output. A 1 MiB target is soft:
  // bigger output is acceptable to avoid visibly damaging detailed photos.
  // Do not progressively shrink below 80% or encode at low quality.
  let best:Blob|undefined
  for(const shrink of [1,.85]){
   assertNotCancelled(signal)
   canvas.width=Math.max(1,Math.round(source.width*scale*shrink));canvas.height=Math.max(1,Math.round(source.height*scale*shrink))
   ctx.imageSmoothingEnabled=true
   ctx.imageSmoothingQuality='high'
   ctx.drawImage(source.image,0,0,canvas.width,canvas.height)
   for(const quality of [.92,.88,.84]){
    const blob=await encodeJpeg(canvas,quality,signal)
    assertNotCancelled(signal)
    if(blob.type!=='image/jpeg')throw Error('This browser cannot encode JPEG. Original retained.')
    if(blob.size>0&&blob.size<=file.size*.9){
     best??=blob
     if(blob.size<=PHOTO_TARGET_BYTES)return new File([blob],file.name,{type:'image/jpeg',lastModified:file.lastModified})
    }
   }
   // If the first high-quality resolution already has a useful reduction,
   // keep that detail rather than downscaling again merely to hit the target.
   if(best)return new File([best],file.name,{type:'image/jpeg',lastModified:file.lastModified})
  }
  throw Error('Could not make a meaningfully smaller photo. Original retained.')
 }finally{source.release();if(canvas){canvas.width=0;canvas.height=0}}
}


export type MomentPhotoCrop='original'|'square'|'portrait'|'landscape'|'story'|'story-fit-dark'|'story-fit-light'
export const isMomentPhotoFit=(crop:MomentPhotoCrop)=>crop==='story-fit-dark'||crop==='story-fit-light'
export type MomentPhotoFraming={zoom:number;x:number;y:number}
export const CENTER_MOMENT_FRAMING:MomentPhotoFraming={zoom:100,x:50,y:50}
export type MomentPhotoTone={brightness:number;contrast:number;saturation:number}
export const NEUTRAL_MOMENT_TONE:MomentPhotoTone={brightness:0,contrast:0,saturation:0}
export const MOMENT_TONE_CONTROLS=['brightness','contrast','saturation'] as const
export function sameMomentTone(a:MomentPhotoTone,b:MomentPhotoTone){
 return MOMENT_TONE_CONTROLS.every(key=>a[key]===b[key])
}
function validMomentTone(tone:MomentPhotoTone){
 return MOMENT_TONE_CONTROLS.every(key=>Number.isInteger(tone[key])&&tone[key]>=-100&&tone[key]<=100)
}
// Work on the final cropped pixels rather than a CSS-only preview. Use
// bounded 8-bit RGB, preserve alpha, and keep neutral adjustments lossless.
export function applyMomentTone(pixels:Uint8ClampedArray,tone:MomentPhotoTone){
 if(!validMomentTone(tone)||pixels.length%4!==0)throw Error('Invalid photo edit.')
 if(sameMomentTone(tone,NEUTRAL_MOMENT_TONE))return
 const saturation=1+tone.saturation/100,contrast=1+tone.contrast/100,brightness=tone.brightness*1.275
 for(let i=0;i<pixels.length;i+=4){
  const r=pixels[i],g=pixels[i+1],b=pixels[i+2]
  const gray=.2126*r+.7152*g+.0722*b
  pixels[i]=(gray+(r-gray)*saturation-127.5)*contrast+127.5+brightness
  pixels[i+1]=(gray+(g-gray)*saturation-127.5)*contrast+127.5+brightness
  pixels[i+2]=(gray+(b-gray)*saturation-127.5)*contrast+127.5+brightness
 }
}
export type MomentPhotoEdit={turns:0|1|2|3;crop:MomentPhotoCrop;framing?:MomentPhotoFraming;tone?:MomentPhotoTone;text?:MomentPhotoText}
export function sameMomentFraming(a:MomentPhotoFraming,b:MomentPhotoFraming){
 return a.zoom===b.zoom&&a.x===b.x&&a.y===b.y
}
export function isOriginalMomentPhoto(edit:MomentPhotoEdit){
 return edit.turns===0&&edit.crop==='original'&&(edit.framing??CENTER_MOMENT_FRAMING).zoom===100&&sameMomentTone(edit.tone??NEUTRAL_MOMENT_TONE,NEUTRAL_MOMENT_TONE)&&!edit.text?.text.trim()
}
export const ORIGINAL_MOMENT_PHOTO:MomentPhotoEdit={turns:0,crop:'original'}
const editedMomentPhotos=new WeakSet<File>()
export const isEditedMomentPhoto=(file:File)=>editedMomentPhotos.has(file)

export function canEditMomentPhoto(file:File){
 return file.type==='image/jpeg'&&file.size>0&&file.size<=ATTACHMENT_LIMIT
}

/** Always derive from the untouched source, never an already re-encoded
 * preview. Framing uses the rotated orientation and all work is local. */
export async function editMomentPhoto(file:File,edit:MomentPhotoEdit,signal:AbortSignal):Promise<File>{
 assertNotCancelled(signal)
 if(!canEditMomentPhoto(file))throw Error('Choose an ordinary JPEG up to 10 MB to edit.')
 const framing=edit.framing??CENTER_MOMENT_FRAMING,tone=edit.tone??NEUTRAL_MOMENT_TONE
 if(!validMomentTone(tone))throw Error('Invalid photo edit.')
 const photoText=edit.text??EMPTY_MOMENT_PHOTO_TEXT
 const hasText=Boolean(validateMomentPhotoText(photoText))
 if(![0,1,2,3].includes(edit.turns)||!['original','square','portrait','landscape','story','story-fit-dark','story-fit-light'].includes(edit.crop)
 ||![framing.zoom,framing.x,framing.y].every(Number.isFinite)||framing.zoom<100||framing.zoom>300||framing.x<0||framing.x>100||framing.y<0||framing.y>100)throw Error('Invalid photo edit.')
 const fit=isMomentPhotoFit(edit.crop)
 if(fit&&!sameMomentFraming(framing,CENTER_MOMENT_FRAMING))throw Error('Invalid photo edit.')
 if(isOriginalMomentPhoto(edit))return file
 validateStillJpeg(new Uint8Array(await file.arrayBuffer()))
 assertNotCancelled(signal)
 const source=await decodePhoto(file,signal)
 let canvas:HTMLCanvasElement|undefined
 try{
  assertNotCancelled(signal)
  if(!source.width||!source.height||source.width*source.height>MAX_PIXELS)throw Error('This photo is too large to edit safely.')
  const odd=edit.turns%2===1
  const rotatedWidth=odd?source.height:source.width
  const rotatedHeight=odd?source.width:source.height
  const ratio=edit.crop==='square'?1:edit.crop==='portrait'?4/5:edit.crop==='landscape'?16/9:edit.crop==='story'?9/16:rotatedWidth/rotatedHeight
  const cropWidth=Math.min(rotatedWidth,rotatedHeight*ratio)/(framing.zoom/100)
  const cropHeight=cropWidth/ratio
  // Offsets are normalized across the available travel, not the whole photo:
  // either edge is reachable and no framing can move outside the source.
  const offsetX=(rotatedWidth-cropWidth)*(framing.x/100-.5)
  const offsetY=(rotatedHeight-cropHeight)*(framing.y/100-.5)
  // Fit is a separate, fixed 9:16 canvas: all of the rotated photo stays visible.
  const scale=fit?Math.min(1080/rotatedWidth,1920/rotatedHeight):Math.min(1,MAX_EDGE/Math.max(cropWidth,cropHeight))
  canvas=document.createElement('canvas')
  canvas.width=fit?1080:Math.max(1,Math.round(cropWidth*scale))
  canvas.height=fit?1920:Math.max(1,Math.round(cropHeight*scale))
  const ctx=canvas.getContext('2d')
  if(!ctx)throw Error('Photo editing is unavailable in this browser.')
  ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high'
  ctx.translate(canvas.width/2-offsetX*scale,canvas.height/2-offsetY*scale)
  ctx.rotate(edit.turns*Math.PI/2)
  ctx.drawImage(source.image,-source.width*scale/2,-source.height*scale/2,source.width*scale,source.height*scale)
  if(!sameMomentTone(tone,NEUTRAL_MOMENT_TONE)){
   assertNotCancelled(signal)
   const image=ctx.getImageData(0,0,canvas.width,canvas.height)
   applyMomentTone(image.data,tone)
   ctx.putImageData(image,0,0)
  }
  if(fit){
   assertNotCancelled(signal)
   // Fill behind the existing image after colour processing so the selected
   // border does not change when editing the image's brightness or saturation.
   ctx.setTransform(1,0,0,1,0,0)
   ctx.globalCompositeOperation='destination-over'
   ctx.fillStyle=edit.crop==='story-fit-light'?'#ffffff':'#080d10'
   ctx.fillRect(0,0,canvas.width,canvas.height)
   ctx.globalCompositeOperation='source-over'
  }
  if(hasText){assertNotCancelled(signal);drawMomentPhotoText(ctx,canvas.width,canvas.height,photoText)}
  for(const quality of [.92,.88,.84]){
   const blob=await encodeJpeg(canvas,quality,signal)
   assertNotCancelled(signal)
   if(blob.type!=='image/jpeg')throw Error('This browser cannot encode JPEG. Original retained.')
   if(blob.size>0&&blob.size<=ATTACHMENT_LIMIT){
    const result=new File([blob],file.name,{type:'image/jpeg',lastModified:file.lastModified});editedMomentPhotos.add(result);return result
   }
  }
  throw Error('Edited photo is too large. Original retained.')
 }finally{source.release();if(canvas){canvas.width=0;canvas.height=0}}
}

// Layout photos are local, rendered sequentially to a fixed-size still image.
// The preview is the exact JPEG shared (no second automatic optimization).
export function canUseLayoutPhoto(file:File){
 return ['image/jpeg','image/png','image/webp'].includes(file.type)&&file.size>0&&file.size<=ATTACHMENT_LIMIT
}
export function momentLayoutCells(count:number,arrangement:'stack'|'grid'){
 const width=1080,height=1350,gap=12,innerW=width-2*gap,innerH=height-2*gap
 const halfW=(innerW-gap)/2,halfH=(innerH-gap)/2
 if(count===2)return arrangement==='stack'?[{x:gap,y:gap,w:innerW,h:halfH},{x:gap,y:gap+halfH+gap,w:innerW,h:halfH}]:[{x:gap,y:gap,w:halfW,h:innerH},{x:gap+halfW+gap,y:gap,w:halfW,h:innerH}]
 if(count===3)return [{x:gap,y:gap,w:innerW,h:halfH},{x:gap,y:gap+halfH+gap,w:halfW,h:halfH},{x:gap+halfW+gap,y:gap+halfH+gap,w:halfW,h:halfH}]
 if(count===4)return Array.from({length:4},(_,i)=>({x:gap+(i%2)*(halfW+gap),y:gap+Math.floor(i/2)*(halfH+gap),w:halfW,h:halfH}))
 throw Error('Choose two to four photos.')
}
export async function createMomentLayout(files:readonly File[],arrangement:'stack'|'grid',signal:AbortSignal){
 assertNotCancelled(signal)
 const cells=momentLayoutCells(files.length,arrangement)
 if(!files.every(canUseLayoutPhoto))throw Error('Choose JPG, PNG or WebP photos up to 10 MB each.')
 const canvas=document.createElement('canvas')
 canvas.width=1080;canvas.height=1350
 try{
  const ctx=canvas.getContext('2d')
  if(!ctx)throw Error('Photo layouts are unavailable in this browser.')
  ctx.fillStyle='#080d10';ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high'
  for(const [i,file] of files.entries()){
   assertNotCancelled(signal)
   if(file.type==='image/jpeg')validateStillJpeg(new Uint8Array(await file.arrayBuffer()))
   const source=await decodePhoto(file,signal)
   try{
    assertNotCancelled(signal)
    if(!source.width||!source.height||source.width*source.height>MAX_PIXELS)throw Error('A photo is too large to edit safely.')
    const {x,y,w,h}=cells[i],scale=Math.max(w/source.width,h/source.height),sw=w/scale,sh=h/scale
    ctx.drawImage(source.image,(source.width-sw)/2,(source.height-sh)/2,sw,sh,x,y,w,h)
   }finally{source.release()}
  }
  const blob=await encodeJpeg(canvas,.92,signal)
  assertNotCancelled(signal)
  if(blob.type!=='image/jpeg'||!blob.size||blob.size>ATTACHMENT_LIMIT)throw Error('Could not prepare a safe photo layout.')
  const result=new File([blob],'chater-moments-layout.jpg',{type:'image/jpeg'})
  editedMomentPhotos.add(result)
  return result
 }finally{canvas.width=0;canvas.height=0}
}
