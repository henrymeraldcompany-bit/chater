import {expect,it} from 'vitest'
import {inspectVideoTracks} from './videoTracks'
import {verifySilentVideo} from './momentVideoTrim'
const concat=(...parts:Uint8Array[])=>{const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let at=0;for(const part of parts){out.set(part,at);at+=part.length}return out}
const ascii=(text:string)=>Uint8Array.from(text,c=>c.charCodeAt(0))
const box=(name:string,...parts:Uint8Array[])=>{const data=concat(...parts),h=new Uint8Array(8);new DataView(h.buffer).setUint32(0,data.length+8);h.set(ascii(name),4);return concat(h,data)}
const track=(type:string)=>box('trak',box('mdia',box('hdlr',new Uint8Array(8),ascii(type))))
const mp4=(...types:string[])=>concat(box('ftyp',ascii('isom')),box('moov',...types.map(track))).buffer as ArrayBuffer
const ebml=(id:number[],...parts:Uint8Array[])=>{const bytes=concat(...parts);if(bytes.length>126)throw Error('fixture too long');return concat(Uint8Array.from([...id,128+bytes.length]),bytes)}
const mkTrack=(type:number)=>ebml([0xae],ebml([0x83],Uint8Array.of(type)))
const webm=(...types:number[])=>concat(ebml([0x1a,0x45,0xdf,0xa3],ebml([0x42,0x82],ascii('webm'))),ebml([0x18,0x53,0x80,0x67],ebml([0x16,0x54,0xae,0x6b],...types.map(mkTrack)),ebml([0x1f,0x43,0xb6,0x75],new Uint8Array(12)))).buffer as ArrayBuffer
it('verifies ordinary silent and single-sound MP4 track headers, rejects alternate and unsupported tracks',()=>{
 expect(inspectVideoTracks(mp4('vide'),'mp4')).toEqual({videoTracks:1,audioTracks:0})
 expect(inspectVideoTracks(mp4('vide','soun'),'mp4')).toEqual({videoTracks:1,audioTracks:1})
 for(const bad of [mp4('soun'),mp4('vide','vide'),mp4('vide','soun','soun'),mp4('vide','text'),mp4('vide','soun').slice(0,-2)])expect(()=>inspectVideoTracks(bad,'mp4')).toThrow()
})
it('verifies ordinary WebM track headers and rejects extra tracks and damaged containers',()=>{
 expect(inspectVideoTracks(webm(1),'webm')).toEqual({videoTracks:1,audioTracks:0})
 expect(inspectVideoTracks(webm(1,2),'webm')).toEqual({videoTracks:1,audioTracks:1})
 for(const bad of [webm(2),webm(1,1),webm(1,2,2),webm(1,17),webm(1,2).slice(0,-2)])expect(()=>inspectVideoTracks(bad,'webm')).toThrow()
})

it('only certifies an actual video-only output for the silent Moment path',()=>{
 expect(verifySilentVideo(mp4('vide'),'video/mp4')).toEqual({videoTracks:1,audioTracks:0})
 expect(verifySilentVideo(webm(1),'video/webm')).toEqual({videoTracks:1,audioTracks:0})
 for(const [bytes,type] of [[mp4('vide','soun'),'video/mp4'],[webm(1,2),'video/webm'],[mp4('vide'),'video/quicktime'],[webm(1).slice(0,-1),'video/webm']] as const)expect(()=>verifySilentVideo(bytes,type)).toThrow()
})
