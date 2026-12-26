import {afterEach,expect,it,vi} from 'vitest'
import {prepareAttachmentSelection,queueAttachment,queuedAttachmentBytes,sendAttachmentQueue,waitForUploadSlot} from './attachmentQueue'
const file=(name:string)=>new File(['text'],name,{type:'text/plain'})
const info=(id:string)=>({ticketId:id,name:id+'.txt',mime:'text/plain',size:4})
afterEach(()=>vi.useRealTimers())
it('validates all files without silently dropping unsupported or oversized selections',()=>{
 expect(prepareAttachmentSelection([file('one.txt'),file('two.txt')])).toHaveLength(2)
 expect(()=>prepareAttachmentSelection([file('one.txt'),file('bad.exe')])).toThrow(/supported/)
 expect(()=>prepareAttachmentSelection(Array.from({length:6},()=>file('one.txt')))).toThrow(/up to 5/)
 const big=file('big.txt');Object.defineProperty(big,'size',{value:10485761})
 expect(()=>prepareAttachmentSelection([big])).toThrow(/10 MB/)
 expect(()=>prepareAttachmentSelection([new File([],'empty.txt')])).toThrow(/1 byte/)
})
it('retains confirmed uploads, sends in order, and retries a failed commit without reupload or duplicated caption',async()=>{
 const items=[queueAttachment(file('a.txt')),queueAttachment(file('b.txt')),queueAttachment(file('c.txt'))]
 let queue=items
 const events:string[]=[]
 const upload=vi.fn(async(f:File)=>{events.push('upload:'+f.name);return info(f.name[0])})
 const ready=vi.fn((item:typeof items[0],attachment:ReturnType<typeof info>)=>{queue=queue.map(x=>x.id===item.id?{...x,attachment}:x)})
 const sent=vi.fn((item:typeof items[0],first:boolean)=>{events.push('sent:'+item.file.name+':'+first);queue=queue.filter(x=>x.id!==item.id)})
 const commit=vi.fn(async(attachment:ReturnType<typeof info>,first:boolean)=>{events.push('commit:'+attachment.ticketId+':'+first);if(attachment.ticketId==='b')throw Error('offline')})
 await expect(sendAttachmentQueue(queue,new AbortController().signal,{upload,ready,commit,sent})).rejects.toThrow('offline')
 expect(queue.map(x=>[x.file.name,x.attachment?.ticketId])).toEqual([['b.txt','b'],['c.txt',undefined]])
 expect(events).toEqual(['upload:a.txt','commit:a:true','sent:a.txt:true','upload:b.txt','commit:b:false'])
 const retry=vi.fn(async()=>undefined)
 await sendAttachmentQueue(queue,new AbortController().signal,{upload,ready,commit:retry,sent})
 expect(upload.mock.calls.map(([f])=>f.name)).toEqual(['a.txt','b.txt','c.txt'])
 expect(retry.mock.calls).toEqual([[info('b'),true],[info('c'),false]])
 expect(queue).toEqual([])
})
it('cancellation after one committed file does not upload any remaining file',async()=>{
 const controller=new AbortController(),items=[queueAttachment(file('a.txt')),queueAttachment(file('b.txt'))]
 const upload=vi.fn(async()=>info('a')),commit=vi.fn(async()=>undefined)
 const sent=vi.fn(()=>controller.abort())
 await expect(sendAttachmentQueue(items,controller.signal,{upload,commit,sent,ready:vi.fn()})).rejects.toMatchObject({name:'AbortError'})
 expect(upload).toHaveBeenCalledTimes(1);expect(commit).toHaveBeenCalledTimes(1);expect(sent).toHaveBeenCalledTimes(1)
})
it('cancels rate wait without attempting the next transfer',async()=>{
 vi.useFakeTimers()
 const controller=new AbortController()
 const task=waitForUploadSlot(3300,controller.signal)
 const assertion=expect(task).rejects.toMatchObject({name:'AbortError'})
 controller.abort()
 await assertion
 const good=waitForUploadSlot(3300,new AbortController().signal)
 await vi.advanceTimersByTimeAsync(3300)
 await good
})

it('counts selected bytes separately from files still requiring upload',()=>{
 const a=queueAttachment(file('a.txt')),b=queueAttachment(file('b.txt'))
 expect(queuedAttachmentBytes([a,b])).toEqual({total:8,unuploaded:8})
 expect(queuedAttachmentBytes([{...a,attachment:info('a')},b])).toEqual({total:8,unuploaded:4})
 expect(queuedAttachmentBytes([b])).toEqual({total:4,unuploaded:4})
})
