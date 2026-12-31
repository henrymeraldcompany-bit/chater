// @vitest-environment node
import {File} from 'node:buffer'
import {webcrypto} from 'node:crypto'
import {afterEach,expect,it,vi} from 'vitest'
import {fileDigest,resumeAttachment,RESUME_PART,type ResumeSession,type ResumeTransport} from './resumableAttachment'
const file=new File([new Uint8Array(RESUME_PART+7)],'large.txt',{type:'text/plain'}) as unknown as globalThis.File
const session=():ResumeSession=>({attachment:{ticketId:'ticket',name:file.name,mime:file.type,size:file.size},sha256:'a'.repeat(64),at:Date.now(),context:'test'})
afterEach(()=>vi.unstubAllGlobals())
it('resumes the exact confirmed first part after an interrupted finish, not reuploading it or creating another ticket',async()=>{
 const s=session(),ops:string[]=[],progress:number[]=[]
 let half=false,complete=false,fail=true
 const transport:ResumeTransport=async(op,provided,body,_signal,report)=>{
  expect(provided).toBe(s);ops.push(op)
  if(op==='status')return complete?{ok:true,stage:'complete',attachment:s.attachment}:{ok:true,stage:half?'half':'empty'}
  if(op==='first'){expect(body?.size).toBe(RESUME_PART);report?.(RESUME_PART);half=true;return {ok:true,stage:'half'}}
  expect(body?.size).toBe(7)
  if(fail){fail=false;throw Error('lost connection')}
  report?.(7);complete=true;return {ok:true,stage:'complete',attachment:s.attachment}
 }
 await expect(resumeAttachment(file,s,transport,undefined,n=>progress.push(n))).rejects.toThrow('lost connection')
 expect(progress).not.toContain(100)
 expect(await resumeAttachment(file,s,transport,undefined,n=>progress.push(n))).toEqual(s.attachment)
 expect(ops).toEqual(['status','first','finish','status','finish'])
 expect(progress.at(-1)).toBe(100)
 expect(await resumeAttachment(file,s,transport)).toEqual(s.attachment)
 expect(ops.at(-1)).toBe('status')
})
it('stops before final part on abort and rejects unverified final responses',async()=>{
 const s=session(),controller=new AbortController(),ops:string[]=[]
 const aborting:ResumeTransport=async op=>{ops.push(op);if(op==='first')controller.abort();return {ok:true,stage:op==='status'?'empty':'half'}}
 await expect(resumeAttachment(file,s,aborting,controller.signal)).rejects.toMatchObject({name:'AbortError'})
 expect(ops).toEqual(['status','first'])
 const wrong:ResumeTransport=async()=>({ok:true,stage:'complete',attachment:{...s.attachment,ticketId:'wrong'}})
 await expect(resumeAttachment(file,s,wrong)).rejects.toThrow('could not be verified')
 const never=vi.fn();await expect(resumeAttachment(file,{...s,at:Date.now()-15*60000},never)).rejects.toThrow(/expired/);expect(never).not.toHaveBeenCalled()
})
it('uses actual SHA-256 bytes rather than file metadata',async()=>{
 vi.stubGlobal('crypto',webcrypto)
 expect(await fileDigest(new Blob(['abc']))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
})
