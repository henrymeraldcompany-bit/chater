import {describe,expect,it} from 'vitest'
import {textMomentPng} from '../test/textMomentPng'
import {addMomentTextMetadata,normalizedMomentText,readMomentTextMetadata} from './momentTextMetadata'

function bytes(blob:Blob):Promise<Uint8Array>{
 return new Promise((resolve,reject)=>{
  const reader=new FileReader()
  reader.onload=()=>resolve(new Uint8Array(reader.result as ArrayBuffer));reader.onerror=reject;reader.readAsArrayBuffer(blob)
 })
}
describe('private text Moment PNG accessibility metadata',()=>{
 it('stores exact normalized Unicode and line breaks, with unchanged original image bytes',async()=>{
  const source=textMomentPng(),text='  First  line\r\n\r\nSecond 😊  '
  const output=await addMomentTextMetadata(source,text)
  expect(await readMomentTextMetadata(output)).toBe('First line\n\nSecond 😊')
  const before=await bytes(source),after=await bytes(output)
  expect(after.slice(0,33)).toEqual(before.slice(0,33))
  expect(after.slice(after.length-before.length+33)).toEqual(before.slice(33))
  expect(output.size-source.size).toBeLessThan(100)
  expect(await readMomentTextMetadata(source)).toBe('')
 })
 it('supports the full 500 UTF-16 units without truncation including non-Latin text',async()=>{
  const text='漢'.repeat(498)+'😊'
  expect(await readMomentTextMetadata(await addMomentTextMetadata(textMomentPng(),text))).toBe(text)
 })
 it('rejects empty, NUL, malformed Unicode, oversize text, and invalid source images',async()=>{
  for(const text of ['  ','x\0y','\ud800','x'.repeat(501)])expect(()=>normalizedMomentText(text)).toThrow()
  await expect(addMomentTextMetadata(new Blob(['invalid'],{type:'image/png'}),'abc')).rejects.toThrow()
 })
 it('ignores forged lengths, wrong MIME, wrong dimensions, CRC damage and truncation',async()=>{
  const source=await addMomentTextMetadata(textMomentPng(),'Synthetic text')
  const original=await bytes(source)
  for(const mutate of [
   (a:Uint8Array)=>a[16]^=1,
   (a:Uint8Array)=>a[37]^=1,
   (a:Uint8Array)=>a[44]^=1,
   (a:Uint8Array)=>a[33]=255,
   (a:Uint8Array)=>a[70]^=1,
  ]){
   const a=original.slice();mutate(a)
   expect(await readMomentTextMetadata(new Blob([a],{type:'image/png'}))).toBe('')
  }
  expect(await readMomentTextMetadata(source.slice(0,50,'image/png'))).toBe('')
  expect(await readMomentTextMetadata(new Blob([source],{type:'image/jpeg'}))).toBe('')
 })
 it('treats malformed and ordinary media as no metadata and never scans a huge PNG body',async()=>{
  expect(await readMomentTextMetadata(new Blob(['not png'],{type:'image/png'}))).toBe('')
  const huge=new Blob([new Uint8Array(11*1024*1024)],{type:'image/png'})
  expect(await readMomentTextMetadata(huge)).toBe('')
 })
})
