// Actual local synthetic video and audio playback; no camera, account or upload.
import {createServer} from 'node:http'
import {spawn,execFileSync} from 'node:child_process'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {build} from 'esbuild'
import assert from 'node:assert/strict'
const profile=await mkdtemp(join(tmpdir(),'chater-range-'))
const bundle=(await build({stdin:{resolveDir:process.cwd(),contents:`
import {startMomentRangePreview} from './src/lib/momentRangePreview'
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const loaded=async(tag,url)=>{const m=document.createElement(tag);m.src=URL.createObjectURL(await (await fetch(url)).blob());m.controls=true;document.body.append(m);if(m.readyState<1)await new Promise((resolve,reject)=>{m.onloadedmetadata=resolve;m.onerror=reject});return m}
try{
 const video=await loaded('video','/video.webm'),audio=await loaded('audio','/audio.wav')
 let result,mutedDuring,videoStarted=false
 const before=performance.now()
 startMomentRangePreview(video,.5,1.8,true,r=>{result=r})
 await wait(250);mutedDuring=video.muted;videoStarted=!video.paused&&video.currentTime>=.5
 for(let i=0;i<100&&!result;i++)await wait(50)
 const videoResult={result,mutedDuring,videoStarted,paused:video.paused,mutedAfter:video.muted,position:video.currentTime,elapsed:performance.now()-before}
 result=undefined;const stop=startMomentRangePreview(audio,1,2.8,false,r=>{result=r})
 await wait(300);const audioStarted=!audio.paused&&audio.currentTime>=1;stop()
 const audioResult={result,audioStarted,paused:audio.paused,position:audio.currentTime}
 result=undefined;startMomentRangePreview(audio,.3,1.5,false,r=>{result=r})
 for(let i=0;i<100&&!result;i++)await wait(50)
 const audioEnd={result,paused:audio.paused,position:audio.currentTime}
 await fetch('/result',{method:'POST',body:JSON.stringify({videoResult,audioResult,audioEnd})})
}catch(e){await fetch('/error',{method:'POST',body:String(e)})}
`},bundle:true,format:'esm',write:false})).outputFiles[0].text
let settle,rejectResult,child,timer,video,audio
const finished=new Promise((resolve,reject)=>{settle=resolve;rejectResult=reject})
const server=createServer((req,res)=>{
 if(req.url==='/'){res.setHeader('content-type','text/html');res.end('<script type="module" src="/test.js"></script>')}
 else if(req.url==='/test.js'){res.setHeader('content-type','application/javascript');res.end(bundle)}
 else if(req.url==='/video.webm'){res.setHeader('content-type','video/webm');res.end(video)}
 else if(req.url==='/audio.wav'){res.setHeader('content-type','audio/wav');res.end(audio)}
 else if(req.method==='POST'&&['/result','/error'].includes(req.url)){let data='';req.on('data',v=>{data+=v;if(data.length>4096)req.destroy()});req.on('end',()=>{res.end('ok');if(req.url==='/error')rejectResult(Error(data));else settle(JSON.parse(data))})}
 else{res.statusCode=404;res.end()}
})
try{
 const videoPath=join(profile,'video.webm'),audioPath=join(profile,'audio.wav')
 execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=size=320x180:rate=24:duration=4','-f','lavfi','-i','sine=frequency=520:sample_rate=48000:duration=4','-c:v','libvpx','-c:a','libopus','-y',videoPath])
 execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','sine=frequency=390:sample_rate=48000:duration=4','-y',audioPath])
 video=await readFile(videoPath);audio=await readFile(audioPath)
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 child=spawn(process.env.CHROMIUM_BIN||'chromium',['--headless','--no-sandbox','--disable-gpu','--autoplay-policy=no-user-gesture-required','--disable-background-networking','--disable-sync','--no-first-run','--no-proxy-server','--user-data-dir='+join(profile,'chrome'),'http://127.0.0.1:'+server.address().port+'/'],{stdio:'ignore'})
 child.once('error',rejectResult);child.once('exit',code=>rejectResult(Error('Chromium exited '+code)))
 timer=setTimeout(()=>rejectResult(Error('Chromium range preview timed out')),25000)
 const r=await finished
 assert.equal(r.videoResult.result,'finished');assert.equal(r.videoResult.videoStarted,true);assert.equal(r.videoResult.mutedDuring,true);assert.equal(r.videoResult.paused,true);assert.equal(r.videoResult.mutedAfter,false);assert.ok(Math.abs(r.videoResult.position-1.8)<.2);assert.ok(r.videoResult.elapsed>=1000&&r.videoResult.elapsed<3500)
 assert.equal(r.audioResult.audioStarted,true);assert.equal(r.audioResult.result,'stopped');assert.equal(r.audioResult.paused,true);assert.ok(r.audioResult.position>=1&&r.audioResult.position<2.8)
 assert.equal(r.audioEnd.result,'finished');assert.equal(r.audioEnd.paused,true);assert.ok(Math.abs(r.audioEnd.position-1.5)<.2)
 console.log('Real Chromium selected video range, silent-preview restoration, audio cancel and bounded playback:',r)
}finally{clearTimeout(timer);child?.kill();server.close();await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200})}
