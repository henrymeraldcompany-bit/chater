// Actual disposable Chromium: raw PNG, RGBA decoded pixels and metadata.
// No production uploads, photos, file chooser or account data.
import {createServer} from 'node:http'
import {spawn} from 'node:child_process'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {crc32,deflateSync,inflateSync} from 'node:zlib'
import {build} from 'esbuild'
import assert from 'node:assert/strict'
const signature=Buffer.from([137,80,78,71,13,10,26,10])
const chunk=(kind,data)=>{const out=Buffer.alloc(data.length+12);out.writeUInt32BE(data.length);out.write(kind,4);data.copy(out,8);out.writeUInt32BE(crc32(out.subarray(4,-4)),out.length-4);return out}
const w=720,h=960,raw=Buffer.alloc((w*4+1)*h),hdr=Buffer.alloc(13)
hdr.writeUInt32BE(w);hdr.writeUInt32BE(h,4);hdr.set([8,6,0,0,0],8)
for(let y=0;y<h;y++)for(let x=0;x<w;x++){const at=y*(w*4+1)+1+x*4;raw.set([Math.floor(x/20)%2?240:20,Math.floor(y/24)%2?120:30,64,Math.floor(x/20)%3?255:128],at)}
const packed=deflateSync(raw,{level:0}),fixture=Buffer.concat([signature,chunk('IHDR',hdr),chunk('tEXt',Buffer.from('Comment\x00Synthetic screenshot')),chunk('IDAT',packed.subarray(0,packed.length/2)),chunk('IDAT',packed.subarray(packed.length/2)),chunk('IEND',Buffer.alloc(0))])
const bundle=(await build({stdin:{resolveDir:process.cwd(),loader:'ts',contents:`
import {makeSmallerPhoto,canMakeSmallerPhoto} from './src/lib/photoCompression'
try {
 const original=new File([await (await fetch('/fixture.png')).arrayBuffer()],'fixture.png',{type:'image/png',lastModified:1234})
 if(!canMakeSmallerPhoto({id:'fixture',file:original}))throw Error('PNG not eligible')
 const output=await makeSmallerPhoto(original,new AbortController().signal)
 if(output.name!==original.name||output.type!==original.type||output.lastModified!==original.lastModified||output.size>=original.size*.85)throw Error('Bad output')
 const pixels=async(file)=>{
  const bitmap=await createImageBitmap(file)
  try{
   if(bitmap.width!==720||bitmap.height!==960)throw Error('Dimensions changed')
   const canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height
   const ctx=canvas.getContext('2d');ctx.drawImage(bitmap,0,0);return ctx.getImageData(0,0,canvas.width,canvas.height).data
  }finally{bitmap.close()}
 }
 const before=await pixels(original),after=await pixels(output)
 if(before.length!==after.length||!after.every((b,i)=>b===before[i]))throw Error('Decoded RGBA changed')
 await fetch('/result',{method:'POST',body:output})
}catch(e){await fetch('/error',{method:'POST',body:String(e)})}
`},bundle:true,format:'esm',write:false,define:{'import.meta.env':'{}'}})).outputFiles[0].text
let settle,rejectResult,child,timer
const finished=new Promise((resolve,reject)=>{settle=resolve;rejectResult=reject})
const profile=await mkdtemp(join(tmpdir(),'chater-png-fixture-'))
const server=createServer((req,res)=>{
 if(req.url==='/'){res.setHeader('content-type','text/html');res.end('<script type="module" src="/test.js"></script>')}
 else if(req.url==='/test.js'){res.setHeader('content-type','application/javascript');res.end(bundle)}
 else if(req.url==='/fixture.png'){res.setHeader('content-type','image/png');res.end(fixture)}
 else if(req.method==='POST'&&(req.url==='/result'||req.url==='/error')){
  let size=0;const chunks=[]
  req.on('data',v=>{size+=v.length;if(size>fixture.length)req.destroy();else chunks.push(v)})
  req.on('end',()=>{const data=Buffer.concat(chunks);res.end('ok');if(req.url==='/error')rejectResult(Error(data.toString()));else settle(data)})
 }else{res.statusCode=404;res.end()}
})
const parse=(bytes)=>{const parts=[],metadata=[];let at=8;while(at<bytes.length){const n=bytes.readUInt32BE(at),end=at+n+12,type=bytes.toString('ascii',at+4,at+8);assert.equal(bytes.readUInt32BE(end-4),crc32(bytes.subarray(at+4,end-4)));if(type==='IDAT')parts.push(bytes.subarray(at+8,end-4));else metadata.push(bytes.subarray(at,end));at=end}assert.equal(at,bytes.length);return {raw:inflateSync(Buffer.concat(parts)),metadata}}
try{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 child=spawn(process.env.CHROMIUM_BIN||'chromium',['--headless','--no-sandbox','--disable-gpu','--disable-background-networking','--disable-sync','--no-first-run','--no-proxy-server','--user-data-dir='+profile,'http://127.0.0.1:'+server.address().port+'/'],{stdio:'ignore'})
 child.once('error',rejectResult);child.once('exit',code=>rejectResult(Error('Chromium exited '+code)))
 timer=setTimeout(()=>rejectResult(Error('Chromium PNG fixture timed out')),40000)
 const data=await finished,a=parse(fixture),b=parse(data)
 assert.deepEqual(b.raw,a.raw);assert.deepEqual(b.metadata,a.metadata);assert.ok(data.length<fixture.length*.85)
 console.log('Actual Chromium decoded every RGBA pixel identically; independent zlib verified raw scanlines, all metadata and CRCs. '+fixture.length+' → '+data.length+' bytes.')
}finally{clearTimeout(timer);child?.kill();server.close();await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200})}
