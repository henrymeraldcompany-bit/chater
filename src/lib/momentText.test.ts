import {textMomentPng} from '../test/textMomentPng'
import {readMomentTextMetadata} from './momentTextMetadata'
import {describe,it,expect,vi,afterEach} from 'vitest'
import {fitMomentText,momentTextForeground,renderMomentText,wrapMomentText,MOMENT_TEXT_COLORS} from './momentText'
describe('Text Moment rendering',()=>{
 afterEach(()=>vi.restoreAllMocks())
 it('automatically selects the higher-contrast monochrome text colour',()=>{
  expect(momentTextForeground('#ffffff')).toBe('#000000')
  expect(momentTextForeground('#000000')).toBe('#ffffff')
  expect(momentTextForeground(MOMENT_TEXT_COLORS[0])).toBe('#000000')
  expect(momentTextForeground('#253b62')).toBe('#ffffff')
  expect(()=>momentTextForeground('red')).toThrow('valid background')
 })
 it('preserves internal line breaks, wraps long words, and preserves grapheme clusters',()=>{
  expect(wrapMomentText('abc def\n\nabcdefg\nnext',5,s=>s.length)).toEqual(['abc','def','','abcde','fg','next'])
  const emoji='👨‍👩‍👧‍👦'
  expect(wrapMomentText(emoji+emoji,emoji.length,s=>s.length)).toEqual([emoji,emoji])
  expect(wrapMomentText(emoji,1,s=>s.length)).toBeNull()
 })
 it('fits 500 characters inside portrait bounds without clipping and refuses excess line breaks',()=>{
  const ctx={font:'',measureText:(s:string)=>({width:s.length*Number(ctx.font.match(/(\d+)px/)?.[1]||74)*.8}) as TextMetrics}
  const text='W'.repeat(500),layout=fitMomentText(ctx,{text,font:'bold',background:'#ffffff',align:'center'})
  expect(layout.lines.join('')).toBe(text)
  expect(layout.lines.length*layout.lineHeight).toBeLessThanOrEqual(1600)
  expect(layout.lines.every(l=>ctx.measureText(l).width<=868)).toBe(true)
  expect(layout.fontSize).toBeLessThan(82)
  expect(()=>fitMomentText(ctx,{text:Array(150).fill('a').join('\n'),font:'bold',background:'#ffffff',align:'center'})).toThrow('too many lines')
 })
 it('renders a fixed PNG with selected alignment, contrast and newline geometry',async()=>{
  const ctx={font:'',fillStyle:'',textAlign:'',textBaseline:'',fillRect:vi.fn(),fillText:vi.fn(),measureText:(s:string)=>({width:s.length*30})}
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(ctx as never)
  const encode=vi.spyOn(HTMLCanvasElement.prototype,'toBlob').mockImplementation(function(this:HTMLCanvasElement,cb){expect(this.width).toBe(1080);expect(this.height).toBe(1920);cb(textMomentPng())})
  const file=await renderMomentText({text:'First\n\nLast',background:'#ffffff',font:'serif',align:'right'})
  expect(file.type).toBe('image/png');expect(file.name).toBe('chater-text-moment.png');expect(await readMomentTextMetadata(file)).toBe('First\n\nLast')
  expect(ctx.fillStyle).toBe('#000000');expect(ctx.textAlign).toBe('right')
  expect(ctx.fillText.mock.calls.map(c=>c.slice(0,2))).toEqual([['First',974],['Last',974]])
  expect(ctx.fillText.mock.calls[1][2]-ctx.fillText.mock.calls[0][2]).toBeCloseTo(2*74*1.45)
  expect(encode).toHaveBeenCalledOnce()
 })
})
