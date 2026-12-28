import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,describe,expect,it,vi} from 'vitest'
import {StrictMode,useState} from 'react'
import {useModalKeyboardFocus,preferredChatScroll} from './modalKeyboardFocus'

function Inner({onClose}:{onClose:()=>void}){
 const ref=useModalKeyboardFocus(true,'[aria-label="Inner close"]',onClose)
 return <section ref={ref} role="dialog" aria-label="Inner" tabIndex={-1}>
  <button aria-label="Inner close" onClick={onClose}>Close</button>
  <button disabled>Unavailable</button><button hidden>Hidden</button>
  <button>Last inner</button>
 </section>
}
function Outer({onClose}:{onClose:()=>void}){
 const [inner,setInner]=useState(false)
 const ref=useModalKeyboardFocus(true,undefined,onClose)
 return <section ref={ref} role="dialog" aria-label="Outer" tabIndex={-1}>
  <button onClick={onClose}>Close outer</button>
  <button onClick={()=>setInner(true)}>Open inner</button>
  {inner&&<Inner onClose={()=>setInner(false)}/>}
 </section>
}
function Fixture(){
 const [open,setOpen]=useState(false)
 return <><button onClick={()=>setOpen(true)}>Open dialog</button><button>Outside</button>{open&&<Outer onClose={()=>setOpen(false)}/>}</>
}
describe('Modal keyboard focus',()=>{
 afterEach(()=>{cleanup();vi.unstubAllGlobals()})
 it('wraps both directions between visible enabled controls, and returns to opener on Escape',async()=>{
  render(<Fixture/>)
  const opener=screen.getByText('Open dialog');opener.focus();fireEvent.click(opener)
  expect(screen.getByText('Close outer')).toHaveFocus()
  fireEvent.keyDown(window,{key:'Tab',shiftKey:true})
  expect(screen.getByText('Open inner')).toHaveFocus()
  fireEvent.keyDown(window,{key:'Tab'})
  expect(screen.getByText('Close outer')).toHaveFocus()
  fireEvent.keyDown(window,{key:'Escape'})
  await waitFor(()=>expect(opener).toHaveFocus())
 })
 it('preserves the original opener through React StrictMode effect replay',async()=>{
  const view=render(<StrictMode><Fixture/></StrictMode>)
  const opener=screen.getByText('Open dialog');opener.focus();fireEvent.click(opener)
  await act(async()=>{})
  expect(screen.getByText('Close outer')).toHaveFocus()
  fireEvent.keyDown(window,{key:'Escape'})
  await waitFor(()=>expect(opener).toHaveFocus())
  view.unmount()
 })
 it('nested modal owns focus and skips disabled/hidden items; closing restores parent control',async()=>{
  render(<Fixture/>)
  const opener=screen.getByText('Open dialog');opener.focus();fireEvent.click(opener)
  const openInner=screen.getByText('Open inner');openInner.focus();fireEvent.click(openInner)
  expect(screen.getByLabelText('Inner close')).toHaveFocus()
  fireEvent.keyDown(window,{key:'Tab',shiftKey:true})
  expect(screen.getByText('Last inner')).toHaveFocus()
  fireEvent.keyDown(window,{key:'Tab'})
  expect(screen.getByLabelText('Inner close')).toHaveFocus()
  fireEvent.keyDown(window,{key:'Escape'})
  expect(screen.queryByRole('dialog',{name:'Inner'})).toBeNull()
  await waitFor(()=>expect(openInner).toHaveFocus())
  expect(screen.getByRole('dialog',{name:'Outer'})).toBeInTheDocument()
 })
 it('does not interrupt another independently managed dialog',()=>{
  render(<Fixture/>)
  const opener=screen.getByText('Open dialog');opener.focus();fireEvent.click(opener)
  const other=document.createElement('section');other.setAttribute('role','dialog')
  const control=document.createElement('button');other.append(control);document.body.append(other)
  try{control.focus();expect(fireEvent.keyDown(window,{key:'Tab'})).toBe(true);expect(control).toHaveFocus();expect(fireEvent.keyDown(window,{key:'Escape'})).toBe(true);expect(screen.getByRole('dialog',{name:'Outer'})).toBeInTheDocument()}finally{other.remove()}
 })
 it('respects a changed OS reduced-motion setting for explicit scrolling',()=>{
  let reduced=false
  vi.stubGlobal('matchMedia',vi.fn(()=>({matches:reduced})))
  expect(preferredChatScroll()).toBe('smooth')
  reduced=true;expect(preferredChatScroll()).toBe('instant')
 })
 it('does not steal focus from a newly opened modal after cleanup',async()=>{
  const view=render(<Fixture/>)
  const opener=screen.getByText('Open dialog');opener.focus();fireEvent.click(opener)
  const outside=screen.getByText('Outside')
  fireEvent.keyDown(window,{key:'Escape'})
  outside.focus()
  await act(async()=>{})
  expect(outside).toHaveFocus()
  view.unmount()
 })
})
