import {afterEach,expect,it,vi} from 'vitest'
import {clearAccountTabUploadResumes,clearTabUploadResume,readTabUploadResume,rememberTabUploadResume,resumeContextKey,sameResumeFile,type ResumeContext} from './tabUploadResume'
import {RESUME_PART,RESUME_WINDOW_MS,type ResumeSession} from './resumableAttachment'
const c:ResumeContext={uid:'alice',scope:'direct',targetUid:'bob',conversationId:'alice__bob'}
const row=(x:ResumeContext,ticket='ticket-1'):ResumeSession=>({attachment:{ticketId:ticket,name:'file.txt',mime:'text/plain',size:RESUME_PART+1},sha256:'a'.repeat(64),at:Date.now(),context:resumeContextKey(x)})
afterEach(()=>{sessionStorage.clear();vi.restoreAllMocks()})
it('keeps only bounded metadata, exact owner and destination; clears only the matching ticket',()=>{
 const r=row(c),other:ResumeContext={uid:'bob',scope:'direct',targetUid:'alice',conversationId:'alice__bob'}
 expect(rememberTabUploadResume(c,r)).toBe(true)
 expect(readTabUploadResume(c)).toEqual(r)
 expect(readTabUploadResume(other)).toBeNull()
 expect(readTabUploadResume({...c,scope:'group'})).toBeNull()
 expect(rememberTabUploadResume(other,r)).toBe(false)
 expect(sameResumeFile(new File([new Uint8Array(r.attachment.size)],'file.txt',{type:'text/plain'}),r)).toBe(true)
 expect(sameResumeFile(new File(['x'],'file.txt',{type:'text/plain'}),r)).toBe(false)
 expect(rememberTabUploadResume(c,row(c,'ticket-2'))).toBe(true)
 clearTabUploadResume(c,'ticket-1');expect(readTabUploadResume(c)?.attachment.ticketId).toBe('ticket-2')
 expect(rememberTabUploadResume(other,row(other))).toBe(true)
 clearAccountTabUploadResumes(c.uid);expect(readTabUploadResume(c)).toBeNull();expect(readTabUploadResume(other)).not.toBeNull()
})
it('rejects expired/future/invalid hints, limits destinations, and prunes expired records on new save',()=>{
 const now=Date.now();vi.spyOn(Date,'now').mockReturnValue(now)
 for(let i=0;i<20;i++){const x:ResumeContext={uid:'alice',scope:'group',targetUid:'group'+i,conversationId:'group'+i};expect(rememberTabUploadResume(x,row(x))).toBe(true)}
 expect(rememberTabUploadResume(c,row(c))).toBe(false)
 vi.mocked(Date.now).mockReturnValue(now+RESUME_WINDOW_MS)
 expect(rememberTabUploadResume(c,row(c))).toBe(true);expect(sessionStorage.length).toBe(1)
 const r=row(c);expect(rememberTabUploadResume(c,{...r,at:Date.now()+1})).toBe(false)
 expect(rememberTabUploadResume(c,{...r,sha256:'wrong'})).toBe(false)
 expect(rememberTabUploadResume(c,{...r,attachment:{...r.attachment,size:100}})).toBe(false)
 expect(readTabUploadResume(c)).toEqual(r)
})
it('storage failures do not break ordinary upload and expose no recovery hint',()=>{
 vi.spyOn(Storage.prototype,'getItem').mockImplementation(()=>{throw Error('denied')})
 expect(readTabUploadResume(c)).toBeNull();expect(rememberTabUploadResume(c,row(c))).toBe(false)
})
