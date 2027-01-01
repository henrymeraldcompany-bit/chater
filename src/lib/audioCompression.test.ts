import {expect,it} from 'vitest'
import {canOptimizeAudio,inspectPcmWave,inspectMp3,validateOptimizedAudio,validateAudioCoverage} from './audioCompression'
function wave(seconds=2,channels=2,rate=48000){
 const size=seconds*channels*rate*2,b=new ArrayBuffer(44+size),v=new DataView(b)
 const label=(i:number,s:string)=>[...s].forEach((c,n)=>v.setUint8(i+n,c.charCodeAt(0)))
 label(0,'RIFF');v.setUint32(4,b.byteLength-8,true);label(8,'WAVE');label(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,channels,true);v.setUint32(24,rate,true);v.setUint32(28,rate*channels*2,true);v.setUint16(32,channels*2,true);v.setUint16(34,16,true);label(36,'data');v.setUint32(40,size,true);return b
}
it('accepts bounded ordinary PCM WAV and rejects malformed, oversized-duration or compressed headers',()=>{
 expect(inspectPcmWave(wave())).toMatchObject({duration:2,channels:2,rate:48000})
 expect(()=>inspectPcmWave(wave(31,1,8000))).toThrow(/30 seconds/)
 const bad=wave();new DataView(bad).setUint16(20,3,true);expect(()=>inspectPcmWave(bad)).toThrow(/PCM/)
 const truncated=wave().slice(0,-10);expect(()=>inspectPcmWave(truncated)).toThrow()
 const channels=wave();new DataView(channels).setUint16(22,6,true);expect(()=>inspectPcmWave(channels)).toThrow()
})
it('never offers conversion for an uploaded file, unsupported audio or an already transformed attachment',()=>{
 const file=new File([wave()],'sample.wav',{type:'audio/wav'}),entry={id:'x',file}
 expect(canOptimizeAudio(entry)).toBe(true)
 expect(canOptimizeAudio({...entry,originalFile:file})).toBe(false)
 expect(canOptimizeAudio({...entry,attachment:{ticketId:'t',name:'sample.wav',mime:'audio/wav',size:file.size}})).toBe(false)
 expect(canOptimizeAudio({...entry,file:new File([wave()],'sample.m4a',{type:'audio/mp4'})})).toBe(false)
})
it('rejects truncated, excessive-padding, missing-channel and silent output',()=>{
 const buffer=(duration:number,values:number[])=>({duration,numberOfChannels:values.length,getChannelData:(i:number)=>Float32Array.of(values[i])}) as AudioBuffer
 const original=buffer(2,[.5,.4])
 expect(()=>validateOptimizedAudio(original,buffer(2.3,[.4,.3]))).not.toThrow()
 for(const output of [buffer(1,[.5,.4]),buffer(3,[.5,.4]),buffer(2,[.5]),buffer(2,[.5,0])])expect(()=>validateOptimizedAudio(original,output)).toThrow()
})

function mp3Frames(frames=300,bitrateIndex=14,rateIndex=1,mode=0,tag=false){
 const bitrate=[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320][bitrateIndex]
 const rate=[44100,48000,32000][rateIndex]
 const length=Math.floor(144000*bitrate/rate)
 const start=tag?26:0
 const b=new ArrayBuffer(start+frames*length+(tag?128:0)),v=new DataView(b)
 if(tag){v.setUint8(0,73);v.setUint8(1,68);v.setUint8(2,51);v.setUint8(3,4);v.setUint8(9,16);v.setUint8(b.byteLength-128,84);v.setUint8(b.byteLength-127,65);v.setUint8(b.byteLength-126,71)}
 for(let at=start;at<start+frames*length;at+=length)v.setUint32(at,(0xfffb0000|(bitrateIndex<<12)|(rateIndex<<10)|(mode<<6))>>>0)
 return b
}
it('checks the entire MPEG-1 Layer III frame chain, excluding bounded metadata from media size',()=>{
 const bytes=mp3Frames(300,14,1,0,true)
 expect(inspectMp3(bytes)).toEqual({channels:2,rate:48000,duration:7.2,mediaBytes:288000})
 expect(inspectMp3(mp3Frames(300,14,1,3))).toMatchObject({channels:1,rate:48000,duration:7.2})
 expect(canOptimizeAudio({id:'x',file:new File([bytes],'sample.MP3',{type:'audio/mpeg'})})).toBe(true)
 expect(canOptimizeAudio({id:'x',file:new File([bytes],'sample.mp3',{type:'video/mp4'})})).toBe(false)
})
it('rejects overlong, truncated, altered channel/rate, free-format and invalid tag MP3 chains',()=>{
 expect(()=>inspectMp3(mp3Frames(1300))).toThrow(/30 seconds/)
 expect(()=>inspectMp3(mp3Frames(20))).toThrow(/30 seconds/)
 expect(()=>inspectMp3(mp3Frames().slice(0,-1))).toThrow()
 const v=new DataView(mp3Frames())
 v.setUint8(960+3,0xc0);expect(()=>inspectMp3(v.buffer)).toThrow()
 const rate=new DataView(mp3Frames());rate.setUint8(960+2,0xe0);expect(()=>inspectMp3(rate.buffer)).toThrow()
 const free=new DataView(mp3Frames());free.setUint8(2,0x04);expect(()=>inspectMp3(free.buffer)).toThrow()
 const tag=new DataView(mp3Frames(300,14,1,0,true));tag.setUint8(9,0x80);expect(()=>inspectMp3(tag.buffer)).toThrow()
 expect(()=>inspectMp3(wave())).toThrow()
})

it('rejects a lost active audio interval even if total duration and channel peaks match',()=>{
 const input=new Float32Array(600).fill(.4),out=input.slice()
 out.fill(0,150,420)
 const buffer=(data:Float32Array)=>({duration:6,sampleRate:100,numberOfChannels:1,getChannelData:()=>data}) as unknown as AudioBuffer
 expect(()=>validateOptimizedAudio(buffer(input),buffer(out))).not.toThrow()
 expect(()=>validateAudioCoverage(buffer(input),buffer(out))).toThrow()
 expect(()=>validateAudioCoverage(buffer(input),buffer(input))).not.toThrow()
 const silent=new Float32Array(600);expect(()=>validateAudioCoverage(buffer(silent),buffer(silent))).not.toThrow()
})
