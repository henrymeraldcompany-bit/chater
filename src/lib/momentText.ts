import {addMomentTextMetadata,normalizedMomentText,MOMENT_TEXT_WIDTH,MOMENT_TEXT_HEIGHT} from './momentTextMetadata'
export {MOMENT_TEXT_WIDTH,MOMENT_TEXT_HEIGHT} from './momentTextMetadata'
export const MOMENT_TEXT_COLORS=['#9dba3d','#c18b49','#8f79c6','#cc7782','#287b82','#253b62','#101619'] as const
const PAD_X=106,PAD_Y=160
export type MomentTextFont='clean'|'serif'|'bold'
export type MomentTextAlign='left'|'center'|'right'
export type MomentTextDesign={text:string;background:string;font:MomentTextFont;align:MomentTextAlign}

export function momentTextForeground(background:string){
 if(!/^#[\da-f]{6}$/i.test(background))throw Error('Choose a valid background colour.')
 const rgb=[1,3,5].map(i=>parseInt(background.slice(i,i+2),16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4)
 const luminance=.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2]
 return (luminance+.05)/.05>=1.05/(luminance+.05)?'#000000':'#ffffff'
}
function graphemes(word:string){
 // Use full grapheme clusters where available, so long emoji/combining
 // sequences are not cut in half by line wrapping.
 const Segmenter=(Intl as unknown as {Segmenter?:new (locale?:string,options?:{granularity:'grapheme'})=>{segment:(input:string)=>Iterable<{segment:string}>}}).Segmenter
 return Segmenter?Array.from(new Segmenter(undefined,{granularity:'grapheme'}).segment(word),x=>x.segment):Array.from(word)
}
export function wrapMomentText(text:string,maxWidth:number,measure:(s:string)=>number){
 if(!Number.isFinite(maxWidth)||maxWidth<=0)throw Error('Invalid text area.')
 const lines:string[]=[]
 for(const paragraph of text.split(/\r\n|\r|\n/)){
  const words=paragraph.trim().split(/[^\S\r\n]+/).filter(Boolean)
  if(!words.length){lines.push('');continue}
  let line=''
  for(const word of words){
   const candidate=line?line+' '+word:word
   if(measure(candidate)<=maxWidth){line=candidate;continue}
   if(line){lines.push(line);line=''}
   if(measure(word)<=maxWidth){line=word;continue}
   for(const unit of graphemes(word)){
    if(measure(unit)>maxWidth)return null
    if(line&&measure(line+unit)>maxWidth){lines.push(line);line=unit}else line+=unit
   }
  }
  if(line)lines.push(line)
 }
 return lines
}
export function fitMomentText(ctx:Pick<CanvasRenderingContext2D,'font'|'measureText'>,design:MomentTextDesign){
 const text=normalizedMomentText(design.text)
 if(!text||text.length>500||!['clean','serif','bold'].includes(design.font)||!['left','center','right'].includes(design.align))throw Error('Write up to 500 characters and choose a valid style.')
 const family=design.font==='serif'?'Georgia, serif':'Arial, sans-serif'
 const weight=design.font==='bold'?'700':'500'
 for(let fontSize=design.font==='bold'?82:74;fontSize>=24;fontSize-=2){
  ctx.font=weight+' '+fontSize+'px '+family
  const lines=wrapMomentText(text,MOMENT_TEXT_WIDTH-2*PAD_X,s=>ctx.measureText(s).width)
  const lineHeight=fontSize*1.45
  if(lines&&lines.length*lineHeight<=MOMENT_TEXT_HEIGHT-2*PAD_Y)return {lines,lineHeight,fontSize,font:ctx.font}
 }
 throw Error('This text has too many lines to fit. Remove some line breaks and try again.')
}
export async function renderMomentText(design:MomentTextDesign):Promise<File>{
 const foreground=momentTextForeground(design.background)
 const canvas=document.createElement('canvas')
 canvas.width=MOMENT_TEXT_WIDTH;canvas.height=MOMENT_TEXT_HEIGHT
 try{
  const ctx=canvas.getContext('2d')
  if(!ctx)throw Error('This device could not prepare the text Moment.')
  const {lines,lineHeight,font}=fitMomentText(ctx,design)
  ctx.fillStyle=design.background;ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.font=font;ctx.fillStyle=foreground;ctx.textAlign=design.align;ctx.textBaseline='middle'
  const x=design.align==='left'?PAD_X:design.align==='right'?canvas.width-PAD_X:canvas.width/2
  const startY=(canvas.height-lines.length*lineHeight)/2+lineHeight/2
  // No maxWidth scaling or silently clipped text: fitting was verified above.
  lines.forEach((line,index)=>{if(line)ctx.fillText(line,x,startY+index*lineHeight)})
  const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/png'))
  if(!blob||blob.type!=='image/png'||!blob.size||blob.size>10*1024*1024)throw Error('Could not prepare a valid text Moment. Try again.')
  const withText=await addMomentTextMetadata(blob,design.text)
  return new File([withText],'chater-text-moment.png',{type:'image/png'})
 }finally{canvas.width=0;canvas.height=0}
}
