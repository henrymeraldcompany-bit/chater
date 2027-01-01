import {InterfaceLanguageContext} from '../lib/interfaceLanguage'
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react'
import {afterEach,describe,expect,it,vi} from 'vitest'
import AccountClosureReadiness from './AccountClosureReadiness'
import {checkAccountClosureReadiness,CLOSURE_CHECK_WINDOW_MS} from '../lib/accountClosureReadiness'
vi.mock('../lib/accountClosureReadiness',()=>({checkAccountClosureReadiness:vi.fn(),CLOSURE_CHECK_WINDOW_MS:60000}))
const db={} as never
const result=()=>({closing:false,checked:2,partial:false,transferNames:['Example group'],transferCount:1,soleOwnerCount:0,memberCount:1,startedAt:Date.now()})
const props={db,uid:'alice',online:true,disabled:false,isCurrent:()=>true}
const check=()=>fireEvent.click(screen.getByRole('button',{name:'Check account readiness'}))
afterEach(()=>{cleanup();vi.clearAllMocks();vi.useRealTimers()})
describe('read-only deletion readiness panel',()=>{
 it('only checks explicitly and lists blockers without invoking deletion',async()=>{
  vi.mocked(checkAccountClosureReadiness).mockResolvedValueOnce(result())
  render(<form onSubmit={e=>{e.preventDefault();throw Error('Unexpected destructive form submission')}}><AccountClosureReadiness {...props}/></form>)
  expect(checkAccountClosureReadiness).not.toHaveBeenCalled();check()
  expect(await screen.findByRole('status',{name:'Account readiness results'})).toHaveTextContent('Example group')
  expect(screen.getByText(/Membership can change/)).toBeInTheDocument()
 })
 it('never presents an incomplete sample as ready',async()=>{
  vi.mocked(checkAccountClosureReadiness).mockResolvedValueOnce({...result(),partial:true,transferCount:0,transferNames:[]})
  render(<AccountClosureReadiness {...props}/>);check()
  expect(await screen.findByText(/incomplete check/)).toBeInTheDocument()
  expect(screen.queryByText(/No group ownership transfers/)).not.toBeInTheDocument()
 })
 it('clears on cancellation, switching and offline',async()=>{
  let resolve!:(r:ReturnType<typeof result>)=>void
  vi.mocked(checkAccountClosureReadiness).mockImplementationOnce(()=>new Promise(ok=>{resolve=ok}))
  const view=render(<AccountClosureReadiness {...props}/>);check()
  fireEvent.click(screen.getByRole('button',{name:'Cancel check'}))
  expect(vi.mocked(checkAccountClosureReadiness).mock.calls[0][2]()).toBe(false)
  await act(async()=>resolve(result()))
  expect(screen.queryByRole('status',{name:'Account readiness results'})).not.toBeInTheDocument()
  vi.mocked(checkAccountClosureReadiness).mockResolvedValueOnce(result());check()
  await screen.findByRole('status',{name:'Account readiness results'})
  view.rerender(<AccountClosureReadiness {...props} uid="bob" online={false}/>)
  expect(screen.queryByRole('status',{name:'Account readiness results'})).not.toBeInTheDocument()
  expect(screen.getByRole('button',{name:'Check account readiness'})).toBeDisabled()
 })
 it('expires at one minute and refuses a slow result without another read',async()=>{
  vi.useFakeTimers();vi.mocked(checkAccountClosureReadiness).mockResolvedValueOnce(result())
  render(<AccountClosureReadiness {...props}/>);await act(async()=>check())
  expect(screen.getByRole('status',{name:'Account readiness results'})).toBeInTheDocument()
  act(()=>vi.advanceTimersByTime(CLOSURE_CHECK_WINDOW_MS))
  expect(screen.queryByRole('status',{name:'Account readiness results'})).not.toBeInTheDocument()
  expect(screen.getByText(/Check expired/)).toBeInTheDocument()
  vi.mocked(checkAccountClosureReadiness).mockResolvedValueOnce({...result(),startedAt:Date.now()-60000})
  await act(async()=>check())
  expect(screen.queryByRole('status',{name:'Account readiness results'})).not.toBeInTheDocument()
  expect(checkAccountClosureReadiness).toHaveBeenCalledTimes(2)
 })
 it('shows recovery stage and removes stale readiness when confirmation begins',async()=>{
  vi.mocked(checkAccountClosureReadiness).mockResolvedValueOnce({...result(),closing:true})
  const view=render(<AccountClosureReadiness {...props}/>);check()
  expect(await screen.findByText(/Only sign-in deletion remains/)).toBeInTheDocument()
  view.rerender(<AccountClosureReadiness {...props} disabled/>)
  expect(screen.queryByRole('status',{name:'Account readiness results'})).not.toBeInTheDocument()
 })
})

it('offers French transfer instructions while preserving indistinguishable group names and no mutation',async()=>{
 vi.mocked(checkAccountClosureReadiness).mockResolvedValueOnce({...result(),transferCount:2,transferNames:['Même groupe','Même groupe']})
 render(<InterfaceLanguageContext.Provider value="fr"><AccountClosureReadiness {...props}/></InterfaceLanguageContext.Provider>)
 fireEvent.click(screen.getByRole('button',{name:'Vérifier avant la clôture du compte'}))
 const resultPanel=await screen.findByRole('status',{name:'Résultats de la vérification du compte'})
 expect(resultPanel).toHaveTextContent('Transférer d’abord la propriété')
 expect(screen.getAllByText('Même groupe')).toHaveLength(2)
 expect(resultPanel).toHaveTextContent('Paramètres du groupe → Membres → Transférer la propriété')
 expect(resultPanel).toHaveTextContent('vérifiez d’abord la liste des membres')
 expect(checkAccountClosureReadiness).toHaveBeenCalledTimes(1)
})
