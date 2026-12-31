// @vitest-environment node
import {webcrypto} from 'node:crypto'
import {beforeEach,afterEach,expect,it,vi} from 'vitest'
import {encryptMediaArchive,decryptMediaArchive,validMediaArchiveMeta,validateMediaArchiveSelection,wipeArchivedFiles,MAX_MEDIA_ARCHIVE_BYTES} from './mediaArchive'
const password='a separate high entropy archive passphrase'
const files=[{name:'private photo.jpg',bytes:Uint8Array.of(0xff,0xd8,0,1,2)},{name:'notes.txt',bytes:new TextEncoder().encode('private content')}]
beforeEach(()=>vi.stubGlobal('crypto',webcrypto))
afterEach(()=>vi.unstubAllGlobals())
it('round-trips genuine authenticated binary files and keeps names and bytes inside ciphertext',async()=>{
 const archive=await encryptMediaArchive(files,password)
 expect(new TextDecoder().decode(archive.slice(0,8))).toBe('CHATMD01')
 expect(new TextDecoder().decode(archive)).not.toContain('private photo')
 expect(new TextDecoder().decode(archive)).not.toContain('private content')
 const decoded=await decryptMediaArchive(archive,password)
 expect(decoded).toEqual(files)
 wipeArchivedFiles(decoded)
 expect(decoded[0].bytes).toEqual(new Uint8Array(5))
 expect(files[0].bytes[0]).toBe(255)
},15000)
it('rejects wrong passphrases, tampered headers and payloads, unsupported or truncated files',async()=>{
 const archive=await encryptMediaArchive(files,password)
 await expect(decryptMediaArchive(archive,'incorrect password long enough')).rejects.toThrow()
 for(const index of [10,archive.length-1]){const copy=archive.slice();copy[index]^=1;await expect(decryptMediaArchive(copy,password)).rejects.toThrow()}
 await expect(decryptMediaArchive(archive.slice(0,-1),password)).rejects.toThrow()
 await expect(decryptMediaArchive(new Uint8Array(MAX_MEDIA_ARCHIVE_BYTES+1),password)).rejects.toThrow()
},15000)
it('rejects unsafe names, unsupported extensions, malformed sizes, more than five files and over 20 MB',()=>{
 for(const name of ['../photo.jpg','folder\\a.txt','abc\u0000.txt','virus.exe'])expect(validMediaArchiveMeta({name,size:5})).toBe(false)
 expect(validMediaArchiveMeta({name:'ok.jpg',size:0})).toBe(false)
 expect(validMediaArchiveMeta({name:'ok.jpg',size:2.5})).toBe(false)
 expect(()=>validateMediaArchiveSelection(Array.from({length:6},()=>({name:'a.jpg',size:1})))).toThrow()
 expect(()=>validateMediaArchiveSelection(Array.from({length:3},()=>({name:'a.jpg',size:8*1024*1024})))).toThrow()
})
