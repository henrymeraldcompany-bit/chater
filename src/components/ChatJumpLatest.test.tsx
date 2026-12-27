import {afterEach,describe,expect,it,vi} from 'vitest'
import {cleanup,fireEvent,render,screen} from '@testing-library/react'
import ChatJumpLatest from './ChatJumpLatest'
import {isThreadNearLatest,scrollThreadToLatest,NewBelowTracker} from '../lib/threadScroll'
afterEach(cleanup)
describe('chat jump to newest message',()=>{
 it('hides near the newest messages and displays the same accessible button for old history or newly arrived messages',()=>{
  const click=vi.fn()
  const {rerender}=render(<ChatJumpLatest away={false} newMessageCount={0} onClick={click}/>)
  expect(screen.queryByRole('button',{name:'Scroll to bottom'})).not.toBeInTheDocument()
  rerender(<ChatJumpLatest away newMessageCount={0} onClick={click}/>)
  expect(screen.getByRole('button',{name:'Scroll to bottom'}).querySelector('.chat-jump-count')).toBeNull()
  rerender(<ChatJumpLatest away newMessageCount={3} onClick={click}/>)
  expect(screen.getByRole('button',{name:'Scroll to bottom'})).toHaveTextContent('3')
  expect(screen.getByRole('button',{name:'Scroll to bottom'})).toHaveAttribute('aria-description','3 new messages below')
  fireEvent.click(screen.getByRole('button',{name:'Scroll to bottom'}));expect(click).toHaveBeenCalledOnce()
 })
 it('clamps the message log position, including non-scrollable history, without scrolling another element',()=>{
  const thread=document.createElement('div'),other=document.createElement('div')
  Object.defineProperties(thread,{scrollHeight:{configurable:true,value:2800},clientHeight:{configurable:true,value:400}})
  thread.scrollTop=100;other.scrollTop=123
  expect(isThreadNearLatest(thread)).toBe(false)
  expect(scrollThreadToLatest(thread)).toBe(true)
  expect(thread.scrollTop).toBe(2400)
  expect(other.scrollTop).toBe(123)
  Object.defineProperty(thread,'scrollHeight',{value:30})
  expect(scrollThreadToLatest(thread)).toBe(true);expect(thread.scrollTop).toBe(0)
  expect(scrollThreadToLatest(null)).toBe(false)
 })
 it('counts confirmed newly appended inbound rows exactly once, not old pages, cache, own messages or retractions',()=>{
  const tracker=new NewBelowTracker()
  const msg=(id:string,createdAt:number,senderId='peer',extra={})=>({id,createdAt,senderId,...extra})
  const a=msg('a',1000),old=msg('old',1),b=msg('b',2000),c=msg('c',3000),own=msg('own',4000,'self'),d=msg('d',5000)
  expect(tracker.update([a],true,false,'self',[])).toBe(0)
  expect(tracker.update([old,a,b],false,true,'self',[])).toBe(0)
  expect(tracker.update([old,a,b,c,own],true,true,'self',[])).toBe(2)
  expect(tracker.update([old,a,b,c,own],true,true,'self',[])).toBe(2)
  expect(tracker.update([old,a,{...b,deletedAt:4500},c,own,d],true,true,'self',['c'])).toBe(1)
  expect(tracker.update([old,a,c,own,d],true,false,'self',[])).toBe(0)
  expect(tracker.update([old,a,c,own,d],true,true,'self',[])).toBe(0)
  tracker.reset()
  expect(tracker.update([d],true,true,'self',[])).toBe(0)
 })

})
