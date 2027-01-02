// @vitest-environment node
import {webcrypto} from 'node:crypto'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {ARCHIVE_ROUNDS,MAX_ARCHIVE_BYTES,archivePassphraseValid,decryptChatArchive,encryptChatArchive} from './chatArchive'
const secret='separate long passphrase for archives'
const text='Chater — recent chat history with Example\nText only\n[2026-12-30] You: Hello 🌍'
beforeEach(()=>vi.stubGlobal('crypto',webcrypto))
afterEach(()=>vi.unstubAllGlobals())
it('uses actual WebCrypto and authenticates headers and contents without plaintext or names in the output',async()=>{
 expect(ARCHIVE_ROUNDS).toBe(600000)
 const first=await encryptChatArchive(text,secret)
 const second=await encryptChatArchive(text,secret)
 expect(first).not.toEqual(second)
 expect(first.slice(0,8)).toEqual(new TextEncoder().encode('CHATBK01'))
 expect(first.slice(8,24)).not.toEqual(second.slice(8,24))
 expect(first.slice(24,36)).not.toEqual(second.slice(24,36))
 expect(new TextDecoder().decode(first)).not.toContain('Example')
 expect(new TextDecoder().decode(first)).not.toContain(secret)
 expect(await decryptChatArchive(first,secret)).toBe(text)
 expect(await decryptChatArchive(second,secret)).toBe(text)
},20000)
it('rejects wrong passphrase, modified authenticated header, modified ciphertext and truncated files',async()=>{
 const first=await encryptChatArchive(text,secret)
 await expect(decryptChatArchive(first,'different long password')).rejects.toThrow()
 const changedHeader=first.slice();changedHeader[10]^=1
 await expect(decryptChatArchive(changedHeader,secret)).rejects.toThrow()
 const changedCipher=first.slice();changedCipher[changedCipher.length-1]^=1
 await expect(decryptChatArchive(changedCipher,secret)).rejects.toThrow()
 await expect(decryptChatArchive(first.slice(0,-1),secret)).rejects.toThrow()
 await expect(decryptChatArchive(first.slice(0,20),secret)).rejects.toThrow()
},20000)
it('rejects unsupported format, hostile sizes, weak passwords and aborted requests before generating output',async()=>{
 expect(archivePassphraseValid('short')).toBe(false)
 expect(archivePassphraseValid(' '.repeat(16))).toBe(false)
 await expect(encryptChatArchive(text,'short')).rejects.toThrow()
 await expect(encryptChatArchive('Not Chater',secret)).rejects.toThrow()
 await expect(decryptChatArchive(new Uint8Array(MAX_ARCHIVE_BYTES+1),secret)).rejects.toThrow()
 const controller=new AbortController();controller.abort()
 await expect(encryptChatArchive(text,secret,controller.signal)).rejects.toMatchObject({name:'AbortError'})
})

it('round-trips a dated text archive with its range and partial-history warning inside authenticated ciphertext',async()=>{
 const dated='Chater — dated chat history with Example\nPartial range: older messages within selected dates are excluded.\nSelected local calendar dates 2026-11-01 through 2026-11-03\n[2026-11-02] You: Dated private message'
 const bytes=await encryptChatArchive(dated,secret)
 expect(new TextDecoder().decode(bytes)).not.toContain('2026-11-01')
 expect(new TextDecoder().decode(bytes)).not.toContain('Dated private message')
 expect(await decryptChatArchive(bytes,secret)).toBe(dated)
},20000)

it('renews an authenticated archive into a new encrypted file without changing original bytes or passphrase',async()=>{
 const original=await encryptChatArchive(text,secret)
 const saved=original.slice()
 const renewedSecret='a separately chosen replacement passphrase'
 const recovered=await decryptChatArchive(original,secret)
 const renewed=await encryptChatArchive(recovered,renewedSecret)
 expect(original).toEqual(saved)
 expect(renewed).not.toEqual(original)
 expect(await decryptChatArchive(renewed,renewedSecret)).toBe(text)
 expect(await decryptChatArchive(original,secret)).toBe(text)
 await expect(decryptChatArchive(renewed,secret)).rejects.toThrow()
 await expect(decryptChatArchive(original,renewedSecret)).rejects.toThrow()
},20000)
