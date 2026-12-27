import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,describe,expect,it,vi} from 'vitest'
import ChatListsPanel from './ChatListsPanel'
import {saveChatList,removeChatList} from '../lib/chatLists'
vi.mock('../lib/chatLists',async original=>({...await original<typeof import('../lib/chatLists')>(),saveChatList:vi.fn(async()=>{}),removeChatList:vi.fn(async()=>{})}))
const list={id:'0',key:'key1',revision:1,name:'School',peerUids:['bob','missing']}
const peers=[{uid:'bob',name:'Bob',username:'b',archived:false},{uid:'cara',name:'Cara',username:'c',archived:true}]
const make=()=>({db:{} as never,uid:'alice',lists:[list],ready:true,notice:'',selected:null,onSelect:vi.fn(),peers,onRetry:vi.fn()})
afterEach(()=>{cleanup();vi.clearAllMocks()})
describe('My lists',()=>{
 it('selects a named filter, edits exact private list, retains unavailable members and indicates archived policy',async()=>{
  const props=make();render(<ChatListsPanel {...props}/>)
  fireEvent.click(screen.getByRole('button',{name:'School'}));expect(props.onSelect).toHaveBeenCalledWith('key1')
  fireEvent.click(screen.getByRole('button',{name:'My lists'}))
  expect(screen.getByText(/Archived chats stay in Archived/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Edit School'}))
  expect(screen.getByText(/1 unavailable selections retained/)).toBeInTheDocument()
  expect(screen.getByRole('checkbox',{name:/Bob/})).toBeChecked()
  fireEvent.change(screen.getByLabelText('List name'),{target:{value:'Friends'}})
  fireEvent.click(screen.getByRole('checkbox',{name:/Cara/}))
  fireEvent.click(screen.getByRole('button',{name:'Save list'}))
  await waitFor(()=>expect(saveChatList).toHaveBeenCalledWith(props.db,'alice','0',list,{name:'Friends',peerUids:['bob','missing','cara'],groupIds:[]},expect.any(Function)))
 })
 it('includes groups only with verified membership, retains inaccessible group ids and separates typed selections',async()=>{
  const props={...make(),lists:[{...list,groupIds:['g1','gone']}],groups:[{id:'g1',name:'Class'},{id:'bob',name:'Bob group'}],groupsReady:true}
  const {rerender}=render(<ChatListsPanel {...props}/>)
  fireEvent.click(screen.getByRole('button',{name:'My lists'}))
  fireEvent.click(screen.getByRole('button',{name:'Edit School'}))
  expect(screen.getByRole('checkbox',{name:/Class/})).toBeChecked()
  expect(screen.getByText(/1 unavailable group selections retained/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('checkbox',{name:/Bob group/}))
  rerender(<ChatListsPanel {...props} groupsReady={false}/>)
  expect(screen.queryByRole('checkbox',{name:/Class/})).not.toBeInTheDocument()
  expect(screen.queryByRole('button',{name:'Remove unavailable groups'})).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Save list'}))
  await waitFor(()=>expect(saveChatList).toHaveBeenCalledWith(props.db,'alice','0',props.lists[0],{name:'School',peerUids:['bob','missing'],groupIds:['g1','gone','bob']},expect.any(Function)))
 })
 it('enforces a combined 30-item selection cap',()=>{
  const props={...make(),lists:[{...list,peerUids:Array.from({length:29},(_,i)=>'p'+i),groupIds:['g1']}],groups:[{id:'g1',name:'Class'},{id:'g2',name:'Other group'}],groupsReady:true}
  render(<ChatListsPanel {...props}/>)
  fireEvent.click(screen.getByRole('button',{name:'My lists'}))
  fireEvent.click(screen.getByRole('button',{name:'Edit School'}))
  expect(screen.getByText('30 of 30 selected')).toBeInTheDocument()
  expect(screen.getByRole('checkbox',{name:/Other group/})).toBeDisabled()
  fireEvent.click(screen.getByRole('checkbox',{name:/Class/}))
  expect(screen.getByRole('checkbox',{name:/Other group/})).toBeEnabled()
  fireEvent.click(screen.getByRole('checkbox',{name:/Other group/}))
  expect(screen.getByText('30 of 30 selected')).toBeInTheDocument()
 })
 it('requires deliberate delete and never modifies chats',async()=>{
  const props={...make(),selected:'key1'};render(<ChatListsPanel {...props}/>)
  fireEvent.click(screen.getByRole('button',{name:'My lists'}))
  fireEvent.click(screen.getByRole('button',{name:'Delete School'}))
  expect(removeChatList).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'Cancel'}))
  expect(removeChatList).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'Delete School'}))
  fireEvent.click(screen.getByRole('button',{name:'Delete list'}))
  await waitFor(()=>expect(removeChatList).toHaveBeenCalledWith(props.db,'alice',list,expect.any(Function)))
  expect(props.onSelect).toHaveBeenCalledWith(null)
 })
 it('demands verified sync before showing private names or enabling edits',()=>{
  const props={...make(),ready:false,notice:'Offline'}
  render(<ChatListsPanel {...props}/>)
  expect(screen.queryByRole('button',{name:'School'})).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'My lists'}))
  expect(screen.queryByRole('button',{name:'New list'})).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Retry'}));expect(props.onRetry).toHaveBeenCalled()
 })
})
