import {act,cleanup,fireEvent,render,screen,within} from '@testing-library/react'
import {afterEach,describe,expect,it,vi} from 'vitest'
import MediaReferenceAudit from './MediaReferenceAudit'
import {checkMediaReferences,type MediaReferenceAudit as Audit} from '../lib/mediaReferenceAudit'
vi.mock('../lib/mediaReferenceAudit',()=>({MEDIA_REFERENCE_KINDS:['current','mapped','publicMoment','review'],checkMediaReferences:vi.fn()}))
const row={scanned:1,partial:false,counts:{current:0,mapped:1,publicMoment:0,review:0}}
const result:Audit={profile:row,wallpaper:row,chats:{...row,partial:true},moments:{...row,counts:{current:0,mapped:0,publicMoment:1,review:0}},checkedAt:1,momentScope:'active',momentCutoff:1}
afterEach(()=>{cleanup();vi.clearAllMocks()})
describe('media reference audit panel',()=>{
 it('does not check until requested and labels partial and public historical results without addresses',async()=>{
  vi.mocked(checkMediaReferences).mockResolvedValueOnce(result)
  render(<MediaReferenceAudit db={{} as never} uid="a" online/>)
  expect(checkMediaReferences).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'Check media references'}))
  const panel=await screen.findByRole('status',{name:'Media reference results'})
  expect(panel).toHaveTextContent('More records exist')
  expect(within(panel).getAllByText('Public historical Moment reference')).toHaveLength(4)
  expect(panel).toHaveTextContent('not proof the file still exists')
  expect(panel).not.toHaveTextContent('https:')
 })
 it('defaults to active and only runs historical scope on explicit selection and check',async()=>{
  vi.mocked(checkMediaReferences).mockResolvedValueOnce(result).mockResolvedValueOnce({...result,momentScope:'historical',momentCutoff:null})
  render(<MediaReferenceAudit db={{} as never} uid="a" online/>)
  fireEvent.click(screen.getByRole('button',{name:'Check media references'}))
  expect(await screen.findByText('Active Moments at check start')).toBeInTheDocument()
  expect(vi.mocked(checkMediaReferences).mock.calls[0][3]).toBe('active')
  fireEvent.change(screen.getByRole('combobox',{name:'Moment records to check'}),{target:{value:'historical'}})
  expect(screen.queryByRole('status',{name:'Media reference results'})).not.toBeInTheDocument()
  expect(checkMediaReferences).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByRole('button',{name:'Check media references'}))
  expect(await screen.findByText('Historical Moment sample')).toBeInTheDocument()
  expect(screen.getByText(/Historical sample includes expired records/)).toBeInTheDocument()
  expect(vi.mocked(checkMediaReferences).mock.calls[1][3]).toBe('historical')
 })
 it('hides cancelled or switched-account results, and cannot check offline',async()=>{
  let resolve!:(r:Audit)=>void
  vi.mocked(checkMediaReferences).mockImplementationOnce(()=>new Promise(ok=>{resolve=ok}))
  const db={} as never
  const view=render(<MediaReferenceAudit db={db} uid="a" online/>)
  fireEvent.click(screen.getByRole('button',{name:'Check media references'}))
  fireEvent.click(screen.getByRole('button',{name:'Cancel check'}))
  expect(vi.mocked(checkMediaReferences).mock.calls[0][2]()).toBe(false)
  await act(async()=>resolve(result))
  expect(screen.queryByRole('status',{name:'Media reference results'})).not.toBeInTheDocument()
  vi.mocked(checkMediaReferences).mockResolvedValueOnce(result)
  fireEvent.click(screen.getByRole('button',{name:'Check media references'}))
  await screen.findByRole('status',{name:'Media reference results'})
  view.rerender(<MediaReferenceAudit db={db} uid="b" online={false}/>)
  expect(screen.queryByRole('status',{name:'Media reference results'})).not.toBeInTheDocument()
  expect(screen.getByRole('button',{name:'Check media references'})).toBeDisabled()
 })
})
