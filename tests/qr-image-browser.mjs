// Optional real Chromium fixture: synthetic QR screenshots/photos only; no Firebase or uploads.
import {createServer} from 'node:http'
import {spawn} from 'node:child_process'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {build} from 'esbuild'
import assert from 'node:assert/strict'
const bundle=(await build({stdin:{contents:"export {scanQRImage,galleryQRValue} from './src/lib/qrImage';export {localQRMatrix} from './src/lib/localQRCode'",resolveDir:process.cwd(),sourcefile:'qr-fixture.ts'},bundle:true,format:'esm',write:false,plugins:[{name:'offline-firebase-fixture',setup(b){
 b.onResolve({filter:/^\.\/firebase$/},()=>({path:'fixture-firebase',namespace:'fixture'}))
 b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const firebaseApp=null,firestoreDb=null;'}))
}}]})).outputFiles[0].text
const html=`<!doctype html><meta charset="utf-8"><script type="module">
import {scanQRImage,galleryQRValue,localQRMatrix} from './photo.js'
let result
try {
 const base='https://henrymeraldcompany-bit.github.io/chater/',profile=base+'?chater_user=alpha',invite=base+'#invite='+'a'.repeat(48)
 const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1920
 const ctx=canvas.getContext('2d')
 const make=async(value,type)=>{
  ctx.fillStyle='#eef1f5';ctx.fillRect(0,0,1080,1920)
  if(value){const qr=localQRMatrix(value),n=qr.getModuleCount(),module=12,left=Math.floor((1080-n*module)/2),top=700
   ctx.fillStyle='#fff';ctx.fillRect(left-module*4,top-module*4,(n+8)*module,(n+8)*module)
   ctx.fillStyle='#000';for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(qr.isDark(y,x))ctx.fillRect(left+x*module,top+y*module,module,module)
  }
  return new File([await new Promise(r=>canvas.toBlob(r,type,.94))],type==='image/png'?'screen.png':'photo.jpg',{type})
 }
 const signal=new AbortController().signal,png=await make(profile,'image/png'),jpeg=await make(invite,'image/jpeg'),blank=await make(null,'image/png')
 const p=await scanQRImage(png,signal),j=await scanQRImage(jpeg,signal),empty=await scanQRImage(blank,signal)
 const bytesBefore=new Uint8Array(await png.arrayBuffer()),bytesAfter=new Uint8Array(await png.arrayBuffer())
 result={profile:p===profile,invite:j===invite,blank:empty==='',preview:galleryQRValue(p,false,base),invitePreview:galleryQRValue(j,true,base)?.kind,unchanged:bytesBefore.every((v,i)=>v===bytesAfter[i])}
}catch(e){result={error:String(e)}}
await fetch('/result',{method:'POST',body:JSON.stringify(result)})
</script>`
const profile=await mkdtemp(join(tmpdir(),'chater-qr-image-'))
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
 timer=setTimeout(()=>rejectResult(Error('Chromium QR fixture timed out')),25000)
 const r=await finished
 assert.equal(r.error,undefined)
 assert.equal(r.profile,true);assert.equal(r.invite,true);assert.equal(r.blank,true)
 assert.deepEqual(r.preview,{kind:'profile',value:'@alpha'});assert.equal(r.invitePreview,'invite');assert.equal(r.unchanged,true)
 console.log('Chromium QR fixture: actual PNG screenshot, JPEG invite photo, empty image and normalized local previews verified.',r)
}finally{clearTimeout(timer);child?.kill();server.close();await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200})}
