// Synthetic local camera-free video with an audible test tone. No production upload.
import {createServer} from 'node:http'
import {spawn,execFileSync,spawnSync} from 'node:child_process'
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {build} from 'esbuild'
import assert from 'node:assert/strict'
const profile=await mkdtemp(join(tmpdir(),'chater-silent-video-'))
const bundle=(await build({entryPoints:['src/lib/momentVideoTrim.ts'],bundle:true,format:'esm',write:false,define:{'import.meta.env':'{}'},plugins:[{name:'offline-firebase-fixture',setup(b){
 b.onResolve({filter:/^\.\/firebase$/},()=>({path:'fixture-firebase',namespace:'fixture'}))
 b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const firebaseApp=null,firestoreDb=null;'}))
}}]})).outputFiles[0].text
const html=`<!doctype html><meta charset="utf-8"><script type="module">
import {trimMomentVideo,verifySilentVideo} from './trim.js'
let result
try{
 const data=await (await fetch('/source.webm')).arrayBuffer(),original=new File([data],'source.webm',{type:'video/webm'})
 const progress=[],silent=await trimMomentVideo(original,.4,2.9,new AbortController().signal,n=>progress.push(n),true)
 const tracks=verifySilentVideo(await silent.arrayBuffer(),silent.type)
 const audible=await trimMomentVideo(original,.4,2.9,new AbortController().signal,()=>{},false)
 await fetch('/silent',{method:'POST',body:silent})
 await fetch('/audible',{method:'POST',body:audible})
 const after=new Uint8Array(await original.arrayBuffer()),before=new Uint8Array(data)
 result={tracks,silentSize:silent.size,audibleSize:audible.size,type:silent.type,progress:progress.at(-1),unchanged:after.every((v,i)=>v===before[i])}
}catch(e){result={error:String(e)}}
await fetch('/result',{method:'POST',body:JSON.stringify(result)})
</script>`
const spawnVolume=path=>{const proc=spawnSync('ffmpeg',['-hide_banner','-i',path,'-map','0:a:0','-af','volumedetect','-f','null','-'],{encoding:'utf8'});assert.equal(proc.status,0);const match=proc.stderr.match(/max_volume: (-?[\d.]+) dB/);assert.ok(match);return Number(match[1])}
let settle,rejectResult,timer,child,fixture
const files=new Map()
const finished=new Promise((resolve,reject)=>{settle=resolve;rejectResult=reject})
const server=createServer((req,res)=>{
 if(req.url==='/trim.js'){res.setHeader('content-type','application/javascript');res.end(bundle)}
 else if(req.url==='/source.webm'){res.setHeader('content-type','video/webm');res.end(fixture)}
 else if(req.url==='/'){res.setHeader('content-type','text/html');res.end(html)}
 else if(req.method==='POST'&&['/silent','/audible'].includes(req.url)){const chunks=[];let size=0;req.on('data',v=>{size+=v.length;if(size>50*1024*1024)req.destroy();else chunks.push(v)});req.on('end',()=>{files.set(req.url,Buffer.concat(chunks));res.end('ok')})}
 else if(req.url==='/result'&&req.method==='POST'){let data='';req.on('data',v=>{data+=v;if(data.length>4096)req.destroy()});req.on('end',()=>{res.end('ok');try{settle(JSON.parse(data))}catch(e){rejectResult(e)}})}
 else{res.statusCode=404;res.end()}
})
try{
 const source=join(profile,'source.webm')
 execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=size=320x180:rate=24:duration=4','-f','lavfi','-i','sine=frequency=520:sample_rate=48000:duration=4','-c:v','libvpx','-b:v','500k','-c:a','libopus','-y',source])
 fixture=await readFile(source)
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 child=spawn(process.env.CHROMIUM_BIN||'chromium',['--headless','--no-sandbox','--disable-gpu','--disable-background-networking','--disable-sync','--no-first-run','--no-proxy-server','--autoplay-policy=no-user-gesture-required','--user-data-dir='+join(profile,'chrome'),'http://127.0.0.1:'+server.address().port+'/'],{stdio:'ignore'})
 child.once('error',rejectResult);child.once('exit',code=>rejectResult(Error('Chromium exited '+code)))
 timer=setTimeout(()=>rejectResult(Error('Chromium silent video timed out')),45000)
 const r=await finished
 assert.equal(r.error,undefined);assert.deepEqual(r.tracks,{videoTracks:1,audioTracks:0});assert.equal(r.progress,1);assert.equal(r.unchanged,true)
 const probe=async key=>{const path=join(profile,key.slice(1)+'.clip');await writeFile(path,files.get(key));return JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-of','json',path],{encoding:'utf8'})).streams}
 const silent=await probe('/silent'),audible=await probe('/audible')
 assert.deepEqual(silent.map(s=>s.codec_type),['video'])
 assert.equal(silent[0].width,320);assert.equal(silent[0].height,180)
 assert.deepEqual(audible.map(s=>s.codec_type).sort(),['audio','video'])
 const volume=spawnVolume(join(profile,'audible.clip'));assert.ok(volume>-45,JSON.stringify({volume}))
 console.log('Actual Chromium and independent FFprobe verified silent track removal, normal sound track, original intact.',{...r,audiblePeakDb:volume})
}finally{clearTimeout(timer);child?.kill();server.close();await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200})}
