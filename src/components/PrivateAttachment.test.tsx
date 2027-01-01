import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { fetchPrivateAttachment } from '../lib/attachments'
import PrivateAttachment from './PrivateAttachment'
import {MediaDataSaverContext,readDataSaver,writeDataSaver,shouldAutoloadMedia} from '../lib/mediaDataPreference'
import { attachmentMediaMime, formatMediaTime, voiceDuration, waveformPeaks } from '../lib/mediaPresentation'
vi.mock('../lib/attachments',()=>({fetchPrivateAttachment:vi.fn(async()=>new Blob(['fixture data'])),fileSizeLabel:()=> '2 KB'}))
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.clearAllMocks()})
describe('Chater media presentation',()=>{
 it('keeps accurate captured voice duration and measures actual waveform samples',()=>{
  expect(voiceDuration('Voice message 123-4321ms.webm')).toBeCloseTo(4.321)
  expect(voiceDuration('Voice message 123.webm')).toBe(0)
  expect(voiceDuration('Voice message 123-9999999ms.webm')).toBe(0)
  expect(formatMediaTime(4.321)).toBe('0:04')
  expect(waveformPeaks(new Float32Array([0,.5,0,1]),2)).toEqual([.5,1])
  expect(attachmentMediaMime({name:'x.html',mime:'text/html'})).toBe('')
  expect(attachmentMediaMime({name:'x.jpg',mime:'application/octet-stream'})).toBe('image/jpeg')
 })
 it('opens an authenticated image viewer using the actual attachment blob',async()=>{
  vi.stubGlobal('URL',{createObjectURL:vi.fn(()=> 'blob:private-photo'),revokeObjectURL:vi.fn()})
  render(<PrivateAttachment attachment={{ticketId:'ticket',name:'photo.jpg',mime:'image/jpeg',size:2000}} scope="direct" id="conversation" message="message"/>)
  const opener=screen.getByRole('button',{name:'Open photo'})
  opener.focus();fireEvent.click(opener)
  await waitFor(()=>expect(fetchPrivateAttachment).toHaveBeenCalledWith('direct','conversation','message',expect.any(AbortSignal)))
  const viewer=screen.getByRole('dialog',{name:'Photo viewer'})
  await waitFor(()=>expect(viewer.querySelector('img')).toHaveAttribute('src','blob:private-photo'))
  const close=screen.getByRole('button',{name:'Close media'})
  expect(close).toHaveFocus()
  fireEvent.keyDown(close,{key:'Tab',shiftKey:true})
  expect(screen.getByRole('button',{name:'Download media'})).toHaveFocus()
  fireEvent.keyDown(document.activeElement!,{key:'Escape'})
  expect(screen.queryByRole('dialog',{name:'Photo viewer'})).not.toBeInTheDocument()
  await waitFor(()=>expect(opener).toHaveFocus())
 })
 it('does not request any data-saver media until exactly one attachment is opened',async()=>{
  const observe=vi.fn()
  vi.stubGlobal('IntersectionObserver',class {observe=observe;disconnect=vi.fn()})
  vi.stubGlobal('URL',{createObjectURL:vi.fn(()=> 'blob:qa'),revokeObjectURL:vi.fn()})
  render(<MediaDataSaverContext.Provider value={true}>{['one','two','three'].map(id=><PrivateAttachment key={id} attachment={{ticketId:id,name:id+'.mp4',mime:'video/mp4',size:8*1024*1024}} scope="group" id="qa-group" message={id}/>)}</MediaDataSaverContext.Provider>)
  expect(observe).not.toHaveBeenCalled()
  expect(fetchPrivateAttachment).not.toHaveBeenCalled()
  expect(screen.getAllByText(/Tap to load/)).toHaveLength(3)
  fireEvent.click(screen.getAllByRole('button',{name:'Open video'})[1])
  await waitFor(()=>expect(fetchPrivateAttachment).toHaveBeenCalledTimes(1))
  expect(fetchPrivateAttachment).toHaveBeenCalledWith('group','qa-group','two',expect.any(AbortSignal))
 })
 it('keeps large attachments manual even in standard mode and only permits small previews',()=>{
  expect(shouldAutoloadMedia(false,8*1024*1024)).toBe(false)
  expect(shouldAutoloadMedia(false,100000)).toBe(true)
  expect(shouldAutoloadMedia(true,10000)).toBe(false)
  const observe=vi.fn()
  vi.stubGlobal('IntersectionObserver',class {observe=observe;disconnect=vi.fn()})
  render(<MediaDataSaverContext.Provider value={false}><PrivateAttachment attachment={{ticketId:'large',name:'large.mp4',mime:'video/mp4',size:8*1024*1024}} scope="direct" id="qa" message="large"/></MediaDataSaverContext.Provider>)
  expect(observe).not.toHaveBeenCalled()
  expect(fetchPrivateAttachment).not.toHaveBeenCalled()
 })
 it('stores the explicit choice per account and respects it across reloads',()=>{
  writeDataSaver('qa-alice',true);writeDataSaver('qa-bob',false)
  expect(readDataSaver('qa-alice')).toBe(true)
  expect(readDataSaver('qa-bob')).toBe(false)
  localStorage.removeItem('chater:media-data-saver:qa-alice');localStorage.removeItem('chater:media-data-saver:qa-bob')
 })
 it('renders a compact video preview and never invokes playback before user action',async()=>{
  vi.stubGlobal('URL',{createObjectURL:vi.fn(()=> 'blob:private-video'),revokeObjectURL:vi.fn()})
  render(<PrivateAttachment attachment={{ticketId:'ticket',name:'clip.mp4',mime:'video/mp4',size:2000}} scope="direct" id="conversation" message="message"/>)
  expect(screen.getByRole('button',{name:'Open video'})).toBeInTheDocument()
  expect(fetchPrivateAttachment).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'Open video'}))
  const viewer=await screen.findByRole('dialog',{name:'Video viewer'})
  await waitFor(()=>expect(viewer.querySelector('video')).toHaveAttribute('src','blob:private-video'))
 })
})

it('never lets a slower private voice-note download steal playback from the most recent tap',async()=>{
 let resolveOld!:(value:Blob)=>void,resolveNew!:(value:Blob)=>void
 vi.mocked(fetchPrivateAttachment).mockImplementationOnce(()=>new Promise(resolve=>{resolveOld=resolve})).mockImplementationOnce(()=>new Promise(resolve=>{resolveNew=resolve}))
 let number=0
 vi.stubGlobal('URL',{createObjectURL:vi.fn(()=> 'blob:voice-'+(++number)),revokeObjectURL:vi.fn()})
 const paused=new WeakMap<HTMLMediaElement,boolean>()
 const pauseState=vi.spyOn(HTMLMediaElement.prototype,'paused','get').mockImplementation(function(this:HTMLMediaElement){return paused.get(this)??true})
 const play=vi.spyOn(HTMLMediaElement.prototype,'play').mockImplementation(function(this:HTMLMediaElement){paused.set(this,false);this.dispatchEvent(new Event('play'));return Promise.resolve()})
 const pause=vi.spyOn(HTMLMediaElement.prototype,'pause').mockImplementation(function(this:HTMLMediaElement){paused.set(this,true);this.dispatchEvent(new Event('pause'))})
 try{
  const {container}=render(<MediaDataSaverContext.Provider value={true}>{['one','two'].map(id=><PrivateAttachment key={id} attachment={{ticketId:id,name:'Voice message 123-5000ms.webm',mime:'audio/webm',size:900000}} scope="direct" id="qa" message={id}/>)}</MediaDataSaverContext.Provider>)
  const buttons=screen.getAllByRole('button',{name:'Play voice message'})
  fireEvent.click(buttons[0]);fireEvent.click(buttons[1])
  await act(async()=>resolveNew(new Blob(['new voice'])))
  await screen.findByRole('button',{name:'Pause audio'})
  await act(async()=>resolveOld(new Blob(['old voice'])))
  await waitFor(()=>expect(container.querySelectorAll('audio')).toHaveLength(2))
  const [first,second]=Array.from(container.querySelectorAll('audio'))
  expect(first.paused).toBe(true);expect(second.paused).toBe(false);expect(play).toHaveBeenCalledTimes(1)
  expect(fetchPrivateAttachment).toHaveBeenCalledTimes(2)
 }finally{cleanup();pauseState.mockRestore();play.mockRestore();pause.mockRestore()}
})
