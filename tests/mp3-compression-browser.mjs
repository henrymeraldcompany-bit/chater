// Optional real encoder/decoder test: no production files, Firebase or upload.
// Requires ffmpeg and a Chromium build with MP3 decode and MediaRecorder.
import {createServer} from 'node:http'
import {spawn,execFileSync} from 'node:child_process'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {build} from 'esbuild'
import assert from 'node:assert/strict'
const profile=await mkdtemp(join(tmpdir(),'chater-mp3-'))
const bundle=(await build({entryPoints:['src/lib/audioCompression.ts'],bundle:true,format:'esm',write:false,plugins:[{name:'offline-firebase-fixture',setup(b){
 b.onResolve({filter:/^\.\/firebase$/},()=>({path:'fixture-firebase',namespace:'fixture'}))
 b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const firebaseApp=null,firestoreDb=null;'}))
}}]})).outputFiles[0].text
const html=`<!doctype html><meta charset="utf-8"><script type="module">
import {optimizeAudioFile,inspectMp3} from './audio.js'
let result
try{
 const data=await (await fetch('/fixture.mp3')).arrayBuffer()
 const source=new File([data],'fixture.mp3',{type:'audio/mpeg'})
 const info=inspectMp3(data),progress=[]
 const output=await optimizeAudioFile(source,new AbortController().signal,n=>progress.push(n))
 const context=new AudioContext()
 const decoded=await context.decodeAudioData(await output.arrayBuffer())
 const peak=(ch,start,end)=>{let p=0;const a=decoded.getChannelData(ch);for(let i=Math.floor(start*decoded.sampleRate);i<Math.min(a.length,end*decoded.sampleRate);i++)p=Math.max(p,Math.abs(a[i]));return p}
 const peaks=[0,1].flatMap(ch=>[peak(ch,.5,1.5),peak(ch,6.5,7.5)])
 await context.close()
 const controller=new AbortController()
 let cancelled=false
 try{await optimizeAudioFile(source,controller.signal,()=>controller.abort())}catch(e){cancelled=e.name==='AbortError'}
 const original=new Uint8Array(await source.arrayBuffer()),before=new Uint8Array(data)
 result={input:source.size,mediaBytes:info.mediaBytes,output:output.size,type:output.type,name:output.name,channels:decoded.numberOfChannels,duration:decoded.duration,peaks,finalProgress:progress.at(-1),cancelled,unchanged:original.every((v,i)=>v===before[i])}
}catch(e){result={error:String(e)}}
await fetch('/result',{method:'POST',body:JSON.stringify(result)})
</script>`
let settle,rejectResult,timer,child
const finished=new Promise((resolve,reject)=>{settle=resolve;rejectResult=reject})
let fixture
const server=createServer((req,res)=>{
 if(req.url==='/audio.js'){res.setHeader('content-type','application/javascript');res.end(bundle)}
 else if(req.url==='/fixture.mp3'){res.setHeader('content-type','audio/mpeg');res.end(fixture)}
 else if(req.url==='/'){res.setHeader('content-type','text/html');res.end(html)}
 else if(req.url==='/result'&&req.method==='POST'){let data='';req.on('data',v=>{data+=v;if(data.length>4096)req.destroy()});req.on('end',()=>{res.end('ok');try{settle(JSON.parse(data))}catch(e){rejectResult(e)}})}
 else{res.statusCode=404;res.end()}
})
try{
 const path=join(profile,'fixture.mp3')
 execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','aevalsrc=0.35*sin(2*PI*440*t)|0.28*sin(2*PI*680*t):s=48000:d=8','-c:a','libmp3lame','-b:a','320k','-y',path])
 fixture=await readFile(path)
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 child=spawn(process.env.CHROMIUM_BIN||'chromium',['--headless','--no-sandbox','--disable-gpu','--disable-background-networking','--disable-sync','--no-first-run','--no-proxy-server','--autoplay-policy=no-user-gesture-required','--user-data-dir='+join(profile,'chrome'),'http://127.0.0.1:'+server.address().port+'/'],{stdio:'ignore'})
 child.once('error',rejectResult);child.once('exit',code=>rejectResult(Error('Chromium exited '+code)))
 timer=setTimeout(()=>rejectResult(Error('Chromium MP3 fixture timed out')),45000)
 const r=await finished
 assert.equal(r.error,undefined)
 assert.ok(r.output<r.mediaBytes*.85,JSON.stringify(r));assert.equal(r.channels,2)
 assert.ok(r.duration>=7.92&&r.duration<=8.65,JSON.stringify(r))
 assert.ok(r.peaks.every(p=>p>.12),JSON.stringify(r))
 assert.match(r.name,/^fixture\.(ogg|webm|m4a)$/);assert.equal(r.finalProgress,100)
 assert.equal(r.cancelled,true);assert.equal(r.unchanged,true)
 console.log('Real Chromium MP3 optimization: complete stereo audio, actual savings, cancellation, original bytes verified.',r)
}finally{clearTimeout(timer);child?.kill();server.close();await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200})}
