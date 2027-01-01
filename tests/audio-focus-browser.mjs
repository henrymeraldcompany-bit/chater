// Real browser media elements and React controls; synthetic WAV tones only.
import {createServer} from 'node:http'
import {spawn} from 'node:child_process'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {build} from 'esbuild'
import assert from 'node:assert/strict'
const bundle=(await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
import React from 'react'
import {createRoot} from 'react-dom/client'
import WaveformPlayer from './src/components/WaveformPlayer'
import {useNativePlaybackFocus} from './src/lib/useNativePlaybackFocus'
import {beginAudioPlaybackIntent} from './src/lib/audioPlaybackFocus'
function wave(freq){const rate=16000,samples=rate*8,b=new ArrayBuffer(44+samples*2),v=new DataView(b);const str=(start,s)=>[...s].forEach((c,i)=>v.setUint8(start+i,c.charCodeAt(0)));str(0,'RIFF');v.setUint32(4,b.byteLength-8,true);str(8,'WAVE');str(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,rate,true);v.setUint32(28,rate*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);str(36,'data');v.setUint32(40,samples*2,true);for(let i=0;i<samples;i++)v.setInt16(44+i*2,Math.sin(i*2*Math.PI*freq/rate)*8000,true);return URL.createObjectURL(new Blob([b],{type:'audio/wav'}))}
const a=wave(420),b=wave(670),root=createRoot(document.getElementById('root'))
function Native(){const focus=useNativePlaybackFocus();return <audio id="native" controls {...focus} src={a}/>}
const wait=async(test,description)=>{const end=Date.now()+7000;while(Date.now()<end){if(test())return;await new Promise(r=>setTimeout(r,50))}throw Error('Timed out: '+description)}
let result
try{
 root.render(<><section id="first"><WaveformPlayer url={a} duration={12}/></section><section id="second"><WaveformPlayer url={b}/></section><Native/></>)
 const get=id=>document.querySelector('#'+id+' audio'),play=id=>document.querySelector('#'+id+' .wave-play'),range=id=>document.querySelector('#'+id+' input')
 await wait(()=>get('first')?.duration===8&&get('second')?.duration===8&&range('first')?.max==='8','real duration')
 play('first').click();await wait(()=>get('first').currentTime>.15&&!get('first').paused,'first actual playback')
 play('second').click();await wait(()=>get('first').paused&&get('second').currentTime>.15&&!get('second').paused,'exclusive second playback')
 const pausedTime=get('first').currentTime
 document.querySelector('#second .wave-speed').click()
 await wait(()=>get('second').playbackRate===1.5,'speed')
 // Dispatch browser's real range change using React-compatible native setter.
 const slider=range('second');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(slider,'3.5');slider.dispatchEvent(new Event('input',{bubbles:true}));slider.dispatchEvent(new Event('change',{bubbles:true}))
 await wait(()=>get('second').currentTime>=3.4,'actual seek')
 const seekText=slider.getAttribute('aria-valuetext')
 const native=document.querySelector('#native');await native.play()
 await wait(()=>get('second').paused&&!native.paused&&native.currentTime>.1,'native gallery adopts focus')
 const old=beginAudioPlaybackIntent(),latest=beginAudioPlaybackIntent()
 root.render(<><section id="first"><WaveformPlayer url={a} autoplayIntent={latest}/></section><section id="second"><WaveformPlayer url={b} autoplayIntent={old}/></section><Native/></>)
 await wait(()=>!get('first').paused&&get('second').paused&&native.paused,'older autoplay ignored')
 const current=get('first');root.unmount();await wait(()=>current.paused,'unmount paused')
 result={actualDuration:8,pausedTime,seekText,onePlayer:true,staleIgnored:true,nativePausedOnNewIntent:native.paused,unmountPaused:current.paused}
}catch(e){result={error:String(e)}}
await fetch('/result',{method:'POST',body:JSON.stringify(result)})
`},bundle:true,jsx:'automatic',format:'esm',write:false})).outputFiles[0].text
const profile=await mkdtemp(join(tmpdir(),'chater-audio-focus-'))
let settle,rejectResult,timer,child
const finished=new Promise((resolve,reject)=>{settle=resolve;rejectResult=reject})
const server=createServer((req,res)=>{
 if(req.url==='/fixture.js'){res.setHeader('content-type','application/javascript');res.end(bundle)}
 else if(req.url==='/'){res.setHeader('content-type','text/html');res.end('<!doctype html><div id="root"></div><script type="module" src="/fixture.js"></script>')}
 else if(req.url==='/result'&&req.method==='POST'){let data='';req.on('data',v=>{data+=v;if(data.length>4096)req.destroy()});req.on('end',()=>{res.end('ok');try{settle(JSON.parse(data))}catch(e){rejectResult(e)}})}
 else{res.statusCode=404;res.end()}
})
try{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 child=spawn(process.env.CHROMIUM_BIN||'chromium',['--headless','--no-sandbox','--disable-gpu','--disable-background-networking','--disable-sync','--no-first-run','--no-proxy-server','--mute-audio','--autoplay-policy=no-user-gesture-required','--user-data-dir='+profile,'http://127.0.0.1:'+server.address().port+'/'],{stdio:'ignore'})
 child.once('error',rejectResult);child.once('exit',code=>rejectResult(Error('Chromium exited '+code)))
 timer=setTimeout(()=>rejectResult(Error('Chromium playback fixture timed out')),45000)
 const r=await finished
 assert.equal(r.error,undefined)
 assert.ok(r.pausedTime>.15)
 assert.match(r.seekText,/0:03 of 0:08/)
 assert.equal(r.onePlayer,true);assert.equal(r.staleIgnored,true);assert.equal(r.nativePausedOnNewIntent,true);assert.equal(r.unmountPaused,true)
 console.log('Actual Chromium audio playback verified: pause on another play, native focus, real seek/rate, stale load, unmount.',r)
}finally{clearTimeout(timer);child?.kill();server.close();await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200})}
