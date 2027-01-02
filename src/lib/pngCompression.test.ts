// @vitest-environment node
import {crc32,deflateSync,inflateSync} from 'node:zlib'
import {describe,expect,it,vi} from 'vitest'
import {compressStillPng,inspectStillPng} from './pngCompression'
import {canMakeSmallerPhoto,makeSmallerPhoto} from './photoCompression'
const sig=Buffer.from([137,80,78,71,13,10,26,10])
function chunk(kind:string,data:Uint8Array){
 const type=Buffer.from(kind),out=Buffer.alloc(data.length+12)
 out.writeUInt32BE(data.length,0);type.copy(out,4);Buffer.from(data).copy(out,8);out.writeUInt32BE(crc32(out.subarray(4,-4)),out.length-4);return out
}
function fixture({width=400,height=350,interlace=0,filter=0,level=0,extra='',truncate=false,rawExtra=false,noise=false}:{width?:number;height?:number;interlace?:number;filter?:number;level?:number;extra?:string;truncate?:boolean;rawExtra?:boolean;noise?:boolean}={}){
 const hdr=Buffer.alloc(13);hdr.writeUInt32BE(width,0);hdr.writeUInt32BE(height,4);hdr.set([8,6,0,0,interlace],8)
 const raw=Buffer.alloc((width*4+1)*height+(rawExtra?1:0))
 let seed=123456789
 const next=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return seed&255}
 for(let y=0;y<height;y++){const row=y*(width*4+1);raw[row]=filter;for(let x=0;x<width;x++)raw.set(noise?[next(),next(),next(),next()]:[x%255,y%255,90,(x+y)%256],row+1+x*4)}
 const deflated=deflateSync(raw,{level}),encoded=truncate?deflated.subarray(0,-2):deflated
 const meta=chunk('tEXt',Buffer.from('Comment\x00Original metadata'))
 const bytes=Buffer.concat([sig,chunk('IHDR',hdr),meta,...(extra?[chunk(extra,Buffer.alloc(8))]:[]),chunk('IDAT',encoded.subarray(0,Math.floor(encoded.length/2))),chunk('IDAT',encoded.subarray(Math.floor(encoded.length/2))),chunk('IEND',Buffer.alloc(0))])
 return {bytes,raw,file:new File([bytes],'fixture.png',{type:'image/png',lastModified:1234})}
}
describe('lossless PNG data-only optimization',()=>{
 it('recompresses with exact raw scanlines, alpha, dimensions, metadata and original name',async()=>{
  const {file,bytes,raw}=fixture(),source=inspectStillPng(bytes)
  expect(canMakeSmallerPhoto({id:'p',file})).toBe(true)
  const result=await makeSmallerPhoto(file,new AbortController().signal)
  expect(result.size).toBeLessThan(file.size*.85)
  expect(result.type).toBe('image/png');expect(result.name).toBe(file.name);expect(result.lastModified).toBe(1234)
  const after=new Uint8Array(await result.arrayBuffer()),parsed=inspectStillPng(after)
  expect(parsed.stride).toBe(source.stride);expect(parsed.rawBytes).toBe(source.rawBytes)
  expect(inflateSync(parsed.compressed)).toEqual(raw)
  expect(Buffer.from(after.subarray(0,parsed.head))).toEqual(bytes.subarray(0,source.head))
  expect(Buffer.from(after.subarray(parsed.tail))).toEqual(bytes.subarray(source.tail))
  expect(Buffer.from(await file.arrayBuffer())).toEqual(bytes)
 })
 it.each([{interlace:1},{extra:'acTL'},{extra:'vpAg'},{filter:5},{truncate:true},{rawExtra:true}])('rejects unsupported or malformed stream %o',async options=>{
  const {file}=fixture(options)
  await expect(compressStillPng(file,new AbortController().signal)).rejects.toThrow()
 })
 it('rejects bad CRC, appended bytes and excessive raw size',()=>{
  const {bytes}=fixture()
  const corrupt=Buffer.from(bytes);corrupt[30]^=1
  expect(()=>inspectStillPng(corrupt)).toThrow()
  expect(()=>inspectStillPng(Buffer.concat([bytes,Buffer.from([0])]))).toThrow()
  const hdr=Buffer.alloc(13);hdr.writeUInt32BE(4096,0);hdr.writeUInt32BE(4096,4);hdr.set([8,6,0,0,0],8)
  expect(()=>inspectStillPng(Buffer.concat([sig,chunk('IHDR',hdr),chunk('IDAT',Buffer.alloc(1)),chunk('IEND',Buffer.alloc(0))]))).toThrow(/too large/)
 })
 it('keeps already efficient input, MIME mismatch, cancellation and uploaded tickets unchanged',async()=>{
  const {file}=fixture({level:6,noise:true})
  expect(canMakeSmallerPhoto({id:'p',file})).toBe(true)
  await expect(compressStillPng(file,new AbortController().signal)).rejects.toThrow(/efficiently compressed|byte bound/)
  const source=fixture().file,c=new AbortController();c.abort()
  await expect(compressStillPng(source,c.signal)).rejects.toMatchObject({name:'AbortError'})
  expect(canMakeSmallerPhoto({id:'p',file:new File([source],'wrong.png',{type:'image/jpeg'})})).toBe(false)
  expect(canMakeSmallerPhoto({id:'p',file:source,attachment:{ticketId:'x',name:'fixture.png',size:1,mime:'image/png'}})).toBe(false)
 })
})

it('internal timeout returns a normal failure so automatic sharing can keep the original',async()=>{
 const {file}=fixture(),bytes=await file.arrayBuffer()
 let finish!:(v:ArrayBuffer)=>void
 Object.defineProperty(file,'arrayBuffer',{value:()=>new Promise<ArrayBuffer>(resolve=>{finish=resolve})})
 vi.useFakeTimers()
 try{
  const external=new AbortController(),job=compressStillPng(file,external.signal)
  const observed=expect(job).rejects.toThrow('PNG optimization timed out. Original retained.')
  await vi.advanceTimersByTimeAsync(10001);finish(bytes)
  await observed
  expect(external.signal.aborted).toBe(false)
 }finally{vi.useRealTimers()}
})
