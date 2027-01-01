import {describe,it,expect} from 'vitest'
import {galleryQRValue,inspectQRImage,scanQRImage} from './qrImage'
const base='https://henrymeraldcompany-bit.github.io/chater/'
const code='a'.repeat(48)
const chunk=(label:string,data:number[]=[])=>[0,0,0,data.length,...Array.from(label,c=>c.charCodeAt(0)),...data,0,0,0,0]
const png=(w=200,h=300,extra:number[]=[])=>new Uint8Array([137,80,78,71,13,10,26,10,...chunk('IHDR',[w>>>24,w>>>16&255,w>>>8&255,w&255,h>>>24,h>>>16&255,h>>>8&255,h&255,8,2,0,0,0]),...extra,...chunk('IDAT',[1]),...chunk('IEND')])
describe('local QR image',()=>{
 it('accepts canonical Chater profile and invite codes only, normalizing preview without extra fields',()=>{
  expect(galleryQRValue(base+'?chater_user=mee_maw',false,base)).toEqual({kind:'profile',value:'@mee_maw'})
  expect(galleryQRValue(base+'#invite='+code,true,base)).toEqual({kind:'invite',value:base+'#invite='+code})
  expect(galleryQRValue('http://localhost:5173/chater/?chater_user=alpha',false,'http://localhost:5173/chater/')).toEqual({kind:'profile',value:'@alpha'})
  for(const value of ['https://not-chater.example/?chater_user=alpha',base+'?chater_user=alpha&next=https://evil.test',base+'?chater_user=alpha&chater_user=beta',base+'?chater_user=alpha#invite='+code,base+'#invite='+code+'&x=1',base+'?a=b#invite='+code,'https://someone@henrymeraldcompany-bit.github.io/chater/?chater_user=alpha',base+'?chater_user=two%20words',base+'?chater_user=alpha#x','@alpha','data:text/html,hello','https://henrymeraldcompany-bit.github.io/chater-other/?chater_user=alpha',base+'?chater_user=alpha\n','x'.repeat(1025)])expect(galleryQRValue(value,false,base),value).toBeNull()
  expect(galleryQRValue(base+'?chater_user=alpha',true,base)).toBeNull()
 })
 it('bounds PNG dimensions and rejects invalid containers, mismatched MIME and animation before decode',()=>{
  expect(inspectQRImage(png(),'image/png')).toEqual({type:'image/png',width:200,height:300})
  for(const bytes of [png(0,100),png(8000,8000),png(9000,1),png(200,300,chunk('acTL',[0,0,0,1,0,0,0,0])),png().slice(0,-1),new Uint8Array([...png(),1]),new Uint8Array([1,2,3])])expect(()=>inspectQRImage(bytes,'image/png')).toThrow()
  expect(()=>inspectQRImage(png(),'image/jpeg')).toThrow()
 })
 it('rejects empty, oversized and already cancelled selections without reading bytes',async()=>{
  const signal=new AbortController().signal
  await expect(scanQRImage(new File([],'empty.png',{type:'image/png'}),signal)).rejects.toThrow('10 MB')
  await expect(scanQRImage(new File([new Uint8Array(10*1024*1024+1)],'large.png'),signal)).rejects.toThrow('10 MB')
  const cancel=new AbortController();cancel.abort()
  await expect(scanQRImage(new File(['x'],'code.png'),cancel.signal)).rejects.toMatchObject({name:'AbortError'})
 })
})
