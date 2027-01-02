import {afterEach,expect,it,vi} from 'vitest'
import {canMakeSmallerPhoto,makeSmallerPhoto,validateStillJpeg,canEditMomentPhoto,editMomentPhoto,ORIGINAL_MOMENT_PHOTO,isEditedMomentPhoto,applyMomentTone,NEUTRAL_MOMENT_TONE} from './photoCompression'
import {queueAttachment} from './attachmentQueue'

const header=(width=3000,height=4000,metadata:number[]=[])=>
 [255,216,...metadata,255,192,0,17,8,height>>8,height&255,width>>8,width&255,3,1,17,0,2,17,0,3,17,0,
  255,218,0,12,3,1,0,2,17,3,17,0,63,0]
const jpegBytes=(metadata:number[]=[],size=2*1024*1024)=>{
 const bytes=new Uint8Array(size)
 bytes.set(header(3000,4000,metadata))
 bytes.set([255,217],bytes.length-2)
 return bytes
}
function jpegFile(bytes=jpegBytes(),name='photo.jpg',type='image/jpeg'){
 const file=new File([bytes],name,{type,lastModified:123})
 Object.defineProperty(file,'arrayBuffer',{value:async()=>bytes.buffer})
 return file
}
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals()})
it('offers only still JPEG candidates and excludes already uploaded files',()=>{
 const original=jpegFile()
 expect(canMakeSmallerPhoto(queueAttachment(original))).toBe(true)
 expect(canMakeSmallerPhoto(queueAttachment(jpegFile(jpegBytes(),'anim.gif','image/gif')))).toBe(false)
 expect(canMakeSmallerPhoto(queueAttachment(jpegFile(jpegBytes(),'alpha.jpg','image/png')))).toBe(false)
 expect(canMakeSmallerPhoto({...queueAttachment(original),attachment:{name:'photo.jpg',ticketId:'a',size:1,mime:'image/jpeg'}})).toBe(false)
 expect(canMakeSmallerPhoto(queueAttachment(new File(['tiny'],'photo.jpg',{type:'image/jpeg'})))).toBe(false)
})
it('rejects non-JPEG, unreasonable dimensions, motion JPEG and appended pictures before decode',()=>{
 expect(validateStillJpeg(jpegBytes())).toEqual({width:3000,height:4000})
 expect(()=>validateStillJpeg(new Uint8Array([1,2,3]))).toThrow(/still JPEG/)
 const large=jpegBytes();large.set(header(10000,10000));expect(()=>validateStillJpeg(large)).toThrow(/too large/)
 const mpf=[255,226,0,6,77,80,70,0];expect(()=>validateStillJpeg(jpegBytes(mpf))).toThrow(/Multi-picture/)
 const motion=Array.from(new TextEncoder().encode('MotionPhoto=1'))
 expect(()=>validateStillJpeg(jpegBytes([255,225,0,motion.length+2,...motion]))).toThrow(/Motion photos/)
 const appended=jpegBytes();appended.set([255,217],appended.length-10)
 expect(()=>validateStillJpeg(appended)).toThrow(/appended media/)
})
it('creates an actual JPEG-typed smaller File, closes bitmap and leaves original bytes/name intact',async()=>{
 const original=jpegFile(),source={width:4000,height:3000,close:vi.fn()}
 const decode=vi.fn(async()=>source);vi.stubGlobal('createImageBitmap',decode)
 const draw=vi.fn();vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue({drawImage:draw} as never)
 vi.spyOn(HTMLCanvasElement.prototype,'toBlob').mockImplementation(callback=>callback(new Blob([new Uint8Array(350_000)],{type:'image/jpeg'})))
 const output=await makeSmallerPhoto(original,new AbortController().signal)
 expect(decode).toHaveBeenCalledWith(original,{imageOrientation:'from-image'})
 expect(output.size).toBe(350000);expect(output.type).toBe('image/jpeg');expect(output.name).toBe(original.name)
 expect(output.lastModified).toBe(123);expect(original.size).toBe(2*1024*1024);expect(source.close).toHaveBeenCalledTimes(1)
 expect(draw).toHaveBeenCalledWith(source,0,0,2048,1536)
})
it('does not accept the encoder fallback MIME or a larger result',async()=>{
 const source={width:4000,height:3000,close:vi.fn()};vi.stubGlobal('createImageBitmap',vi.fn(async()=>source))
 vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue({drawImage:vi.fn()} as never)
 const encode=vi.spyOn(HTMLCanvasElement.prototype,'toBlob').mockImplementation(callback=>callback(new Blob([new Uint8Array(350_000)],{type:'image/png'})))
 await expect(makeSmallerPhoto(jpegFile(),new AbortController().signal)).rejects.toThrow(/cannot encode JPEG/)
 encode.mockImplementation(callback=>callback(new Blob([new Uint8Array(3*1024*1024)],{type:'image/jpeg'})))
 await expect(makeSmallerPhoto(jpegFile(),new AbortController().signal)).rejects.toThrow(/meaningfully smaller/)
 expect(source.close).toHaveBeenCalledTimes(2)
})
it('aborts a late image decode and releases the eventual bitmap',async()=>{
 let resolve!:(value:unknown)=>void
 const source={width:4000,height:3000,close:vi.fn()}
 const decoder=vi.fn(()=>new Promise(r=>{resolve=r}));vi.stubGlobal('createImageBitmap',decoder)
 const control=new AbortController()
 const result=makeSmallerPhoto(jpegFile(),control.signal)
 const check=expect(result).rejects.toMatchObject({name:'AbortError'})
 await new Promise(r=>setTimeout(r,0))
 expect(decoder).toHaveBeenCalledTimes(1)
 control.abort();await check
 resolve(source);await Promise.resolve();await Promise.resolve()
 expect(source.close).toHaveBeenCalledTimes(1)
})

it('uses high quality and accepts a useful larger-than-target result without aggressive shrink',async()=>{
 const source={width:4000,height:3000,close:vi.fn()};vi.stubGlobal('createImageBitmap',vi.fn(async()=>source))
 const draw=vi.fn();vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue({drawImage:draw} as never)
 const qualities:number[]=[]
 vi.spyOn(HTMLCanvasElement.prototype,'toBlob').mockImplementation((callback,_type,q)=>{qualities.push(q!);callback(new Blob([new Uint8Array(1_300_000)],{type:'image/jpeg'}))})
 const output=await makeSmallerPhoto(jpegFile(),new AbortController().signal)
 expect(output.size).toBe(1_300_000)
 expect(qualities).toEqual([.92,.88,.84])
 expect(draw).toHaveBeenCalledTimes(1)
 expect(draw).toHaveBeenCalledWith(source,0,0,2048,1536)
})


it('edits a still JPEG from the untouched original, with rotation and centered portrait crop',async()=>{
 const original=jpegFile(),source={width:4000,height:3000,close:vi.fn()}
 const decode=vi.fn(async()=>source);vi.stubGlobal('createImageBitmap',decode)
 const ctx={translate:vi.fn(),rotate:vi.fn(),drawImage:vi.fn()}
 vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(ctx as never)
 const sizes:number[][]=[]
 vi.spyOn(HTMLCanvasElement.prototype,'toBlob').mockImplementation(function(this:HTMLCanvasElement,callback,_type,quality){sizes.push([this.width,this.height,quality!]);callback(new Blob(['edited'],{type:'image/jpeg'}))})
 const signal=new AbortController().signal
 expect(canEditMomentPhoto(original)).toBe(true)
 const rotated=await editMomentPhoto(original,{turns:1,crop:'original'},signal)
 expect(sizes[0]).toEqual([1536,2048,.92])
 expect(ctx.rotate).toHaveBeenCalledWith(Math.PI/2)
 expect(ctx.drawImage).toHaveBeenCalledWith(source,-1024,-768,2048,1536)
 expect(rotated).not.toBe(original);expect(rotated.type).toBe('image/jpeg')
 expect(isEditedMomentPhoto(rotated)).toBe(true);expect(isEditedMomentPhoto(original)).toBe(false)
 await editMomentPhoto(original,{turns:1,crop:'portrait'},signal)
 expect(sizes[1]).toEqual([1638,2048,.92])
 expect(decode).toHaveBeenNthCalledWith(2,original,{imageOrientation:'from-image'})
 await editMomentPhoto(original,{turns:0,crop:'square'},signal)
 expect(sizes[2]).toEqual([2048,2048,.92])
 expect(source.close).toHaveBeenCalledTimes(3)
 expect(await editMomentPhoto(original,ORIGINAL_MOMENT_PHOTO,signal)).toBe(original)
 expect(decode).toHaveBeenCalledTimes(3)
})
it('keeps animation, invalid JPEG, oversized inputs and cancelled edits untouched',async()=>{
 const decode=vi.fn();vi.stubGlobal('createImageBitmap',decode)
 const notJpeg=new File(['png'],'motion.png',{type:'image/png'})
 expect(canEditMomentPhoto(notJpeg)).toBe(false)
 await expect(editMomentPhoto(notJpeg,{turns:1,crop:'square'},new AbortController().signal)).rejects.toThrow(/ordinary JPEG/)
 const motion=Array.from(new TextEncoder().encode('MotionPhoto=1'))
 const original=jpegFile(jpegBytes([255,225,0,motion.length+2,...motion]))
 await expect(editMomentPhoto(original,{turns:1,crop:'square'},new AbortController().signal)).rejects.toThrow(/Motion photos/)
 const c=new AbortController();c.abort()
 await expect(editMomentPhoto(jpegFile(),{turns:1,crop:'square'},c.signal)).rejects.toMatchObject({name:'AbortError'})
 expect(decode).not.toHaveBeenCalled()
})

it('frames a rotated image at either edge and supports wide crops without upscaling',async()=>{
 const original=jpegFile(),source={width:4000,height:3000,close:vi.fn()}
 const decode=vi.fn(async()=>source);vi.stubGlobal('createImageBitmap',decode)
 const ctx={translate:vi.fn(),rotate:vi.fn(),drawImage:vi.fn()}
 vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(ctx as never)
 const sizes:number[][]=[]
 vi.spyOn(HTMLCanvasElement.prototype,'toBlob').mockImplementation(function(this:HTMLCanvasElement,callback){sizes.push([this.width,this.height]);callback(new Blob(['framed'],{type:'image/jpeg'}))})
 const signal=new AbortController().signal
 await editMomentPhoto(original,{turns:1,crop:'square',framing:{zoom:200,x:100,y:0}},signal)
 expect(sizes[0]).toEqual([1500,1500])
 expect(ctx.translate).toHaveBeenNthCalledWith(1,0,2000)
 expect(ctx.rotate).toHaveBeenNthCalledWith(1,Math.PI/2)
 expect(ctx.drawImage).toHaveBeenNthCalledWith(1,source,-2000,-1500,4000,3000)
 await editMomentPhoto(original,{turns:0,crop:'original',framing:{zoom:200,x:0,y:100}},signal)
 expect(sizes[1]).toEqual([2000,1500])
 expect(ctx.translate).toHaveBeenNthCalledWith(2,2000,0)
 await editMomentPhoto(original,{turns:0,crop:'landscape',framing:{zoom:200,x:50,y:100}},signal)
 expect(sizes[2]).toEqual([2000,1125])
 expect(ctx.translate).toHaveBeenNthCalledWith(3,1000,-375)
 expect(decode).toHaveBeenCalledTimes(3)
 expect(source.close).toHaveBeenCalledTimes(3)
})
it('rejects invalid framing before decoding and keeps full-photo reset byte-exact',async()=>{
 const original=jpegFile(),decode=vi.fn();vi.stubGlobal('createImageBitmap',decode)
 const signal=new AbortController().signal
 for(const framing of [{zoom:99,x:0,y:0},{zoom:301,x:50,y:50},{zoom:200,x:-1,y:50},{zoom:200,x:50,y:101},{zoom:200,x:NaN,y:50}]){
  await expect(editMomentPhoto(original,{turns:0,crop:'original',framing},signal)).rejects.toThrow(/Invalid photo edit/)
 }
 expect(await editMomentPhoto(original,{turns:0,crop:'original',framing:{zoom:100,x:100,y:0}},signal)).toBe(original)
 expect(decode).not.toHaveBeenCalled()
})

it('applies bounded deterministic tonal changes to RGB pixels, preserving alpha and neutral bytes',()=>{
 const pixels=new Uint8ClampedArray([200,100,50,77,0,255,128,255])
 const original=pixels.slice()
 applyMomentTone(pixels,NEUTRAL_MOMENT_TONE)
 expect(pixels).toEqual(original)
 applyMomentTone(pixels,{brightness:0,contrast:0,saturation:-100})
 expect(Array.from(pixels)).toEqual([118,118,118,77,192,192,192,255])
 const bright=new Uint8ClampedArray([240,12,128,22])
 applyMomentTone(bright,{brightness:100,contrast:0,saturation:0})
 expect(Array.from(bright)).toEqual([255,140,255,22])
 expect(()=>applyMomentTone(bright,{brightness:101,contrast:0,saturation:0})).toThrow(/Invalid photo edit/)
})
it('renders tonal changes into the final cropped JPEG rather than display-only CSS',async()=>{
 const original=jpegFile(),source={width:6,height:4,close:vi.fn()}
 const decode=vi.fn(async()=>source);vi.stubGlobal('createImageBitmap',decode)
 const image={data:new Uint8ClampedArray([200,100,50,255])}
 const ctx={translate:vi.fn(),rotate:vi.fn(),drawImage:vi.fn(),getImageData:vi.fn(()=>image),putImageData:vi.fn()}
 vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(ctx as never)
 const encode=vi.spyOn(HTMLCanvasElement.prototype,'toBlob').mockImplementation(callback=>callback(new Blob(['adjusted'],{type:'image/jpeg'})))
 const signal=new AbortController().signal
 const result=await editMomentPhoto(original,{turns:1,crop:'square',tone:{brightness:0,contrast:0,saturation:-100}},signal)
 expect(ctx.getImageData).toHaveBeenCalledWith(0,0,4,4)
 expect(ctx.putImageData).toHaveBeenCalledWith(image,0,0)
 expect(Array.from(image.data)).toEqual([118,118,118,255])
 expect(ctx.putImageData.mock.invocationCallOrder[0]).toBeLessThan(encode.mock.invocationCallOrder[0])
 expect(isEditedMomentPhoto(result)).toBe(true)
 expect(await editMomentPhoto(original,{...ORIGINAL_MOMENT_PHOTO,tone:NEUTRAL_MOMENT_TONE},signal)).toBe(original)
 await expect(editMomentPhoto(original,{...ORIGINAL_MOMENT_PHOTO,tone:{brightness:NaN,contrast:0,saturation:0}},signal)).rejects.toThrow(/Invalid photo edit/)
 expect(decode).toHaveBeenCalledTimes(1)
 expect(source.close).toHaveBeenCalledTimes(1)
})

it('fits the entire rotated JPEG into an exact story canvas, applying tone before the backdrop',async()=>{
 const original=jpegFile(),source={width:4000,height:2000,close:vi.fn()}
 const decode=vi.fn(async()=>source);vi.stubGlobal('createImageBitmap',decode)
 const ctx={translate:vi.fn(),rotate:vi.fn(),drawImage:vi.fn(),getImageData:vi.fn(()=>({data:new Uint8ClampedArray([200,100,50,255])})),putImageData:vi.fn(),setTransform:vi.fn(),fillRect:vi.fn(),fillStyle:'',globalCompositeOperation:''}
 vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(ctx as never)
 const encodes:unknown[][]=[]
 vi.spyOn(HTMLCanvasElement.prototype,'toBlob').mockImplementation(function(this:HTMLCanvasElement,callback){encodes.push([this.width,this.height,ctx.fillStyle,ctx.globalCompositeOperation]);callback(new Blob(['fit'],{type:'image/jpeg'}))})
 const signal=new AbortController().signal
 const dark=await editMomentPhoto(original,{turns:0,crop:'story-fit-dark',tone:{brightness:10,contrast:0,saturation:0}},signal)
 expect(ctx.translate).toHaveBeenNthCalledWith(1,540,960)
 expect(ctx.drawImage).toHaveBeenNthCalledWith(1,source,-540,-270,1080,540)
 expect(ctx.putImageData.mock.invocationCallOrder[0]).toBeLessThan(ctx.fillRect.mock.invocationCallOrder[0])
 expect(ctx.fillRect).toHaveBeenNthCalledWith(1,0,0,1080,1920)
 expect(encodes[0]).toEqual([1080,1920,'#080d10','source-over'])
 expect(isEditedMomentPhoto(dark)).toBe(true)
 const light=await editMomentPhoto(original,{turns:1,crop:'story-fit-light'},signal)
 expect(ctx.rotate).toHaveBeenLastCalledWith(Math.PI/2)
 expect(ctx.drawImage).toHaveBeenLastCalledWith(source,-960,-480,1920,960)
 expect(encodes[1]).toEqual([1080,1920,'#ffffff','source-over'])
 expect(isEditedMomentPhoto(light)).toBe(true)
 expect(decode).toHaveBeenNthCalledWith(2,original,{imageOrientation:'from-image'})
 expect(source.close).toHaveBeenCalledTimes(2)
 await expect(editMomentPhoto(original,{turns:0,crop:'story-fit-dark',framing:{zoom:150,x:50,y:50}},signal)).rejects.toThrow(/Invalid photo edit/)
 expect(await editMomentPhoto(original,ORIGINAL_MOMENT_PHOTO,signal)).toBe(original)
 expect(decode).toHaveBeenCalledTimes(2)
})

it('supports a separate 9:16 story crop with edge framing',async()=>{
 const original=jpegFile(),source={width:4000,height:2000,close:vi.fn()}
 vi.stubGlobal('createImageBitmap',vi.fn(async()=>source))
 const ctx={translate:vi.fn(),rotate:vi.fn(),drawImage:vi.fn(),fillRect:vi.fn()}
 vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(ctx as never)
 const sizes:number[][]=[]
 vi.spyOn(HTMLCanvasElement.prototype,'toBlob').mockImplementation(function(this:HTMLCanvasElement,callback){sizes.push([this.width,this.height]);callback(new Blob(['crop'],{type:'image/jpeg'}))})
 await editMomentPhoto(original,{turns:0,crop:'story',framing:{zoom:100,x:100,y:50}},new AbortController().signal)
 expect(sizes).toEqual([[1125,2000]])
 expect(ctx.translate).toHaveBeenCalledWith(-875,1000)
 expect(ctx.fillRect).not.toHaveBeenCalled()
})
