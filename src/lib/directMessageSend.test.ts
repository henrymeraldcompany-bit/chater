import {beforeEach,expect,it,vi} from 'vitest'
import type {Firestore} from 'firebase/firestore'
import {sendDirectMessage,sendEstablishedDirectText} from './directMessageSend'
const f=vi.hoisted(()=>({get:vi.fn(),set:vi.fn(),update:vi.fn(),commit:vi.fn(async()=>undefined)}))
vi.mock('./firebase',()=>({firebaseApp:null,firestoreDb:null}))
vi.mock('firebase/firestore',()=>({
 doc:vi.fn((...parts:unknown[])=>({parts,id:parts.at(-1)})),collection:vi.fn((...p:unknown[])=>p),serverTimestamp:()=> 'SERVER_TIME',writeBatch:vi.fn(()=>f),runTransaction:vi.fn(async(_db,fn)=>fn(f))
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
