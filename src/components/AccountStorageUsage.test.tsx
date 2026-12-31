import {act,cleanup,fireEvent,render,screen} from '@testing-library/react'
import {afterEach,expect,it,vi} from 'vitest'
import AccountStorageUsage from './AccountStorageUsage'
import {fetchAccountStorageUsage,type AccountStorageUsage as Usage} from '../lib/accountStorageUsage'
vi.mock('../lib/accountStorageUsage',async original=>({...await original<typeof import('../lib/accountStorageUsage')>(),fetchAccountStorageUsage:vi.fn()}))
afterEach(()=>{cleanup();vi.clearAllMocks()})
const usage:Usage={count:3,bytes:6144,categories:{attachments:{count:2,bytes:4096},moments:{count:1,bytes:2048},profile:{count:0,bytes:0},wallpapers:{count:0,bytes:0},groupAvatars:{count:0,bytes:0},other:{count:0,bytes:0}},checkedAt:Date.now(),partial:true}
it('requires an explicit read and labels bounded aggregate as a lower bound',async()=>{
 vi.mocked(fetchAccountStorageUsage).mockResolvedValueOnce(usage)
 render(<AccountStorageUsage uid="alice" online/>)
 expect(fetchAccountStorageUsage).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('button',{name:'Check storage usage'}))
 await screen.findByText('At least 6 KiB')
 expect(screen.getByText(/Partial result/)).toBeVisible()
 expect(screen.getByText('4 KiB · 2')).toBeVisible()
 expect(fetchAccountStorageUsage).toHaveBeenCalledTimes(1)
})
it('cancels without displaying another account or a late result',async()=>{
 let resolve!:(usage:Usage)=>void
 vi.mocked(fetchAccountStorageUsage).mockImplementationOnce(()=>new Promise(r=>{resolve=r}))
 const view=render(<AccountStorageUsage uid="alice" online/>)
 fireEvent.click(screen.getByRole('button',{name:'Check storage usage'}))
 const signal=vi.mocked(fetchAccountStorageUsage).mock.calls[0][1]
 view.rerender(<AccountStorageUsage uid="bob" online/>)
 expect(signal.aborted).toBe(true)
 await act(async()=>resolve(usage))
 expect(screen.queryByRole('status',{name:'Storage usage results'})).not.toBeInTheDocument()
 expect(screen.getByRole('button',{name:'Check storage usage'})).toBeEnabled()
})

it('requires a second explicit action for a bounded extended scan and replaces rather than adds totals',async()=>{
 const expanded={...usage,partial:false,pages:2,maxPages:5,startedAt:usage.checkedAt-20}
 vi.mocked(fetchAccountStorageUsage).mockResolvedValueOnce(usage).mockResolvedValueOnce(expanded)
 render(<AccountStorageUsage uid="alice" online/>)
 fireEvent.click(screen.getByRole('button',{name:'Check storage usage'}))
 await screen.findByText('At least 6 KiB')
 expect(fetchAccountStorageUsage).toHaveBeenCalledTimes(1)
 fireEvent.click(screen.getByRole('button',{name:'Check up to 5,000 objects'}))
 await screen.findByText(/Extended check: 2 of 5/)
 expect(fetchAccountStorageUsage).toHaveBeenLastCalledWith('alice',expect.any(AbortSignal),true)
 expect(screen.getByText('6 KiB')).toBeVisible()
 expect(screen.queryByRole('button',{name:'Check up to 5,000 objects'})).not.toBeInTheDocument()
})
it('preserves an earlier bounded result when extended check fails or is cancelled',async()=>{
 vi.mocked(fetchAccountStorageUsage).mockResolvedValueOnce(usage).mockRejectedValueOnce(Error('unavailable'))
 render(<AccountStorageUsage uid="alice" online/>)
 fireEvent.click(screen.getByRole('button',{name:'Check storage usage'}))
 await screen.findByText('At least 6 KiB')
 fireEvent.click(screen.getByRole('button',{name:'Check up to 5,000 objects'}))
 await screen.findByRole('alert')
 expect(screen.getByText('At least 6 KiB')).toBeVisible()
})
it('cancels the extended scan without replacing the previous result with a late response',async()=>{
 let finish!:(data:Usage)=>void
 vi.mocked(fetchAccountStorageUsage).mockResolvedValueOnce(usage).mockImplementationOnce(()=>new Promise(r=>{finish=r}))
 render(<AccountStorageUsage uid="alice" online/>)
 fireEvent.click(screen.getByRole('button',{name:'Check storage usage'}))
 await screen.findByText('At least 6 KiB')
 fireEvent.click(screen.getByRole('button',{name:'Check up to 5,000 objects'}))
 fireEvent.click(screen.getByRole('button',{name:'Cancel check'}))
 expect(vi.mocked(fetchAccountStorageUsage).mock.calls[1][1].aborted).toBe(true)
 await act(async()=>finish({...usage,partial:false,pages:2,maxPages:5}))
 expect(screen.getByText('At least 6 KiB')).toBeVisible()
 expect(screen.queryByText(/Extended check/)).not.toBeInTheDocument()
})
