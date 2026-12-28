import {useEffect,useRef} from 'react'

const focusableSelector='button,input,select,textarea,a[href],area[href],audio[controls],video[controls],[contenteditable="true"],[tabindex]'
const activeDialogs:HTMLElement[]=[]
function available(element:HTMLElement){
 if(element.tabIndex<0||element.matches(':disabled')||element.closest('[hidden],[inert],[aria-hidden="true"]'))return false
 for(let node:HTMLElement|null=element;node;node=node.parentElement){
  const style=window.getComputedStyle(node)
  if(style.display==='none'||style.visibility==='hidden'||style.visibility==='collapse')return false
 }
 return true
}
function controls(root:HTMLElement){return Array.from(root.querySelectorAll<HTMLElement>(focusableSelector)).filter(available)}
function focus(element:HTMLElement){element.focus({preventScroll:true})}

/** Scoped keyboard focus for a modal. A nested viewer owns Tab until closed.
 * No document-wide inert changes (calls and account switches may replace it).
 * Restore only a still-present opener, and never steal a newer dialog's focus. */
export function useModalKeyboardFocus(enabled=true,initialSelector?:string,onEscape?:()=>void,returnTo?:HTMLElement|null){
 const root=useRef<HTMLElement>(null)
 const prior=useRef<{dialog:HTMLElement;previous:HTMLElement|null}|null>(null)
 const escapeRef=useRef(onEscape);escapeRef.current=onEscape
 const returnRef=useRef(returnTo);returnRef.current=returnTo
 useEffect(()=>{
  const dialog=root.current
  if(!enabled||!dialog)return
  const previous=prior.current?.dialog===dialog?prior.current.previous:returnRef.current??(document.activeElement instanceof HTMLElement?document.activeElement:null)
  prior.current={dialog,previous}
  activeDialogs.push(dialog)
  const initial=initialSelector?dialog.querySelector<HTMLElement>(initialSelector):null
  focus(initial&&available(initial)?initial:controls(dialog)[0]||dialog)
  const key=(event:KeyboardEvent)=>{
   if(event.defaultPrevented||activeDialogs.at(-1)!==dialog||!dialog.isConnected)return
   const active=document.activeElement
   // Other independently managed dialogs (e.g. incoming calls) take priority.
   const other=active instanceof HTMLElement?active.closest('[role="dialog"]'):null
   if(other&&other!==dialog&&!other.contains(dialog)&&!dialog.contains(other))return
   if(event.key==='Escape'&&escapeRef.current){
    event.preventDefault();event.stopImmediatePropagation();escapeRef.current();return
   }
   if(event.key!=='Tab'||event.altKey||event.ctrlKey||event.metaKey)return
   const items=controls(dialog),first=items[0],last=items.at(-1)
   if(!first||!last){event.preventDefault();focus(dialog);return}
   if(!items.includes(active as HTMLElement)||(event.shiftKey&&active===first)||(!event.shiftKey&&active===last)){
    event.preventDefault();focus(event.shiftKey?last:first)
   }
  }
  window.addEventListener('keydown',key,true)
  return()=>{
   window.removeEventListener('keydown',key,true)
   const index=activeDialogs.lastIndexOf(dialog)
   if(index>=0)activeDialogs.splice(index,1)
   const wasInside=dialog.contains(document.activeElement)||document.activeElement===document.body
   if(!wasInside)return
   queueMicrotask(()=>{
    if(activeDialogs.includes(dialog))return // React strict-effect replay, not a close.
    const current=document.activeElement
    if(current&&current!==document.body&&current.isConnected&&!dialog.contains(current))return
    const top=activeDialogs.at(-1)
    if(previous?.isConnected&&available(previous)&&(!top||top.contains(previous)))focus(previous)
    else if(top?.isConnected)focus(controls(top)[0]||top)
   })
  }
 },[enabled,initialSelector])
 return root
}

/** CSS scroll-behavior cannot override an explicit smooth scrollIntoView. */
export function preferredChatScroll():ScrollBehavior{
 return typeof window!=='undefined'&&typeof window.matchMedia==='function'&&window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'
}
