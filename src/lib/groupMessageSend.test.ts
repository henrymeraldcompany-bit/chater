import {beforeEach,expect,it,vi} from 'vitest'
import type {Firestore} from 'firebase/firestore'
import {sendGroupMessage} from './groupMessageSend'
const f=vi.hoisted(()=>({get:vi.fn(),set:vi.fn(),update:vi.fn()}))
vi.mock('./firebase',()=>({firebaseApp:null,firestoreDb:null}))
vi.mock('firebase/firestore',()=>({
 doc:vi.fn((...parts:unknown[])=>({parts,id:parts.at(-1)})),collection:vi.fn((...p:unknown[])=>p),serverTimestamp:()=> 'SERVER_TIME',runTransaction:vi.fn(async(_db,fn)=>fn(f))
}))
const db={} as Firestore
const file={ticketId:'group-ticket',name:'image.png',mime:'image/png',size:100}
const group=(memberIds=['alice','bob'],adminOnly=false,adminIds=['alice'])=>({exists:()=>true,data:()=>({memberIds,adminOnly,adminIds})})
const missing={exists:()=>false}
const signal=()=>new AbortController().signal
beforeEach(()=>{vi.clearAllMocks();f.get.mockReset()})
it('writes the ticket-based group message and actual recipient snapshot atomically',async()=>{
 f.get.mockResolvedValueOnce(group()).mockResolvedValueOnce(missing)
 await sendGroupMessage(db,'g','alice','caption','reply',file,signal(),['alice','bob'])
 expect(f.set).toHaveBeenCalledWith(expect.objectContaining({id:'att_group-ticket'}),{senderId:'alice',text:'caption',recipientIds:['bob'],replyToId:'reply',attachment:file,createdAt:'SERVER_TIME'})
 expect(f.update).toHaveBeenCalledWith(expect.objectContaining({id:'g'}),expect.objectContaining({lastMessageId:'att_group-ticket',lastMessageText:'caption'}))
})
it('does not repeat a committed file or overwrite summary on retry, even when membership changed',async()=>{
 f.get.mockResolvedValueOnce(group(['alice','bob','charlie'],true,['bob'])).mockResolvedValueOnce({exists:()=>true,data:()=>({senderId:'alice',attachment:file})})
 await sendGroupMessage(db,'g','alice','caption',undefined,file,signal(),['alice','bob'])
 expect(f.set).not.toHaveBeenCalled();expect(f.update).not.toHaveBeenCalled()
})
it('rejects a new upload message if the member set changed, posting became admin-only, or sender left',async()=>{
 f.get.mockResolvedValueOnce(group(['alice','bob','charlie'])).mockResolvedValueOnce(missing)
 await expect(sendGroupMessage(db,'g','alice','',undefined,file,signal(),['alice','bob'])).rejects.toThrow(/membership changed/)
 f.get.mockResolvedValueOnce(group(['alice','bob'],true,['bob'])).mockResolvedValueOnce(missing)
 await expect(sendGroupMessage(db,'g','alice','',undefined,file,signal(),['alice','bob'])).rejects.toThrow(/Only admins/)
 f.get.mockResolvedValueOnce(group(['bob']))
 await expect(sendGroupMessage(db,'g','alice','',undefined,file,signal(),['alice','bob'])).rejects.toThrow(/no longer a member/)
 expect(f.set).not.toHaveBeenCalled();expect(f.update).not.toHaveBeenCalled()
})
it('forbids a conflicting ticket and cancellation during a read',async()=>{
 f.get.mockResolvedValueOnce(group()).mockResolvedValueOnce({exists:()=>true,data:()=>({senderId:'bob',attachment:file})})
 await expect(sendGroupMessage(db,'g','alice','',undefined,file,signal(),['alice','bob'])).rejects.toThrow(/reference/)
 const controller=new AbortController()
 f.get.mockImplementationOnce(async()=>{controller.abort();return group()}).mockResolvedValueOnce(missing)
 await expect(sendGroupMessage(db,'g','alice','',undefined,file,controller.signal,['alice','bob'])).rejects.toMatchObject({name:'AbortError'})
 expect(f.set).not.toHaveBeenCalled()
})
it('marks a forwarded copy while retaining actual current recipients',async()=>{
 f.get.mockResolvedValueOnce(group()).mockResolvedValueOnce(missing)
 await sendGroupMessage(db,'g','alice','caption',undefined,file,signal(),['alice','bob'],true)
 expect(f.set).toHaveBeenCalledWith(expect.objectContaining({id:'att_group-ticket'}),{senderId:'alice',text:'caption',recipientIds:['bob'],attachment:file,forwarded:true,createdAt:'SERVER_TIME'})
})
