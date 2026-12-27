import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,expect,it,vi} from 'vitest'
import {useState} from 'react'
import AttachmentQueuePanel from './AttachmentQueuePanel'
import {queueAttachment,sendAttachmentQueue} from '../lib/attachmentQueue'
import {useAttachmentPhotoPreparation} from '../lib/useAttachmentPhotoPreparation'
import {makeSmallerPhoto} from '../lib/photoCompression'
import type {QueuedAttachment} from '../lib/attachmentQueue'
vi.mock('../lib/photoCompression',async original=>({...await original<typeof import('../lib/photoCompression')>(),makeSmallerPhoto:vi.fn()}))
const original=new File([new Uint8Array(2*1024*1024)],'phone.jpg',{type:'image/jpeg'})
const smaller=new File([new Uint8Array(512*1024)],'phone.jpg',{type:'image/jpeg'})
const document=new File(['abc'],'doc.txt',{type:'text/plain'})
afterEach(()=>{cleanup();vi.clearAllMocks()})
function Fixture({enabled=true,onSend=()=>undefined,uploaded=false}:{enabled?:boolean;onSend?:(items:QueuedAttachment[])=>void;uploaded?:boolean}){
 const [items,setItems]=useState<QueuedAttachment[]>(()=>[uploaded?{...queueAttachment(smaller),originalFile:original,attachment:{ticketId:'saved',name:'phone.jpg',mime:'image/jpeg',size:smaller.size}}:queueAttachment(original),queueAttachment(document)])
 const photo=useAttachmentPhotoPreparation(items,setItems,enabled)
 return <><AttachmentQueuePanel items={items} photo={photo} busy={false} progress={null} stage="" onStop={()=>{}} onRemove={entry=>setItems(old=>old.filter(i=>i.id!==entry.id))}/><button type="button" disabled={!!photo.busyId} onClick={()=>{if(!photo.isPreparing())onSend(items)}}>Send fixture</button></>
}
it('automatically converts one JPEG, shows actual size, never prompts, and retries the same optimized file',async()=>{
 const sent=vi.fn()
 vi.mocked(makeSmallerPhoto).mockResolvedValueOnce(smaller)
 render(<Fixture onSend={sent}/>)
 expect(await screen.findByText(/Optimized JPEG · originally 2.0 MB/)).toBeInTheDocument()
 expect(screen.getByText(/512.0 KB total/)).toBeInTheDocument()
 expect(screen.queryByRole('button',{name:/Smaller photo|Use original/})).not.toBeInTheDocument()
 expect(sent).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('button',{name:'Send fixture'}))
 const queued=sent.mock.calls[0][0] as QueuedAttachment[]
 expect(queued[0].file).toBe(smaller)
 expect(queued[1].file).toBe(document)
 const transfer=vi.fn().mockRejectedValueOnce(Error('offline')).mockResolvedValueOnce({ticketId:'small',name:'phone.jpg',mime:'image/jpeg',size:smaller.size})
 const ops={upload:transfer,ready:vi.fn(),commit:vi.fn(async()=>undefined),sent:vi.fn()}
 await expect(sendAttachmentQueue(queued.slice(0,1),new AbortController().signal,ops)).rejects.toThrow('offline')
 await sendAttachmentQueue(queued.slice(0,1),new AbortController().signal,ops)
 expect(transfer.mock.calls).toEqual([[smaller],[smaller]])
 expect(makeSmallerPhoto).toHaveBeenCalledTimes(1)
})
it('locks send during conversion, cancels and ignores late result after permission loss',async()=>{
 let complete!:(file:File)=>void
 vi.mocked(makeSmallerPhoto).mockImplementationOnce(()=>new Promise(r=>{complete=r}))
 const send=vi.fn()
 const {rerender}=render(<Fixture onSend={send}/>)
 expect(screen.getByRole('button',{name:'Send fixture'})).toBeDisabled()
 fireEvent.click(screen.getByRole('button',{name:'Stop optimization'}))
 rerender(<Fixture onSend={send} enabled={false}/>)
 await act(async()=>complete(smaller))
 expect(await screen.findByText(/2.0 MB total/)).toBeInTheDocument()
 expect(screen.queryByText(/Optimized JPEG · originally/)).not.toBeInTheDocument()
 expect(send).not.toHaveBeenCalled()
})
it('does not offer a quality change for an uploaded retained ticket; retry uses existing ticket',async()=>{
 const send=vi.fn()
 render(<Fixture uploaded onSend={send}/>)
 expect(screen.queryByRole('button',{name:'Use original phone.jpg'})).not.toBeInTheDocument()
 expect(screen.queryByRole('button',{name:'Smaller photo phone.jpg'})).not.toBeInTheDocument()
 expect(screen.getByText(/still to upload/)).toBeInTheDocument()
 fireEvent.click(screen.getByRole('button',{name:'Send fixture'}))
 const items=send.mock.calls[0][0] as QueuedAttachment[]
 const upload=vi.fn(async()=>({ticketId:'doc',name:'doc.txt',mime:'text/plain',size:3})),commit=vi.fn(async()=>undefined)
 await sendAttachmentQueue(items,new AbortController().signal,{upload,commit,ready:vi.fn(),sent:vi.fn()})
 expect(upload).toHaveBeenCalledTimes(1);expect(upload).toHaveBeenCalledWith(document)
 expect(commit).toHaveBeenCalledWith(expect.objectContaining({ticketId:'saved'}),true)
})
it('keeps the original after local conversion failure',async()=>{
 vi.mocked(makeSmallerPhoto).mockRejectedValueOnce(Error('Cannot decode photo. Original retained.'))
 render(<Fixture/>)
 await screen.findByText('Kept original quality where safe compression was not possible.')
 expect(screen.getByText(/2.0 MB total/)).toBeInTheDocument()
 await waitFor(()=>expect(screen.getByRole('button',{name:'Send fixture'})).toBeEnabled())
})
