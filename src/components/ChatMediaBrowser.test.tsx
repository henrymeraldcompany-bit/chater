import {cleanup,fireEvent,render,screen,within,waitFor} from '@testing-library/react'
import {afterEach,describe,expect,it,vi} from 'vitest'
import {useState} from 'react'
import {checkAttachmentStorage} from '../lib/attachmentStorageCheck'
import ChatMediaBrowser from './ChatMediaBrowser'
import {collectSharedItems,knownSharedFileSize,largestSharedFiles,summarizeSharedFiles} from '../lib/sharedMedia'
vi.mock('./PrivateAttachment',()=>({default:({scope,id,message,onOpenGallery}:{scope:string;id:string;message:string;onOpenGallery:()=>void})=><><p>Private preview: {scope}/{id}/{message}</p><button type="button" onClick={()=>onOpenGallery()}>Open fixture gallery</button></>}))
vi.mock('../lib/attachmentStorageCheck',()=>({checkAttachmentStorage:vi.fn()}))
const message=(id:string,text='',name='',mime='',extra:Record<string,unknown>={})=>({id,senderId:'alice',text,createdAt:1700000000000,...(name?{attachment:{name,mime,size:1024,ticketId:id}}:{}),...extra})
const msgs=[
 message('pic','','campus.jpg','image/jpeg'),
 message('video','','walk.mp4','video/mp4'),
 message('document','','lecture.pdf','application/pdf'),
 message('sound','','lecture.mp3','audio/mpeg'),
 message('link','https://example.org/guide. https://example.org/guide javascript:alert(1) https://a:b@example.org/secret'),
 message('removed','https://example.org/deleted','removed.jpg','image/jpeg',{deletedAt:Date.now()}),
 message('pending','','pending.jpg','image/jpeg',{pending:true})
]
describe('Shared media browser',()=>{
 afterEach(cleanup)
 it('classifies media, audio, documents and safe deduplicated web links, excluding pending and retracted content',()=>{
  const entries=collectSharedItems(msgs)
  expect(entries.map(e=>e.kind)).toEqual(['Media','Media','Docs','Audio','Links'])
  expect(entries.find(e=>e.kind==='Links')?.link).toBe('https://example.org/guide')
  expect(entries.some(e=>e.message.id==='removed'||e.message.id==='pending')).toBe(false)
 })
 it('opens previews only on request with the original private group message target, searches and jumps',()=>{
  const jump=vi.fn()
  render(<ChatMediaBrowser scope="group" id="group-a" messages={msgs} memberName={()=> 'Alice'} onClose={vi.fn()} onJump={jump}/>)
  expect(screen.queryByText(/Private preview/)).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'campus.jpg'}))
  expect(screen.getByText('Private preview: group/group-a/pic')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:/Docs 1/}))
  expect(screen.getByRole('button',{name:'lecture.pdf'})).toBeInTheDocument()
  expect(screen.queryByText(/Private preview/)).not.toBeInTheDocument()
  fireEvent.change(screen.getByRole('textbox',{name:'Search shared items'}),{target:{value:'not-found'}})
  expect(screen.getByText('No matching items.')).toBeInTheDocument()
  fireEvent.change(screen.getByRole('textbox',{name:'Search shared items'}),{target:{value:'alice'}})
  fireEvent.click(screen.getByRole('button',{name:'Go to message: lecture.pdf'}))
  expect(jump).toHaveBeenCalledWith('document')
  fireEvent.click(screen.getByRole('button',{name:/Links 1/}))
  const link=screen.getByRole('link',{name:'https://example.org/guide'})
  expect(link).toHaveAttribute('rel','noopener noreferrer')
 })
 it('closes just the top gallery with Escape and restores both opener levels',async()=>{
  function Fixture(){
   const [open,setOpen]=useState(false)
   return <><button onClick={()=>setOpen(true)}>Shared files</button>{open&&<ChatMediaBrowser scope="direct" id="direct-a" messages={[msgs[2]]} memberName={()=> 'Alice'} onClose={()=>setOpen(false)} onJump={()=>{}}/>}</>
  }
  render(<Fixture/>)
  const outer=screen.getByRole('button',{name:'Shared files'})
  outer.focus();fireEvent.click(outer)
  expect(screen.getByRole('button',{name:'Close media browser'})).toHaveFocus()
  fireEvent.click(screen.getByRole('button',{name:'Docs 1'}))
  fireEvent.click(screen.getByRole('button',{name:'lecture.pdf'}))
  const inner=screen.getByRole('button',{name:'Open fixture gallery'})
  inner.focus();fireEvent.click(inner)
  const close=screen.getByRole('button',{name:'Close media'})
  expect(close).toHaveFocus()
  fireEvent.keyDown(close,{key:'Escape'})
  await waitFor(()=>expect(inner).toHaveFocus())
  expect(screen.queryByRole('dialog',{name:'Chat attachment viewer'})).toBeNull()
  expect(screen.getByRole('dialog',{name:'Media, links, and docs'})).toBeInTheDocument()
  fireEvent.keyDown(inner,{key:'Escape'})
  await waitFor(()=>expect(outer).toHaveFocus())
  expect(screen.queryByRole('dialog')).toBeNull()
 })
 it('bounds the rendered history and responds to message retraction',()=>{
  const photos=Array.from({length:33},(_,i)=>message(String(i),'','photo-'+i+'.jpg','image/jpeg'))
  const props={scope:'direct' as const,id:'direct-a',memberName:()=> 'Alice',onClose:vi.fn(),onJump:vi.fn()}
  const {rerender}=render(<ChatMediaBrowser {...props} messages={photos}/>)
  const dialog=screen.getByRole('dialog')
  expect(within(dialog).getAllByRole('button',{name:/Go to message:/})).toHaveLength(24)
  fireEvent.click(screen.getByRole('button',{name:'Show more (9 remaining)'}))
  expect(within(dialog).getAllByRole('button',{name:/Go to message:/})).toHaveLength(33)
  fireEvent.click(screen.getByRole('button',{name:'photo-0.jpg'}))
  expect(screen.getByText('Private preview: direct/direct-a/0')).toBeInTheDocument()
  rerender(<ChatMediaBrowser {...props} messages={photos.map(p=>p.id==='0'?{...p,deletedAt:Date.now()}:p)}/>)
  expect(screen.queryByText(/Private preview/)).not.toBeInTheDocument()
  expect(screen.queryByRole('button',{name:'photo-0.jpg'})).not.toBeInTheDocument()
 })
 it('calculates known metadata only, separates unknown sizes and excludes links/retracted/pending files',()=>{
  const sized=(id:string,mime:string,size:unknown)=>message(id,'',id,mime,{attachment:{ticketId:id,name:id,mime,size}})
  const entries=collectSharedItems([sized('photo','image/jpeg',512),sized('video','video/mp4',4096),sized('audio','audio/mpeg',2048),sized('doc','application/pdf',1024),sized('missing','image/jpeg',undefined),sized('zero','audio/mpeg',0),sized('bad','application/pdf',-20),sized('nan','image/jpeg',NaN),sized('fraction','image/jpeg',1.3),sized('infinite','image/jpeg',Infinity),sized('string','image/jpeg','1000'),...msgs.slice(4)])
  expect(summarizeSharedFiles(entries)).toEqual({total:{count:11,knownBytes:7680,unknownCount:7},categories:{
   Photos:{count:6,knownBytes:512,unknownCount:5},Videos:{count:1,knownBytes:4096,unknownCount:0},Audio:{count:2,knownBytes:2048,unknownCount:1},Documents:{count:2,knownBytes:1024,unknownCount:1}
  }})
  expect(largestSharedFiles(entries).map(e=>e.message.id)).toEqual(['video','audio','doc','photo','missing','zero','bad','nan','fraction','infinite','string'])
  expect(knownSharedFileSize(undefined)).toBeNull()
 })
 it('reviews all visible loaded files largest first, filters categories and search, and jumps without downloading',()=>{
  const jump=vi.fn(),load=vi.fn()
  const photos=[
   message('photo','','small.jpg','image/jpeg',{attachment:{name:'small.jpg',mime:'image/jpeg',size:1024,ticketId:'photo'}}),
   message('video','','big.mp4','video/mp4',{attachment:{name:'big.mp4',mime:'video/mp4',size:4*1024*1024,ticketId:'video'}}),
   message('unknown','','legacy.pdf','application/pdf',{attachment:{name:'legacy.pdf',mime:'application/pdf',size:0,ticketId:'unknown'}}),
   message('audio','','sound.mp3','audio/mpeg',{attachment:{name:'sound.mp3',mime:'audio/mpeg',size:2*1024*1024,ticketId:'audio'}}),
   ...msgs.slice(4)
  ]
  render(<ChatMediaBrowser messages={photos} scope="direct" id="direct-a" memberName={()=> 'Alice'} onClose={vi.fn()} onJump={jump} historyPartial onLoadOlder={load} canLoadOlder/>)
  fireEvent.click(screen.getByRole('button',{name:'Storage 4'}))
  expect(screen.getByText('Known size of visible loaded files')).toBeInTheDocument()
  expect(screen.getByText('6.0 MB')).toBeInTheDocument()
  expect(screen.getByText('1 file has an unknown size.')).toBeInTheDocument()
  expect(screen.getByText(/Not your account's storage quota/)).toBeInTheDocument()
  expect(screen.getAllByRole('button',{name:/Go to message:/}).map(b=>b.getAttribute('aria-label'))).toEqual(['Go to message: big.mp4','Go to message: sound.mp3','Go to message: small.jpg','Go to message: legacy.pdf'])
  expect(screen.queryByText(/Private preview/)).not.toBeInTheDocument()
  expect(screen.queryByRole('link')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:/^Documents 1/}))
  expect(screen.getByRole('button',{name:'legacy.pdf'})).toBeInTheDocument()
  expect(screen.queryByRole('button',{name:'big.mp4'})).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:/^All files/}))
  fireEvent.change(screen.getByRole('textbox',{name:'Search shared items'}),{target:{value:'big'}})
  expect(screen.getAllByRole('button',{name:/Go to message:/})).toHaveLength(1)
  fireEvent.click(screen.getByRole('button',{name:'Go to message: big.mp4'}))
  expect(jump).toHaveBeenCalledWith('video')
  fireEvent.click(screen.getByRole('button',{name:'Load older messages'}))
  expect(load).toHaveBeenCalledOnce()
 })
 it('keeps storage review bounded and removes retracted and no-longer-visible files from its totals',()=>{
  const photos=Array.from({length:29},(_,i)=>message(String(i),'','p'+i+'.jpg','image/jpeg'))
  const props={scope:'group' as const,id:'group-a',memberName:()=> 'Alice',onClose:vi.fn(),onJump:vi.fn()}
  const {rerender}=render(<ChatMediaBrowser {...props} messages={photos}/>)
  fireEvent.click(screen.getByRole('button',{name:'Storage 29'}))
  expect(screen.getByText('29.0 KB')).toBeInTheDocument()
  expect(screen.getAllByRole('button',{name:/Go to message:/})).toHaveLength(24)
  fireEvent.click(screen.getByRole('button',{name:'Show more (5 remaining)'}))
  expect(screen.getAllByRole('button',{name:/Go to message:/})).toHaveLength(29)
  fireEvent.click(screen.getByRole('button',{name:'p0.jpg'}))
  expect(screen.getByText('Private preview: group/group-a/0')).toBeInTheDocument()
  rerender(<ChatMediaBrowser {...props} messages={photos.filter(p=>p.id!=='1').map(p=>p.id==='0'?{...p,deletedAt:Date.now()}:p)}/>)
  expect(screen.getByText('27.0 KB')).toBeInTheDocument()
  expect(screen.queryByText(/Private preview/)).not.toBeInTheDocument()
  expect(screen.queryByRole('button',{name:'p1.jpg'})).not.toBeInTheDocument()
 })

})

it('checks only a selected visible loaded attachment without opening media, and hides the result when access changes',async()=>{
 vi.mocked(checkAttachmentStorage).mockReset();vi.mocked(checkAttachmentStorage).mockResolvedValue('matching')
 const props={scope:'group' as const,id:'group-a',memberName:()=> 'Alice',onClose:vi.fn(),onJump:vi.fn(),archive:{db:{} as never,uid:'alice',scope:'group' as const,id:'group-a'}}
 const view=render(<ChatMediaBrowser {...props} archiveAllowed messages={[msgs[0],msgs[5],msgs[6]]}/>)
 expect(screen.queryByRole('button',{name:'Check stored file'})).not.toBeInTheDocument()
 fireEvent.click(screen.getByRole('button',{name:'Storage 1'}))
 expect(checkAttachmentStorage).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('button',{name:'Check stored file'}))
 expect(await screen.findByText(/Stored file found; size matches/)).toBeInTheDocument()
 expect(screen.queryByText(/Private preview/)).not.toBeInTheDocument()
 expect(checkAttachmentStorage).toHaveBeenCalledTimes(1)
 view.rerender(<ChatMediaBrowser {...props} archiveAllowed={false} messages={[msgs[0]]}/>)
 expect(screen.queryByText(/Stored file found; size matches/)).not.toBeInTheDocument()
})
