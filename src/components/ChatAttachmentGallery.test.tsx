import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest'
import ChatAttachmentGallery from './ChatAttachmentGallery'
import {galleryItems} from '../lib/attachmentGallery'
import {fetchPrivateAttachment} from '../lib/attachments'
vi.mock('../lib/attachments',()=>({fetchPrivateAttachment:vi.fn(),fileSizeLabel:(n:number)=>n+' B'}))
const attachment=(name:string,mime:string)=>({name,mime,size:20,ticketId:'ticket-'+name})
const first={id:'a',attachment:attachment('first.jpg','image/jpeg')}
const second={id:'b',attachment:attachment('second.mp4','video/mp4')}
const third={id:'c',attachment:attachment('notes.pdf','application/pdf')}
const items=[first,second,third]
describe('Private chat attachment gallery',()=>{
 beforeEach(()=>{
  vi.stubGlobal('URL',Object.assign(URL,{createObjectURL:vi.fn(()=> 'blob:fixture'),revokeObjectURL:vi.fn()}))
  vi.mocked(fetchPrivateAttachment).mockResolvedValue(new Blob(['fixture']))
 })
 afterEach(()=>{cleanup();vi.clearAllMocks();vi.unstubAllGlobals()})
 it('filters retracted, pending and text-only rows and preserves chronological order',()=>{
  expect(galleryItems([first,{...second,deletedAt:10},{id:'text'},{...third,pending:true},third])).toEqual([first,third])
 })
 it('opens selected image, swipes to the next video, and navigates to a safe document card without prefetch',async()=>{
  render(<ChatAttachmentGallery items={items} selection={{id:'a'}} scope="group" id="group" onClose={vi.fn()}/>)
  expect(await screen.findByAltText('first.jpg')).toBeInTheDocument()
  expect(fetchPrivateAttachment).toHaveBeenCalledTimes(1)
  expect(fetchPrivateAttachment).toHaveBeenCalledWith('group','group','a',expect.any(AbortSignal))
  expect(screen.getByRole('button',{name:'Previous attachment'})).toBeDisabled()
  const area=document.querySelector('.gallery-swipe-area')!
  fireEvent(area,new MouseEvent('pointerdown',{bubbles:true,clientX:220,clientY:160,button:0}))
  fireEvent(area,new MouseEvent('pointerup',{bubbles:true,clientX:80,clientY:160,button:0}))
  expect(await screen.findByText('2 of 3')).toBeInTheDocument()
  await waitFor(()=>expect(document.querySelector('video')).toBeInTheDocument())
  expect(fetchPrivateAttachment).toHaveBeenLastCalledWith('group','group','b',expect.any(AbortSignal))
  expect(URL.revokeObjectURL).toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'Next attachment'}))
  expect(screen.getByText('Download to open this document.')).toBeInTheDocument()
  expect(screen.getByRole('button',{name:'Next attachment'})).toBeDisabled()
  expect(fetchPrivateAttachment).toHaveBeenCalledTimes(2)
  fireEvent.keyDown(window,{key:'ArrowLeft'})
  expect(await screen.findByText('2 of 3')).toBeInTheDocument()
 })
 it('aborts a prior request on navigation and discards a late result; closes on permission or deletion',async()=>{
  let resolve!:(data:Blob)=>void
  vi.mocked(fetchPrivateAttachment).mockImplementationOnce(()=>new Promise(r=>resolve=r))
  const close=vi.fn(),props={selection:{id:'a'},scope:'direct' as const,id:'chat',onClose:close}
  const view=render(<ChatAttachmentGallery {...props} items={items}/>)
  const signal=vi.mocked(fetchPrivateAttachment).mock.calls[0][3]!
  fireEvent.click(screen.getByRole('button',{name:'Next attachment'}))
  expect(signal.aborted).toBe(true)
  await act(async()=>resolve(new Blob(['late'])))
  expect(screen.queryByAltText('first.jpg')).not.toBeInTheDocument()
  view.rerender(<ChatAttachmentGallery {...props} items={[]}/>)
  expect(close).toHaveBeenCalled();expect(screen.queryByRole('dialog',{name:'Chat attachment viewer'})).toBeNull()
 })
 it('does not navigate or close when an independent dialog owns focus',async()=>{
  const close=vi.fn()
  render(<ChatAttachmentGallery items={items} selection={{id:'a'}} scope="direct" id="chat" onClose={close}/>)
  await screen.findByAltText('first.jpg')
  const other=document.createElement('section');other.setAttribute('role','dialog')
  const control=document.createElement('button');other.append(control);document.body.append(other)
  try{control.focus();fireEvent.keyDown(control,{key:'ArrowRight'});fireEvent.keyDown(control,{key:'Escape'});expect(screen.getByText('1 of 3')).toBeInTheDocument();expect(close).not.toHaveBeenCalled()}finally{other.remove()}
  const viewerClose=screen.getByRole('button',{name:'Close media'})
  viewerClose.focus();fireEvent.keyDown(viewerClose,{key:'Escape'});expect(close).toHaveBeenCalledOnce()
 })
 it('closes on Android Back without closing the parent and loads older history only explicitly',()=>{
  const close=vi.fn(),load=vi.fn()
  render(<ChatAttachmentGallery items={items} selection={{id:'a'}} scope="direct" id="chat" onClose={close} hasOlder canLoadOlder onLoadOlder={load}/>)
  fireEvent.click(screen.getByRole('button',{name:'Load older'}));expect(load).toHaveBeenCalledOnce()
  const back=new Event('chater:android-back',{cancelable:true});window.dispatchEvent(back)
  expect(back.defaultPrevented).toBe(true);expect(close).toHaveBeenCalledOnce()
 })
})
