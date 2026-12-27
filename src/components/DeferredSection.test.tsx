import {lazy} from 'react'
import {afterEach,describe,expect,it,vi} from 'vitest'
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react'
import DeferredSection from './DeferredSection'
afterEach(()=>{cleanup();vi.restoreAllMocks()})
describe('deferred chat screens',()=>{
 it('keeps the app shell and call controls available while a route fetches, then shows the real route',async()=>{
  let resolve!:(module:{default:()=>React.JSX.Element})=>void
  const Dynamic=lazy(()=>new Promise<{default:()=>React.JSX.Element}>(r=>{resolve=r}))
  render(<><nav aria-label="Main navigation"><button>Chats</button></nav><DeferredSection label="Groups"><Dynamic/></DeferredSection><button>Answer call</button></>)
  expect(screen.getByRole('button',{name:'Answer call'})).toBeEnabled()
  expect(screen.getByRole('navigation',{name:'Main navigation'})).toBeInTheDocument()
  expect(screen.getByText('Loading groups…')).toBeInTheDocument()
  await act(async()=>resolve({default:()=> <div>Actual groups</div>}))
  expect(await screen.findByText('Actual groups')).toBeInTheDocument()
  expect(screen.queryByText('Loading groups…')).not.toBeInTheDocument()
 })
 it('lets an impatient user close a loading full-screen conversation without waiting for the import',()=>{
  const Dynamic=lazy(()=>new Promise(()=>{})),close=vi.fn()
  render(<><DeferredSection label="Conversation" onClose={close}><Dynamic/></DeferredSection><button>Answer call</button></>)
  expect(screen.getByRole('dialog',{name:'Loading Conversation'})).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Back to chats'}))
  expect(close).toHaveBeenCalledOnce()
  expect(screen.getByRole('button',{name:'Answer call'})).toBeInTheDocument()
 })
 it('isolates a failed chunk and provides explicit refresh guidance without crashing other app controls',async()=>{
  const log=vi.spyOn(console,'error').mockImplementation(()=>undefined)
  const Dynamic=lazy(()=>Promise.reject(Error('chunk unavailable')))
  render(<><DeferredSection label="Saved messages" onClose={()=>undefined}><Dynamic/></DeferredSection><button>Answer call</button></>)
  expect(await screen.findByText('Saved messages could not load')).toBeInTheDocument()
  expect(screen.getByRole('button',{name:'Refresh Chater'})).toBeEnabled()
  expect(screen.getByRole('button',{name:'Answer call'})).toBeEnabled()
  log.mockRestore()
 })
})
