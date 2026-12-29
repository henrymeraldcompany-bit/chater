import {beforeEach,describe,expect,it,vi} from 'vitest'
import type {Firestore} from 'firebase/firestore'
import {createAttachmentForward,type AttachmentForwardSource} from './attachmentForward'
import {createAttachmentForwardBatch,fileForwardChoices,sameFileForwardRow} from './attachmentForwardBatch'
vi.mock('./attachmentForward',async original=>({...await original<typeof import('./attachmentForward')>(),createAttachmentForward:vi.fn()}))
const db={} as Firestore
const file=(n:number)=>({ticketId:'ticket-'+n,name:'file-'+n+'.txt',mime:'text/plain',size:4})
const rows=Array.from({length:35},(_,n)=>({id:'row-'+n,senderId:'bob',text:'Caption '+n,attachment:file(n)}))
const choice=(n:number):AttachmentForwardSource=>({scope:'group',id:'original',messageId:'row-'+n,senderId:'bob',text:'Caption '+n,attachment:file(n)})
const destination={kind:'group' as const,id:'target',name:'Target',detail:'Group',recent:1}
describe('Multi-file forwarding',()=>{
 beforeEach(()=>vi.resetAllMocks())
 it('includes only eligible loaded files in a bounded chronological window',()=>{
  const result=fileForwardChoices('group','original',[{...rows[0],deletedAt:1},{...rows[1],pending:true},{...rows[2],attachment:undefined},...rows.slice(3)],'row-20')
  expect(result).toHaveLength(21)
  expect(result.some(r=>r.messageId==='row-20')).toBe(true)
  expect(result.every((r,i)=>i===0||Number(r.messageId.slice(4))>Number(result[i-1].messageId.slice(4)))).toBe(true)
  expect(fileForwardChoices('group','original',rows,'missing')).toEqual([])
  expect(sameFileForwardRow(choice(1),{...choice(1),text:'Changed'})).toBe(false)
 })
 it('locks the same shared destination members/pace, keeps separate transfers and resumes an ambiguous row',async()=>{
  const a=choice(1),b=choice(2),selection={scope:'group' as const,id:'original',initialId:a.messageId,choices:[a,b]}
  const first=vi.fn().mockResolvedValue(undefined),second=vi.fn().mockRejectedValueOnce(Error('network')).mockResolvedValueOnce(undefined)
  vi.mocked(createAttachmentForward).mockReturnValueOnce({send:first,hasPrepared:()=>false}).mockReturnValueOnce({send:second,hasPrepared:()=>true})
  const batch=createAttachmentForwardBatch(db,'alice',selection,[a,b],destination)
  const calls=vi.mocked(createAttachmentForward).mock.calls
  expect(calls[0][4]?.members).toBe(calls[1][4]?.members)
  expect(calls[0][4]?.pace).toBe(calls[1][4]?.pace)
  const available=vi.fn(()=>true),signal=new AbortController().signal,progress=vi.fn()
  await expect(batch.send(signal,available,progress)).rejects.toThrow('network')
  expect(batch.confirmedCount()).toBe(1);expect(batch.hasPrepared()).toBe(true)
  expect(calls[1][4]?.stillAvailable?.()).toBe(true)
  await batch.send(signal,available,progress)
  expect(first).toHaveBeenCalledTimes(1);expect(second).toHaveBeenCalledTimes(2);expect(batch.confirmedCount()).toBe(2)
  expect(progress).toHaveBeenLastCalledWith(2,2,'Confirmed',false)
 })
 it('only allows stopping before commit and rejects repeated selections',async()=>{
  const a=choice(1),selection={scope:'group' as const,id:'original',initialId:a.messageId,choices:[a]}
  expect(()=>createAttachmentForwardBatch(db,'alice',selection,[a,a],destination)).toThrow(/five available/)
  vi.mocked(createAttachmentForward).mockReturnValue({hasPrepared:()=>false,send:async(_signal,notify)=>{
   expect(batch.canStop()).toBe(true)
   notify?.('Sending…');expect(batch.canStop()).toBe(false)
   throw Error('ambiguous commit')
  }})
  const batch=createAttachmentForwardBatch(db,'alice',selection,[a],destination)
  await expect(batch.send(new AbortController().signal,()=>true,vi.fn())).rejects.toThrow('ambiguous')
  expect(batch.confirmedCount()).toBe(0);expect(batch.canStop()).toBe(false)
 })
})
