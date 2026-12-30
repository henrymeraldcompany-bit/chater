import {render,screen,fireEvent,waitFor,act,cleanup} from '@testing-library/react'
import {describe,it,expect,vi,afterEach} from 'vitest'
import DateExportDialog from './DateExportDialog'
afterEach(cleanup)
describe('explicit date export dialog',()=>{
 it('validates before any query and submits only selected dates',async()=>{
  const onExport=vi.fn(async()=>true),onClose=vi.fn()
  render(<DateExportDialog onClose={onClose} onExport={onExport}/>)
  fireEvent.change(screen.getByLabelText('From date'),{target:{value:'2026-01-01'}})
  fireEvent.change(screen.getByLabelText('Through date'),{target:{value:'2026-02-01'}})
  expect(screen.getByRole('button',{name:'Download text'})).toBeDisabled()
  fireEvent.change(screen.getByLabelText('Through date'),{target:{value:'2026-01-31'}})
  expect(onExport).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'Download text'}))
  await waitFor(()=>expect(onClose).toHaveBeenCalledTimes(1))
  expect(onExport).toHaveBeenCalledWith({range:{from:'2026-01-01',through:'2026-01-31'},signal:expect.any(AbortSignal)})
 })
 it('aborts an in-flight request on cancel and ignores its late result',async()=>{
  let done!:(ok:boolean)=>void
  const onExport=vi.fn( (request:{signal:AbortSignal})=>{expect(request.signal.aborted).toBe(false);return new Promise<boolean>(resolve=>{done=resolve})}),onClose=vi.fn()
  render(<DateExportDialog onClose={onClose} onExport={onExport}/>)
  fireEvent.click(screen.getByRole('button',{name:'Download text'}))
  fireEvent.click(screen.getByRole('button',{name:'Cancel'}))
  expect(onExport.mock.calls[0][0].signal.aborted).toBe(true)
  await act(async()=>done(true))
  expect(onClose).toHaveBeenCalledTimes(1)
 })
})
