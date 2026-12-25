import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,describe,expect,it,vi} from 'vitest'
import GroupsScreen from './GroupsScreen'
import {changeGroupAvatar} from '../lib/groupAvatar'
import {uploadPrivateAttachment} from '../lib/attachments'
const f=vi.hoisted(()=>({set:vi.fn(),update:vi.fn(),messages:[] as Array<{id:string;data:()=>unknown}>,pin:null as null|{messageId:string;pinnedBy:string;pinnedAt:number}}))
vi.mock('../lib/groupAvatar',()=>({isGroupAvatarKey:(v:unknown)=>typeof v==='string'&&v.length===40,fetchGroupAvatar:vi.fn(),changeGroupAvatar:vi.fn(async()=>undefined)}))
vi.mock('./GroupInviteLinks',()=>({GroupInviteLinks:()=>null}))
vi.mock('../lib/firebase',()=>({firestoreDb:{}}))
vi.mock('../lib/attachments',()=>({ATTACHMENT_LIMIT:10485760,ATTACHMENT_EXTENSIONS:['txt'],supportedAttachmentName:(name:string)=>name.endsWith('.txt'),uploadPrivateAttachment:vi.fn(async()=>({ticketId:'qa-ticket',name:'qa.txt',mime:'text/plain',size:4})),fetchPrivateAttachment:vi.fn(),fileSizeLabel:()=> '4 B'}))
vi.mock('firebase/firestore',()=>({
 collection:vi.fn((...path:unknown[])=>({path})),doc:vi.fn((...path:unknown[])=>({path,id:'fixture-message'})),query:vi.fn((...path:unknown[])=>({path})),where:vi.fn(),orderBy:vi.fn(),limit:vi.fn(),serverTimestamp:vi.fn(()=> 'SERVER_TIMESTAMP'),setDoc:vi.fn(async()=>undefined),
 onSnapshot:vi.fn((ref:unknown,options:unknown,callback?:(s:unknown)=>void)=>{
  const next=typeof options==='function'?options:callback!,key=JSON.stringify(ref)
  if(key.includes('pins')){next({metadata:{fromCache:false,hasPendingWrites:false},exists:()=>!!f.pin,data:()=>f.pin});return vi.fn()}
  next({metadata:{fromCache:false,hasPendingWrites:false},docs:key.includes('messages')?f.messages:key.includes('presence')||key.includes('groupInvites')||key.includes('polls')||key.includes('events')?[]:[{id:'test-group',data:()=>({name:'Test group',ownerId:'alice',memberIds:['alice','bob'],adminIds:['alice']})}]});return vi.fn()
 }),
 getDoc:vi.fn(async(ref:{path:unknown[]})=>({exists:()=>true,data:()=>({displayName:ref.path.at(-1)==='bob'?'QA Bobby':'QA Alice',username:ref.path.at(-1)==='bob'?'bobby':'alice'})})),
 runTransaction:vi.fn(async(_db:unknown,fn:(tx:unknown)=>Promise<void>)=>fn({get:async()=>({data:()=>({memberIds:['alice','bob']})}),set:f.set,update:f.update})),
 addDoc:vi.fn(),arrayUnion:vi.fn(),arrayRemove:vi.fn(),deleteDoc:vi.fn(),deleteField:vi.fn(),updateDoc:vi.fn(),writeBatch:vi.fn()
}))
describe('Group media composer',()=>{
 afterEach(()=>{cleanup();vi.clearAllMocks();f.messages=[];f.pin=null})
 it('only offers an actual group photo upload to a group admin',async()=>{
  const view=render(<GroupsScreen uid="bob"/>)
  fireEvent.click(await screen.findByRole('button',{name:'Open group Test group'}))
  fireEvent.click(screen.getByRole('button',{name:'Group settings'}))
  expect(screen.queryByLabelText('Choose group photo')).not.toBeInTheDocument()
  view.unmount()
  render(<GroupsScreen uid="alice"/>)
  fireEvent.click(await screen.findByRole('button',{name:'Open group Test group'}))
  fireEvent.click(screen.getByRole('button',{name:'Group settings'}))
  const photo=new File(['sample'],'photo.png',{type:'image/png'})
  fireEvent.change(screen.getByLabelText('Choose group photo'),{target:{files:[photo]}})
  await waitFor(()=>expect(changeGroupAvatar).toHaveBeenCalledWith('alice','test-group',photo,'',expect.any(AbortSignal)))
  expect(await screen.findByText('Group photo updated.')).toBeInTheDocument()
 })
 it('opens group polls from the conversation and returns without changing the draft',async()=>{
  render(<GroupsScreen uid="alice"/>)
  fireEvent.click(await screen.findByRole('button',{name:'Open group Test group'}))
  fireEvent.change(screen.getByRole('textbox',{name:'Group message'}),{target:{value:'Keep this draft'}})
  fireEvent.click(screen.getByRole('button',{name:'Group polls'}))
  expect(screen.getByRole('region',{name:'Group polls'})).toBeInTheDocument()
  expect(screen.getByRole('button',{name:'Create poll'})).toBeEnabled()
  fireEvent.click(screen.getByRole('button',{name:'Close group polls'}))
  expect(screen.getByRole('textbox',{name:'Group message'})).toHaveValue('Keep this draft')
 })
 it('opens events via group settings and returns to the preserved composer',async()=>{
  render(<GroupsScreen uid="alice"/>)
  fireEvent.click(await screen.findByRole('button',{name:'Open group Test group'}))
  fireEvent.change(screen.getByRole('textbox',{name:'Group message'}),{target:{value:'Draft'}})
  fireEvent.click(screen.getByRole('button',{name:'Group settings'}))
  fireEvent.click(screen.getByRole('button',{name:'Group events'}))
  expect(screen.getByRole('region',{name:'Group events'})).toBeInTheDocument()
  expect(screen.getByRole('button',{name:'Create event'})).toBeEnabled()
  fireEvent.click(screen.getByRole('button',{name:'Close group events'}))
  expect(screen.getByRole('textbox',{name:'Group message'})).toHaveValue('Draft')
 })
 it('opens the group shared media browser from group settings',async()=>{
  render(<GroupsScreen uid="alice"/>)
  fireEvent.click(await screen.findByRole('button',{name:'Open group Test group'}))
  fireEvent.click(screen.getByRole('button',{name:'Group settings'}))
  fireEvent.click(screen.getByRole('button',{name:'Media, links, and docs'}))
  expect(screen.getByRole('dialog',{name:'Media, links, and docs'})).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Close media browser'}))
  expect(screen.queryByRole('dialog',{name:'Media, links, and docs'})).not.toBeInTheDocument()
  expect(screen.getByRole('textbox',{name:'Group message'})).toBeInTheDocument()
 })
 it('renders shared group pins to members but only permits administrators to manage them',async()=>{
  f.messages=[{id:'one',data:()=>({senderId:'alice',text:'Group notice',createdAt:Date.now()-5000})}]
  f.pin={messageId:'one',pinnedBy:'alice',pinnedAt:Date.now()}
  const member=render(<GroupsScreen uid="bob"/>)
  fireEvent.click(await screen.findByRole('button',{name:'Open group Test group'}))
  expect(screen.getByRole('region',{name:'Pinned message'})).toBeInTheDocument()
  expect(screen.queryByRole('button',{name:'Unpin shared message'})).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Group message actions'}))
  expect(screen.queryByRole('button',{name:'Unpin message'})).not.toBeInTheDocument()
  member.unmount()
  render(<GroupsScreen uid="alice"/>)
  fireEvent.click(await screen.findByRole('button',{name:'Open group Test group'}))
  expect(screen.getByRole('button',{name:'Unpin shared message'})).toBeEnabled()
  fireEvent.click(screen.getByRole('button',{name:'Group message actions'}))
  expect(screen.getByRole('button',{name:'Unpin message'})).toBeEnabled()
 })
 it('suggests known group members, inserts at the cursor and sends a normal text message',async()=>{
  f.messages=[{id:'one',data:()=>({senderId:'bob',text:'Hello @alice, not mail@alice',createdAt:Date.now()-5000})}]
  render(<GroupsScreen uid="alice"/>)
  fireEvent.click(await screen.findByRole('button',{name:'Open group Test group'}))
  await waitFor(()=>expect(screen.getByText('@alice')).toHaveClass('own-mention'))
  const composer=screen.getByRole('textbox',{name:'Group message'})
  fireEvent.change(composer,{target:{value:'Hello @bo',selectionStart:9,selectionEnd:9}})
  fireEvent.click(await screen.findByRole('button',{name:/QA Bobby @bobby/}))
  expect(composer).toHaveValue('Hello @bobby ')
  fireEvent.click(screen.getByRole('button',{name:'Send group message'}))
  await waitFor(()=>expect(f.set).toHaveBeenCalledWith(expect.anything(),expect.objectContaining({senderId:'alice',text:'Hello @bobby'})))
 })
 it('offers a voice recorder and binds a selected file to the group before sending',async()=>{
  render(<GroupsScreen uid="alice"/>)
  fireEvent.click(await screen.findByRole('button',{name:'Open group Test group'}))
  expect(screen.getByRole('button',{name:'Record group voice message'})).toBeInTheDocument()
  const file=new File(['test'],'qa.txt',{type:'text/plain'})
  fireEvent.change(screen.getByLabelText('Choose group attachment'),{target:{files:[file]}})
  expect(screen.getByText('qa.txt')).toBeInTheDocument()
  expect(uploadPrivateAttachment).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'Send group message'}))
  await waitFor(()=>expect(f.set).toHaveBeenCalledWith(expect.anything(),expect.objectContaining({senderId:'alice',recipientIds:['bob'],text:'',attachment:{ticketId:'qa-ticket',name:'qa.txt',mime:'text/plain',size:4}})))
  expect(uploadPrivateAttachment).toHaveBeenCalledWith(file,'alice','group','test-group','test-group',expect.anything(),expect.anything())
  expect(f.update).toHaveBeenCalledWith(expect.anything(),expect.objectContaining({lastMessageText:'Attachment: qa.txt'}))
 })
})
