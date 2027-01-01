import {act,cleanup,fireEvent,render,screen,within} from '@testing-library/react'
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest'
import UnreadReviewPanel from './UnreadReviewPanel'
import {checkUnreadCount,type UnreadCount} from '../lib/unreadCount'
import {checkUnreadReviewPage,orderedUnreadReviewTargets,type UnreadReviewTarget} from '../lib/unreadReview'
vi.mock('../lib/unreadCount',()=>({UNREAD_SCAN_LIMIT:100,checkUnreadCount:vi.fn()}))
const db={} as never
const targets:UnreadReviewTarget[]=Array.from({length:6},(_,i)=>({scope:i%2===0?'direct':'group',id:'id'+i,name:'Chat '+i,stamp:100-i}))
const props={db,uid:'a',targets,onClose:vi.fn(),onOpen:vi.fn()}
beforeEach(()=>{vi.mocked(checkUnreadCount).mockReset();props.onClose.mockClear();props.onOpen.mockClear();vi.mocked(checkUnreadCount).mockResolvedValue({count:1,limited:false,manualUnread:false})})
afterEach(cleanup)
describe('read-only bounded unread inbox review',()=>{
 it('reads only the explicitly selected four-chat page, then the next page only after requesting its check',async()=>{
  vi.mocked(checkUnreadCount).mockResolvedValueOnce({count:3,limited:true,manualUnread:false}).mockResolvedValueOnce({count:0,limited:false,manualUnread:true}).mockRejectedValueOnce(Error('not confirmed')).mockResolvedValueOnce({count:0,limited:true,manualUnread:false})
  render(<UnreadReviewPanel {...props}/>)
  expect(checkUnreadCount).not.toHaveBeenCalled()
  expect(screen.getAllByText('Not checked')).toHaveLength(4)
  fireEvent.click(screen.getByRole('button',{name:'Check this page'}))
  await screen.findByRole('button',{name:'Refresh this page'})
  expect(checkUnreadCount).toHaveBeenCalledTimes(4)
  expect(vi.mocked(checkUnreadCount).mock.calls.map(call=>call[2].id)).toEqual(['id0','id1','id2','id3'])
  expect(screen.getByText('At least 3')).toBeInTheDocument()
  expect(screen.getByText('Marked unread')).toBeInTheDocument()
  expect(screen.getByText('Could not confirm')).toBeInTheDocument()
  expect(screen.getAllByText('Incomplete check')).toHaveLength(2)
  expect(props.onOpen).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'Open reviewed chat Chat 1'}))
  expect(props.onOpen).toHaveBeenCalledWith(targets[1])
  fireEvent.click(screen.getByRole('button',{name:'Next page'}))
  expect(checkUnreadCount).toHaveBeenCalledTimes(4)
  expect(screen.getAllByText('Not checked')).toHaveLength(2)
  expect(screen.queryByText('At least 3')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Check this page'}))
  await screen.findByRole('button',{name:'Refresh this page'})
  expect(checkUnreadCount).toHaveBeenCalledTimes(6)
 })
 it('offers fresh checked badges at 59 seconds and removes the action at the original 60-second deadline',async()=>{
  vi.useFakeTimers()
  try{
   vi.setSystemTime(100000)
   let resolve!:(v:UnreadCount)=>void
   vi.mocked(checkUnreadCount).mockImplementationOnce(()=>new Promise(ok=>{resolve=ok}))
   const show=vi.fn(()=>true)
   render(<UnreadReviewPanel {...props} targets={targets.slice(0,1)} onShowCounts={show}/>)
   fireEvent.click(screen.getByRole('button',{name:'Check this page'}))
   vi.setSystemTime(159000)
   await act(async()=>resolve({count:1,limited:false,manualUnread:false}))
   expect(screen.getByRole('button',{name:'Show checked counts in inbox'})).toBeInTheDocument()
   act(()=>vi.advanceTimersByTime(1000))
   expect(screen.queryByRole('button',{name:'Show checked counts in inbox'})).not.toBeInTheDocument()
   expect(screen.getByText('Check expired. Refresh this page.')).toBeInTheDocument()
   expect(show).not.toHaveBeenCalled();expect(checkUnreadCount).toHaveBeenCalledTimes(1)
  }finally{vi.useRealTimers()}
 })
 it.each([60000,61000])('shows expiry immediately on a slow four-chat check completing after %s ms',async(elapsed)=>{
  vi.useFakeTimers()
  try{
   vi.setSystemTime(100000)
   let resolve!:(v:UnreadCount)=>void
   vi.mocked(checkUnreadCount).mockImplementationOnce(()=>new Promise(ok=>{resolve=ok}))
   render(<UnreadReviewPanel {...props} onShowCounts={()=>true}/>)
   fireEvent.click(screen.getByRole('button',{name:'Check this page'}))
   vi.setSystemTime(100000+elapsed)
   await act(async()=>resolve({count:2,limited:false,manualUnread:false}))
   expect(screen.getByText('Check expired. Refresh this page.')).toBeInTheDocument()
   expect(screen.getByRole('button',{name:'Refresh this page'})).toBeEnabled()
   expect(screen.queryByRole('button',{name:'Show checked counts in inbox'})).not.toBeInTheDocument()
   expect(checkUnreadCount).toHaveBeenCalledTimes(4)
  }finally{vi.useRealTimers()}
 })
 it('cancels a pending check without displaying a late result or querying other chats',async()=>{
  let resolve!:(v:UnreadCount)=>void
  vi.mocked(checkUnreadCount).mockImplementationOnce(()=>new Promise(ok=>{resolve=ok}))
  render(<UnreadReviewPanel {...props}/>)
  fireEvent.click(screen.getByRole('button',{name:'Check this page'}))
  expect(screen.getByRole('button',{name:'Next page'})).toBeDisabled()
  fireEvent.click(screen.getByRole('button',{name:'Cancel check'}))
  expect(vi.mocked(checkUnreadCount).mock.calls[0][3]()).toBe(false)
  await act(async()=>resolve({count:9,limited:false,manualUnread:false}))
  expect(screen.getByText('Check cancelled. No counts retained.')).toBeInTheDocument()
  expect(screen.getAllByText('Not checked')).toHaveLength(4)
  expect(checkUnreadCount).toHaveBeenCalledTimes(1)
  expect(screen.queryByText('9 unread messages')).not.toBeInTheDocument()
 })
 it('closes using Android Back and cancels in-flight operations when identity/revision unmounts',async()=>{
  let resolve!:(v:UnreadCount)=>void
  vi.mocked(checkUnreadCount).mockImplementationOnce(()=>new Promise(ok=>{resolve=ok}))
  const view=render(<UnreadReviewPanel {...props}/>)
  fireEvent.click(screen.getByRole('button',{name:'Check this page'}))
  const back=new Event('chater:android-back',{cancelable:true});act(()=>window.dispatchEvent(back))
  expect(back.defaultPrevented).toBe(true);expect(props.onClose).toHaveBeenCalled()
  view.unmount()
  expect(vi.mocked(checkUnreadCount).mock.calls[0][3]()).toBe(false)
  await act(async()=>resolve({count:7,limited:false,manualUnread:false}))
  expect(checkUnreadCount).toHaveBeenCalledTimes(1)
 })
 it('rejects oversized/duplicate pages and deduplicates same-scope targets while preserving distinct group IDs',async()=>{
  await expect(checkUnreadReviewPage(db,'a',targets,()=>true,vi.fn())).rejects.toThrow('Invalid')
  await expect(checkUnreadReviewPage(db,'a',[targets[0],targets[0]],()=>true,vi.fn())).rejects.toThrow('Invalid')
  expect(checkUnreadCount).not.toHaveBeenCalled()
  const anotherScope={...targets[0],scope:'group' as const}
  expect(orderedUnreadReviewTargets([targets[1],targets[0],targets[0],anotherScope])).toEqual([targets[0],anotherScope,targets[1]])
 })
 it('reports empty verified chat list without a read',()=>{
  render(<UnreadReviewPanel {...props} targets={[]}/>)
  expect(screen.getByText('No confirmed chats to check.')).toBeInTheDocument()
  expect(within(screen.getByRole('region',{name:'Unread review'})).queryByRole('button',{name:'Check this page'})).not.toBeInTheDocument()
  expect(checkUnreadCount).not.toHaveBeenCalled()
 })
})
