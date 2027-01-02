import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runTransaction,getDocFromServer,onSnapshot } from 'firebase/firestore'
import { uploadPrivateAttachment } from '../lib/attachments'
import SavedMessagesScreen from './SavedMessagesScreen'
import {prepareMediaArchive} from '../lib/mediaArchiveExport'
import {prepareSavedTextArchive} from '../lib/savedTextArchive'
import {downloadEncryptedChatArchive} from '../lib/chatArchive'
vi.mock('../lib/savedTextArchive',()=>({prepareSavedTextArchive:vi.fn()}))
vi.mock('../lib/chatArchive',async actual=>({...await actual<typeof import('../lib/chatArchive')>(),archiveCryptoAvailable:()=>true,downloadEncryptedChatArchive:vi.fn()}))
vi.mock('../lib/mediaArchiveExport',async actual=>({...await actual<typeof import('../lib/mediaArchiveExport')>(),prepareMediaArchive:vi.fn()}))
const {records,writes}=vi.hoisted(()=>({records:new Map<string,Record<string,unknown>>(),writes:vi.fn()}))
vi.mock('../lib/firebase',()=>({firestoreDb:{}}))
vi.mock('firebase/firestore',()=>({
 collection:vi.fn((...parts:unknown[])=>({parts})),doc:vi.fn((...parts:unknown[])=>({parts,id:'abcdefghijklmnopqrst'})),
 onSnapshot:vi.fn((_ref:unknown,_options:unknown,next:(snapshot:unknown)=>void)=>{next({docs:[],metadata:{fromCache:false,hasPendingWrites:false}});return vi.fn()}),
 orderBy:vi.fn(),query:vi.fn(),getDocFromServer:vi.fn(async(ref:{parts:unknown[]})=>{const id=String(ref.parts.at(-1));return {exists:()=>records.has(id),data:()=>{const r=records.get(id);return r?{...r,createdAt:12345}:undefined},metadata:{fromCache:false,hasPendingWrites:false}}}),deleteDoc:vi.fn(async()=>undefined),
 serverTimestamp:vi.fn(()=> 'SERVER_TIMESTAMP'),
 runTransaction:vi.fn()
}))
vi.mock('../lib/attachments',()=>({
 ATTACHMENT_LIMIT:10485760,ATTACHMENT_EXTENSIONS:['txt','jpg'],supportedAttachmentName:(name:string)=>/\.(txt|jpg)$/i.test(name),uploadPrivateAttachment:vi.fn(),
 fetchPrivateAttachment:vi.fn(),deletePrivateNoteAttachment:vi.fn(),fileSizeLabel:(size:number)=>size+' B'
}))
const metadata=(name:string,id:string)=>({ticketId:id,name,mime:'text/plain',size:4})
const makeFile=(name:string)=>new File(['test'],name,{type:'text/plain'})
const transaction=async(_db:unknown,fn:(tx:unknown)=>Promise<void>)=>{
 return fn({
  get:async(ref:{parts:unknown[]})=>({exists:()=>records.has(String(ref.parts.at(-1))),data:()=>records.get(String(ref.parts.at(-1)))}),
  set:(ref:{parts:unknown[]},data:Record<string,unknown>)=>{writes(ref,data);records.set(String(ref.parts.at(-1)),data)}
 })
}
function show(){return render(<SavedMessagesScreen uid="tester" onClose={vi.fn()}/>)}
function select(files:File[]){fireEvent.change(screen.getByLabelText('Choose saved attachment'),{target:{files}})}
function save(){fireEvent.click(screen.getByRole('button',{name:'Save message'}))}
describe('Saved messages',()=>{
 beforeEach(()=>{
  records.clear();sessionStorage.clear();vi.clearAllMocks()
  vi.mocked(onSnapshot).mockImplementation(((_ref:unknown,_options:unknown,next:(snapshot:unknown)=>void)=>{next({docs:[],metadata:{fromCache:false,hasPendingWrites:false}});return vi.fn()}) as never)
  vi.mocked(runTransaction).mockReset().mockImplementation(transaction as never)
  vi.mocked(uploadPrivateAttachment).mockReset().mockResolvedValue(metadata('test.txt','test-file'))
 })
 afterEach(()=>{cleanup();vi.useRealTimers()})
 it('honors Back already consumed by a nested viewer and closes only on an unhandled Back',()=>{
   const close=vi.fn();render(<SavedMessagesScreen uid="tester" onClose={close}/>)
   const handled=new Event('chater:android-back',{cancelable:true});handled.preventDefault()
   fireEvent(window,handled);expect(close).not.toHaveBeenCalled()
   const back=new Event('chater:android-back',{cancelable:true})
   fireEvent(window,back);expect(back.defaultPrevented).toBe(true);expect(close).toHaveBeenCalledOnce()
 })
 it('saves a private text note for the signed-in account',async()=>{
   show();fireEvent.change(screen.getByLabelText('Saved message'),{target:{value:'Private reminder'}})
   save()
   await waitFor(()=>expect(writes).toHaveBeenCalledWith(expect.objectContaining({parts:expect.arrayContaining(['tester','notes','abcdefghijklmnopqrst'])}),{text:'Private reminder',createdAt:'SERVER_TIMESTAMP'}))
 })
 it('restores only this account’s unsent note and never writes on remount',()=>{
   const first=show();fireEvent.change(screen.getByLabelText('Saved message'),{target:{value:'  draft\nwith lines  '}});first.unmount()
   const other=render(<SavedMessagesScreen uid="other" onClose={vi.fn()}/>);expect(screen.getByLabelText('Saved message')).toHaveValue('');other.unmount()
   show();expect(screen.getByLabelText('Saved message')).toHaveValue('  draft\nwith lines  ')
   expect(writes).not.toHaveBeenCalled();expect(getDocFromServer).not.toHaveBeenCalled()
 })
 it('retains an edited attachment caption across closing and requires deliberate reselect or text conversion',async()=>{
   const first=show();fireEvent.change(screen.getByLabelText('Saved message'),{target:{value:'Before file'}})
   select([makeFile('test.txt')]);fireEvent.change(screen.getByLabelText('Saved message'),{target:{value:'Edited caption'}});first.unmount()
   const second=show();expect(screen.getByLabelText('Saved message')).toHaveValue('Edited caption')
   expect(screen.getByRole('button',{name:'Save message'})).toBeDisabled()
   expect(screen.getByText('Unsent attachment caption')).toBeInTheDocument()
   expect(uploadPrivateAttachment).not.toHaveBeenCalled();expect(writes).not.toHaveBeenCalled()
   select([makeFile('test.txt')]);expect(screen.getByRole('button',{name:'Save message'})).toBeEnabled()
   second.unmount();show();expect(screen.getByText('Unsent attachment caption')).toBeInTheDocument()
   fireEvent.click(screen.getByRole('button',{name:'Keep as text note'}))
   expect(writes).not.toHaveBeenCalled();expect(screen.getByRole('button',{name:'Save message'})).toBeEnabled()
   save();await waitFor(()=>expect(writes).toHaveBeenCalledWith(expect.anything(),{text:'Edited caption',createdAt:'SERVER_TIMESTAMP'}))
   expect(uploadPrivateAttachment).not.toHaveBeenCalled()
 })
 it('keeps just the caption when closing during the upload before a transaction',async()=>{
   let rejectUpload:(error:Error)=>void=()=>{}
   vi.mocked(uploadPrivateAttachment).mockImplementationOnce(()=>new Promise((_resolve,reject)=>{rejectUpload=reject}))
   const first=show();select([makeFile('test.txt')]);fireEvent.change(screen.getByLabelText('Saved message'),{target:{value:'Uploading caption'}});save()
   await waitFor(()=>expect(uploadPrivateAttachment).toHaveBeenCalledOnce())
   first.unmount();rejectUpload(Error('Connection interrupted'))
   show();expect(screen.getByText('Unsent attachment caption')).toBeInTheDocument()
   expect(screen.getByLabelText('Saved message')).toHaveValue('Uploading caption');expect(screen.getByRole('button',{name:'Save message'})).toBeDisabled()
   expect(writes).not.toHaveBeenCalled()
 })
 it('does not commit an uploaded note if the pending journal cannot replace its caption draft',async()=>{
   show();select([makeFile('test.txt')]);fireEvent.change(screen.getByLabelText('Saved message'),{target:{value:'Keep until journaled'}})
   const original=Storage.prototype.setItem
   const spy=vi.spyOn(Storage.prototype,'setItem').mockImplementation(function(this:Storage,key:string,value:string){
    if(key.includes('saved-note-recovery')&&value.includes('"kind":"pending"'))throw Error('Storage full')
    return original.call(this,key,value)
   })
   try{
    save();await screen.findByText(/Could not retain the file recovery record/)
    expect(writes).not.toHaveBeenCalled();expect(uploadPrivateAttachment).toHaveBeenCalledOnce()
   }finally{spy.mockRestore()}
   save();await waitFor(()=>expect(writes).toHaveBeenCalledTimes(1));expect(uploadPrivateAttachment).toHaveBeenCalledOnce()
   expect(records.get('test-file')?.text).toBe('Keep until journaled')
 })
 it('rechecks an interrupted text save after reopening without writing a duplicate',async()=>{
   vi.mocked(runTransaction).mockImplementationOnce((async(db:unknown,fn:(tx:unknown)=>Promise<void>)=>{await transaction(db,fn);throw Error('Lost confirmation')}) as never)
   const first=show();fireEvent.change(screen.getByLabelText('Saved message'),{target:{value:'My note'}});save()
   await screen.findByText('Check an interrupted save');first.unmount()
   show();expect(screen.getByLabelText('Saved message')).toHaveValue('My note');expect(screen.getByRole('button',{name:'Save message'})).toBeDisabled()
   expect(getDocFromServer).not.toHaveBeenCalled()
   fireEvent.click(screen.getByRole('button',{name:'Check saved note'}))
   await screen.findByText('This saved note is confirmed. Nothing was sent again.')
   expect(writes).toHaveBeenCalledTimes(1);expect(getDocFromServer).toHaveBeenCalledTimes(1);expect(screen.getByLabelText('Saved message')).toHaveValue('')
 })
 it('does not recreate an absent interrupted note and only restores text by explicit choice',async()=>{
   vi.mocked(runTransaction).mockRejectedValueOnce(Error('Offline'))
   const first=show();fireEvent.change(screen.getByLabelText('Saved message'),{target:{value:'Uncertain note'}});save()
   await screen.findByText('Check an interrupted save');first.unmount()
   show();fireEvent.click(screen.getByRole('button',{name:'Check saved note'}))
   await screen.findByText(/No matching saved note exists/)
   expect(writes).not.toHaveBeenCalled()
   fireEvent.click(screen.getByRole('button',{name:'Restore text as draft'}))
   expect(screen.getByLabelText('Saved message')).toHaveValue('Uncertain note');expect(writes).not.toHaveBeenCalled()
 })
 it('checks a committed uploaded file after reopening without having to reupload or resend',async()=>{
   vi.mocked(runTransaction).mockImplementationOnce((async(db:unknown,fn:(tx:unknown)=>Promise<void>)=>{await transaction(db,fn);throw Error('Lost confirmation')}) as never)
   const first=show();select([makeFile('test.txt')]);fireEvent.change(screen.getByLabelText('Saved message'),{target:{value:'Caption'}});save()
   await screen.findByText('Lost confirmation');first.unmount()
   show();expect(screen.getByText('test.txt')).toBeInTheDocument();expect(screen.getByLabelText('Saved message')).toHaveValue('Caption')
   fireEvent.click(screen.getByRole('button',{name:'Check saved note'}))
   await screen.findByText('This saved note is confirmed. Nothing was sent again.')
   expect(uploadPrivateAttachment).toHaveBeenCalledTimes(1);expect(writes).toHaveBeenCalledTimes(1)
 })
 it('does not recreate a previously committed file removed before retry',async()=>{
   vi.mocked(runTransaction).mockImplementationOnce((async(db:unknown,fn:(tx:unknown)=>Promise<void>)=>{await transaction(db,fn);throw Error('Lost confirmation')}) as never)
   show();select([makeFile('test.txt')]);save()
   await screen.findByText('Lost confirmation');records.delete('test-file')
   save();await screen.findByText(/The original saved file was not found/)
   expect(writes).toHaveBeenCalledTimes(1);expect(uploadPrivateAttachment).toHaveBeenCalledTimes(1);expect(records.size).toBe(0)
 })
 it('uploads a selected file only after explicit Save and commits the exact owner and ticket',async()=>{
   show();const file=makeFile('test.txt')
   expect(screen.getByLabelText('Choose saved attachment')).toHaveAttribute('multiple')
   select([file])
   expect(screen.getByText('test.txt')).toBeInTheDocument()
   expect(uploadPrivateAttachment).not.toHaveBeenCalled()
   save()
   await waitFor(()=>expect(uploadPrivateAttachment).toHaveBeenCalledWith(file,'tester','notes','tester','',expect.anything(),expect.anything(),{remember:true,resumeTicket:undefined}))
   await waitFor(()=>expect(writes).toHaveBeenCalledWith(expect.objectContaining({parts:expect.arrayContaining(['users','tester','notes','test-file'])}),expect.objectContaining({attachment:metadata('test.txt','test-file')})))
 })
 it('serializes up to five files, paces uploads, and does not resend confirmed files or caption on retry',async()=>{
   const a=makeFile('a.txt'),b=makeFile('b.txt'),c=makeFile('c.txt')
   show();select([a,b]);select([c])
   expect(screen.getByText('3 files selected')).toBeInTheDocument()
   expect(screen.getByText(/12 B total/)).toBeInTheDocument()
   fireEvent.change(screen.getByLabelText('Saved message'),{target:{value:'Only first'}})
   const times:number[]=[]
   vi.mocked(uploadPrivateAttachment).mockReset().mockImplementation(async file=>{
    times.push(performance.now())
    if(times.length===2)throw Error('Synthetic upload failure')
    return metadata(file.name,file.name[0])
   })
   save()
   await screen.findByText(/1 file saved. Synthetic upload failure/,{},{timeout:8000})
   expect(screen.getByText('2 files selected')).toBeInTheDocument()
   expect(screen.getByLabelText('Saved message')).toHaveValue('')
   expect(records.get('a')?.text).toBe('Only first')
   save()
   await waitFor(()=>expect(screen.queryByRole('region',{name:'Selected attachments'})).not.toBeInTheDocument(),{timeout:12000})
   expect([...records.keys()]).toEqual(['a','b','c'])
   expect(records.get('b')?.text).toBe('')
   expect(records.get('c')?.text).toBe('')
   expect(vi.mocked(uploadPrivateAttachment).mock.calls.map(([file])=>file.name)).toEqual(['a.txt','b.txt','b.txt','c.txt'])
   expect(times.slice(1).every((time,i)=>time-times[i]>=3200)).toBe(true)
 },20000)
 it('reuses an uploaded ticket after ambiguous confirmation and makes no duplicate immutable write',async()=>{
   vi.mocked(runTransaction).mockImplementationOnce((async(db:unknown,fn:(tx:unknown)=>Promise<void>)=>{
    await transaction(db,fn);throw new Error('Lost confirmation')
   }) as never)
   show();select([makeFile('test.txt')])
   fireEvent.change(screen.getByLabelText('Saved message'),{target:{value:'Keep caption'}})
   save()
   await screen.findByText('Lost confirmation')
   expect(screen.getByText('Uploaded · retry saving')).toBeInTheDocument()
   expect(screen.getByLabelText('Saved message')).toBeDisabled()
   expect(screen.getByLabelText('Saved message')).toHaveValue('Keep caption')
   save()
   await waitFor(()=>expect(screen.queryByRole('region',{name:'Selected attachments'})).not.toBeInTheDocument())
   expect(uploadPrivateAttachment).toHaveBeenCalledTimes(1)
   expect(writes).toHaveBeenCalledTimes(1)
   expect(records.get('test-file')?.text).toBe('Keep caption')
 })
 it('rejects mismatched existing attachment metadata without overwriting or uploading again on retry',async()=>{
   records.set('test-file',{text:'Existing note',attachment:{...metadata('other.txt','test-file'),size:7}})
   show();select([makeFile('test.txt')]);save()
   await screen.findByText('The existing saved file could not be verified.')
   expect(screen.getByText('Uploaded · retry saving')).toBeInTheDocument()
   save()
   await waitFor(()=>expect(getDocFromServer).toHaveBeenCalledTimes(1))
   expect(uploadPrivateAttachment).toHaveBeenCalledTimes(1)
   expect(writes).not.toHaveBeenCalled()
   expect(records.get('test-file')?.text).toBe('Existing note')
 })
 it('stops a pending upload and keeps the unsaved queue for explicit retry, showing actual progress',async()=>{
   let signal:AbortSignal|undefined
   vi.mocked(uploadPrivateAttachment).mockImplementationOnce(async(_file,_uid,_scope,_target,_id,s,onProgress)=>{
    signal=s;onProgress?.(41)
    return new Promise((_resolve,reject)=>s?.addEventListener('abort',()=>reject(new DOMException('Cancelled','AbortError')),{once:true}))
   })
   show();select([makeFile('test.txt'),makeFile('b.txt')]);save()
   await screen.findByText('Uploading 41%')
   fireEvent.click(screen.getByRole('button',{name:'Stop saving'}))
   await screen.findByText(/Stopped saving/)
   expect(signal?.aborted).toBe(true)
   expect(screen.getByText('2 files selected')).toBeInTheDocument()
   expect(writes).not.toHaveBeenCalled()
   expect(uploadPrivateAttachment).toHaveBeenCalledTimes(1)
 })
 it('cancels on unmount, refuses invalid batches and never starts uploads while picking',async()=>{
   let signal:AbortSignal|undefined
   vi.mocked(uploadPrivateAttachment).mockImplementationOnce(async(_file,_uid,_scope,_target,_id,s)=>{signal=s;return new Promise((_resolve,reject)=>s?.addEventListener('abort',()=>reject(new DOMException('Cancelled','AbortError')),{once:true}))})
   const view=show()
   select(Array.from({length:6},(_,i)=>makeFile(i+'.txt')))
   expect(screen.getByText(/Choose up to 5 files/)).toBeInTheDocument()
   select([makeFile('bad.exe')]);expect(screen.getByText(/Choose supported/)).toBeInTheDocument()
   select([new File([],'empty.txt')]);expect(screen.getByText(/between 1 byte/)).toBeInTheDocument()
   select([makeFile('test.txt')]);expect(uploadPrivateAttachment).not.toHaveBeenCalled()
   save();await waitFor(()=>expect(uploadPrivateAttachment).toHaveBeenCalledTimes(1))
   await act(async()=>view.unmount())
   expect(signal?.aborted).toBe(true)
   expect(writes).not.toHaveBeenCalled()
 })
})

it('only offers confirmed saved attachments for explicit backup and cancels on stale snapshot',async()=>{
 vi.clearAllMocks();sessionStorage.clear()
 const meta={fromCache:false,hasPendingWrites:false}
 let emit!:(snapshot:unknown)=>void
 vi.mocked(onSnapshot).mockImplementationOnce(((_ref:unknown,_options:unknown,next:(snapshot:unknown)=>void)=>{emit=next;return vi.fn()}) as never)
 const row=(id:string,attachment:unknown,metadata=meta)=>({id,metadata,data:()=>({text:'caption',createdAt:12345,...(attachment?{attachment}:{})})})
 const confirmed=row('saved',metadata('backup.txt','saved')),pending=row('pending',metadata('pending.txt','pending'),{...meta,hasPendingWrites:true}),mismatch=row('wrong',metadata('wrong.txt','different'))
 const view=show()
 expect(screen.getByRole('button',{name:'Back up saved files'})).toBeDisabled()
 act(()=>emit({metadata:{...meta,fromCache:true},docs:[confirmed]}))
 expect(screen.getByRole('button',{name:'Back up saved files'})).toBeDisabled()
 act(()=>emit({metadata:meta,docs:[confirmed,pending,mismatch,row('text',null)]}))
 fireEvent.click(screen.getByRole('button',{name:'Back up saved files'}))
 expect(screen.getByRole('checkbox',{name:/backup.txt/})).toBeInTheDocument()
 expect(screen.queryByRole('checkbox',{name:/pending.txt|wrong.txt/})).not.toBeInTheDocument()
 expect(prepareMediaArchive).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('checkbox',{name:/backup.txt/}))
 act(()=>emit({metadata:{...meta,hasPendingWrites:true},docs:[confirmed]}))
 expect(screen.queryByRole('button',{name:'Encrypt selected files'})).not.toBeInTheDocument()
 expect(screen.getByRole('button',{name:'Back up saved files'})).toBeDisabled()
 view.unmount()
})

it('opens a saved-text backup only for confirmed notes, downloads explicitly, and cancels on Back or stale state',async()=>{
 vi.clearAllMocks()
 const meta={fromCache:false,hasPendingWrites:false}
 let emit!:(snapshot:unknown)=>void
 vi.mocked(onSnapshot).mockImplementationOnce(((_ref:unknown,_options:unknown,next:(snapshot:unknown)=>void)=>{emit=next;return vi.fn()}) as never)
 const close=vi.fn(),view=render(<SavedMessagesScreen uid="tester" onClose={close}/>)
 const button=screen.getByRole('button',{name:'Back up saved text'})
 expect(button).toBeDisabled()
 const row={id:'text',metadata:meta,data:()=>({text:'Saved note',createdAt:12345})}
 act(()=>emit({metadata:meta,docs:[row]}))
 fireEvent.click(button)
 expect(screen.getByRole('dialog',{name:'Encrypted saved text archive'})).toBeInTheDocument()
 expect(prepareSavedTextArchive).not.toHaveBeenCalled()
 const back=new Event('chater:android-back',{cancelable:true});fireEvent(window,back)
 expect(close).not.toHaveBeenCalled()
 expect(screen.queryByRole('dialog',{name:'Encrypted saved text archive'})).not.toBeInTheDocument()
 const submit=()=>{
  fireEvent.click(button)
  fireEvent.change(screen.getByLabelText('Archive passphrase',{exact:true}),{target:{value:'a distinct secure archive password'}})
  fireEvent.change(screen.getByLabelText('Confirm archive passphrase'),{target:{value:'a distinct secure archive password'}})
  fireEvent.click(screen.getByRole('button',{name:'Encrypt and download'}))
 }
 vi.mocked(prepareSavedTextArchive).mockResolvedValueOnce(new Uint8Array([1,2,3]))
 submit()
 await waitFor(()=>expect(downloadEncryptedChatArchive).toHaveBeenCalledWith(new Uint8Array([1,2,3]),'chater-saved-text.chaterbackup'))
 let finish!:(bytes:Uint8Array)=>void
 vi.mocked(prepareSavedTextArchive).mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve}))
 submit()
 const signal=vi.mocked(prepareSavedTextArchive).mock.calls.at(-1)![3]
 act(()=>emit({metadata:{...meta,fromCache:true},docs:[row]}))
 expect(signal.aborted).toBe(true)
 await act(async()=>finish(new Uint8Array([4])))
 expect(downloadEncryptedChatArchive).toHaveBeenCalledTimes(1)
 view.unmount()
})
