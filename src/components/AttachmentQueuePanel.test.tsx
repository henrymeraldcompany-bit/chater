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
it('keeps Original by default, converts only by explicit action, shows actual size, and restores exact File',async()=>{
 const sent=vi.fn()
 vi.mocked(makeSmallerPhoto).mockResolvedValueOnce(smaller)
 render(<Fixture onSend={sent}/>)
 expect(screen.getByText('Original JPEG')).toBeInTheDocument()
 expect(screen.getByText(/2.0 MB total/)).toBeInTheDocument()
 expect(makeSmallerPhoto).not.toHaveBeenCalled()
 expect(screen.queryByRole('button',{name:'Smaller photo doc.txt'})).not.toBeInTheDocument()
 fireEvent.click(screen.getByRole('button',{name:'Smaller photo phone.jpg'}))
 expect(await screen.findByText(/Smaller JPEG · originally 2.0 MB/)).toBeInTheDocument()
 expect(screen.getByText(/512.0 KB total/)).toBeInTheDocument()
 expect(sent).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('button',{name:'Send fixture'}))
 expect(sent.mock.calls[0][0][0].file).toBe(smaller)
 const queued=sent.mock.calls[0][0] as QueuedAttachment[]
 const transfer=vi.fn().mockRejectedValueOnce(Error('offline')).mockResolvedValueOnce({ticketId:'small',name:'phone.jpg',mime:'image/jpeg',size:smaller.size})
 const ops={upload:transfer,ready:vi.fn(),commit:vi.fn(async()=>undefined),sent:vi.fn()}
 await expect(sendAttachmentQueue(queued.slice(0,1),new AbortController().signal,ops)).rejects.toThrow('offline')
 await sendAttachmentQueue(queued.slice(0,1),new AbortController().signal,ops)
 expect(transfer.mock.calls).toEqual([[smaller],[smaller]])
 expect(makeSmallerPhoto).toHaveBeenCalledTimes(1)
 fireEvent.click(screen.getByRole('button',{name:'Use original phone.jpg'}))
 expect(screen.getByText(/2.0 MB total/)).toBeInTheDocument()
 fireEvent.click(screen.getByRole('button',{name:'Send fixture'}))
 expect(sent.mock.calls[1][0][0].file).toBe(original)
})
it('locks send during conversion, cancels and ignores late result after permission loss',async()=>{
 let complete!:(file:File)=>void
 vi.mocked(makeSmallerPhoto).mockImplementationOnce(()=>new Promise(r=>{complete=r}))
 const send=vi.fn()
 const {rerender}=render(<Fixture onSend={send}/>)
 fireEvent.click(screen.getByRole('button',{name:'Smaller photo phone.jpg'}))
 expect(screen.getByRole('button',{name:'Send fixture'})).toBeDisabled()
 fireEvent.click(screen.getByRole('button',{name:'Cancel resizing'}))
 rerender(<Fixture onSend={send} enabled={false}/>)
 await act(async()=>complete(smaller))
 expect(await screen.findByText(/2.0 MB total/)).toBeInTheDocument()
 expect(screen.queryByText(/Smaller JPEG · originally/)).not.toBeInTheDocument()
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
 fireEvent.click(screen.getByRole('button',{name:'Smaller photo phone.jpg'}))
 await screen.findByText('Cannot decode photo. Original retained.')
 expect(screen.getByText(/2.0 MB total/)).toBeInTheDocument()
 await waitFor(()=>expect(screen.getByRole('button',{name:'Send fixture'})).toBeEnabled())
})
