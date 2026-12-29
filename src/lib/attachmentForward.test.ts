import {createAttachmentForwardBatch} from './attachmentForwardBatch'
import {beforeEach,describe,expect,it,vi} from 'vitest'
import {createAttachmentForward,type AttachmentForwardSource} from './attachmentForward'
import {fetchPrivateAttachment,uploadPrivateAttachment} from './attachments'
import {sendDirectMessage} from './directMessageSend'
import {sendGroupMessage} from './groupMessageSend'
import {getDocFromServer,type Firestore} from 'firebase/firestore'
vi.mock('firebase/firestore',()=>({doc:(_db:unknown,...path:string[])=>path.join('/'),getDocFromServer:vi.fn()}))
vi.mock('./attachments',()=>({ATTACHMENT_LIMIT:10485760,supportedAttachmentName:(name:string)=>/\.(txt|jpg)$/.test(name),fetchPrivateAttachment:vi.fn(),uploadPrivateAttachment:vi.fn()}))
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
const readBytes=(blob:Blob)=>new Promise<Uint8Array>((resolve,reject)=>{
 const reader=new FileReader()
 reader.onload=()=>resolve(new Uint8Array(reader.result as ArrayBuffer))
 reader.onerror=()=>reject(reader.error)
 reader.readAsArrayBuffer(blob)
})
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
 it('preserves a previously optimized synthetic JPEG byte for byte and keeps the caption',async()=>{
  // Tiny synthetic JPEG already encoded at reduced quality; no camera original.
  const bytes=Uint8Array.from(atob('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAQABgDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAb/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCYAs0mAA//2Q=='),c=>c.charCodeAt(0))
  const photo={ticketId:'source-jpeg',name:'optimized.jpg',mime:'image/jpeg',size:bytes.length}
  const photoCopy={...photo,ticketId:'dest-jpeg'}
  const input={...source,text:'Optimized photo',attachment:photo}
  state.source={senderId:'bob',text:input.text,attachment:photo}
  vi.mocked(fetchPrivateAttachment).mockResolvedValue(new Blob([bytes],{type:photo.mime}))
  vi.mocked(uploadPrivateAttachment).mockImplementationOnce(async file=>{
   const actual=await readBytes(file)
   expect(actual.length).toBe(bytes.length)
   expect(actual.every((byte,i)=>byte===bytes[i])).toBe(true)
   expect(file.type).toBe(photo.mime)
   return photoCopy
  })
  const signal=new AbortController().signal
  await createAttachmentForward(db,'alice',input,direct).send(signal)
  expect(sendDirectMessage).toHaveBeenCalledWith(db,direct.id,'alice','cathy',input.text,undefined,photoCopy,signal,true)
 })
 it('preserves a large synthetic document and confirms only one committed row after a lost acknowledgement',async()=>{
  const bytes=new Uint8Array(9*1024*1024)
  for(let i=0;i<bytes.length;i++)bytes[i]=65+i%26
  const file={ticketId:'source-large',name:'synthetic.txt',mime:'text/plain',size:bytes.length}
  const fileCopy={...file,ticketId:'dest-large'}
  const input={...source,text:'Large document',attachment:file}
  state.source={senderId:'bob',text:input.text,attachment:file}
  vi.mocked(fetchPrivateAttachment).mockResolvedValue(new Blob([bytes],{type:file.mime}))
  vi.mocked(uploadPrivateAttachment).mockImplementationOnce(async (upload,_uid,_scope,_peer,_id,_signal,progress)=>{
   progress?.(20)
   const actual=await readBytes(upload)
   expect(actual.length).toBe(bytes.length)
   expect(actual.every((byte,i)=>byte===bytes[i])).toBe(true)
   progress?.(90);progress?.(100)
   return fileCopy
  })
  vi.mocked(sendDirectMessage).mockImplementationOnce(async()=>{
   state.existing={senderId:'alice',recipientId:'cathy',forwarded:true,attachment:fileCopy,text:input.text}
   throw Error('Lost acknowledgement')
  })
  const session=createAttachmentForward(db,'alice',input,direct),progress=vi.fn()
  await expect(session.send(new AbortController().signal,progress)).rejects.toThrow('Lost acknowledgement')
  await session.send(new AbortController().signal,progress)
  expect(sendDirectMessage).toHaveBeenCalledTimes(1)
  expect(fetchPrivateAttachment).toHaveBeenCalledTimes(1)
  expect(uploadPrivateAttachment).toHaveBeenCalledTimes(1)
  expect(progress).toHaveBeenCalledWith('Uploading private copy… 90%')
  expect(state.existing?.text).toBe(input.text)
 })
 it('never commits after stopping during the copy upload',async()=>{
  const controller=new AbortController()
  vi.mocked(uploadPrivateAttachment).mockImplementationOnce(async (_file,_uid,_scope,_peer,_id,_signal,progress)=>{
   progress?.(50);controller.abort();return copy
  })
  const session=createAttachmentForward(db,'alice',source,direct)
  await expect(session.send(controller.signal)).rejects.toMatchObject({name:'AbortError'})
  expect(session.hasPrepared()).toBe(true)
  expect(sendDirectMessage).not.toHaveBeenCalled()
  const retry=new AbortController().signal
  await session.send(retry)
  expect(uploadPrivateAttachment).toHaveBeenCalledTimes(1)
  expect(sendDirectMessage).toHaveBeenCalledTimes(1)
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
 it('shares a frozen group recipient set across different file sessions and rejects local visibility loss',async()=>{
  const members:{ids?:readonly string[]}={}
  let visible=true
  const signal=new AbortController().signal
  await createAttachmentForward(db,'alice',source,group,{members,stillAvailable:()=>visible}).send(signal)
  expect(members.ids).toEqual(['alice','cathy'])
  state.members=['alice','new-member']
  await expect(createAttachmentForward(db,'alice',source,group,{members,stillAvailable:()=>visible}).send(signal)).rejects.toThrow(/membership changed/)
  expect(uploadPrivateAttachment).toHaveBeenCalledTimes(1)
  state.members=['alice','cathy']
  visible=true
  vi.mocked(uploadPrivateAttachment).mockImplementationOnce(async()=>{visible=false;return copy})
  await expect(createAttachmentForward(db,'alice',source,group,{members,stillAvailable:()=>visible}).send(signal)).rejects.toThrow(/no longer available/)
  expect(sendGroupMessage).toHaveBeenCalledTimes(1)
 })
 it('paces and forwards distinct private copies in order, then acknowledges a lost second commit without reuploading',async()=>{
  const second={...source,messageId:'second',text:'Second caption',attachment:{...original,ticketId:'ticket-two',name:'second.txt'}}
  const newSecond={...second.attachment,ticketId:'new-second'}
  let secondCommitted=false
  vi.mocked(getDocFromServer).mockImplementation(async ref=>{
   const path=String(ref)
   if(path===sourcePath)return snapshot(state.source) as never
   if(path.endsWith('/messages/second'))return snapshot({senderId:'bob',text:second.text,attachment:second.attachment}) as never
   if(path.endsWith('/messages/att_new-second'))return snapshot(secondCommitted?{senderId:'alice',forwarded:true,attachment:newSecond}:undefined) as never
   if(path.includes('/messages/att_'))return snapshot(undefined) as never
   return snapshot({memberIds:['alice','cathy'],adminIds:['alice'],adminOnly:false}) as never
  })
  vi.mocked(uploadPrivateAttachment).mockResolvedValueOnce(copy).mockResolvedValueOnce(newSecond)
  vi.mocked(sendGroupMessage).mockResolvedValueOnce(undefined).mockImplementationOnce(async()=>{secondCommitted=true;throw Error('Lost acknowledgement')})
  vi.useFakeTimers()
  try{
   const batch=createAttachmentForwardBatch(db,'alice',{scope:'direct',id:source.id,initialId:source.messageId,choices:[source,second]},[source,second],group)
   const progress=vi.fn(),signal=new AbortController().signal
   const first=batch.send(signal,()=>true,progress)
   const failed=expect(first).rejects.toThrow('Lost acknowledgement')
   await vi.advanceTimersByTimeAsync(0)
   expect(uploadPrivateAttachment).toHaveBeenCalledTimes(1)
   expect(progress).toHaveBeenCalledWith(1,2,'Waiting for next upload…',true)
   await vi.advanceTimersByTimeAsync(3300);await failed
   expect(batch.confirmedCount()).toBe(1)
   expect(uploadPrivateAttachment).toHaveBeenCalledTimes(2)
   await batch.send(signal,()=>true,progress)
   expect(batch.confirmedCount()).toBe(2)
   expect(uploadPrivateAttachment).toHaveBeenCalledTimes(2)
   expect(sendGroupMessage).toHaveBeenCalledTimes(2)
   expect(sendGroupMessage).toHaveBeenNthCalledWith(1,db,group.id,'alice',source.text,undefined,copy,signal,['alice','cathy'],true)
   expect(sendGroupMessage).toHaveBeenNthCalledWith(2,db,group.id,'alice',second.text,undefined,newSecond,signal,['alice','cathy'],true)
  }finally{vi.useRealTimers()}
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
