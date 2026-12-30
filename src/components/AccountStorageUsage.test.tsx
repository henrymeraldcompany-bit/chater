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
