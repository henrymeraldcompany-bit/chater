import {act,cleanup,fireEvent,render,screen} from '@testing-library/react'
import {afterEach,expect,it,vi} from 'vitest'
import DeviceStorageCheck from './DeviceStorageCheck'
import {checkDeviceStorage,mayRequestStorageProtection,requestStorageProtection,type DeviceStorageCheck as Result} from '../lib/deviceStorage'
vi.mock('../lib/deviceStorage',()=>({checkDeviceStorage:vi.fn(),mayRequestStorageProtection:vi.fn(()=>true),requestStorageProtection:vi.fn()}))
const sample:Result={estimate:{usage:1048576,quota:536870912},mode:'best-effort',shell:'matched',checkedAt:Date.now()}
afterEach(()=>{cleanup();vi.clearAllMocks()})
it('only checks explicitly, describes shared origin, and requests browser protection only by explicit second click',async()=>{
 vi.mocked(checkDeviceStorage).mockResolvedValueOnce(sample);vi.mocked(requestStorageProtection).mockResolvedValueOnce('persistent')
 render(<DeviceStorageCheck/>)
 expect(checkDeviceStorage).not.toHaveBeenCalled();expect(requestStorageProtection).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('button',{name:'Check device storage'}))
 expect(await screen.findByText(/Current app shell and entry files found/)).toBeInTheDocument()
 expect(screen.getByText(/Other apps on the same website origin/)).toBeInTheDocument()
 expect(screen.getByText(/1 MiB \/ 512 MiB/)).toBeInTheDocument()
 expect(requestStorageProtection).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('button',{name:'Request storage protection'}))
 expect(await screen.findByText(/Storage protection is now confirmed/)).toBeInTheDocument()
 expect(requestStorageProtection).toHaveBeenCalledTimes(1)
})
it('does not claim offline ready or browser protection when unavailable',async()=>{
 vi.mocked(checkDeviceStorage).mockResolvedValueOnce({...sample,mode:'unavailable',shell:'different-version',estimate:null})
 render(<DeviceStorageCheck/>);fireEvent.click(screen.getByRole('button',{name:'Check device storage'}))
 expect(await screen.findByText(/cached app shell does not match/)).toBeInTheDocument()
 expect(screen.getByText('Estimate unavailable')).toBeInTheDocument()
 expect(screen.queryByRole('button',{name:'Request storage protection'})).not.toBeInTheDocument()
})
it('shows denial truthfully and ignores a late result after account panel unmount',async()=>{
 vi.mocked(checkDeviceStorage).mockResolvedValueOnce(sample);vi.mocked(requestStorageProtection).mockResolvedValueOnce('best-effort')
 const {unmount}=render(<DeviceStorageCheck/>);fireEvent.click(screen.getByRole('button',{name:'Check device storage'}))
 fireEvent.click(await screen.findByRole('button',{name:'Request storage protection'}))
 expect(await screen.findByText(/Storage protection was not granted/)).toBeInTheDocument()
 unmount()
 let finish!:(r:Result)=>void
 vi.mocked(checkDeviceStorage).mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve}))
 const a=render(<DeviceStorageCheck/>);fireEvent.click(screen.getByRole('button',{name:'Check device storage'}));a.unmount()
 render(<DeviceStorageCheck/>);await act(async()=>finish(sample))
 expect(screen.queryByText(/Current app shell/)).not.toBeInTheDocument();expect(screen.getByRole('button',{name:'Check device storage'})).toBeEnabled()
 expect(mayRequestStorageProtection).toHaveBeenCalled()
})
