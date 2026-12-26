import {afterEach,describe,expect,it,vi} from 'vitest'
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import type {User} from 'firebase/auth'
import CallNotificationSettings from './CallNotificationSettings'
import {getCallPushStatus,enableCallPush,disableCallPush,type CallPushStatus} from '../lib/callPush'
vi.mock('../lib/callPush',()=>({
 callPushSupported:()=>true,
 getCallPushStatus:vi.fn(),
 enableCallPush:vi.fn(),
 disableCallPush:vi.fn()
}))
const account={uid:'alice'} as User
describe('call notification readiness settings',()=>{
 afterEach(()=>{cleanup();vi.resetAllMocks();localStorage.clear()})
 it('shows attention rather than enabled when cache state is lost, rechecks on focus, and allows repair or opt-out',async()=>{
  let status:CallPushStatus='on'
  vi.mocked(getCallPushStatus).mockImplementation(async()=>status)
  vi.mocked(enableCallPush).mockImplementation(async()=>{status='on'})
  vi.mocked(disableCallPush).mockImplementation(async()=>{status='off'})
  render(<CallNotificationSettings user={account}/>)
  expect(await screen.findByText('Call notifications on')).toBeInTheDocument()
  status='repair';fireEvent.focus(window)
  expect(await screen.findByText('Call notifications need attention')).toBeInTheDocument()
  expect(screen.queryByText('Call notifications on')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Repair call notifications'}))
  expect(await screen.findByText('Call notifications on')).toBeInTheDocument()
  expect(enableCallPush).toHaveBeenCalledWith(account)
  status='repair';fireEvent(window,new Event('chater:call-push-changed'))
  await screen.findByText('Call notifications need attention')
  fireEvent.click(screen.getByRole('button',{name:'Turn off notifications'}))
  await waitFor(()=>expect(screen.getByRole('button',{name:'Enable call notifications'})).toBeEnabled())
  expect(disableCallPush).toHaveBeenCalledWith(account)
 })
 it('opts into foreground missed alerts separately from OS call notifications and isolates owners',async()=>{
  vi.mocked(getCallPushStatus).mockResolvedValue('off')
  const {rerender}=render(<CallNotificationSettings user={account}/>)
  const toggle=screen.getByRole('checkbox',{name:'Show missed-call alerts while Chater is open'})
  expect(toggle).not.toBeChecked();fireEvent.click(toggle);expect(toggle).toBeChecked()
  expect(enableCallPush).not.toHaveBeenCalled()
  rerender(<CallNotificationSettings user={{uid:'bob'} as User}/>)
  expect(screen.getByRole('checkbox',{name:'Show missed-call alerts while Chater is open'})).not.toBeChecked()
  rerender(<CallNotificationSettings user={account}/>)
  expect(screen.getByRole('checkbox',{name:'Show missed-call alerts while Chater is open'})).toBeChecked()
 })
 it('does not show a previous account readiness after switching users',async()=>{
  vi.mocked(getCallPushStatus).mockImplementation(async uid=>uid==='alice'?'on':'off')
  const {rerender}=render(<CallNotificationSettings user={account}/>)
  await screen.findByText('Call notifications on')
  rerender(<CallNotificationSettings user={{uid:'bob'} as User}/>)
  expect(screen.queryByText('Call notifications on')).not.toBeInTheDocument()
  expect(await screen.findByRole('button',{name:'Enable call notifications'})).toBeEnabled()
 })
})
