import {expect,it} from 'vitest'
import {canOptimizeVideo,validateVideoInput,validateVideoOutput} from './videoCompression'
it('accepts only supported unuploaded video and bounded full-HD input with meaningful bitrate',()=>{
 const file=new File([new Uint8Array(2_000_000)],'scene.webm',{type:'video/webm'}),entry={id:'a',file}
 expect(canOptimizeVideo(entry)).toBe(true)
 expect(canOptimizeVideo({...entry,originalFile:file})).toBe(false)
 expect(canOptimizeVideo({...entry,attachment:{ticketId:'ticket',name:file.name,mime:file.type,size:file.size}})).toBe(false)
 expect(canOptimizeVideo({...entry,file:new File([file],'scene.webm',{type:'audio/webm'})})).toBe(false)
 expect(()=>validateVideoInput(1920,1080,3,file.size)).not.toThrow()
 expect(()=>validateVideoInput(1080,1920,3,file.size)).not.toThrow()
 for(const input of [[3840,2160,3,file.size],[640,480,21,file.size],[640,480,Infinity,file.size],[640,480,3,100000]])expect(()=>validateVideoInput(input[0],input[1],input[2],input[3])).toThrow()
})
it('rejects altered dimensions, missing sound, truncation, nonfinite duration or insufficient size savings',()=>{
 const before={width:640,height:480,duration:3,audioTracks:1}
 expect(()=>validateVideoOutput(before,{...before,duration:3.1},2000000,1000000)).not.toThrow()
 for(const output of [{...before,width:320},{...before,audioTracks:0},{...before,duration:2},{...before,duration:Infinity},{...before,duration:4}])expect(()=>validateVideoOutput(before,output,2000000,1000000)).toThrow()
 expect(()=>validateVideoOutput(before,before,2000000,1800000)).toThrow(/space/)
 expect(()=>validateVideoOutput(before,before,2000000,0)).toThrow(/space/)
})
