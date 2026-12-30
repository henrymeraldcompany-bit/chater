import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react'
import MyReports from './MyReports'
import {fetchMyReports,type MyReportPage} from '../lib/myReports'
const h=vi.hoisted(()=>({auth:{currentUser:{uid:'alice',emailVerified:true}}}))
vi.mock('firebase/auth',()=>({getAuth:()=>h.auth}))
vi.mock('../lib/firebase',()=>({firebaseApp:{}}))
vi.mock('../lib/myReports',()=>({fetchMyReports:vi.fn()}))
const db={} as never
const result:MyReportPage={rows:[{id:'r',reason:'Spam or scam',at:1000,status:'submitted'}],next:'r'}
beforeEach(()=>{vi.resetAllMocks();h.auth.currentUser={uid:'alice',emailVerified:true};vi.mocked(fetchMyReports).mockResolvedValue(result)})
afterEach(cleanup)
it('only fetches by explicit action and shows a submitted receipt without promising review',async()=>{
 render(<MyReports db={db} uid="alice"/>)
 expect(fetchMyReports).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('button',{name:'View my reports'}))
 expect(await screen.findByText('Submitted · review status unavailable')).toBeInTheDocument()
 fireEvent.click(screen.getByRole('button',{name:'Next page'}))
 await screen.findByText(/Page 2/)
 expect(fetchMyReports).toHaveBeenLastCalledWith(db,'alice',undefined,'r',expect.any(Function))
})
it('clears old report data when account or scope changes, including a delayed response',async()=>{
 let resolve!:(p:MyReportPage)=>void
 vi.mocked(fetchMyReports).mockReturnValueOnce(new Promise(r=>{resolve=r}))
 const {rerender}=render(<MyReports db={db} uid="alice"/>)
 fireEvent.click(screen.getByRole('button',{name:'View my reports'}))
 h.auth.currentUser={uid:'bob',emailVerified:true}
 rerender(<MyReports db={db} uid="bob"/>)
 await act(async()=>resolve(result))
 expect(screen.queryByText('Spam or scam')).not.toBeInTheDocument()
 expect(screen.getByRole('button',{name:'View my reports'})).toBeInTheDocument()
})
it('clears receipts on close and never displays a failed refresh as an empty verified page',async()=>{
 render(<MyReports db={db} uid="alice" groupId="g"/>)
 fireEvent.click(screen.getByRole('button',{name:'View my reports'}))
 await screen.findByText('Spam or scam')
 vi.mocked(fetchMyReports).mockRejectedValueOnce(Error('permission denied'))
 fireEvent.click(screen.getByRole('button',{name:'Refresh reports'}))
 expect(await screen.findByRole('alert')).toHaveTextContent('Could not confirm')
 expect(screen.queryByText('Spam or scam')).not.toBeInTheDocument()
 expect(screen.queryByText(/No reports found/)).not.toBeInTheDocument()
 fireEvent.click(screen.getByRole('button',{name:'Close report history'}))
 expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

it('opens a separate Moment receipt panel only on request',async()=>{
 render(<><MyReports db={db} uid="alice"/><MyReports db={db} uid="alice" moments/></>)
 expect(fetchMyReports).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('button',{name:'View my Moment reports'}))
 expect(await screen.findByText('Submitted · review status unavailable')).toBeInTheDocument()
 expect(fetchMyReports).toHaveBeenCalledWith(db,'alice',undefined,null,expect.any(Function),true)
 expect(screen.getByRole('button',{name:'View my reports'})).toBeInTheDocument()
})
