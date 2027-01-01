import {expect,it,vi} from 'vitest'
import {drawMomentPhotoText,EMPTY_MOMENT_PHOTO_TEXT,sameMomentPhotoText,validateMomentPhotoText} from './momentPhotoText'

function canvas(){
 const ctx={font:'',textAlign:'',textBaseline:'',fillStyle:'',setTransform:vi.fn(),fillRect:vi.fn(),fillText:vi.fn(),measureText:vi.fn((s:string)=>{const width=s.length*12;return {width,actualBoundingBoxLeft:width/2,actualBoundingBoxRight:width/2,actualBoundingBoxAscent:12,actualBoundingBoxDescent:4}})}
 return {ctx,canvas:ctx as unknown as CanvasRenderingContext2D}
}
it('does not draw when empty, and rejects invalid options and text',()=>{
 const {ctx,canvas:c}=canvas()
 drawMomentPhotoText(c,1000,800,EMPTY_MOMENT_PHOTO_TEXT)
 expect(ctx.fillRect).not.toHaveBeenCalled()
 expect(sameMomentPhotoText(EMPTY_MOMENT_PHOTO_TEXT,{...EMPTY_MOMENT_PHOTO_TEXT,style:'light'})).toBe(true)
 expect(sameMomentPhotoText({...EMPTY_MOMENT_PHOTO_TEXT,text:'Hello'},{...EMPTY_MOMENT_PHOTO_TEXT,text:'Hello',style:'light'})).toBe(false)
 expect(()=>validateMomentPhotoText({...EMPTY_MOMENT_PHOTO_TEXT,text:'a'.repeat(121)})).toThrow(/Invalid photo text/)
 expect(()=>validateMomentPhotoText({...EMPTY_MOMENT_PHOTO_TEXT,text:'hello\0'})).toThrow()
 expect(()=>drawMomentPhotoText(c,40,300,{...EMPTY_MOMENT_PHOTO_TEXT,text:'hi'})).toThrow(/too small/)
})
it('draws text after resetting the crop rotation, within the visible canvas at each position',()=>{
 const ys:number[]=[]
 for(const position of ['top','center','bottom'] as const){
  const {ctx,canvas:c}=canvas()
  drawMomentPhotoText(c,900,1200,{text:'Hello world\nWelcome',position,style:position==='center'?'light':'dark'})
  expect(ctx.setTransform).toHaveBeenCalledWith(1,0,0,1,0,0)
  const [x,y,w,h]=ctx.fillRect.mock.calls[0]
  expect(x).toBeGreaterThan(0);expect(x+w).toBeLessThan(900)
  expect(y).toBeGreaterThan(0);expect(y+h).toBeLessThan(1200)
  ys.push(y)
  expect(ctx.fillText.mock.calls.map(v=>v[0])).toEqual(['Hello world','Welcome'])
  for(const [,tx,ty] of ctx.fillText.mock.calls){expect(tx).toBe(450);expect(ty).toBeGreaterThan(y);expect(ty).toBeLessThan(y+h)}
  expect(ctx.fillStyle).toBe(position==='center'?'#101619':'#ffffff')
 }
 expect(ys[0]).toBeLessThan(ys[1]);expect(ys[1]).toBeLessThan(ys[2])
})
it('refuses an unreadable multi-line layout rather than painting a truncated preview',()=>{
 const {ctx,canvas:c}=canvas()
 expect(()=>drawMomentPhotoText(c,400,110,{...EMPTY_MOMENT_PHOTO_TEXT,text:'one\ntwo\nthree\nfour\nfive\nsix\nseven'})).toThrow(/does not fit/)
 expect(ctx.fillRect).not.toHaveBeenCalled();expect(ctx.fillText).not.toHaveBeenCalled()
})
