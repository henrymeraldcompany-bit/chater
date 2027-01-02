import {assertNotCancelled} from './attachmentQueue'
import {ATTACHMENT_LIMIT} from './attachments'

// W3C PNG Third Edition: https://www.w3.org/TR/png/
// Recompress the exact zlib scanline stream; never decode through a canvas,
// change color samples, remove metadata, convert format or edit animation.
const SIGNATURE=Uint8Array.of(137,80,78,71,13,10,26,10)
const MAX_RAW=16*1024*1024,MAX_CHUNKS=1024,MAX_EDGE=4096
const CRC_TABLE=new Uint32Array(256)
for(let i=0;i<256;i++){let c=i;for(let b=0;b<8;b++)c=(c>>>1)^((c&1)?0xedb88320:0);CRC_TABLE[i]=c>>>0}
function crc(bytes:Uint8Array){let c=0xffffffff;for(let i=0;i<bytes.length;i++)c=(c>>>8)^CRC_TABLE[(c^bytes[i])&255];return (c^0xffffffff)>>>0}
const allowed=new Set(['IHDR','IDAT','IEND','PLTE','sRGB','gAMA','cHRM','pHYs','tEXt','tIME','bKGD','sBIT','tRNS','eXIf','iCCP','iTXt','zTXt'])
export const pngCompressionAvailable=()=>typeof CompressionStream==='function'&&typeof DecompressionStream==='function'
type Parsed={head:number;tail:number;rawBytes:number;stride:number;compressed:Uint8Array}
export function inspectStillPng(bytes:Uint8Array):Parsed{
 if(bytes.length<57||!SIGNATURE.every((b,i)=>b===bytes[i]))throw Error('Not an ordinary PNG.')
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),idats:Uint8Array[]=[]
 let at=8,head=0,tail=0,rawBytes=0,stride=0,count=0,ended=false,closedIdat=false,compressedSize=0
 while(at+12<=bytes.length&&++count<=MAX_CHUNKS){
  const size=view.getUint32(at),end=at+12+size
  if(end>bytes.length||size>0x7fffffff)throw Error('Invalid PNG chunk.')
  const kind=String.fromCharCode(...bytes.subarray(at+4,at+8)),data=bytes.subarray(at+8,end-4)
  if(!allowed.has(kind)||view.getUint32(end-4)!==crc(bytes.subarray(at+4,end-4)))throw Error('Unsupported or invalid PNG chunk.')
  if(count===1){
   if(kind!=='IHDR'||size!==13)throw Error('Missing PNG header.')
   const w=view.getUint32(at+8),h=view.getUint32(at+12),channels=({0:1,2:3,4:2,6:4} as Record<number,number>)[data[9]]
   if(!w||!h||w>MAX_EDGE||h>MAX_EDGE||data[8]!==8||!channels||data[10]||data[11]||data[12])throw Error('Only bounded noninterlaced 8-bit still PNGs are supported.')
   stride=1+w*channels;rawBytes=stride*h
   if(rawBytes>MAX_RAW)throw Error('PNG scanlines are too large for local optimization.')
  }else if(kind==='IHDR')throw Error('Duplicate PNG header.')
  if(kind==='IDAT'){
   if(closedIdat)throw Error('Nonconsecutive PNG image chunks.')
   if(!head)head=at
   tail=end;idats.push(data);compressedSize+=size
  }else if(head)closedIdat=true
  if(kind==='IEND'){if(size!==0||end!==bytes.length||!head)throw Error('Invalid PNG ending.');ended=true;break}
  at=end
 }
 if(!ended||!compressedSize||!rawBytes)throw Error('Incomplete PNG.')
 const compressed=new Uint8Array(compressedSize)
 let offset=0
 for(const chunk of idats){compressed.set(chunk,offset);offset+=chunk.length}
 return {head,tail,rawBytes,stride,compressed}
}
async function readBounded(stream:ReadableStream<Uint8Array>,max:number,signal:AbortSignal){
 assertNotCancelled(signal)
 const reader=stream.getReader(),out=new Uint8Array(max)
 let offset=0
 const stop=()=>{void reader.cancel().catch(()=>undefined)}
 signal.addEventListener('abort',stop,{once:true})
 try{
  while(true){
   assertNotCancelled(signal)
   const {done,value}=await reader.read()
   assertNotCancelled(signal)
   if(done)return out.subarray(0,offset)
   if(!value||offset+value.length>max){stop();throw Error('PNG exceeded its verified byte bound.')}
   out.set(value,offset);offset+=value.length
  }
 }finally{signal.removeEventListener('abort',stop);reader.releaseLock()}
}
const inflate=(data:Uint8Array,max:number,signal:AbortSignal)=>readBounded(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate')),max,signal)
export async function compressStillPng(file:File,signal:AbortSignal):Promise<File>{
 assertNotCancelled(signal)
 if(!pngCompressionAvailable()||file.size<256*1024||file.size>ATTACHMENT_LIMIT||!/\.png$/i.test(file.name)||file.type&&file.type.toLowerCase()!=='image/png')throw Error('Lossless PNG optimization is unavailable for this file.')
 const controller=new AbortController(),stop=()=>controller.abort()
 signal.addEventListener('abort',stop,{once:true})
 const timeout=setTimeout(stop,10000),job=controller.signal
 let raw:Uint8Array|undefined,verified:Uint8Array|undefined
 try{
  const input=new Uint8Array(await file.arrayBuffer());assertNotCancelled(job)
  const p=inspectStillPng(input)
  raw=await inflate(p.compressed,p.rawBytes,job)
  if(raw.length!==p.rawBytes)throw Error('PNG scanline length differs.')
  for(let i=0;i<raw.length;i+=p.stride)if(raw[i]>4)throw Error('Invalid PNG filter.')
  const encoded=await readBounded(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate')),p.compressed.length,job)
  const chunk=new Uint8Array(12+encoded.length),view=new DataView(chunk.buffer)
  view.setUint32(0,encoded.length);chunk.set([73,68,65,84],4);chunk.set(encoded,8);view.setUint32(chunk.length-4,crc(chunk.subarray(4,chunk.length-4)))
  const candidate=new File([input.subarray(0,p.head),chunk,input.subarray(p.tail)],file.name,{type:'image/png',lastModified:file.lastModified})
  if(candidate.size>file.size*.85||candidate.size>=file.size)throw Error('PNG is already efficiently compressed.')
  // Independent second inflate of final PNG bytes verifies precisely the
  // filtered scanlines as well as their CRC, not merely the rendered dimensions.
  const finalBytes=new Uint8Array(await candidate.arrayBuffer());assertNotCancelled(job)
  const next=inspectStillPng(finalBytes)
  if(next.rawBytes!==p.rawBytes||next.stride!==p.stride)throw Error('PNG geometry changed.')
  verified=await inflate(next.compressed,next.rawBytes,job)
  if(verified.length!==raw.length||!verified.every((n,i)=>n===raw![i]))throw Error('PNG scanlines changed.')
  assertNotCancelled(job);assertNotCancelled(signal)
  return candidate
 }catch(error){
  if(signal.aborted)assertNotCancelled(signal)
  if(job.aborted)throw Error('PNG optimization timed out. Original retained.')
  throw error
 }finally{clearTimeout(timeout);signal.removeEventListener('abort',stop);raw?.fill(0);verified?.fill(0)}
}
