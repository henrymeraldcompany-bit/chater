import {cleanup,fireEvent,render,screen,within} from '@testing-library/react'
import {afterEach,describe,expect,it,vi} from 'vitest'
import ChatMediaBrowser from './ChatMediaBrowser'
import {collectSharedItems} from '../lib/sharedMedia'
vi.mock('./PrivateAttachment',()=>({default:({scope,id,message}:{scope:string;id:string;message:string})=><p>Private preview: {scope}/{id}/{message}</p>}))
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
})
