import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,expect,it,vi} from 'vitest'
import {useState} from 'react'
import AttachmentQueuePanel from './AttachmentQueuePanel'
import {queueAttachment,sendAttachmentQueue} from '../lib/attachmentQueue'
import {useAttachmentPhotoPreparation} from '../lib/useAttachmentPhotoPreparation'
import {makeSmallerPhoto} from '../lib/photoCompression'
import {audioCompressionMime,optimizeAudioFile} from '../lib/audioCompression'
import {videoCompressionMime,optimizeVideo} from '../lib/videoCompression'
vi.mock('../lib/videoCompression',async original=>({...await original<typeof import('../lib/videoCompression')>(),videoCompressionMime:vi.fn(),optimizeVideo:vi.fn()}))
vi.mock('../lib/audioCompression',async original=>({...await original<typeof import('../lib/audioCompression')>(),audioCompressionMime:vi.fn(),optimizeAudioFile:vi.fn()}))
import type {QueuedAttachment} from '../lib/attachmentQueue'
vi.mock('../lib/photoCompression',async original=>({...await original<typeof import('../lib/photoCompression')>(),makeSmallerPhoto:vi.fn()}))
const original=new File([new Uint8Array(2*1024*1024)],'phone.jpg',{type:'image/jpeg'})
const smaller=new File([new Uint8Array(512*1024)],'phone.jpg',{type:'image/jpeg'})
const document=new File(['abc'],'doc.txt',{type:'text/plain'})
afterEach(()=>{cleanup();vi.clearAllMocks();vi.unstubAllGlobals()})
function Fixture({enabled=true,onSend=()=>undefined,uploaded=false,source=original}:{enabled?:boolean;onSend?:(items:QueuedAttachment[])=>void;uploaded?:boolean;source?:File}){
 const [items,setItems]=useState<QueuedAttachment[]>(()=>[uploaded?{...queueAttachment(smaller),originalFile:original,attachment:{ticketId:'saved',name:'phone.jpg',mime:'image/jpeg',size:smaller.size}}:queueAttachment(source),queueAttachment(document)])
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

const wav=new File([new Uint8Array(384000)],'sample.wav',{type:'audio/wav'})
const encoded=new File([new Uint8Array(24000)],'sample.webm',{type:'audio/webm'})
function AudioFixture({enabled=true,onSend=()=>undefined,source=wav}:{enabled?:boolean;onSend?:(items:QueuedAttachment[])=>void;source?:File}){
 const [items,setItems]=useState([queueAttachment(source)])
 const photo=useAttachmentPhotoPreparation(items,setItems,enabled)
 return <><AttachmentQueuePanel items={items} photo={photo} busy={false} progress={null} stage="" onStop={()=>{}} onRemove={()=>{}}/><button disabled={!!photo.busyId} onClick={()=>{if(!photo.isPreparing())onSend(items)}}>Send audio fixture</button></>
}
it('optimizes WAV only on explicit click, previews the output and restores the untouched original',async()=>{
 vi.stubGlobal('URL',class extends URL {static createObjectURL=vi.fn(()=> 'blob:audio-preview');static revokeObjectURL=vi.fn()})
 vi.mocked(audioCompressionMime).mockReturnValue('audio/webm;codecs=opus')
 vi.mocked(optimizeAudioFile).mockResolvedValueOnce(encoded)
 const send=vi.fn()
 render(<AudioFixture onSend={send}/>)
 expect(optimizeAudioFile).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('button',{name:'Optimize audio'}))
 await screen.findByText(/Optimized audio · originally/)
 expect(await screen.findByLabelText('Preview optimized audio')).toBeInTheDocument()
 fireEvent.click(screen.getByRole('button',{name:'Send audio fixture'}))
 expect(send.mock.calls[0][0][0].file).toBe(encoded)
 fireEvent.click(screen.getByRole('button',{name:'Use original'}))
 expect(screen.queryByLabelText('Preview optimized audio')).not.toBeInTheDocument()
 fireEvent.click(screen.getByRole('button',{name:'Send audio fixture'}))
 expect(send.mock.calls[1][0][0].file).toBe(wav)
})
it('cancels an in-flight audio job and never installs a late result after permission loss',async()=>{
 vi.mocked(audioCompressionMime).mockReturnValue('audio/webm;codecs=opus')
 let complete!:(file:File)=>void
 vi.mocked(optimizeAudioFile).mockImplementationOnce(()=>new Promise(resolve=>{complete=resolve}))
 const {rerender}=render(<AudioFixture/>)
 fireEvent.click(screen.getByRole('button',{name:'Optimize audio'}))
 expect(screen.getByRole('button',{name:'Send audio fixture'})).toBeDisabled()
 fireEvent.click(screen.getByRole('button',{name:'Stop optimization'}))
 rerender(<AudioFixture enabled={false}/>)
 await act(async()=>complete(encoded))
 expect(screen.queryByText(/Optimized audio · originally/)).not.toBeInTheDocument()
 expect(screen.getByText(/Original retained/)).toBeInTheDocument()
})

const videoOriginal=new File([new Uint8Array(2000000)],'clip.mp4',{type:'video/mp4'})
const videoOptimized=new File([new Uint8Array(800000)],'clip.webm',{type:'video/webm'})
function VideoFixture({enabled=true,onSend=()=>undefined}:{enabled?:boolean;onSend?:(items:QueuedAttachment[])=>void}){
 const [items,setItems]=useState([queueAttachment(videoOriginal)])
 const photo=useAttachmentPhotoPreparation(items,setItems,enabled)
 return <><AttachmentQueuePanel items={items} photo={photo} busy={false} progress={null} stage="" onStop={()=>{}} onRemove={()=>{}}/><button disabled={!!photo.busyId} onClick={()=>{if(!photo.isPreparing())onSend(items)}}>Send video fixture</button></>
}
it('optimizes video only on request, previews playable output and restores the original',async()=>{
 vi.stubGlobal('URL',class extends URL {static createObjectURL=vi.fn(()=> 'blob:video-preview');static revokeObjectURL=vi.fn()})
 vi.mocked(videoCompressionMime).mockReturnValue('video/webm;codecs=vp8,opus')
 vi.mocked(optimizeVideo).mockResolvedValueOnce(videoOptimized)
 const send=vi.fn()
 render(<VideoFixture onSend={send}/>)
 expect(optimizeVideo).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('button',{name:'Optimize video'}))
 expect(await screen.findByLabelText('Preview optimized video')).toBeInTheDocument()
 fireEvent.click(screen.getByRole('button',{name:'Send video fixture'}))
 expect(send.mock.calls[0][0][0].file).toBe(videoOptimized)
 fireEvent.click(screen.getByRole('button',{name:'Use original'}))
 expect(screen.queryByLabelText('Preview optimized video')).not.toBeInTheDocument()
 fireEvent.click(screen.getByRole('button',{name:'Send video fixture'}))
 expect(send.mock.calls[1][0][0].file).toBe(videoOriginal)
})
it('cancels a video job and ignores a late result when permission is lost',async()=>{
 vi.mocked(videoCompressionMime).mockReturnValue('video/webm;codecs=vp8,opus')
 let complete!:(file:File)=>void
 vi.mocked(optimizeVideo).mockImplementationOnce(()=>new Promise(resolve=>{complete=resolve}))
 const {rerender}=render(<VideoFixture/>)
 fireEvent.click(screen.getByRole('button',{name:'Optimize video'}))
 expect(screen.getByRole('button',{name:'Send video fixture'})).toBeDisabled()
 fireEvent.click(screen.getByRole('button',{name:'Stop optimization'}))
 rerender(<VideoFixture enabled={false}/>)
 await act(async()=>complete(videoOptimized))
 expect(screen.queryByText(/Optimized video · originally/)).not.toBeInTheDocument()
 expect(screen.getByText(/Original retained/)).toBeInTheDocument()
})

it('shows the original-start deadline only for a retained, not-yet-uploaded large file',()=>{
 vi.stubGlobal('crypto',{subtle:{}})
 const file=new File([new Uint8Array(8*1024*1024)],'large.txt',{type:'text/plain'})
 const selection=queueAttachment(file)
 function LargeFixture({uploaded}:{uploaded:boolean}){
  const [items,setItems]=useState([selection])
  const photo=useAttachmentPhotoPreparation(items,setItems,false)
  return <AttachmentQueuePanel items={uploaded?[{...selection,attachment:{ticketId:'t',name:file.name,mime:file.type,size:file.size}}]:items} photo={photo} busy={false} progress={null} stage="" onStop={()=>{}} onRemove={()=>{}}/>
 }
 const {rerender}=render(<LargeFixture uploaded={false}/>)
 expect(screen.getByText(/14 minutes from the original upload start, not the interruption/)).toBeInTheDocument()
 expect(screen.getByText(/remove and select the file again/)).toBeInTheDocument()
 rerender(<LargeFixture uploaded/>)
 expect(screen.queryByText(/14 minutes from the original upload start/)).not.toBeInTheDocument()
})

it('offers the same private local workflow for an MP3 and keeps original if re-encoding cannot save enough',async()=>{
 const source=new File([new Uint8Array(320000)],'high-bitrate.mp3',{type:'audio/mpeg'})
 vi.mocked(audioCompressionMime).mockReturnValue('audio/webm;codecs=opus')
 vi.mocked(optimizeAudioFile).mockRejectedValueOnce(Error('The smaller audio would not save enough space.'))
 const send=vi.fn()
 render(<AudioFixture source={source} onSend={send}/>)
 expect(screen.getByText(/Local WAV\/MP3 optimization/)).toBeInTheDocument()
 fireEvent.click(screen.getByRole('button',{name:'Optimize audio'}))
 expect(vi.mocked(optimizeAudioFile)).toHaveBeenCalledWith(source,expect.any(AbortSignal),expect.any(Function))
 await screen.findByText(/not save enough space.*Original retained/)
 fireEvent.click(screen.getByRole('button',{name:'Send audio fixture'}))
 expect(send.mock.calls[0][0][0].file).toBe(source)
})

it('automatically prepares a lossless PNG, honestly labels it, and sends the exact prepared bytes only after explicit Send',async()=>{
 const png=new File([new Uint8Array(1024*1024)],'screen.png',{type:'image/png'})
 const packed=new File([new Uint8Array(512*1024)],'screen.png',{type:'image/png'})
 let finish!:(f:File)=>void
 vi.mocked(makeSmallerPhoto).mockImplementationOnce(()=>new Promise(r=>{finish=r}))
 const send=vi.fn()
 render(<Fixture onSend={send} source={png}/>)
 expect(screen.getByRole('button',{name:'Send fixture'})).toBeDisabled()
 await act(async()=>finish(packed))
 expect(await screen.findByText(/Lossless PNG · originally 1.0 MB/)).toBeInTheDocument()
 expect(screen.queryByText(/Optimized JPEG/)).not.toBeInTheDocument()
 expect(makeSmallerPhoto).toHaveBeenCalledWith(png,expect.any(AbortSignal))
 expect(send).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('button',{name:'Send fixture'}))
 expect(send.mock.calls[0][0][0]).toMatchObject({file:packed,originalFile:png,photoPreparationDone:true})
})

it('offers only an explicit matching same-tab recovery, with no automatic ticket reuse',async()=>{
 const {rememberTabUploadResume,resumeContextKey}=await import('../lib/tabUploadResume')
 const {RESUME_PART}=await import('../lib/resumableAttachment')
 const c={uid:'alice',scope:'notes' as const,targetUid:'alice',conversationId:''}
 const big=new File([new Uint8Array(RESUME_PART+1)],'large.txt',{type:'text/plain'})
 expect(rememberTabUploadResume(c,{attachment:{ticketId:'old-ticket',name:big.name,mime:big.type,size:big.size},sha256:'a'.repeat(64),at:Date.now(),context:resumeContextKey(c)})).toBe(true)
 function RecoveryFixture(){
  const [items,setItems]=useState([queueAttachment(big),queueAttachment(big),queueAttachment(document)])
  const photo=useAttachmentPhotoPreparation(items,setItems,true)
  return <><AttachmentQueuePanel items={items} photo={photo} busy={false} progress={null} stage="" onStop={()=>{}} onRemove={entry=>setItems(old=>old.filter(i=>i.id!==entry.id))} resumeContext={c} onResumeChoice={(entry,ticket)=>setItems(old=>old.map(i=>({...i,resumeTicket:i.id===entry.id?ticket:undefined})))}/><output>{JSON.stringify(items.map(i=>i.resumeTicket??null))}</output></>
 }
 render(<RecoveryFixture/>)
 const toggle=screen.getByRole('checkbox',{name:'Recover previous upload (same file)'})
 expect(toggle).not.toBeChecked();expect(screen.getByText('[null,null,null]')).toBeInTheDocument()
 fireEvent.click(toggle);expect(toggle).toBeChecked();expect(screen.getByText('["old-ticket",null,null]')).toBeInTheDocument()
 fireEvent.click(toggle);expect(toggle).not.toBeChecked();expect(screen.getByText('[null,null,null]')).toBeInTheDocument()
 sessionStorage.clear()
})
