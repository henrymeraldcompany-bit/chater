import {beforeEach,describe,expect,it,vi} from 'vitest'
import {createAttachmentForward,type AttachmentForwardSource} from './attachmentForward'
import {fetchPrivateAttachment,uploadPrivateAttachment} from './attachments'
import {sendDirectMessage} from './directMessageSend'
import {sendGroupMessage} from './groupMessageSend'
import {getDocFromServer,type Firestore} from 'firebase/firestore'
vi.mock('firebase/firestore',()=>({doc:(_db:unknown,...path:string[])=>path.join('/'),getDocFromServer:vi.fn()}))
vi.mock('./attachments',()=>({ATTACHMENT_LIMIT:10485760,supportedAttachmentName:(name:string)=>name.endsWith('.txt'),fetchPrivateAttachment:vi.fn(),uploadPrivateAttachment:vi.fn()}))
vi.mock('./directMessageSend',()=>({sendDirectMessage:vi.fn()}))
vi.mock('./groupMessageSend',()=>({sendGroupMessage:vi.fn()}))
const db={} as Firestore
const original={ticketId:'source-ticket',name:'readme.txt',mime:'text/plain',size:4}
const copy={...original,ticketId:'new-ticket'}
const source:AttachmentForwardSource={scope:'direct',id:'alice__bob',messageId:'original',senderId:'bob',text:'Caption',attachment:original}
const sourcePath='conversations/alice__bob/messages/original'
const direct={kind:'direct' as const,id:'alice__cathy',peerId:'cathy',name:'Cathy',detail:'Direct chat',recent:1}
const group={kind:'group' as const,id:'group-one',name:'Study group',detail:'Group',recent:1}
const state={source:undefined as Record<string,unknown>|undefined,existing:undefined as Record<string,unknown>|undefined,members:['alice','cathy'],adminOnly:false}
const snapshot=(data:Record<string,unknown>|undefined,cache=false)=>({exists:()=>!!data,data:()=>data,metadata:{fromCache:cache,hasPendingWrites:false}})
describe('Private attachment forwarding',()=>{
 beforeEach(()=>{
  vi.resetAllMocks()
  state.source={senderId:'bob',text:'Caption',attachment:original};state.existing=undefined;state.members=['alice','cathy'];state.adminOnly=false
  vi.mocked(getDocFromServer).mockImplementation(async ref=>{
   const path=String(ref)
   return (path===sourcePath?snapshot(state.source):path.includes('/messages/att_')?snapshot(state.existing):path==='groups/group-one'?snapshot({memberIds:state.members,adminIds:['cathy'],adminOnly:state.adminOnly}):snapshot({participants:['alice','cathy']})) as never
  })
  vi.mocked(fetchPrivateAttachment).mockResolvedValue(new Blob(['data']))
  vi.mocked(uploadPrivateAttachment).mockResolvedValue(copy)
  vi.mocked(sendDirectMessage).mockResolvedValue(undefined)
  vi.mocked(sendGroupMessage).mockResolvedValue(undefined)
 })
 it('only on explicit send reads authorized source and creates exact new direct copy with caption',async()=>{
  const session=createAttachmentForward(db,'alice',source,direct)
  expect(fetchPrivateAttachment).not.toHaveBeenCalled()
  const signal=new AbortController().signal
  await session.send(signal)
  expect(fetchPrivateAttachment).toHaveBeenCalledWith('direct','alice__bob','original',signal,'alice')
  const [file,...args]=vi.mocked(uploadPrivateAttachment).mock.calls[0]
  expect({name:file.name,type:file.type,size:file.size}).toEqual({name:'readme.txt',type:'text/plain',size:4})
  expect(args).toEqual(['alice','direct','cathy','alice__cathy',signal,expect.any(Function)])
  expect(sendDirectMessage).toHaveBeenCalledWith(db,'alice__cathy','alice','cathy','Caption',undefined,copy,signal,true)
 })
 it('uses same exact new ticket on ambiguous commit retry, without a second download or upload',async()=>{
  vi.mocked(sendDirectMessage).mockRejectedValueOnce(new Error('network'))
  const session=createAttachmentForward(db,'alice',source,direct),signal=new AbortController().signal
  await expect(session.send(signal)).rejects.toThrow('network')
  expect(session.hasPrepared()).toBe(true)
  await session.send(signal)
  expect(fetchPrivateAttachment).toHaveBeenCalledTimes(1)
  expect(uploadPrivateAttachment).toHaveBeenCalledTimes(1)
  expect(sendDirectMessage).toHaveBeenCalledTimes(2)
 })
 it('acknowledges an already committed exact forwarded file instead of sending twice, even after source retraction',async()=>{
  vi.mocked(sendDirectMessage).mockRejectedValueOnce(new Error('ambiguous'))
  const session=createAttachmentForward(db,'alice',source,direct),signal=new AbortController().signal
  await expect(session.send(signal)).rejects.toThrow('ambiguous')
  state.existing={senderId:'alice',recipientId:'cathy',forwarded:true,attachment:copy};state.source=undefined
  await session.send(signal)
  expect(sendDirectMessage).toHaveBeenCalledTimes(1)
  expect(uploadPrivateAttachment).toHaveBeenCalledTimes(1)
 })
 it('rejects retracted, changed, cached or incomplete sources before uploading',async()=>{
  const signal=new AbortController().signal
  state.source={...state.source,deletedAt:123}
  await expect(createAttachmentForward(db,'alice',source,direct).send(signal)).rejects.toThrow(/no longer/)
  state.source={senderId:'bob',text:'new caption',attachment:original}
  await expect(createAttachmentForward(db,'alice',source,direct).send(signal)).rejects.toThrow(/changed/)
  state.source={senderId:'bob',text:'Caption',attachment:original}
  vi.mocked(getDocFromServer).mockResolvedValueOnce(snapshot(state.source,true) as never)
  await expect(createAttachmentForward(db,'alice',source,direct).send(signal)).rejects.toThrow(/changed/)
  vi.mocked(fetchPrivateAttachment).mockResolvedValueOnce(new Blob(['short']))
  await expect(createAttachmentForward(db,'alice',source,direct).send(signal)).rejects.toThrow(/incomplete/)
  expect(uploadPrivateAttachment).not.toHaveBeenCalled()
 })
 it('rechecks source access after download and before commit, including removal while uploading',async()=>{
  const signal=new AbortController().signal
  vi.mocked(fetchPrivateAttachment).mockImplementationOnce(async()=>{state.source=undefined;return new Blob(['data'])})
  await expect(createAttachmentForward(db,'alice',source,direct).send(signal)).rejects.toThrow(/no longer/)
  expect(uploadPrivateAttachment).not.toHaveBeenCalled()
  state.source={senderId:'bob',text:'Caption',attachment:original}
  vi.mocked(uploadPrivateAttachment).mockImplementationOnce(async()=>{state.source=undefined;return copy})
  await expect(createAttachmentForward(db,'alice',source,direct).send(signal)).rejects.toThrow(/no longer/)
  expect(sendDirectMessage).not.toHaveBeenCalled()
 })
 it('captures exact group member set, fails closed on destination membership change or posting restriction',async()=>{
  const signal=new AbortController().signal
  await createAttachmentForward(db,'alice',source,group).send(signal)
  expect(sendGroupMessage).toHaveBeenCalledWith(db,'group-one','alice','Caption',undefined,copy,signal,['alice','cathy'],true)
  vi.mocked(sendGroupMessage).mockClear();vi.mocked(uploadPrivateAttachment).mockClear()
  state.adminOnly=true
  await expect(createAttachmentForward(db,'alice',source,group).send(signal)).rejects.toThrow(/cannot post/)
  expect(uploadPrivateAttachment).not.toHaveBeenCalled()
  state.adminOnly=false
  vi.mocked(uploadPrivateAttachment).mockImplementationOnce(async()=>{state.members.push('new-member');return copy})
  await expect(createAttachmentForward(db,'alice',source,group).send(signal)).rejects.toThrow(/membership changed/)
  expect(sendGroupMessage).not.toHaveBeenCalled()
 })
 it('rejects old source-ticket reuse and aborts after account/modal closes',async()=>{
  const signal=new AbortController().signal
  vi.mocked(uploadPrivateAttachment).mockResolvedValueOnce(original)
  await expect(createAttachmentForward(db,'alice',source,direct).send(signal)).rejects.toThrow(/could not be verified/)
  const controller=new AbortController()
  vi.mocked(fetchPrivateAttachment).mockImplementationOnce(async()=>{controller.abort();return new Blob(['data'])})
  await expect(createAttachmentForward(db,'alice',source,direct).send(controller.signal)).rejects.toMatchObject({name:'AbortError'})
  expect(sendDirectMessage).not.toHaveBeenCalled()
 })
})
