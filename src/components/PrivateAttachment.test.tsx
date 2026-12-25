import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { fetchPrivateAttachment } from '../lib/attachments'
import PrivateAttachment from './PrivateAttachment'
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
  fireEvent.click(screen.getByRole('button',{name:'Open photo'}))
  await waitFor(()=>expect(fetchPrivateAttachment).toHaveBeenCalledWith('direct','conversation','message',expect.any(AbortSignal)))
  const viewer=screen.getByRole('dialog',{name:'Photo viewer'})
  await waitFor(()=>expect(viewer.querySelector('img')).toHaveAttribute('src','blob:private-photo'))
  fireEvent.click(screen.getByRole('button',{name:'Close media'}))
  expect(screen.queryByRole('dialog',{name:'Photo viewer'})).not.toBeInTheDocument()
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
