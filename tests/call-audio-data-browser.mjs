// Optional real Chromium loopback smoke test. No real calls or microphones,
// no external STUN or network destinations; only synthetic local audio.
import {createServer} from 'node:http'
import {spawn} from 'node:child_process'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {build} from 'esbuild'
import assert from 'node:assert/strict'
const parameterOnly=process.env.CHATER_AUDIO_PARAMETER_ONLY==='1'
const bundle=(await build({entryPoints:['src/lib/callAudioData.ts'],bundle:true,format:'esm',write:false})).outputFiles[0].text
const html=`<!doctype html><body>Local synthetic WebRTC fixture<script type="module">
import {captureAudioLimit,configureAudioLimit,audioLimitMatches,confirmedOutgoingOpus} from './audio.js'
const a=new RTCPeerConnection({iceServers:[]}),b=new RTCPeerConnection({iceServers:[]})
const ctx=new AudioContext(),dest=ctx.createMediaStreamDestination(),osc=ctx.createOscillator(),gain=ctx.createGain()
gain.gain.value=.015;osc.frequency.value=440;osc.connect(gain).connect(dest);osc.start()
const track=dest.stream.getAudioTracks()[0],sender=a.addTrack(track,dest.stream)
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const qa=[],qb=[]
a.onicecandidate=e=>{if(e.candidate){if(b.remoteDescription)void b.addIceCandidate(e.candidate).catch(()=>{});else qb.push(e.candidate)}}
b.onicecandidate=e=>{if(e.candidate){if(a.remoteDescription)void a.addIceCandidate(e.candidate).catch(()=>{});else qa.push(e.candidate)}}
const inbound=async()=>{let packets=0;(await b.getStats()).forEach(r=>{if(r.type==='inbound-rtp'&&(r.kind??r.mediaType)==='audio')packets+=r.packetsReceived||0});return packets}
let result
const parameterOnly=${parameterOnly}
try{
 await ctx.resume()
 await a.setLocalDescription(await a.createOffer())
 await b.setRemoteDescription(a.localDescription);for(const candidate of qb)await b.addIceCandidate(candidate);await b.setLocalDescription(await b.createAnswer());await a.setRemoteDescription(b.localDescription);for(const candidate of qa)await a.addIceCandidate(candidate)
 if(!parameterOnly){for(let i=0;i<120&&!(a.connectionState==='connected'&&await confirmedOutgoingOpus(sender)&&await inbound()>0);i++)await wait(50)
 if(a.connectionState!=='connected'||!await confirmedOutgoingOpus(sender)||!await inbound())throw Error('No actual outgoing Opus/remote packets ('+a.connectionState+', '+a.iceGatheringState+')')}
 const baseline=captureAudioLimit(sender.getParameters()),before=await inbound()
 await sender.setParameters(configureAudioLimit(sender.getParameters(),baseline,true))
 const cap=audioLimitMatches(sender.getParameters(),baseline,true)
 for(let i=0;!parameterOnly&&i<100&&await inbound()<=before;i++)await wait(50)
 const during=await inbound()
 await sender.setParameters(configureAudioLimit(sender.getParameters(),baseline,false))
 const restored=audioLimitMatches(sender.getParameters(),baseline,false)
 for(let i=0;!parameterOnly&&i<100&&await inbound()<=during;i++)await wait(50)
 result={cap,restored,trackUnchanged:sender.track===track,connected:a.connectionState==='connected',packetsBefore:before,packetsDuring:during,packetsRestored:await inbound()}
}catch(e){result={error:String(e)}}finally{a.close();b.close();track.stop();osc.stop();await ctx.close()}
 await fetch('/result',{method:'POST',body:JSON.stringify(result)})
</script></body>`
const profile=await mkdtemp(join(tmpdir(),'chater-audio-loopback-'))
let resolveResult,rejectResult,timer,child
const finished=new Promise((resolve,reject)=>{resolveResult=resolve;rejectResult=reject})
const server=createServer((req,res)=>{
 if(req.url==='/audio.js'){res.setHeader('content-type','application/javascript');res.end(bundle)}
 else if(req.url==='/'){res.setHeader('content-type','text/html');res.end(html)}
 else if(req.url==='/result'&&req.method==='POST'){let data='';req.on('data',v=>{data+=v;if(data.length>4096)req.destroy()});req.on('end',()=>{res.end('ok');try{resolveResult(JSON.parse(data))}catch(e){rejectResult(e)}})}
 else{res.statusCode=404;res.end()}
})
try{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 child=spawn(process.env.CHROMIUM_BIN||'chromium',['--headless','--no-sandbox','--disable-gpu','--autoplay-policy=no-user-gesture-required','--disable-background-networking','--disable-sync','--no-first-run','--no-proxy-server','--user-data-dir='+profile,'http://127.0.0.1:'+server.address().port+'/'],{stdio:'ignore'})
 child.once('error',rejectResult);child.once('exit',code=>rejectResult(Error('Chromium exited '+code)))
 timer=setTimeout(()=>rejectResult(Error('Chromium loopback timed out')),25000)
 const r=await finished
 assert.equal(r.error,undefined);assert.equal(r.cap,true);assert.equal(r.restored,true);assert.equal(r.trackUnchanged,true)
 if(!parameterOnly){assert.equal(r.connected,true);assert.ok(r.packetsBefore>0&&r.packetsDuring>r.packetsBefore&&r.packetsRestored>r.packetsDuring)}
 console.log(parameterOnly?'Real Chromium negotiated parameter-only check: cap and restore confirmed; no packet or connectivity claim.':'Real Chromium local Opus loopback: confirmed cap, restore, same track, connection, increasing receiver packet counts.',r)
}finally{clearTimeout(timer);if(child&&child.exitCode===null&&child.signalCode===null){const ended=new Promise(resolve=>child.once('exit',resolve));child.kill('SIGTERM');await ended}server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await rm(profile,{recursive:true,force:true})}
