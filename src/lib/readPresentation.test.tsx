import {act,cleanup,render,waitFor} from '@testing-library/react'
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest'
import {useRef} from 'react'
import {commitReadReceipt,isMessagePresented,useReadPresentation} from './readPresentation'
import {runTransaction} from 'firebase/firestore'
vi.mock('firebase/firestore',()=>({doc:vi.fn((...parts:unknown[])=>({parts})),runTransaction:vi.fn()}))

const makeRect=(x:number,y:number,w:number,h:number)=>new DOMRect(x,y,w,h)
describe('read presentation and monotonic advancement',()=>{
 let root:HTMLElement,row:HTMLElement,overlay:HTMLElement
 let rowRect:DOMRect,hit:Element|null
 let originalHit:PropertyDescriptor|undefined
 beforeEach(()=>{
  document.body.innerHTML=''
  root=document.createElement('div');row=document.createElement('article');overlay=document.createElement('div')
  root.append(row);document.body.append(root)
  rowRect=makeRect(20,200,200,80);hit=row
  vi.spyOn(root,'getBoundingClientRect').mockReturnValue(makeRect(0,100,360,400))
  vi.spyOn(row,'getBoundingClientRect').mockImplementation(()=>rowRect)
  originalHit=Object.getOwnPropertyDescriptor(document,'elementFromPoint')
  Object.defineProperty(document,'elementFromPoint',{configurable:true,value:()=>hit})
  vi.spyOn(document,'visibilityState','get').mockReturnValue('visible')
 })
 afterEach(()=>{
  cleanup();root.remove();overlay.remove();vi.restoreAllMocks()
  if(originalHit)Object.defineProperty(document,'elementFromPoint',originalHit);else Reflect.deleteProperty(document,'elementFromPoint')
 })
 it('requires meaningful clipped row exposure and actual hit testing, not a near-bottom flag',()=>{
  expect(isMessagePresented(root,row)).toBe(true)
  rowRect=makeRect(20,490,200,80)
  expect(isMessagePresented(root,row)).toBe(false)
  rowRect=makeRect(20,420,200,80)
  expect(isMessagePresented(root,row)).toBe(true)
  hit=overlay;expect(isMessagePresented(root,row)).toBe(false)
  hit=row;root.setAttribute('aria-hidden','true');expect(isMessagePresented(root,row)).toBe(false)
  root.removeAttribute('aria-hidden')
  overlay.className='private-media-viewer';document.body.append(overlay)
  vi.spyOn(overlay,'getBoundingClientRect').mockReturnValue(makeRect(0,0,360,650))
  expect(isMessagePresented(root,row)).toBe(false)
  overlay.remove();expect(isMessagePresented(root,row)).toBe(true)
 })
 it('cancels a stale scheduled check after a thread/account switch, and never repeats a successful write',async()=>{
  const spy=vi.fn(async(scope:string,id:string)=>!!scope&&!!id)
  function Fixture({scope,id,enabled}:{scope:string;id:string;enabled:boolean}){
   const thread=useRef<HTMLDivElement|null>(null)
   useReadPresentation({thread,scopeKey:scope,messageId:id,enabled,onPresented:()=>spy(scope,id)})
   return <div ref={thread}><article data-message-id={id}>Fixture</article></div>
  }
  // Old thread exists and schedules its first check; immediately switch before frame.
  const view=render(<Fixture scope="account-a" id="old" enabled/>)
  view.rerender(<Fixture scope="account-b" id="new" enabled/>)
  const actual=view.container.querySelector('article')!,actualRoot=actual.parentElement!
  vi.spyOn(actualRoot,'getBoundingClientRect').mockReturnValue(makeRect(0,100,360,400))
  vi.spyOn(actual,'getBoundingClientRect').mockReturnValue(makeRect(20,200,200,80))
  hit=actual
  await waitFor(()=>expect(spy).toHaveBeenCalledWith('account-b','new'))
  act(()=>{window.dispatchEvent(new Event('resize'));document.dispatchEvent(new Event('visibilitychange'))})
  await act(async()=>{await new Promise(resolve=>setTimeout(resolve,60))})
  expect(spy).toHaveBeenCalledTimes(1)
 })
 it('retries failed synchronization on reconnection only if the row is still visible',async()=>{
  const spy=vi.fn(async()=>true).mockResolvedValueOnce(false)
  function Fixture(){const thread=useRef<HTMLDivElement|null>(null);useReadPresentation({thread,scopeKey:'reader',messageId:'row',enabled:true,onPresented:spy});return <div ref={thread}><article data-message-id="row">Fixture</article></div>}
  const view=render(<Fixture/>),actual=view.container.querySelector('article')!,actualRoot=actual.parentElement!
  vi.spyOn(actualRoot,'getBoundingClientRect').mockReturnValue(makeRect(0,100,360,400));vi.spyOn(actual,'getBoundingClientRect').mockReturnValue(makeRect(20,200,200,80));hit=actual
  await waitFor(()=>expect(spy).toHaveBeenCalledTimes(1))
  hit=overlay;act(()=>window.dispatchEvent(new Event('online')));await act(async()=>{await new Promise(resolve=>setTimeout(resolve,50))});expect(spy).toHaveBeenCalledTimes(1)
  hit=actual;act(()=>window.dispatchEvent(new Event('online')));await waitFor(()=>expect(spy).toHaveBeenCalledTimes(2))
  act(()=>window.dispatchEvent(new Event('online')));await act(async()=>{await new Promise(resolve=>setTimeout(resolve,50))});expect(spy).toHaveBeenCalledTimes(2)
 })
 it('transaction does not lower a newer read watermark or overwrite other presence fields',async()=>{
  const writes=vi.fn(),db={} as never
  vi.mocked(runTransaction).mockImplementation((async(_db:unknown,fn:(tx:unknown)=>Promise<void>)=>fn({get:async()=>({data:()=>({readAt:200})}),set:writes})) as never)
  await commitReadReceipt(db,'conversations','thread','alice',{id:'old',createdAt:100})
  expect(writes).not.toHaveBeenCalled()
  await commitReadReceipt(db,'groups','group','alice',{id:'new',createdAt:300})
  expect(writes).toHaveBeenCalledWith(expect.objectContaining({parts:expect.arrayContaining(['groups','group','presence','alice'])}),{readAt:300,readMessageId:'new'},{merge:true})
 })
})
