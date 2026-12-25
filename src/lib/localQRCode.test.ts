import {describe,expect,it,vi} from 'vitest'
import jsQR from 'jsqr'
import {localQRMatrix,localQRCodeImage} from './localQRCode'
import {createLocalFrameScanner} from './qrScanner'
const payload='https://henrymeraldcompany-bit.github.io/chater/#invite='+'0123456789abcdef'.repeat(3)
function rasterize(value:string){
 const matrix=localQRMatrix(value),quiet=4,scale=6,n=matrix.getModuleCount(),width=(n+quiet*2)*scale
 const rgba=new Uint8ClampedArray(width*width*4).fill(255)
 for(let row=0;row<n;row++)for(let col=0;col<n;col++){
  if(!matrix.isDark(row,col))continue
  for(let y=0;y<scale;y++)for(let x=0;x<scale;x++){
   const at=(((row+quiet)*scale+y)*width+(col+quiet)*scale+x)*4
   rgba[at]=rgba[at+1]=rgba[at+2]=0
  }
 }
 return {rgba,width}
}
describe('local QR encoder and scanner',()=>{
 it('independent decoder round-trips the complete invite fragment and a profile URL',()=>{
  for(const value of [payload,'https://henrymeraldcompany-bit.github.io/chater/?chater_user=qa_member']){
   const {rgba,width}=rasterize(value)
   expect(jsQR(rgba,width,width)?.data).toBe(value)
   expect(localQRCodeImage(value)).toMatch(/^data:image\/gif;base64,/)
  }
 })
 it('fallback scanner locally decodes a camera frame without a native detector',async()=>{
  const {rgba,width}=rasterize(payload)
  const drawImage=vi.fn()
  const context={drawImage,getImageData:()=>({data:rgba})}
  const spy=vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(context as never)
  try{
   const read=await createLocalFrameScanner()
   expect(read({videoWidth:width,videoHeight:width} as HTMLVideoElement)).toBe(payload)
   expect(drawImage).toHaveBeenCalledTimes(1)
  }finally{spy.mockRestore()}
 })
 it('encoder does not fetch or transmit the payload',()=>{
  const fetch=vi.fn();vi.stubGlobal('fetch',fetch)
  try{localQRCodeImage(payload);expect(fetch).not.toHaveBeenCalled()}finally{vi.unstubAllGlobals()}
 })
})
