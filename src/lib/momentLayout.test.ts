import {afterEach,expect,it,vi} from 'vitest'
import {createMomentLayout,momentLayoutCells,isEditedMomentPhoto} from './photoCompression'
const files=['a','b','c','d'].map(name=>new File([name],name+'.png',{type:'image/png'}))
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals()})
it('fills the available space for two, three or four photos, without an empty third-photo cell',()=>{
 for(const n of [2,3,4])for(const choice of ['stack','grid'] as const){
  const cells=momentLayoutCells(n,choice)
  expect(cells).toHaveLength(n)
  for(const c of cells){expect(c.x).toBeGreaterThanOrEqual(12);expect(c.y).toBeGreaterThanOrEqual(12);expect(c.x+c.w).toBeLessThanOrEqual(1068);expect(c.y+c.h).toBeLessThanOrEqual(1338)}
 }
 expect(momentLayoutCells(3,'grid')[0].w).toBe(1056)
 expect(momentLayoutCells(2,'stack')[0].w).toBeGreaterThan(momentLayoutCells(2,'grid')[0].w)
 expect(()=>momentLayoutCells(1,'stack')).toThrow()
})
it('decodes sequentially, releases each bitmap before the next, center-crops and preserves the exact preview file',async()=>{
 const sources=files.map(()=>({width:1200,height:900,close:vi.fn()}))
 let i=0
 vi.stubGlobal('createImageBitmap',vi.fn(async()=>{if(i)expect(sources[i-1].close).toHaveBeenCalledTimes(1);return sources[i++]}))
 const draw=vi.fn(),fillRect=vi.fn()
 vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue({drawImage:draw,fillRect} as never)
 vi.spyOn(HTMLCanvasElement.prototype,'toBlob').mockImplementation(function(this:HTMLCanvasElement,callback,mime,quality){expect([this.width,this.height,mime,quality]).toEqual([1080,1350,'image/jpeg',.92]);callback(new Blob(['jpeg'],{type:'image/jpeg'}))})
 const result=await createMomentLayout(files.slice(0,3),'grid',new AbortController().signal)
 expect(isEditedMomentPhoto(result)).toBe(true)
 expect(draw).toHaveBeenCalledTimes(3)
 expect(draw.mock.calls[0].slice(5)).toEqual([12,12,1056,657])
 expect(sources.slice(0,3).every(source=>source.close.mock.calls.length===1)).toBe(true)
 expect(result.type).toBe('image/jpeg')
})
it('rejects unsupported files and releases decoded oversized frames before any upload',async()=>{
 const source={width:10000,height:10000,close:vi.fn()}
 const decode=vi.fn(async()=>source);vi.stubGlobal('createImageBitmap',decode)
 vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue({drawImage:vi.fn(),fillRect:vi.fn()} as never)
 await expect(createMomentLayout([files[0],new File(['x'],'x.gif',{type:'image/gif'})],'grid',new AbortController().signal)).rejects.toThrow(/JPG/)
 expect(decode).not.toHaveBeenCalled()
 await expect(createMomentLayout(files.slice(0,2),'grid',new AbortController().signal)).rejects.toThrow(/too large/)
 expect(source.close).toHaveBeenCalledTimes(1)
})
