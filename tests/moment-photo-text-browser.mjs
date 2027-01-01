// Optional real Chromium fixture: synthetic image only; no Firebase or uploads.
import {createServer} from 'node:http'
import {spawn} from 'node:child_process'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {build} from 'esbuild'
import assert from 'node:assert/strict'
const bundle=(await build({entryPoints:['src/lib/photoCompression.ts'],bundle:true,format:'esm',write:false,plugins:[{name:'offline-firebase-fixture',setup(b){
 b.onResolve({filter:/^\.\/firebase$/},()=>({path:'fixture-firebase',namespace:'fixture'}))
 b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const firebaseApp=null,firestoreDb=null;'}))
}}]})).outputFiles[0].text
const html=`<!doctype html><meta charset="utf-8"><script type="module">
import {editMomentPhoto,isEditedMomentPhoto,ORIGINAL_MOMENT_PHOTO} from './photo.js'
let result
try {
 const canvas=document.createElement('canvas');canvas.width=800;canvas.height=600
 const ctx=canvas.getContext('2d');ctx.fillStyle='#c43b21';ctx.fillRect(0,0,800,600)
 const original=new File([await new Promise(r=>canvas.toBlob(r,'image/jpeg',.95))],'original.jpg',{type:'image/jpeg'})
 const bytes=await original.arrayBuffer();const signal=new AbortController().signal
 const top=await editMomentPhoto(original,{turns:1,crop:'portrait',text:{text:'FUTO MAPS',position:'top',style:'dark'}},signal)
 const image=await createImageBitmap(top)
 const out=document.createElement('canvas');out.width=image.width;out.height=image.height
 const pixels=out.getContext('2d');pixels.drawImage(image,0,0);image.close()
 const [w,h]=[out.width,out.height]
 const sample=(x,y)=>Array.from(pixels.getImageData(x,y,1,1).data)
 const panel=sample(Math.floor(w*.18),Math.floor(w*.065))
 const outside=sample(Math.floor(w*.5),Math.floor(h*.85))
 const buf=pixels.getImageData(Math.floor(w*.1),Math.floor(w*.045),Math.floor(w*.8),Math.floor(h*.3)).data
 let white=0;for(let i=0;i<buf.length;i+=4)if(buf[i]>220&&buf[i+1]>220&&buf[i+2]>220)white++
 const bottom=await editMomentPhoto(original,{turns:0,crop:'original',text:{text:'Readable text',position:'bottom',style:'light'}},signal)
 const b=await createImageBitmap(bottom);canvas.width=b.width;canvas.height=b.height;ctx.drawImage(b,0,0);b.close()
 const light=Array.from(ctx.getImageData(100,565,1,1).data),above=Array.from(ctx.getImageData(400,30,1,1).data)
 const restored=await editMomentPhoto(original,ORIGINAL_MOMENT_PHOTO,signal)
 const restoredBytes=new Uint8Array(await restored.arrayBuffer())
 result={w,h,panel,outside,white,light,above,edited:isEditedMomentPhoto(top)&&isEditedMomentPhoto(bottom),reset:restored===original,unchanged:new Uint8Array(bytes).every((v,i)=>v===restoredBytes[i])}
}catch(e){result={error:String(e)}}
await fetch('/result',{method:'POST',body:JSON.stringify(result)})
</script>`
const profile=await mkdtemp(join(tmpdir(),'chater-photo-text-'))
let settle,rejectResult,timer,child
const finished=new Promise((resolve,reject)=>{settle=resolve;rejectResult=reject})
const server=createServer((req,res)=>{
 if(req.url==='/photo.js'){res.setHeader('content-type','application/javascript');res.end(bundle)}
 else if(req.url==='/'){res.setHeader('content-type','text/html');res.end(html)}
 else if(req.url==='/result'&&req.method==='POST'){let data='';req.on('data',v=>{data+=v;if(data.length>4096)req.destroy()});req.on('end',()=>{res.end('ok');try{settle(JSON.parse(data))}catch(e){rejectResult(e)}})}
 else{res.statusCode=404;res.end()}
})
try{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 child=spawn(process.env.CHROMIUM_BIN||'chromium',['--headless','--no-sandbox','--disable-gpu','--disable-background-networking','--disable-sync','--no-first-run','--no-proxy-server','--user-data-dir='+profile,'http://127.0.0.1:'+server.address().port+'/'],{stdio:'ignore'})
 child.once('error',rejectResult);child.once('exit',code=>rejectResult(Error('Chromium exited '+code)))
 timer=setTimeout(()=>rejectResult(Error('Chromium photo fixture timed out')),25000)
 const r=await finished
 assert.equal(r.error,undefined)
 assert.deepEqual([r.w,r.h],[600,750])
 assert.ok(r.panel.slice(0,3).every(v=>v<45),JSON.stringify(r))
 assert.ok(r.outside[0]>160&&r.outside[1]<90&&r.outside[2]<80)
 assert.ok(r.white>100)
 assert.ok(r.light.slice(0,3).every(v=>v>220),JSON.stringify(r))
 assert.ok(r.above[0]>160&&r.above[1]<90)
 assert.equal(r.edited,true);assert.equal(r.reset,true);assert.equal(r.unchanged,true)
 console.log('Real Chromium photo text: JPEG pixels, crop, panel contrast, glyphs, untouched original and reset verified.',r)
}finally{clearTimeout(timer);child?.kill();server.close();await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200})}
