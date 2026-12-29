import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest'
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import type {User} from 'firebase/auth'
import MessageNotificationSettings from './MessageNotificationSettings'
vi.mock('../lib/callPush',()=>({callPushSupported:()=>true,getMessagePushStatus:vi.fn(async()=> 'on'),enableMessagePush:vi.fn(),disableMessagePush:vi.fn()}))
const records=new Map<string,string>()
const put=vi.fn(async(key:string,response:Response)=>{records.set(key,await response.text())})
beforeEach(()=>{records.clear();vi.clearAllMocks();vi.stubGlobal('caches',{open:vi.fn(async()=>({match:async(key:string)=>records.has(key)?new Response(records.get(key)):undefined,put}))})})
afterEach(()=>{cleanup();vi.unstubAllGlobals();localStorage.clear()})
const alice={uid:'alice'} as User,bob={uid:'bob'} as User
describe('quiet message settings UI',()=>{
 it('saves and resumes a bounded device-only preference without changing subscription or another account',async()=>{
  const {rerender}=render(<MessageNotificationSettings user={alice}/>)
  await waitFor(()=>expect(screen.getByRole('button',{name:'Quiet for 1 hour'})).toBeEnabled())
  fireEvent.click(screen.getByRole('button',{name:'Quiet for 1 hour'}))
  await screen.findByRole('button',{name:'Resume normal message alerts'})
  expect(screen.getByText(/Quiet until /)).toBeInTheDocument()
  expect(screen.getByRole('button',{name:'Turn off message notifications'})).toBeEnabled()
  rerender(<MessageNotificationSettings user={bob}/>)
  await waitFor(()=>expect(screen.getByRole('button',{name:'Quiet for 8 hours'})).toBeEnabled())
  expect(screen.queryByRole('button',{name:'Resume normal message alerts'})).not.toBeInTheDocument()
  rerender(<MessageNotificationSettings user={alice}/>)
  fireEvent.click(await screen.findByRole('button',{name:'Resume normal message alerts'}))
  await waitFor(()=>expect(screen.getByRole('button',{name:'Quiet for 1 hour'})).toBeEnabled())
  expect([...records.values()].map(value=>JSON.parse(value))).toEqual([{uid:'alice',until:0}])
 })
 it('displays a write failure without claiming quiet mode is on',async()=>{
  put.mockRejectedValueOnce(Error('no storage'))
  render(<MessageNotificationSettings user={alice}/>)
  await waitFor(()=>expect(screen.getByRole('button',{name:'Quiet for 8 hours'})).toBeEnabled())
  fireEvent.click(screen.getByRole('button',{name:'Quiet for 8 hours'}))
  await screen.findByText('Could not save the quiet period. Try again.')
  expect(screen.queryByRole('button',{name:'Resume normal message alerts'})).not.toBeInTheDocument()
 })
})
