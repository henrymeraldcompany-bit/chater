import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest'
import UnreadCountPanel from './UnreadCountPanel'
import {checkUnreadCount} from '../lib/unreadCount'
vi.mock('../lib/unreadCount',()=>({UNREAD_SCAN_LIMIT:100,checkUnreadCount:vi.fn()}))
const target={scope:'direct',id:'b',name:'B'} as const
beforeEach(()=>vi.clearAllMocks())
afterEach(cleanup)
describe('Unread count panel',()=>{
 it('makes no query until explicit check, shows limited results and manual unread independently',async()=>{
  vi.mocked(checkUnreadCount).mockResolvedValue({count:5,limited:true,manualUnread:true})
  render(<UnreadCountPanel db={{} as never} uid="a" target={target} onClose={()=>{}}/>)
  expect(checkUnreadCount).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'Check count'}))
  expect(await screen.findByText('At least 5 unread')).toBeInTheDocument()
  expect(screen.getByText(/manually marked unread/)).toBeInTheDocument()
  expect(screen.getByText(/check is incomplete/)).toBeInTheDocument()
  vi.mocked(checkUnreadCount).mockResolvedValue({count:0,limited:false,manualUnread:false})
  fireEvent.click(screen.getByRole('button',{name:'Refresh count'}))
  expect(await screen.findByText('0 unread messages')).toBeInTheDocument()
 })
 it('keeps check single-flight and invalidates work when panel closes',async()=>{
  let active:(()=>boolean)|undefined,finish:((v:{count:number;limited:boolean;manualUnread:boolean})=>void)|undefined
  vi.mocked(checkUnreadCount).mockImplementation((_db,_uid,_target,check)=>{active=check;return new Promise(resolve=>finish=resolve)})
  const close=vi.fn()
  const {unmount}=render(<UnreadCountPanel db={{} as never} uid="a" target={target} onClose={close}/>)
  fireEvent.click(screen.getByRole('button',{name:'Check count'}))
  expect(screen.getByRole('button',{name:'Checking…'})).toBeDisabled()
  fireEvent.click(screen.getByRole('button',{name:'Close unread details'}))
  expect(close).toHaveBeenCalled()
  unmount();expect(active?.()).toBe(false)
  await act(async()=>finish?.({count:3,limited:false,manualUnread:false}))
 })
 it('fails closed rather than displaying zero when state is unavailable',async()=>{
  vi.mocked(checkUnreadCount).mockRejectedValue(Error('offline'))
  render(<UnreadCountPanel db={{} as never} uid="a" target={target} onClose={()=>{}}/>)
  fireEvent.click(screen.getByRole('button',{name:'Check count'}))
  await waitFor(()=>expect(screen.getByRole('alert')).toHaveTextContent('Could not confirm'))
  expect(screen.queryByText('0 unread messages')).not.toBeInTheDocument()
 })
})
