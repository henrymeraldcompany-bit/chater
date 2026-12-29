import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest'
import {checkChaterServices,type DiagnosticResult} from '../lib/serviceDiagnostics'
import ServiceDiagnostics from './ServiceDiagnostics'
vi.mock('../lib/serviceDiagnostics',()=>({checkChaterServices:vi.fn()}))
beforeEach(()=>vi.clearAllMocks())
afterEach(cleanup)
const rows:DiagnosticResult[]=[{service:'account',status:'reachable'},{service:'media',status:'incomplete'},{service:'attachments',status:'unconfirmed'},{service:'notifications',status:'reachable'}]
describe('connection diagnostics panel',()=>{
 it('does not check on mount or when offline; renders distinct results only after explicit check',async()=>{
  vi.mocked(checkChaterServices).mockResolvedValue(rows)
  const view=render(<ServiceDiagnostics db={null} uid="" online={false}/>)
  expect(screen.getByRole('button',{name:'Check connection'})).toBeDisabled();expect(checkChaterServices).not.toHaveBeenCalled()
  view.rerender(<ServiceDiagnostics db={null} uid="" online={true}/>)
  expect(checkChaterServices).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'Check connection'}))
  expect(await screen.findByText('Configuration incomplete')).toBeInTheDocument()
  expect(screen.getByText('Could not confirm')).toBeInTheDocument()
  expect(screen.getAllByText('Responded')).toHaveLength(2)
  expect(screen.getByText(/not uploads, message delivery, call quality/)).toBeInTheDocument()
  view.rerender(<ServiceDiagnostics db={null} uid="" online={false}/>)
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
 })
 it('aborts on cancel and never shows a late result; ignores repeat clicks while working',async()=>{
  let resolve:((rows:DiagnosticResult[])=>void)|undefined,signal:AbortSignal|undefined
  vi.mocked(checkChaterServices).mockImplementation((_db,_uid,s)=>{signal=s;return new Promise(r=>resolve=r)})
  render(<ServiceDiagnostics db={{} as never} uid="owner" online={true}/>)
  fireEvent.click(screen.getByRole('button',{name:'Check connection'}))
  expect(screen.getByRole('button',{name:'Checking connection…'})).toBeDisabled()
  fireEvent.click(screen.getByRole('button',{name:'Cancel check'}))
  expect(signal?.aborted).toBe(true)
  await act(async()=>resolve?.(rows))
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
  expect(checkChaterServices).toHaveBeenCalledOnce()
 })
 it('invalidates requests on account-key remount and permits retry on errors',async()=>{
  let signal:AbortSignal|undefined
  vi.mocked(checkChaterServices).mockImplementationOnce((_db,_uid,s)=>{signal=s;return new Promise(()=>{})}).mockRejectedValueOnce(Error('network'))
  const view=render(<ServiceDiagnostics key="a" db={{} as never} uid="a" online={true}/>)
  fireEvent.click(screen.getByRole('button',{name:'Check connection'}))
  view.rerender(<ServiceDiagnostics key="b" db={{} as never} uid="b" online={true}/>)
  expect(signal?.aborted).toBe(true)
  fireEvent.click(screen.getByRole('button',{name:'Check connection'}))
  await waitFor(()=>expect(screen.getByRole('alert')).toHaveTextContent('Could not complete'))
  expect(screen.getByRole('button',{name:'Check connection'})).toBeEnabled()
 })
})
