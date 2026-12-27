import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,describe,expect,it,vi} from 'vitest'
import QuickChatLists,{listTargetDraft} from './QuickChatLists'
import {saveChatList} from '../lib/chatLists'
vi.mock('../lib/chatLists',async original=>({...await original<typeof import('../lib/chatLists')>(),saveChatList:vi.fn(async()=>{})}))
const first={id:'0',key:'k1',revision:1,name:'Family',peerUids:['bob','other'],groupIds:['g1']}
const second={id:'1',key:'k2',revision:4,name:'School',peerUids:['cara'],groupIds:['g2']}
const props=()=>({db:{} as never,uid:'alice',target:{kind:'peer' as const,id:'bob',name:'Bob'},available:true,lists:[first,second],ready:true,notice:'',onRetry:vi.fn(),onClose:vi.fn()})
afterEach(()=>{cleanup();vi.resetAllMocks();vi.mocked(saveChatList).mockImplementation(async()=>{})})
describe('quick private list assignment',()=>{
 it('preserves every unrelated selection, typed IDs and current schema',()=>{
  expect(listTargetDraft(first,{kind:'group',id:'g1',name:'Group'},false)).toEqual({name:'Family',peerUids:['bob','other'],groupIds:[]})
  expect(listTargetDraft(first,{kind:'group',id:'bob',name:'Group'},true)).toEqual({name:'Family',peerUids:['bob','other'],groupIds:['g1','bob']})
  expect(listTargetDraft(second,{kind:'peer',id:'bob',name:'Bob'},true)).toEqual({name:'School',peerUids:['cara','bob'],groupIds:['g2']})
 })
 it('changes one exact observed list and waits for confirmed revision before any subsequent change',async()=>{
  const p=props();const view=render(<QuickChatLists {...p}/>)
  fireEvent.click(screen.getByRole('button',{name:'Add to School'}))
  await waitFor(()=>expect(saveChatList).toHaveBeenCalledWith(p.db,'alice','1',second,{name:'School',peerUids:['cara','bob'],groupIds:['g2']},expect.any(Function)))
  expect(await screen.findByText('Added to School.')).toBeInTheDocument()
  expect(screen.getByRole('button',{name:'Remove from Family'})).toBeDisabled()
  view.rerender(<QuickChatLists {...p} lists={[first,{...second,revision:5,peerUids:['cara','bob']}]}/>)
  expect(screen.getByRole('button',{name:'Remove from School'})).toBeEnabled()
  fireEvent.click(screen.getByRole('button',{name:'Remove from Family'}))
  await waitFor(()=>expect(saveChatList).toHaveBeenLastCalledWith(p.db,'alice','0',first,{name:'Family',peerUids:['other'],groupIds:['g1']},expect.any(Function)))
 })
 it('blocks adding to a full list, still allows deliberate removal',()=>{
  const p=props();render(<QuickChatLists {...p} lists={[{...first,peerUids:['bob',...Array.from({length:29},(_,i)=>'p'+i)],groupIds:[]},{...second,peerUids:Array.from({length:30},(_,i)=>'p'+i),groupIds:[]}]}/>)
  expect(screen.getByRole('button',{name:'Add to School'})).toBeDisabled()
  expect(screen.getByRole('button',{name:'Remove from Family'})).toBeEnabled()
 })
 it('shows no choices unless lists and target are verified, cancels in-flight writes on unavailable or unmounted target',async()=>{
  const p=props(),view=render(<QuickChatLists {...p} ready={false}/>)
  expect(screen.queryByRole('button',{name:'Add to School'})).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Retry'}));expect(p.onRetry).toHaveBeenCalled()
  view.rerender(<QuickChatLists {...p}/>)
  let release:()=>void=()=>{}
  vi.mocked(saveChatList).mockImplementationOnce(async(_db,_uid,_id,_list,_draft,active)=>{await new Promise<void>(r=>{release=r});expect(active()).toBe(false);throw Error('Account or panel changed.')})
  fireEvent.click(screen.getByRole('button',{name:'Add to School'}))
  view.rerender(<QuickChatLists {...p} available={false}/>)
  expect(screen.queryByRole('button',{name:'Add to School'})).not.toBeInTheDocument()
  await act(async()=>release())
  expect(screen.getByRole('alert')).toHaveTextContent('Could not update')
  view.rerender(<QuickChatLists {...p}/>)
  expect(screen.getByRole('button',{name:'Add to School'})).toBeEnabled()
  vi.mocked(saveChatList).mockRejectedValueOnce(Error('List changed on another device.'))
  fireEvent.click(screen.getByRole('button',{name:'Add to School'}))
  expect(await screen.findByRole('alert')).toHaveTextContent('Review its current selection')
  expect(screen.getByRole('button',{name:'Add to School'})).toBeEnabled()
 })
})
