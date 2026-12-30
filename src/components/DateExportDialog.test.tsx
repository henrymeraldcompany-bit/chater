import {Timestamp} from 'firebase/firestore'
import type {DateExportRequest} from '../lib/exportDateRange'
import {InterfaceLanguageContext} from '../lib/interfaceLanguage'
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
  expect(onExport).toHaveBeenCalledWith({range:{from:'2026-01-01',through:'2026-01-31'},signal:expect.any(AbortSignal),page:{number:1},onPage:expect.any(Function)})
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

it('keeps French date export consistent and sends identical raw calendar dates',async()=>{
 const onExport=vi.fn(async()=>true),onClose=vi.fn()
 render(<InterfaceLanguageContext.Provider value="fr"><DateExportDialog onClose={onClose} onExport={onExport}/></InterfaceLanguageContext.Provider>)
 fireEvent.change(screen.getByLabelText('Date de début'),{target:{value:'2026-11-01'}})
 fireEvent.change(screen.getByLabelText('Date de fin'),{target:{value:'2026-11-03'}})
 fireEvent.click(screen.getByRole('button',{name:'Télécharger le texte'}))
 await waitFor(()=>expect(onClose).toHaveBeenCalledTimes(1))
 expect(onExport).toHaveBeenCalledWith({range:{from:'2026-11-01',through:'2026-11-03'},signal:expect.any(AbortSignal),page:{number:1},onPage:expect.any(Function)})
})

it('pages all dates explicitly, advances over empty hidden parts, and locks the scope',async()=>{
 const cursor={id:'last',stamp:new Timestamp(1780000000,1234)}
 const onExport=vi.fn(async (request:DateExportRequest)=>{
  request.onPage?.(request.page?.number===1?{next:cursor,count:0}:{count:5})
  return true
 })
 render(<DateExportDialog onClose={vi.fn()} onExport={onExport}/>)
 fireEvent.click(screen.getByRole('checkbox',{name:'All dates'}))
 expect(screen.queryByLabelText('From date')).not.toBeInTheDocument()
 fireEvent.click(screen.getByRole('button',{name:'Download text'}))
 await screen.findByText(/No visible messages in this part/)
 expect(onExport).toHaveBeenCalledTimes(1)
 expect(onExport.mock.calls[0][0].range).toBeUndefined()
 expect(screen.getByRole('checkbox',{name:'All dates'})).toBeDisabled()
 fireEvent.click(screen.getByRole('button',{name:'Download earlier part 2'}))
 await screen.findByText(/Prepared visible messages: 5/)
 expect(onExport.mock.calls[1][0].page).toEqual({number:2,after:cursor})
 expect(screen.queryByRole('button',{name:/Download earlier part/})).not.toBeInTheDocument()
})
