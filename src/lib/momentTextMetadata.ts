// PNG iTXt, uncompressed UTF-8, immediately after IHDR. The text stays
// inside the same authenticated private R2 image, not a Firestore field.
// See https://www.w3.org/TR/png-3/#11iTXt .
const SIGNATURE=[137,80,78,71,13,10,26,10]
const HEADER_END=33
const MAX_HEADER=4096
const MAX_PNG=10*1024*1024
const MAX_TEXT=500
const KEY='Chater Text Moment'
const PREFIX=new TextEncoder().encode(KEY+'\0\0\0\0\0')
const ITXT=[105,84,88,116]
export const MOMENT_TEXT_WIDTH=1080
export const MOMENT_TEXT_HEIGHT=1920

export function normalizedMomentText(text:string){
 // Match the renderer's paragraph and word whitespace; omit non-rendered
 // leading/trailing whitespace and preserve internal explicit blank lines.
 const value=text.trim().split(/\r\n|\r|\n/).map(line=>line.trim().replace(/[^\S\r\n]+/g,' ')).join('\n')
 if(!value||text.trim().length>MAX_TEXT||value.includes('\0'))throw Error('Write up to 500 characters of valid text.')
 // UTF-8 must round-trip exactly; reject isolated UTF-16 surrogates.
 if(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(new TextEncoder().encode(value))!==value)throw Error('This text contains an invalid character.')
 return value
}
function crc32(bytes:Uint8Array){
 let value=0xffffffff
 for(const byte of bytes){
  value^=byte
  for(let bit=0;bit<8;bit++)value=(value>>>1)^((value&1)?0xedb88320:0)
 }
 return (value^0xffffffff)>>>0
}
function equalAt(bytes:Uint8Array,offset:number,expected:ArrayLike<number>){
 return offset>=0&&offset+expected.length<=bytes.length&&Array.from(expected).every((byte,index)=>bytes[offset+index]===byte)
}
function validHeader(bytes:Uint8Array){
 if(bytes.length<HEADER_END||!equalAt(bytes,0,SIGNATURE)||!equalAt(bytes,12,[73,72,68,82]))return false
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
 return view.getUint32(8)===13&&view.getUint32(16)===MOMENT_TEXT_WIDTH&&view.getUint32(20)===MOMENT_TEXT_HEIGHT&&view.getUint32(29)===crc32(bytes.subarray(12,29))
}
async function prefixBytes(blob:Blob,length:number){
 const part=blob.slice(0,length)
 if(typeof part.arrayBuffer==='function')return new Uint8Array(await part.arrayBuffer())
 return new Uint8Array(await new Promise<ArrayBuffer>((resolve,reject)=>{
  const reader=new FileReader()
  reader.onload=()=>reader.result instanceof ArrayBuffer?resolve(reader.result):reject(Error('Unable to read image.'))
  reader.onerror=()=>reject(Error('Unable to read image.'))
  reader.readAsArrayBuffer(part)
 }))
}
export async function addMomentTextMetadata(blob:Blob,text:string):Promise<Blob>{
 const normalized=normalizedMomentText(text)
 const header=await prefixBytes(blob,HEADER_END)
 if(blob.type!=='image/png'||!validHeader(header)||blob.size<=HEADER_END||blob.size>MAX_PNG)throw Error('Could not prepare a valid text Moment.')
 const encoded=new TextEncoder().encode(normalized)
 const payloadLength=PREFIX.length+encoded.length
 const chunk=new Uint8Array(payloadLength+12)
 const view=new DataView(chunk.buffer)
 view.setUint32(0,payloadLength);chunk.set(ITXT,4);chunk.set(PREFIX,8);chunk.set(encoded,8+PREFIX.length)
 view.setUint32(8+payloadLength,crc32(chunk.subarray(4,8+payloadLength)))
 if(blob.size+chunk.length>MAX_PNG)throw Error('The prepared text Moment is too large.')
 return new Blob([blob.slice(0,HEADER_END),chunk,blob.slice(HEADER_END)],{type:'image/png'})
}
/** The viewer only calls this for an authorized private PNG. Read a bounded
 * prefix, never decompress or trust arbitrary metadata, and fail harmlessly. */
export async function readMomentTextMetadata(blob:Blob):Promise<string>{
 if(blob.type!=='image/png'||blob.size>MAX_PNG||blob.size<=HEADER_END+12)return ''
 try{
  const bytes=await prefixBytes(blob,MAX_HEADER)
  if(!validHeader(bytes)||!equalAt(bytes,HEADER_END+4,ITXT))return ''
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  const length=view.getUint32(HEADER_END)
  const start=HEADER_END+8,end=start+length
  if(length<=PREFIX.length||end+4>bytes.length||!equalAt(bytes,start,PREFIX))return ''
  if(view.getUint32(end)!==crc32(bytes.subarray(HEADER_END+4,end)))return ''
  const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes.subarray(start+PREFIX.length,end))
  return normalizedMomentText(text)===text?text:''
 }catch{return ''}
}
