import {wrapMomentText} from './momentText'
import {normalizedMomentText} from './momentTextMetadata'

export const PHOTO_TEXT_MAX=120
export type MomentPhotoText={text:string;position:'top'|'center'|'bottom';style:'dark'|'light'}
export const EMPTY_MOMENT_PHOTO_TEXT:MomentPhotoText={text:'',position:'bottom',style:'dark'}

export function sameMomentPhotoText(a:MomentPhotoText,b:MomentPhotoText){
 return a.text===b.text&&(!a.text.trim()||a.position===b.position&&a.style===b.style)
}

export function validateMomentPhotoText(value:MomentPhotoText){
 if(typeof value.text!=='string'||value.text.length>PHOTO_TEXT_MAX||!['top','center','bottom'].includes(value.position)||!['dark','light'].includes(value.style))throw Error('Invalid photo text.')
 return value.text.trim()?normalizedMomentText(value.text):''
}

/** Rasterize an opaque high-contrast text panel into the final photo. Text
 * is fitted after crop/rotation, and never silently clipped or truncated. */
export function drawMomentPhotoText(ctx:CanvasRenderingContext2D,width:number,height:number,value:MomentPhotoText){
 const text=validateMomentPhotoText(value)
 if(!text)return
 const short=Math.min(width,height)
 if(!Number.isFinite(short)||short<80)throw Error('This photo is too small for readable text.')
 const inset=Math.max(4,Math.round(short*.045)),pad=Math.max(5,Math.round(short*.035))
 const panelWidth=width-2*inset,availableWidth=panelWidth-2*pad
 const maxHeight=Math.min(height-2*inset,Math.floor(height*.46))
 ctx.setTransform(1,0,0,1,0,0)
 ctx.textAlign='center';ctx.textBaseline='alphabetic'
 const largest=Math.max(14,Math.floor(short*.075)),smallest=Math.max(14,Math.floor(short*.033))
 for(let size=largest;size>=smallest;size--){
  ctx.font='600 '+size+'px Arial, sans-serif'
  const measure=(line:string)=>{const m=ctx.measureText(line);return Math.max(m.width,2*Math.max(m.actualBoundingBoxLeft||0,m.actualBoundingBoxRight||0))}
  // Reserve margin for renderer overhangs as well as advance widths.
  const lines=wrapMomentText(text,availableWidth,measure)
  if(!lines)continue
  const metrics=lines.map(line=>ctx.measureText(line))
  const ascent=Math.max(size,...metrics.map(m=>m.actualBoundingBoxAscent||0))
  const descent=Math.max(size*.3,...metrics.map(m=>m.actualBoundingBoxDescent||0))
  const lineHeight=Math.ceil(ascent+descent+size*.12)
  const panelHeight=lines.length*lineHeight+2*pad
  if(panelHeight>maxHeight)continue
  const y=value.position==='top'?inset:value.position==='center'?Math.floor((height-panelHeight)/2):height-inset-panelHeight
  ctx.fillStyle=value.style==='dark'?'#101619':'#ffffff'
  ctx.fillRect(inset,y,panelWidth,panelHeight)
  ctx.fillStyle=value.style==='dark'?'#ffffff':'#101619'
  lines.forEach((line,i)=>{if(line)ctx.fillText(line,width/2,y+pad+ascent+i*lineHeight)})
  return
 }
 throw Error('This text does not fit the photo. Shorten it or choose a larger crop.')
}
