import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {CHATER_MEDIA_BASE_URL,postMediaWithProgress,uploadChaterMedia} from './media'

class FakeXHR {
 static latest:FakeXHR
 upload:{onprogress?:(event:{loaded:number;total:number;lengthComputable:boolean})=>void}={}
 onload?:()=>void
 onerror?:()=>void
 onabort?:()=>void
 ontimeout?:()=>void
 status=200
 responseText=''
 timeout=0
 open=vi.fn()
 setRequestHeader=vi.fn()
 send=vi.fn()
 abort=vi.fn(()=>this.onabort?.())
 constructor(){FakeXHR.latest=this}
 progress(loaded:number,total=100,lengthComputable=true){this.upload.onprogress?.({loaded,total,lengthComputable})}
 respond(status:number,result:unknown){this.status=status;this.responseText=JSON.stringify(result);this.onload?.()}
}
const file=new File(['image'],'test.jpg',{type:'image/jpeg'})
const user={uid:'alice',getIdToken:vi.fn(async()=> 'TEST_TOKEN')}
const url=CHATER_MEDIA_BASE_URL+'/moment-media/alice/moment1/12345678-1234-1234-1234-123456789abc.jpg'
const options={category:'moment' as const,momentId:'moment1',expiresAt:Date.now()+86400000,timeoutMs:600000}
beforeEach(()=>{vi.useFakeTimers();vi.stubGlobal('XMLHttpRequest',FakeXHR)})
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();vi.restoreAllMocks()})
it('reports real increasing upload percentage and waits for verified R2 response',async()=>{
 const progress=vi.fn(),done=vi.fn()
 const pending=uploadChaterMedia(user,file,{...options,onProgress:progress}).then(done)
 await Promise.resolve()
 const xhr=FakeXHR.latest
 expect(xhr.open).toHaveBeenCalledWith('POST',CHATER_MEDIA_BASE_URL+'/upload')
 expect(xhr.setRequestHeader).toHaveBeenCalledWith('Authorization','Bearer TEST_TOKEN')
 expect(xhr.setRequestHeader).toHaveBeenCalledWith('X-Chater-Moment-Id','moment1')
 expect(xhr.send).toHaveBeenCalledTimes(1);expect(xhr.send).toHaveBeenCalledWith(file)
 xhr.progress(20);xhr.progress(20);xhr.progress(10);xhr.progress(100)
 expect(progress.mock.calls.flat()).toEqual([20,99])
 expect(done).not.toHaveBeenCalled()
 xhr.respond(200,{success:true,url})
 await pending
 expect(done).toHaveBeenCalledTimes(1);expect(done).toHaveBeenCalledWith(url)
 expect(vi.getTimerCount()).toBe(0)
})
it('times out after 90 seconds without byte progress, but not a steadily moving slow transfer',async()=>{
 const pending=postMediaWithProgress('https://media.test/upload',file,{},new AbortController().signal,600000,vi.fn())
 const result=expect(pending).rejects.toThrow(/stopped making progress/)
 const xhr=FakeXHR.latest
 for(let n=1;n<=3;n++){await vi.advanceTimersByTimeAsync(80000);xhr.progress(n)}
 expect(xhr.abort).not.toHaveBeenCalled()
 await vi.advanceTimersByTimeAsync(90000)
 await result
 expect(xhr.abort).toHaveBeenCalledTimes(1)
 expect(vi.getTimerCount()).toBe(0)
})
it('cancels immediately, suppresses late progress and never resolves an aborted transfer',async()=>{
 const controller=new AbortController(),progress=vi.fn()
 const pending=postMediaWithProgress('https://media.test/upload',file,{},controller.signal,600000,progress)
 const result=expect(pending).rejects.toMatchObject({name:'AbortError'})
 const xhr=FakeXHR.latest
 xhr.progress(20);controller.abort()
 xhr.progress(80);xhr.respond(200,{success:true,url})
 await result
 expect(progress.mock.calls.flat()).toEqual([20])
 expect(xhr.abort).toHaveBeenCalledTimes(1)
 expect(vi.getTimerCount()).toBe(0)
})
it('rejects a wrong Moment identity even when storage returns successful HTTP',async()=>{
 const pending=uploadChaterMedia(user,file,{...options,onProgress:vi.fn()})
 const result=expect(pending).rejects.toThrow(/could not upload/)
 await Promise.resolve()
 FakeXHR.latest.respond(200,{success:true,url:url.replace('moment1','wrong')})
 await result
 expect(vi.getTimerCount()).toBe(0)
})
it('does not fabricate percentages when browser cannot determine the upload size',async()=>{
 const progress=vi.fn()
 const pending=postMediaWithProgress('https://media.test/upload',file,{},new AbortController().signal,600000,progress)
 FakeXHR.latest.progress(20,0,false);FakeXHR.latest.progress(40,0,false)
 FakeXHR.latest.respond(200,{success:true,url})
 await pending
 expect(progress).not.toHaveBeenCalled()
 expect(vi.getTimerCount()).toBe(0)
})
