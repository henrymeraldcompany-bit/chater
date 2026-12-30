import {beforeEach,expect,it,vi} from 'vitest'
import type {Firestore} from 'firebase/firestore'
import {sendGroupMessage,sendConfirmedGroupText,createGroupTextSend} from './groupMessageSend'
const f=vi.hoisted(()=>({get:vi.fn(),set:vi.fn(),update:vi.fn(),commit:vi.fn(async()=>undefined)}))
vi.mock('./firebase',()=>({firebaseApp:null,firestoreDb:null}))
vi.mock('firebase/firestore',()=>({
 doc:vi.fn((...parts:unknown[])=>({parts,id:parts.at(-1)})),collection:vi.fn((...p:unknown[])=>p),serverTimestamp:()=> 'SERVER_TIME',writeBatch:vi.fn(()=>f),runTransaction:vi.fn(async(_db,fn)=>fn(f))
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

it('sends confirmed group text with the exact observed recipients and no read round trip',async()=>{
 await sendConfirmedGroupText(db,'g','alice','fast text','reply',['alice','bob','cathy'],signal())
 expect(f.get).not.toHaveBeenCalled();expect(f.commit).toHaveBeenCalledTimes(1)
 expect(f.set).toHaveBeenCalledWith(expect.anything(),{senderId:'alice',text:'fast text',recipientIds:['bob','cathy'],replyToId:'reply',createdAt:'SERVER_TIME'})
 expect(f.update).toHaveBeenCalledWith(expect.objectContaining({id:'g'}),expect.objectContaining({lastMessageText:'fast text'}))
})
it('fails closed for stale membership rejection without transaction fallback',async()=>{
 f.commit.mockRejectedValueOnce(Error('Permission denied'))
 await expect(sendConfirmedGroupText(db,'g','alice','fast text',undefined,['alice','bob'],signal())).rejects.toThrow(/Permission/)
 expect(f.get).not.toHaveBeenCalled();expect(f.commit).toHaveBeenCalledTimes(1)
 await expect(sendConfirmedGroupText(db,'g','alice','fast text',undefined,['bob'],signal())).rejects.toThrow(/unavailable/)
 expect(f.commit).toHaveBeenCalledTimes(1)
})

it('writes only explicitly bound handles with the actual recipient UID and refuses mismatched text/member',async()=>{
 const mention=[{handle:'bobby',uid:'bob'}]
 await sendConfirmedGroupText(db,'g','alice','Hi @bobby',undefined,['alice','bob'],signal(),mention)
 expect(f.set).toHaveBeenCalledWith(expect.anything(),expect.objectContaining({mentionBindings:mention,recipientIds:['bob']}))
 await expect(sendConfirmedGroupText(db,'g','alice','Hi @bobby2',undefined,['alice','bob'],signal(),mention)).rejects.toThrow(/Mentioned member changed/)
 await expect(sendConfirmedGroupText(db,'g','alice','Hi @bobby',undefined,['alice','carol'],signal(),mention)).rejects.toThrow(/Mentioned member changed/)
 f.get.mockResolvedValueOnce(group()).mockResolvedValueOnce(missing)
 await sendGroupMessage(db,'g','alice','Hi @bobby',undefined,file,signal(),['alice','bob'],false,mention)
 expect(f.set).toHaveBeenLastCalledWith(expect.anything(),expect.objectContaining({mentionBindings:mention,attachment:file}))
})

it('sends in a pre-upgrade group without adminOnly while still honoring the original admin-only setting',async()=>{
 const legacy=(onlyAdminsCanSend:boolean)=>({exists:()=>true,data:()=>({memberIds:['alice','bob'],adminIds:['bob'],onlyAdminsCanSend,photoURL:'legacy image'})})
 f.get.mockResolvedValueOnce(legacy(false))
 await sendGroupMessage(db,'g','alice','Repair fixture',undefined,undefined,signal())
 expect(f.set).toHaveBeenCalledWith(expect.anything(),expect.objectContaining({senderId:'alice',text:'Repair fixture',recipientIds:['bob']}))
 f.set.mockClear();f.update.mockClear()
 f.get.mockResolvedValueOnce(legacy(true))
 await expect(sendGroupMessage(db,'g','alice','Denied',undefined,undefined,signal())).rejects.toThrow(/Only admins/)
 expect(f.set).not.toHaveBeenCalled();expect(f.update).not.toHaveBeenCalled()
})

it('recovers a lost group text acknowledgement with the original reference without repeating the write or summary',async()=>{
 const members=['alice','bob'];const session=createGroupTextSend(db,'g','alice','Retry me',undefined,members)
 f.commit.mockRejectedValueOnce(Error('Lost acknowledgement'))
 await expect(session.send(signal(),true)).rejects.toThrow(/Lost acknowledgement/)
 const firstRef=f.set.mock.calls[0][0]
 f.set.mockClear();f.update.mockClear()
 f.get.mockResolvedValueOnce(group(['alice','bob','charlie'],true,['bob'])).mockResolvedValueOnce({exists:()=>true,data:()=>({senderId:'alice',text:'Retry me',recipientIds:['bob'],createdAt:12345})})
 await session.send(signal(),true)
 expect(f.get).toHaveBeenNthCalledWith(2,firstRef)
 expect(f.set).not.toHaveBeenCalled();expect(f.update).not.toHaveBeenCalled()
 expect(f.commit).toHaveBeenCalledTimes(1)
 await session.send(signal(),true)
 expect(f.get).toHaveBeenCalledTimes(2)
})
it('retries a genuinely absent text at the same reference only with unchanged current membership',async()=>{
 const mention=[{handle:'bobby',uid:'bob'}]
 const session=createGroupTextSend(db,'g','alice','Hi @bobby','reply',['alice','bob'],mention)
 expect(session.matches('Hi @bobby','reply',mention)).toBe(true)
 expect(session.matches('Hi @bobby','other',mention)).toBe(false)
 expect(session.matches('Hi @bobby','reply',[])).toBe(false)
 f.commit.mockRejectedValueOnce(Error('Unavailable'))
 await expect(session.send(signal(),true)).rejects.toThrow(/Unavailable/)
 const firstRef=f.set.mock.calls[0][0]
 f.set.mockClear();f.update.mockClear()
 f.get.mockResolvedValueOnce(group(['alice','bob','other'])).mockResolvedValueOnce(missing)
 await expect(session.send(signal(),true)).rejects.toThrow(/membership changed/)
 expect(f.set).not.toHaveBeenCalled();expect(f.update).not.toHaveBeenCalled()
 f.get.mockResolvedValueOnce(group()).mockResolvedValueOnce(missing).mockResolvedValueOnce({exists:()=>true,data:()=>({text:'original'})})
 await session.send(signal(),true)
 expect(f.set).toHaveBeenCalledWith(firstRef,expect.objectContaining({text:'Hi @bobby',recipientIds:['bob'],replyToId:'reply',mentionBindings:mention}))
 expect(f.update).toHaveBeenCalledTimes(1);expect(f.commit).toHaveBeenCalledTimes(1)
})
it('fails closed for conflicting prior text, altered recipients, permission changes, and cancellation',async()=>{
 const session=createGroupTextSend(db,'g','alice','Retry me',undefined,['alice','bob'])
 f.commit.mockRejectedValueOnce(Error('Unavailable'))
 await expect(session.send(signal(),true)).rejects.toThrow()
 f.set.mockClear();f.update.mockClear()
 f.get.mockResolvedValueOnce(group()).mockResolvedValueOnce({exists:()=>true,data:()=>({senderId:'bob',text:'Retry me',recipientIds:['alice'],createdAt:12345})})
 await expect(session.send(signal(),true)).rejects.toThrow(/could not be verified/)
 f.get.mockResolvedValueOnce(group()).mockResolvedValueOnce({exists:()=>true,data:()=>({senderId:'alice',text:'Retry me',recipientIds:['charlie'],createdAt:12345})})
 await expect(session.send(signal(),true)).rejects.toThrow(/could not be verified/)
 f.get.mockResolvedValueOnce(group(['alice','bob'],true,['bob'])).mockResolvedValueOnce(missing)
 await expect(session.send(signal(),true)).rejects.toThrow(/Only admins/)
 const controller=new AbortController()
 f.get.mockImplementationOnce(async()=>{controller.abort();return group()}).mockResolvedValueOnce(missing)
 await expect(session.send(controller.signal,true)).rejects.toMatchObject({name:'AbortError'})
 expect(f.set).not.toHaveBeenCalled();expect(f.update).not.toHaveBeenCalled()
})
it('recovers an edited or deleted original by stable ID without resurrection or re-notification',async()=>{
 const session=createGroupTextSend(db,'g','alice','Retry me',undefined,['alice','bob'])
 f.commit.mockRejectedValueOnce(Error('Unavailable'))
 await expect(session.send(signal(),true)).rejects.toThrow()
 f.set.mockClear();f.update.mockClear()
 f.get.mockResolvedValueOnce(group()).mockResolvedValueOnce({exists:()=>true,data:()=>({senderId:'alice',text:'',recipientIds:['bob'],createdAt:12345,deletedAt:12346})})
 await session.send(signal(),true)
 expect(f.set).not.toHaveBeenCalled();expect(f.update).not.toHaveBeenCalled()
})

it('restores a valid prior plain-text ID and verifies a committed row before any write',async()=>{
 const id='Aa1234567890Bb123456'
 const restored=createGroupTextSend(db,'g','alice','one message',undefined,['alice','bob'],[],id)
 expect(restored.messageId).toBe(id)
 f.get.mockResolvedValueOnce(group()).mockResolvedValueOnce({exists:()=>true,data:()=>({senderId:'alice',recipientIds:['bob'],text:'one message',createdAt:1000})})
 await restored.send(signal(),true)
 expect(f.commit).not.toHaveBeenCalled();expect(f.get).toHaveBeenNthCalledWith(2,expect.objectContaining({id}))
 expect(f.set).not.toHaveBeenCalled();expect(f.update).not.toHaveBeenCalled()
})
it('retries only that ID and refuses changed group membership or malformed IDs',async()=>{
 const id='Aa1234567890Bb123456'
 expect(()=>createGroupTextSend(db,'g','alice','one message',undefined,['alice','bob'],[],'../bad')).toThrow(/reference/)
 f.get.mockResolvedValueOnce(group(['alice','bob','charlie'])).mockResolvedValueOnce(missing)
 await expect(createGroupTextSend(db,'g','alice','one message',undefined,['alice','bob'],[],id).send(signal(),true)).rejects.toThrow(/membership changed/)
 expect(f.set).not.toHaveBeenCalled()
 f.get.mockResolvedValueOnce(group()).mockResolvedValueOnce(missing)
 await createGroupTextSend(db,'g','alice','one message',undefined,['alice','bob'],[],id).send(signal(),true)
 expect(f.set).toHaveBeenCalledWith(expect.objectContaining({id}),expect.objectContaining({text:'one message',recipientIds:['bob']}))
 expect(f.commit).not.toHaveBeenCalled()
})

it('acknowledges exactly the restored group reply without resending or reading its original',async()=>{
 const id='Aa1234567890Bb123456',replyToId='att_old'
 const restored=createGroupTextSend(db,'g','alice','hello',replyToId,['alice','bob'],[],id)
 f.get.mockResolvedValueOnce(group()).mockResolvedValueOnce({exists:()=>true,data:()=>({senderId:'alice',recipientIds:['bob'],text:'hello',createdAt:1000,replyToId})})
 await restored.send(signal(),true)
 expect(f.get).toHaveBeenCalledTimes(2);expect(f.set).not.toHaveBeenCalled();expect(f.update).not.toHaveBeenCalled();expect(f.commit).not.toHaveBeenCalled()
})
it('never detaches a restored group reply or silently sends to changed recipients',async()=>{
 const id='Aa1234567890Bb123456',replyToId='att_old'
 const restored=createGroupTextSend(db,'g','alice','hello',replyToId,['alice','bob'],[],id)
 f.get.mockResolvedValueOnce(group(['alice','bob','eve'])).mockResolvedValueOnce(missing)
 await expect(restored.send(signal(),true)).rejects.toThrow(/membership changed/)
 for(const original of [missing,{exists:()=>true,data:()=>({deletedAt:1000})}]){
  f.get.mockResolvedValueOnce(group()).mockResolvedValueOnce(missing).mockResolvedValueOnce(original)
  await expect(restored.send(signal(),true)).rejects.toThrow(/original reply message/)
 }
 expect(f.set).not.toHaveBeenCalled();expect(f.update).not.toHaveBeenCalled()
 f.get.mockResolvedValueOnce(group()).mockResolvedValueOnce(missing).mockResolvedValueOnce({exists:()=>true,data:()=>({text:'older'})})
 await restored.send(signal(),true)
 expect(f.get).toHaveBeenLastCalledWith(expect.objectContaining({id:replyToId}))
 expect(f.set).toHaveBeenCalledWith(expect.objectContaining({id}),expect.objectContaining({text:'hello',replyToId,recipientIds:['bob']}))
})

it('recovers a committed mention after its member leaves without rewriting or resolving the handle',async()=>{
 const id='Aa1234567890Bb123456',mention=[{handle:'bobby',uid:'bob'}]
 const restored=createGroupTextSend(db,'g','alice','Hi @bobby',undefined,['alice','bob'],mention,id)
 f.get.mockResolvedValueOnce(group(['alice','eve'])).mockResolvedValueOnce({exists:()=>true,data:()=>({senderId:'alice',recipientIds:['bob'],text:'Hi @bobby',mentionBindings:mention,createdAt:1000})})
 await restored.send(signal(),true)
 expect(f.get).toHaveBeenCalledTimes(2);expect(f.set).not.toHaveBeenCalled();expect(f.commit).not.toHaveBeenCalled()
})
it('resumes only the original mention and rejects mismatched acknowledgments or changed recipients',async()=>{
 const id='Aa1234567890Bb123456',mention=[{handle:'bobby',uid:'bob'}]
 const restored=createGroupTextSend(db,'g','alice','Hi @bobby',undefined,['alice','bob','eve'],mention,id)
 f.get.mockResolvedValueOnce(group(['alice','bob','eve'])).mockResolvedValueOnce({exists:()=>true,data:()=>({senderId:'alice',recipientIds:['bob','eve'],text:'Hi @bobby',mentionBindings:[{handle:'bobby',uid:'eve'}],createdAt:1000})})
 await expect(restored.send(signal(),true)).rejects.toThrow(/could not be verified/)
 f.get.mockResolvedValueOnce(group(['alice','eve'])).mockResolvedValueOnce(missing)
 await expect(restored.send(signal(),true)).rejects.toThrow(/membership changed/)
 expect(f.set).not.toHaveBeenCalled()
 f.get.mockResolvedValueOnce(group(['alice','bob','eve'])).mockResolvedValueOnce(missing)
 await restored.send(signal(),true)
 expect(f.set).toHaveBeenCalledWith(expect.objectContaining({id}),expect.objectContaining({text:'Hi @bobby',mentionBindings:mention,recipientIds:['bob','eve']}))
 expect(f.commit).not.toHaveBeenCalled()
})
