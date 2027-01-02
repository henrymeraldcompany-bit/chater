// Disposable real Chromium. No microphone/camera, real contacts, STUN, or
// external network addresses; local synthetic UI and optional peer loopback.
import {createServer} from 'node:http'
import {spawn} from 'node:child_process'
import {mkdtemp,rm,readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {build} from 'esbuild'
import assert from 'node:assert/strict'
const bundle=(await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
import React from 'react'
import {createRoot} from 'react-dom/client'
import CallConnectionPanel from './src/components/CallConnectionPanel'
import {sampleCallQuality} from './src/lib/callConnectionQuality'
const nextFrame=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
const wait=ms=>new Promise(r=>setTimeout(r,ms))
let a,b,ctx,osc,track
try{
 const root=createRoot(document.getElementById('root'))
 root.render(<section className="chater-call-overlay"><div className="chater-call-main"><div className="chater-call-avatar">T</div><h2>Synthetic caller</h2><p>0:12</p></div><CallConnectionPanel details={{roundTripMs:123,audioLossPercent:2.5,videoLossPercent:0,path:'direct'}} video/><div className="chater-call-actions"><button>Mute</button><button>End call</button></div></section>)
 await nextFrame()
 const panel=document.querySelector('.chater-connection-details')
 if(!panel||panel.open)throw Error('Missing or expanded panel')
 panel.querySelector('summary').click()
 await nextFrame()
 const end=[...document.querySelectorAll('button')].find(x=>x.textContent==='End call').getBoundingClientRect()
 const rect=panel.getBoundingClientRect()
 if(!panel.open||!panel.textContent.includes('123 ms')||!panel.textContent.includes('2.5%')||!panel.textContent.includes('Direct peer connection')||rect.bottom>end.top+2||end.bottom>innerHeight+1||end.top<0)throw Error('Narrow layout failed: '+JSON.stringify({panel:rect.toJSON(),end:end.toJSON(),height:innerHeight}))
 // Video variant with multiple call actions at the same narrow viewport.
 root.render(<section className="chater-call-overlay"><div className="chater-call-main"><div className="chater-call-video"><video/></div><h2>Synthetic video call</h2><p>0:12</p></div><CallConnectionPanel details={{roundTripMs:123,audioLossPercent:2.5,videoLossPercent:0,path:'direct'}} video/><div className="chater-call-actions">{['Mute','Camera','Flip','Share','End call'].map(name=><button key={name}>{name}</button>)}</div></section>)
 await nextFrame()
 const videoPanel=document.querySelector('.chater-connection-details')
 if(!videoPanel.open)videoPanel.querySelector('summary').click()
 await nextFrame()
 const videoEnd=[...document.querySelectorAll('button')].find(x=>x.textContent==='End call').getBoundingClientRect()
 const videoRect=videoPanel.getBoundingClientRect()
 if(videoRect.bottom>videoEnd.top+2||videoEnd.bottom>innerHeight+1||videoEnd.top<0)throw Error('Video end button obscured')
 // Actual browser API, no test audio from microphones.
 a=new RTCPeerConnection({iceServers:[]});b=new RTCPeerConnection({iceServers:[]})
 ctx=new AudioContext();const dest=ctx.createMediaStreamDestination();osc=ctx.createOscillator();const gain=ctx.createGain();gain.gain.value=.01;osc.connect(gain).connect(dest);osc.start()
 track=dest.stream.getAudioTracks()[0];a.addTrack(track,dest.stream)
 const toA=[],toB=[]
 a.onicecandidate=e=>{if(e.candidate){if(b.remoteDescription)void b.addIceCandidate(e.candidate).catch(()=>{});else toB.push(e.candidate)}}
 b.onicecandidate=e=>{if(e.candidate){if(a.remoteDescription)void a.addIceCandidate(e.candidate).catch(()=>{});else toA.push(e.candidate)}}
 await ctx.resume();await a.setLocalDescription(await a.createOffer());await b.setRemoteDescription(a.localDescription);for(const c of toB)await b.addIceCandidate(c)
 await b.setLocalDescription(await b.createAnswer());await a.setRemoteDescription(b.localDescription);for(const c of toA)await a.addIceCandidate(c)
 for(let i=0;i<80&&b.connectionState!=='connected';i++)await wait(100)
 const read=async()=>{const stats=await b.getStats(),rows=[];stats.forEach(r=>rows.push(r));return rows}
 const rows=await read(),first=sampleCallQuality(rows,new Map())
 await wait(b.connectionState==='connected'?1000:0)
 const second=sampleCallQuality(await read(),first.counters)
 const connected=b.connectionState==='connected'
 if(!connected&&(second.details.path!=='unknown'||second.details.roundTripMs!==null||second.details.audioLossPercent!==null))throw Error('Invented unavailable transport evidence')
 const result={layout:true,videoLayout:true,connected,details:second.details,statsRows:rows.length,viewport:innerWidth+'x'+innerHeight}
 await fetch('/result',{method:'POST',body:JSON.stringify(result)})
}catch(e){await fetch('/error',{method:'POST',body:String(e)})}
finally{a?.close();b?.close();track?.stop();osc?.stop();if(ctx)await ctx.close()}
`},bundle:true,format:'esm',jsx:'automatic',write:false,define:{'import.meta.env':'{}'}})).outputFiles[0].text
let settle,rejectResult,child,timer
const finished=new Promise((resolve,reject)=>{settle=resolve;rejectResult=reject})
const profile=await mkdtemp(join(tmpdir(),'chater-call-details-'))
const css=(await readFile('src/styles/index.css','utf8'))+'\n:root{--page:#141417;--text:#eee;--text-strong:#fff;--panel:#242428;--border:#555;--accent:#0ff;--text-muted:#aaa}body{margin:0;font:14px sans-serif}*{box-sizing:border-box}'
const server=createServer((req,res)=>{
 if(req.url==='/'){res.setHeader('content-type','text/html');res.end('<meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/test.css"><div id="root"></div><script type="module" src="/test.js"></script>')}
 else if(req.url==='/test.js'){res.setHeader('content-type','application/javascript');res.end(bundle)}
 else if(req.url==='/test.css'){res.setHeader('content-type','text/css');res.end(css)}
 else if(req.method==='POST'&&(req.url==='/result'||req.url==='/error')){
  let data='';req.on('data',v=>{data+=v;if(data.length>4096)req.destroy()})
  req.on('end',()=>{res.end('ok');if(req.url==='/error')rejectResult(Error(data));else settle(JSON.parse(data))})
 }else{res.statusCode=404;res.end()}
})
try{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 child=spawn(process.env.CHROMIUM_BIN||'chromium',['--headless','--no-sandbox','--disable-gpu','--autoplay-policy=no-user-gesture-required','--disable-background-networking','--disable-sync','--no-first-run','--no-proxy-server','--window-size=360,560','--user-data-dir='+profile,'http://127.0.0.1:'+server.address().port+'/'],{stdio:'ignore'})
 child.once('error',rejectResult);child.once('exit',code=>rejectResult(Error('Chromium exited '+code)))
 timer=setTimeout(()=>rejectResult(Error('Chromium call details fixture timed out')),35000)
 const result=await finished;assert.equal(result.layout,true);assert.equal(result.videoLayout,true);assert.ok(result.statsRows>0)
 console.log('Real Chromium rendered the compact synthetic details panel with End call accessible. Actual local WebRTC stats:',result)
}finally{clearTimeout(timer);child?.kill();server.close();await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200})}
