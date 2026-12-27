import {afterEach,describe,expect,it,vi} from 'vitest'
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react'
import ChaterHelp,{OfflineNotice} from './ChaterHelp'
import {captureInstallPrompt,getInstallState,installInstructions,requestInstall} from '../lib/pwaInstall'
const callbacks=()=>({onNotifications:vi.fn(),onBack:vi.fn()})
afterEach(()=>{cleanup();vi.restoreAllMocks()})
describe('Chater installation and availability',()=>{
 it('provides the correct platform fallback, including desktop-mode iPad Safari',()=>{
  expect(installInstructions('iPhone',1)).toContain('Safari')
  expect(installInstructions('Macintosh',5)).toContain('Add to Home Screen')
  expect(installInstructions('Android',5)).toContain('Chrome')
  expect(installInstructions('Windows',0)).toContain('browser menu')
 })
 it('captures the real browser prompt and invokes it only on an explicit click; cancellation falls back without claiming installation',async()=>{
  const prompt=vi.fn().mockResolvedValue(undefined)
  const event=Object.assign(new Event('beforeinstallprompt',{cancelable:true}),{prompt,userChoice:Promise.resolve({outcome:'dismissed' as const})})
  captureInstallPrompt(event)
  expect(event.defaultPrevented).toBe(true)
  expect(prompt).not.toHaveBeenCalled()
  render(<ChaterHelp {...callbacks()}/>)
  fireEvent.click(screen.getByRole('button',{name:'Install app'}))
  expect(await screen.findByText('You can try again from your browser menu.')).toBeInTheDocument()
  expect(prompt).toHaveBeenCalledOnce()
  expect(await requestInstall()).toBe('unavailable')
  expect(getInstallState()).toBe('manual')
 })
 it('does not falsely mark an accepted install as installed before browser confirmation',async()=>{
  const event=Object.assign(new Event('beforeinstallprompt',{cancelable:true}),{prompt:vi.fn().mockResolvedValue(undefined),userChoice:Promise.resolve({outcome:'accepted' as const})})
  captureInstallPrompt(event)
  expect(await requestInstall()).toBe('accepted')
  expect(getInstallState()).toBe('manual')
  window.dispatchEvent(new Event('appinstalled'))
  expect(getInstallState()).toBe('installed')
  // A browser may offer installation again after uninstall.
  captureInstallPrompt(Object.assign(new Event('beforeinstallprompt',{cancelable:true}),{prompt:vi.fn().mockResolvedValue(undefined),userChoice:Promise.resolve({outcome:'dismissed' as const})}))
  await requestInstall()
 })
 it('shows offline state only while the device reports it and does not imply online server health',()=>{
  const online=vi.spyOn(navigator,'onLine','get').mockReturnValue(true)
  const controls=callbacks()
  render(<><OfflineNotice/><ChaterHelp {...controls}/></>)
  expect(screen.queryByText(/You're offline/)).not.toBeInTheDocument()
  expect(screen.getByText(/does not guarantee the messaging server/)).toBeInTheDocument()
  online.mockReturnValue(false);act(()=>window.dispatchEvent(new Event('offline')))
  expect(screen.getByText(/You're offline/)).toBeInTheDocument()
  expect(screen.getByText(/device reports that it is offline/)).toBeInTheDocument()
  online.mockReturnValue(true);act(()=>window.dispatchEvent(new Event('online')))
  expect(screen.queryByText(/You're offline/)).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Notification settings'}))
  fireEvent.click(screen.getByRole('button',{name:'Back to settings'}))
  expect(controls.onNotifications).toHaveBeenCalledOnce()
  expect(controls.onBack).toHaveBeenCalledOnce()
 })
})
