import {beforeEach,expect,it,vi} from 'vitest'
import type {Firestore} from 'firebase/firestore'
import {sendDirectMessage,sendEstablishedDirectText,createDirectTextSend} from './directMessageSend'
const f=vi.hoisted(()=>({get:vi.fn(),set:vi.fn(),update:vi.fn(),commit:vi.fn(async()=>undefined),notify:vi.fn(),next:0}))
vi.mock('./callPush',()=>({notifyMessageForAccount:f.notify}))
vi.mock('./firebase',()=>({firebaseApp:null,firestoreDb:null}))
vi.mock('firebase/firestore',()=>({
 doc:vi.fn((...parts:unknown[])=>({parts,id:parts.length===1?'text-'+(++f.next):parts.at(-1)})),collection:vi.fn((...p:unknown[])=>p),serverTimestamp:()=> 'SERVER_TIME',writeBatch:vi.fn(()=>f),runTransaction:vi.fn(async(_db,fn)=>fn(f))
}))
const db={} as Firestore
const file={ticketId:'ticket-1',name:'image.png',mime:'image/png',size:100}
const thread={exists:()=>true,data:()=>({participants:['alice','bob']})}
const missing={exists:()=>false}
beforeEach(()=>{vi.clearAllMocks();f.get.mockReset()})
it('uses an exact ticket-based reference and writes caption and reply with the initial message',async()=>{
 f.get.mockResolvedValueOnce(missing)
 await sendDirectMessage(db,'alice__bob','alice','bob','caption','reply',file)
 expect(f.get).toHaveBeenCalledTimes(1)
 expect(f.set).toHaveBeenCalledWith(expect.objectContaining({id:'att_ticket-1'}),{senderId:'alice',recipientId:'bob',text:'caption',replyToId:'reply',attachment:file,createdAt:'SERVER_TIME'})
 expect(f.set).toHaveBeenCalledWith(expect.objectContaining({id:'alice__bob'}),expect.objectContaining({lastMessageId:'att_ticket-1',lastMessageText:'caption'}))
})
it('does not write or replace the last-message summary on an already committed attachment retry',async()=>{
 f.get.mockResolvedValueOnce(thread).mockResolvedValueOnce({exists:()=>true,data:()=>({senderId:'alice',recipientId:'bob',attachment:file})})
 await sendDirectMessage(db,'alice__bob','alice','bob','caption',undefined,file)
 expect(f.get).toHaveBeenCalledTimes(2);expect(f.set).not.toHaveBeenCalled();expect(f.update).not.toHaveBeenCalled()
})
it('rejects a reference conflict, rather than overwriting another message',async()=>{
 f.get.mockResolvedValueOnce(thread).mockResolvedValueOnce({exists:()=>true,data:()=>({senderId:'bob',recipientId:'alice',attachment:file})})
 await expect(sendDirectMessage(db,'alice__bob','alice','bob','caption',undefined,file)).rejects.toThrow(/reference/)
 expect(f.set).not.toHaveBeenCalled();expect(f.update).not.toHaveBeenCalled()
})
it('cancels before writing when account or conversation closes during the server read',async()=>{
 const controller=new AbortController()
 f.get.mockImplementationOnce(async()=>{controller.abort();return missing})
 await expect(sendDirectMessage(db,'alice__bob','alice','bob','caption',undefined,file,controller.signal)).rejects.toMatchObject({name:'AbortError'})
 expect(f.set).not.toHaveBeenCalled()
})
it('marks a forwarded copy with the fresh ticket, without an original message reference',async()=>{
 f.get.mockResolvedValueOnce(thread).mockResolvedValueOnce(missing)
 await sendDirectMessage(db,'alice__bob','alice','bob','caption',undefined,file,undefined,true)
 expect(f.set).toHaveBeenCalledWith(expect.objectContaining({id:'att_ticket-1'}),{senderId:'alice',recipientId:'bob',text:'caption',attachment:file,forwarded:true,createdAt:'SERVER_TIME'})
})

it('sends established direct text with one atomic commit and no transaction read',async()=>{
 await sendEstablishedDirectText(db,'alice__bob','alice','bob','fast text','reply',new AbortController().signal)
 expect(f.get).not.toHaveBeenCalled();expect(f.commit).toHaveBeenCalledTimes(1)
 expect(f.set).toHaveBeenCalledWith(expect.anything(),{senderId:'alice',recipientId:'bob',text:'fast text',replyToId:'reply',createdAt:'SERVER_TIME'})
 expect(f.update).toHaveBeenCalledWith(expect.objectContaining({id:'alice__bob'}),expect.objectContaining({lastMessageText:'fast text',lastMessageSenderId:'alice'}))
})
it('does not fall back to another send after a batch fails or after cancellation',async()=>{
 f.commit.mockRejectedValueOnce(Error('Permission denied'))
 await expect(sendEstablishedDirectText(db,'alice__bob','alice','bob','fast text',undefined,new AbortController().signal)).rejects.toThrow(/Permission/)
 expect(f.get).not.toHaveBeenCalled();expect(f.commit).toHaveBeenCalledTimes(1)
 const c=new AbortController();c.abort()
 await expect(sendEstablishedDirectText(db,'alice__bob','alice','bob','fast text',undefined,c.signal)).rejects.toMatchObject({name:'AbortError'})
 expect(f.commit).toHaveBeenCalledTimes(1)
})

const row=(overrides:Record<string,unknown>={})=>({exists:()=>true,data:()=>({senderId:'alice',recipientId:'bob',text:'hello',createdAt:1000,...overrides})})
const signal=()=>new AbortController().signal
const session=()=>createDirectTextSend(db,'alice__bob','alice','bob','hello',undefined)
it('recovers a committed fast send by reading the original reference and never touching a newer preview',async()=>{
 const pending=session()
 f.commit.mockRejectedValueOnce(Error('lost response'))
 await expect(pending.send(signal(),true)).rejects.toThrow('lost response')
 expect(f.set).toHaveBeenCalledWith(expect.objectContaining({id:pending.messageId}),expect.objectContaining({text:'hello'}))
 f.set.mockClear();f.update.mockClear()
 f.get.mockResolvedValueOnce(thread).mockResolvedValueOnce(row())
 await pending.send(signal(),true)
 expect(f.get).toHaveBeenNthCalledWith(2,expect.objectContaining({id:pending.messageId}))
 expect(f.set).not.toHaveBeenCalled();expect(f.update).not.toHaveBeenCalled()
 expect(f.notify).toHaveBeenCalledWith('alice','direct','alice__bob',pending.messageId)
 await pending.send(signal(),true)
 expect(f.notify).toHaveBeenCalledTimes(1)
})
it('retries an uncommitted established send at the same ID',async()=>{
 const pending=session()
 f.commit.mockRejectedValueOnce(Error('lost response'))
 await expect(pending.send(signal(),true)).rejects.toThrow()
 f.get.mockResolvedValueOnce(thread).mockResolvedValueOnce(missing)
 await pending.send(signal(),false)
 expect(f.set).toHaveBeenCalledTimes(2)
 expect(f.set.mock.calls[0]?.[0]).toEqual(f.set.mock.calls[1]?.[0])
 expect(f.update).toHaveBeenLastCalledWith(expect.objectContaining({id:'alice__bob'}),expect.objectContaining({lastMessageId:pending.messageId}))
})
it('recovers a first-message atomic creation when the response was lost',async()=>{
 const pending=session()
 f.get.mockResolvedValueOnce(missing)
 // Simulate backend commit followed by response loss on the first transaction.
 const {runTransaction}=await import('firebase/firestore')
 vi.mocked(runTransaction).mockImplementationOnce((async(_db:unknown,cb:(tx:unknown)=>Promise<unknown>)=>{await cb(f);throw Error('lost response')}) as never)
 await expect(pending.send(signal(),false)).rejects.toThrow('lost response')
 expect(f.get).toHaveBeenCalledTimes(1)
 expect(f.set).toHaveBeenCalledWith(expect.objectContaining({id:'alice__bob'}),expect.objectContaining({participants:['alice','bob'],lastMessageId:pending.messageId}))
 f.set.mockClear();f.update.mockClear()
 f.get.mockResolvedValueOnce(thread).mockResolvedValueOnce(row())
 await pending.send(signal(),false)
 expect(f.set).not.toHaveBeenCalled();expect(f.update).not.toHaveBeenCalled()
 expect(f.notify).toHaveBeenCalledWith('alice','direct','alice__bob',pending.messageId)
})
it('when a first transaction did not commit, creates the same ID without reading a forbidden missing child',async()=>{
 const pending=session()
 const {runTransaction}=await import('firebase/firestore')
 vi.mocked(runTransaction).mockRejectedValueOnce(Error('network'))
 await expect(pending.send(signal(),false)).rejects.toThrow('network')
 f.get.mockResolvedValueOnce(missing)
 await pending.send(signal(),false)
 expect(f.get).toHaveBeenCalledTimes(1)
 expect(f.set).toHaveBeenCalledWith(expect.objectContaining({id:pending.messageId}),expect.objectContaining({text:'hello'}))
})
it.each([{senderId:'bob'},{recipientId:'eve'},{text:'not hello'},{replyToId:'wrong'},{momentReplyId:'a'},{forwarded:true},{attachment:file},{createdAt:0}])('denies a conflicting reference %j',async(overrides)=>{
 const pending=session()
 f.commit.mockRejectedValueOnce(Error('lost response'))
 await expect(pending.send(signal(),true)).rejects.toThrow()
 f.set.mockClear();f.update.mockClear()
 f.get.mockResolvedValueOnce(thread).mockResolvedValueOnce(row(overrides))
 await expect(pending.send(signal(),true)).rejects.toThrow(/could not be verified/)
 expect(f.set).not.toHaveBeenCalled();expect(f.update).not.toHaveBeenCalled();expect(f.notify).not.toHaveBeenCalled()
})
it.each([{editedAt:2000,text:'changed'},{deletedAt:2000,text:''}])('acknowledges a committed edited or retracted text without resending %j',async(overrides)=>{
 const pending=session()
 f.commit.mockRejectedValueOnce(Error('lost response'))
 await expect(pending.send(signal(),true)).rejects.toThrow()
 f.set.mockClear();f.update.mockClear()
 f.get.mockResolvedValueOnce(thread).mockResolvedValueOnce(row(overrides))
 await pending.send(signal(),true)
 expect(f.set).not.toHaveBeenCalled();expect(f.update).not.toHaveBeenCalled();expect(f.notify).not.toHaveBeenCalled()
})
it('rejects invalid participant, missing established thread, cancellation and wrong draft identity',async()=>{
 const pending=session()
 expect(pending.matches('alice__bob','alice','bob','hello',undefined)).toBe(true)
 expect(pending.matches('alice__bob','bob','alice','hello',undefined)).toBe(false)
 expect(pending.matches('alice__bob','alice','bob','different',undefined)).toBe(false)
 expect(pending.matches('alice__bob','alice','bob','hello','reply')).toBe(false)
 f.commit.mockRejectedValueOnce(Error('lost response'))
 await expect(pending.send(signal(),true)).rejects.toThrow()
 f.set.mockClear();f.update.mockClear()
 f.get.mockResolvedValueOnce({exists:()=>true,data:()=>({participants:['alice','eve']})})
 await expect(pending.send(signal(),true)).rejects.toThrow(/not available/)
 f.get.mockResolvedValueOnce(missing)
 await expect(pending.send(signal(),true)).rejects.toThrow(/no longer available/)
 const c=new AbortController()
 f.get.mockImplementationOnce(async()=>{c.abort();return thread})
 await expect(pending.send(c.signal,true)).rejects.toMatchObject({name:'AbortError'})
 expect(f.set).not.toHaveBeenCalled();expect(f.update).not.toHaveBeenCalled();expect(f.notify).not.toHaveBeenCalled()
})

it('recovers an already committed original ID transactionally even when fast is requested',async()=>{
 const id='Aa1234567890Bb123456'
 const restored=createDirectTextSend(db,'alice__bob','alice','bob','hello',undefined,{messageId:id,parentSeen:true})
 expect(restored.messageId).toBe(id)
 f.get.mockResolvedValueOnce(thread).mockResolvedValueOnce(row())
 await restored.send(signal(),true)
 expect(f.get).toHaveBeenNthCalledWith(2,expect.objectContaining({id}))
 expect(f.commit).not.toHaveBeenCalled();expect(f.set).not.toHaveBeenCalled();expect(f.update).not.toHaveBeenCalled()
})
it('recovers missing first-message creation at the same ID without forbidden child read, but never recreates an observed parent',async()=>{
 const id='Aa1234567890Bb123456'
 const fresh=createDirectTextSend(db,'alice__bob','alice','bob','hello',undefined,{messageId:id,parentSeen:false})
 f.get.mockResolvedValueOnce(missing)
 await fresh.send(signal(),true)
 expect(f.get).toHaveBeenCalledTimes(1)
 expect(f.set).toHaveBeenCalledWith(expect.objectContaining({id}),expect.objectContaining({text:'hello'}))
 f.set.mockClear();f.get.mockResolvedValueOnce(missing)
 await expect(createDirectTextSend(db,'alice__bob','alice','bob','hello',undefined,{messageId:id,parentSeen:true}).send(signal(),true)).rejects.toThrow(/no longer available/)
 expect(f.set).not.toHaveBeenCalled()
 expect(f.commit).not.toHaveBeenCalled()
})
it('journals an observed parent before any network write, and fails closed on journal failure',async()=>{
 const id='Aa1234567890Bb123456'
 const restore=createDirectTextSend(db,'alice__bob','alice','bob','hello',undefined,{messageId:id,parentSeen:false})
 f.get.mockResolvedValueOnce(thread)
 const parent=vi.fn(()=>{throw Error('journal failed')})
 await expect(restore.send(signal(),false,parent)).rejects.toThrow('journal failed')
 expect(restore.parentSeen).toBe(true);expect(parent).toHaveBeenCalledOnce();expect(f.set).not.toHaveBeenCalled();expect(f.update).not.toHaveBeenCalled()
 expect(()=>createDirectTextSend(db,'alice__bob','alice','bob','hello',undefined,{messageId:'../bad',parentSeen:false})).toThrow(/reference/)
})

it('checks the exact restored reply first; a committed reply needs no original-target lookup',async()=>{
 const id='Aa1234567890Bb123456',replyToId='att_old'
 const restored=createDirectTextSend(db,'alice__bob','alice','bob','hello',replyToId,{messageId:id,parentSeen:true,replyToId})
 f.get.mockResolvedValueOnce(thread).mockResolvedValueOnce(row({replyToId}))
 await restored.send(signal(),true)
 expect(f.get).toHaveBeenCalledTimes(2)
 expect(f.set).not.toHaveBeenCalled();expect(f.update).not.toHaveBeenCalled();expect(f.commit).not.toHaveBeenCalled()
})
it('writes an unsent recovered private reply only after validating the original in its own thread',async()=>{
 const id='Aa1234567890Bb123456',replyToId='att_old',resume={messageId:id,parentSeen:true,replyToId}
 const restored=createDirectTextSend(db,'alice__bob','alice','bob','hello',replyToId,resume)
 for(const original of [missing,row({deletedAt:2000})]){
  f.get.mockResolvedValueOnce(thread).mockResolvedValueOnce(missing).mockResolvedValueOnce(original)
  await expect(restored.send(signal(),true)).rejects.toThrow(/original reply message/)
  expect(f.set).not.toHaveBeenCalled();expect(f.update).not.toHaveBeenCalled()
 }
 f.get.mockResolvedValueOnce(thread).mockResolvedValueOnce(missing).mockResolvedValueOnce(row())
 await restored.send(signal(),true)
 expect(f.get).toHaveBeenLastCalledWith(expect.objectContaining({id:replyToId}))
 expect(f.set).toHaveBeenCalledWith(expect.objectContaining({id}),expect.objectContaining({replyToId,text:'hello'}))
 expect(f.commit).not.toHaveBeenCalled()
 expect(()=>createDirectTextSend(db,'alice__bob','alice','bob','hello','other',resume)).toThrow(/reference/)
})
