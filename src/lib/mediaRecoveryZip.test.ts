// @vitest-environment node
import {describe,expect,it} from 'vitest'
import {createMediaRecoveryZip,recoveryZipName} from './mediaRecoveryZip'
import {MAX_MEDIA_ARCHIVE_PAYLOAD,wipeArchivedFiles} from './mediaArchive'

const decode=new TextDecoder()
describe('authenticated archive local ZIP recovery',()=>{
 it('stores exact bytes, UTF-8 names, CRCs and consistent local/central directory offsets',async()=>{
  const files=[{name:'résumé.txt',bytes:new TextEncoder().encode('123456789')},{name:'RÉSUMÉ.TXT',bytes:Uint8Array.of(0,1,255)}]
  const zip=createMediaRecoveryZip(files)
  expect(zip.type).toBe('application/zip')
  const bytes=new Uint8Array(await zip.arrayBuffer()),v=new DataView(bytes.buffer)
  const end=bytes.length-22
  expect(v.getUint32(end,true)).toBe(0x06054b50)
  expect(v.getUint16(end+8,true)).toBe(2);expect(v.getUint16(end+10,true)).toBe(2)
  const start=v.getUint32(end+16,true)
  expect(start+v.getUint32(end+12,true)).toBe(end)
  let central=start,offset=0
  for(const [i,f] of files.entries()){
   expect(v.getUint32(offset,true)).toBe(0x04034b50)
   expect(v.getUint16(offset+6,true)).toBe(0x800)
   expect(v.getUint16(offset+8,true)).toBe(0)
   const len=v.getUint16(offset+26,true),name=decode.decode(bytes.slice(offset+30,offset+30+len))
   expect(name).toBe(recoveryZipName(f.name,i))
   expect(v.getUint32(offset+18,true)).toBe(f.bytes.length)
   expect(v.getUint32(offset+22,true)).toBe(f.bytes.length)
   expect(bytes.slice(offset+30+len,offset+30+len+f.bytes.length)).toEqual(f.bytes)
   expect(v.getUint32(central,true)).toBe(0x02014b50)
   expect(v.getUint16(central+8,true)).toBe(0x800)
   expect(v.getUint32(central+42,true)).toBe(offset)
   expect(v.getUint32(central+16,true)).toBe(v.getUint32(offset+14,true))
   expect(decode.decode(bytes.slice(central+46,central+46+len))).toBe(name)
   if(i===0)expect(v.getUint32(offset+14,true)).toBe(0xcbf43926)
   central+=46+len;offset+=30+len+f.bytes.length
  }
  expect(offset).toBe(start);expect(central).toBe(end)
 })
 it('makes names extraction-safe and distinct without changing file bytes',async()=>{
  const files=[{name:'CON.txt',bytes:Uint8Array.of(5)},{name:'con.TXT',bytes:Uint8Array.of(6)},{name:'..:evil?.jpg',bytes:Uint8Array.of(7)}]
  expect(files.map((f,i)=>recoveryZipName(f.name,i))).toEqual(['01-CON.txt','02-con.TXT','03-_evil_.jpg'])
  const zip=createMediaRecoveryZip(files)
  const before=await zip.arrayBuffer()
  wipeArchivedFiles(files)
  expect(await zip.arrayBuffer()).toEqual(before)
 })
 it.each(['../file.txt','a/b.txt','a\\b.txt','a\u0000.txt','a\u202e.txt','file.exe'])('rejects an invalid input name %s',name=>{
  expect(()=>createMediaRecoveryZip([{name,bytes:Uint8Array.of(1)}])).toThrow()
 })
 it('rejects empty, over-cap counts, invalid bytes or oversized payloads',()=>{
  const item={name:'sample.txt',bytes:Uint8Array.of(1)}
  expect(()=>createMediaRecoveryZip([])).toThrow()
  expect(()=>createMediaRecoveryZip(Array.from({length:6},()=>item))).toThrow()
  expect(()=>createMediaRecoveryZip([{...item,bytes:[] as never}])).toThrow()
  expect(()=>createMediaRecoveryZip([{...item,bytes:new Uint8Array(0)}])).toThrow()
  const chunk=new Uint8Array(MAX_MEDIA_ARCHIVE_PAYLOAD/2)
  expect(()=>createMediaRecoveryZip([{...item,bytes:chunk},{...item,bytes:chunk},item])).toThrow()
 })
})
