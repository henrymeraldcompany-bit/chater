import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {prepareWallpaper,storePendingWallpaper,readPendingWallpaper,fileFromWallpaperData,clearAccountPendingWallpapers} from './wallpaperUpload'
beforeEach(()=>localStorage.clear())
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals()})

it('applies small images directly and keeps failed pending photos separate across accounts and chats',async()=>{
 const file=new File(['example'],'wallpaper.png',{type:'image/png'})
 const prepared=await prepareWallpaper(file)
 expect(prepared.file).toBe(file)
 expect(prepared.dataUrl).toContain('data:image/png;base64,')
 storePendingWallpaper('alice','general',{dataUrl:prepared.dataUrl})
 storePendingWallpaper('alice','conversation',{dataUrl:prepared.dataUrl})
 expect(readPendingWallpaper('bob','general')).toBeNull()
 expect(fileFromWallpaperData(prepared.dataUrl).size).toBe(file.size)
 expect(readPendingWallpaper('alice','general')?.dataUrl).toBe(prepared.dataUrl)
 clearAccountPendingWallpapers('alice')
 expect(readPendingWallpaper('alice','general')).toBeNull()
 expect(readPendingWallpaper('alice','conversation')).toBeNull()
})
it('resizes a large portrait to fit the device and creates a smaller JPEG without the original',async()=>{
 const close=vi.fn()
 vi.stubGlobal('createImageBitmap',vi.fn(async()=>({width:3000,height:5000,close})))
 const ctx={fillStyle:'',fillRect:vi.fn(),drawImage:vi.fn()}
 vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(ctx as never)
 vi.spyOn(HTMLCanvasElement.prototype,'toBlob').mockImplementation(function(cb){cb(new Blob([new Uint8Array(180000)],{type:'image/jpeg'}))})
 const original=new File([new Uint8Array(4000000)],'phone.jpg',{type:'image/jpeg'})
 const prepared=await prepareWallpaper(original)
 expect(prepared.file.size).toBe(180000)
 expect(prepared.file.type).toBe('image/jpeg')
 expect(ctx.drawImage).toHaveBeenCalledWith(expect.anything(),0,0,960,1600)
 expect(close).toHaveBeenCalled()
})
