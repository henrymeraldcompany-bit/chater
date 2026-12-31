import {expect,it} from 'vitest'
import {canOptimizeAudio,inspectPcmWave,validateOptimizedAudio} from './audioCompression'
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
it('never offers conversion for an uploaded file, non-WAV or an already transformed attachment',()=>{
 const file=new File([wave()],'sample.wav',{type:'audio/wav'}),entry={id:'x',file}
 expect(canOptimizeAudio(entry)).toBe(true)
 expect(canOptimizeAudio({...entry,originalFile:file})).toBe(false)
 expect(canOptimizeAudio({...entry,attachment:{ticketId:'t',name:'sample.wav',mime:'audio/wav',size:file.size}})).toBe(false)
 expect(canOptimizeAudio({...entry,file:new File([wave()],'sample.mp3',{type:'audio/mpeg'})})).toBe(false)
})
it('rejects truncated, excessive-padding, missing-channel and silent output',()=>{
 const buffer=(duration:number,values:number[])=>({duration,numberOfChannels:values.length,getChannelData:(i:number)=>Float32Array.of(values[i])}) as AudioBuffer
 const original=buffer(2,[.5,.4])
 expect(()=>validateOptimizedAudio(original,buffer(2.3,[.4,.3]))).not.toThrow()
 for(const output of [buffer(1,[.5,.4]),buffer(3,[.5,.4]),buffer(2,[.5]),buffer(2,[.5,0])])expect(()=>validateOptimizedAudio(original,output)).toThrow()
})
