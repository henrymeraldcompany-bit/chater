import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,describe,expect,it,vi} from 'vitest'
import GroupsScreen from './GroupsScreen'
import {updateDoc} from 'firebase/firestore'
import {changeGroupAvatar} from '../lib/groupAvatar'
import {uploadPrivateAttachment} from '../lib/attachments'
const f=vi.hoisted(()=>({set:vi.fn(),update:vi.fn(),commit:vi.fn(async()=>undefined),messages:[] as Array<{id:string;data:()=>unknown}>,groupErrors:[] as Array<(e:unknown)=>void>,groupStops:[] as Array<ReturnType<typeof vi.fn>>,pin:null as null|{messageId:string;pinnedBy:string;pinnedAt:number},memberEditInfo:undefined as boolean|undefined,readSummary:{} as Record<string,unknown>,adminIds:['alice']}))
vi.mock('../lib/groupAvatar',()=>({isGroupAvatarKey:(v:unknown)=>typeof v==='string'&&v.length===40,fetchGroupAvatar:vi.fn(),changeGroupAvatar:vi.fn(async()=>undefined)}))
vi.mock('./GroupInviteLinks',()=>({GroupInviteLinks:()=>null}))
vi.mock('../lib/firebase',()=>({firestoreDb:{}}))
vi.mock('../lib/attachments',()=>({ATTACHMENT_LIMIT:10485760,ATTACHMENT_EXTENSIONS:['txt'],supportedAttachmentName:(name:string)=>name.endsWith('.txt'),uploadPrivateAttachment:vi.fn(async()=>({ticketId:'qa-ticket',name:'qa.txt',mime:'text/plain',size:4})),fetchPrivateAttachment:vi.fn(),fileSizeLabel:(n:number)=>n+' B'}))
vi.mock('firebase/firestore',async(importOriginal)=>({
 Timestamp:(await importOriginal<typeof import('firebase/firestore')>()).Timestamp,documentId:vi.fn(),startAfter:vi.fn(),endAt:vi.fn(),
 collection:vi.fn((...path:unknown[])=>({path})),doc:vi.fn((...path:unknown[])=>({path,id:'fixture-message'})),query:vi.fn((...path:unknown[])=>({path})),where:vi.fn(),orderBy:vi.fn(),limit:vi.fn(),serverTimestamp:vi.fn(()=> 'SERVER_TIMESTAMP'),setDoc:vi.fn(async()=>undefined),
 onSnapshot:vi.fn((ref:unknown,options:unknown,callback?:(s:unknown)=>void,error?:(e:unknown)=>void)=>{
  const next=typeof options==='function'?options:callback!,key=JSON.stringify(ref)
  if(JSON.stringify((ref as {path?:unknown[]}).path?.slice(1))==='["groups","test-group"]'){if(error)f.groupErrors.push(error);const stop=vi.fn();f.groupStops.push(stop);next({metadata:{fromCache:false,hasPendingWrites:false},exists:()=>true,data:()=>({memberIds:['alice','bob']})});return stop}
  if(key.includes('pins')){next({metadata:{fromCache:false,hasPendingWrites:false},exists:()=>!!f.pin,data:()=>f.pin});return vi.fn()}
  next({metadata:{fromCache:false,hasPendingWrites:false},docs:key.includes('messages')?f.messages:key.includes('presence')||key.includes('groupInvites')||key.includes('polls')||key.includes('events')?[]:[{id:'test-group',data:()=>({name:'Test group',ownerId:'alice',memberIds:['alice','bob'],adminIds:f.adminIds,memberEditInfo:f.memberEditInfo,...f.readSummary})}]});return vi.fn()
 }),
 getDoc:vi.fn(async(ref:{path:unknown[]})=>({exists:()=>true,data:()=>({displayName:ref.path.at(-1)==='bob'?'QA Bobby':'QA Alice',username:ref.path.at(-1)==='bob'?'bobby':'alice'})})),
 runTransaction:vi.fn(async(_db:unknown,fn:(tx:unknown)=>Promise<void>)=>fn({get:async(ref:{path:unknown[]})=>ref.path.includes('messages')?{exists:()=>false}:{exists:()=>true,data:()=>({memberIds:['alice','bob'],adminIds:['alice'],adminOnly:false})},set:f.set,update:f.update})),
 addDoc:vi.fn(),arrayUnion:vi.fn(),arrayRemove:vi.fn(),deleteDoc:vi.fn(),deleteField:vi.fn(),updateDoc:vi.fn(),writeBatch:vi.fn(()=>({set:f.set,update:f.update,commit:f.commit}))
}))
describe('Group media composer',()=>{
 afterEach(()=>{cleanup();vi.clearAllMocks();f.messages=[];f.pin=null;f.groupErrors=[];f.groupStops=[];f.memberEditInfo=undefined;f.readSummary={};f.adminIds=['alice']})
 it('shows a private unread badge and offers explicit group read options without touching receipts',async()=>{
  const stamp=Date.now()-1000
  f.readSummary={lastMessageId:'latest',lastMessageAt:stamp,lastMessageText:'Hi',lastMessageOrigin:{id:'latest',senderId:'bob'}}
  const groupReads={ready:true,rows:{},pendingIds:[],change:vi.fn(async()=>true)}
  const view=render(<GroupsScreen uid="alice" readReceiptsEnabled={false} groupReads={groupReads}/>)
  const row=await screen.findByRole('button',{name:'Open group Test group'})
  expect(row.querySelector('[aria-label="Unread"]')).not.toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'Read options for Test group'}))
  fireEvent.click(screen.getByRole('menuitem',{name:'Mark as read'}))
  expect(groupReads.change).toHaveBeenCalledWith('test-group',stamp,false)
  view.rerender(<GroupsScreen uid="alice" readReceiptsEnabled={false} groupReads={{...groupReads,rows:{'test-group':{readAt:stamp,forceUnread:false}}}}/>)
  expect(row.querySelector('[aria-label="Unread"]')).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'Read options for Test group'}))
  fireEvent.click(screen.getByRole('menuitem',{name:'Mark as unread'}))
  expect(groupReads.change).toHaveBeenCalledWith('test-group',stamp,true)
 })
 it('advances the private marker only when the latest group row is visible, even with receipts off',async()=>{
  const stamp=Date.now()-1000
  f.readSummary={lastMessageId:'latest',lastMessageAt:stamp,lastMessageText:'Visible fixture',lastMessageOrigin:{id:'latest',senderId:'bob'}}
  f.messages=[{id:'latest',data:()=>({senderId:'bob',text:'Visible fixture',createdAt:stamp,recipientIds:['alice']})}]
  const groupReads={ready:true,rows:{},pendingIds:[],change:vi.fn(async()=>true)}
  const oldHit=Object.getOwnPropertyDescriptor(document,'elementFromPoint')
  const visibility=vi.spyOn(document,'visibilityState','get').mockReturnValue('visible')
  let visible=false
  const rect=vi.spyOn(HTMLElement.prototype,'getBoundingClientRect').mockImplementation(function(this:HTMLElement){
   if(this.classList.contains('conversation-thread'))return new DOMRect(0,100,360,500)
   if(this.dataset.messageId==='latest')return new DOMRect(10,visible?300:710,200,70)
   return new DOMRect(0,0,0,0)
  })
  Object.defineProperty(document,'elementFromPoint',{configurable:true,value:()=>document.querySelector('[data-message-id="latest"]')})
  try{
   render(<GroupsScreen uid="alice" readReceiptsEnabled={false} groupReads={groupReads}/>)
   fireEvent.click(await screen.findByRole('button',{name:'Open group Test group'}))
   await screen.findByText('Visible fixture')
   await act(async()=>{await new Promise(r=>setTimeout(r,80))})
   expect(groupReads.change).not.toHaveBeenCalled()
   visible=true;act(()=>window.dispatchEvent(new Event('resize')))
   await waitFor(()=>expect(groupReads.change).toHaveBeenCalledWith('test-group',stamp,false))
   expect(groupReads.change).toHaveBeenCalledTimes(1)
   expect(f.set.mock.calls.some(call=>call[1]?.readMessageId)).toBe(false)
  }finally{rect.mockRestore();visibility.mockRestore();if(oldHit)Object.defineProperty(document,'elementFromPoint',oldHit);else Reflect.deleteProperty(document,'elementFromPoint')}
 })
 it('renders full-screen group chat outside the animated tab and keeps the composer within the app boundary',async()=>{
  const view=render(<main><div className="tab-slide tab-slide-forward"><GroupsScreen uid="alice"/></div><div id="chater-group-overlay-root"/><nav aria-label="Navigation"/></main>)
  const host=view.container.querySelector('#chater-group-overlay-root')!
  fireEvent.click(await screen.findByRole('button',{name:'Open group Test group'}))
  const thread=screen.getByRole('dialog',{name:'Group Test group'})
  expect(host).toContainElement(thread)
  expect(thread.closest('.tab-slide')).toBeNull()
  expect(thread).toContainElement(screen.getByRole('textbox',{name:'Group message'}))
  expect(thread).toContainElement(screen.getByRole('log',{name:'Group messages'}))
  fireEvent.click(screen.getByRole('button',{name:'Back to groups'}))
  expect(host).toBeEmptyDOMElement()
  expect(await screen.findByRole('button',{name:'Open group Test group'})).toBeInTheDocument()
 })
 it('omits retracted group message bubbles and displays only surviving messages',async()=>{
  f.messages=[{id:'gone',data:()=>({senderId:'bob',text:'',deletedAt:Date.now()-200,createdAt:Date.now()-5000})},{id:'visible',data:()=>({senderId:'alice',text:'Still here',createdAt:Date.now()-1000})}]
  render(<GroupsScreen uid="alice"/>)
  fireEvent.click(await screen.findByRole('button',{name:'Open group Test group'}))
  expect(screen.getByText('Still here')).toBeInTheDocument()
  expect(screen.queryByText('This message was deleted')).not.toBeInTheDocument()
  expect(document.querySelector('[data-message-id="gone"]')).toBeNull()
 })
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
 it('unmounts open message actions and media on group permission loss, ignores delayed callbacks, and scopes the group list by owner',async()=>{
  f.messages=[{id:'one',data:()=>({senderId:'bob',text:'Private synthetic group message',createdAt:Date.now()-5000})}]
  const view=render(<GroupsScreen uid="alice"/>)
  fireEvent.click(await screen.findByRole('button',{name:'Open group Test group'}))
  expect(screen.getByText('Private synthetic group message')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Group settings'}))
  fireEvent.click(screen.getByRole('button',{name:'Media, links, and docs'}))
  expect(screen.getByRole('dialog',{name:'Media, links, and docs'})).toBeInTheDocument()
  act(()=>f.groupErrors[0]({code:'permission-denied'}))
  expect(screen.queryByRole('dialog',{name:'Media, links, and docs'})).not.toBeInTheDocument()
  expect(screen.queryByText('Private synthetic group message')).not.toBeInTheDocument()
  expect(f.groupStops[0]).toHaveBeenCalled()
  view.rerender(<GroupsScreen uid="outsider"/>)
  expect(screen.queryByRole('button',{name:'Open group Test group'})).not.toBeInTheDocument()
  act(()=>f.groupErrors[0]({code:'permission-denied'}))
  expect(screen.queryByText('Private synthetic group message')).not.toBeInTheDocument()
 })
 it('only the owner can toggle member detail editing, without changing posting permission',async()=>{
  render(<GroupsScreen uid="alice"/>)
  fireEvent.click(await screen.findByRole('button',{name:'Open group Test group'}))
  fireEvent.click(screen.getByRole('button',{name:'Group settings'}))
  const allow=screen.getByRole('button',{name:'Allow all members to edit'})
  await waitFor(()=>expect(allow).toBeEnabled())
  fireEvent.click(allow)
  await waitFor(()=>expect(updateDoc).toHaveBeenCalledWith(expect.anything(),{memberEditInfo:true,updatedAt:'SERVER_TIMESTAMP'}))
  expect(await screen.findByText('Members can now edit the group name and description.')).toBeInTheDocument()
 })
 it('owner can revoke and a rejected save is never reported as success',async()=>{
  f.memberEditInfo=true
  vi.mocked(updateDoc).mockRejectedValueOnce(new Error('permission denied'))
  render(<GroupsScreen uid="alice"/>)
  fireEvent.click(await screen.findByRole('button',{name:'Open group Test group'}))
  fireEvent.click(screen.getByRole('button',{name:'Group settings'}))
  const restrict=screen.getByRole('button',{name:'Restrict to admins'})
  await waitFor(()=>expect(restrict).toBeEnabled())
  fireEvent.click(restrict)
  expect(await screen.findByText('Could not save that change. Check your connection and permissions.')).toBeInTheDocument()
  expect(screen.queryByText('Only admins can now edit group information.')).not.toBeInTheDocument()
  fireEvent.click(restrict)
  await waitFor(()=>expect(updateDoc).toHaveBeenLastCalledWith(expect.anything(),{memberEditInfo:false,updatedAt:'SERVER_TIMESTAMP'}))
  expect(await screen.findByText('Only admins can now edit group information.')).toBeInTheDocument()
 })
 it('keeps legacy group detail editing restricted to admins',async()=>{
  render(<GroupsScreen uid="bob"/>)
  fireEvent.click(await screen.findByRole('button',{name:'Open group Test group'}))
  fireEvent.click(screen.getByRole('button',{name:'Group settings'}))
  expect(screen.queryByLabelText('Group name')).not.toBeInTheDocument()
  expect(screen.queryByRole('button',{name:'Allow all members to edit'})).not.toBeInTheDocument()
  expect(screen.getByText('Admins only')).toBeInTheDocument()
 })
 it('enabled member editing sends only name and description, with no admin controls',async()=>{
  f.memberEditInfo=true
  render(<GroupsScreen uid="bob"/>)
  fireEvent.click(await screen.findByRole('button',{name:'Open group Test group'}))
  fireEvent.click(screen.getByRole('button',{name:'Group settings'}))
  expect(screen.queryByLabelText('Only admins can send messages')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Choose group photo')).not.toBeInTheDocument()
  expect(screen.queryByRole('button',{name:'Restrict to admins'})).not.toBeInTheDocument()
  const name=screen.getByLabelText('Group name')
  await waitFor(()=>expect(name).toBeEnabled())
  fireEvent.change(name,{target:{value:'Better description'}})
  fireEvent.change(screen.getByLabelText('Description'),{target:{value:'New details'}})
  fireEvent.click(screen.getByRole('button',{name:'Save group settings'}))
  await waitFor(()=>expect(updateDoc).toHaveBeenCalledWith(expect.anything(),{name:'Better description',description:'New details',updatedAt:'SERVER_TIMESTAMP'}))
 })
 it('a promoted admin may edit information but cannot alter owner permission',async()=>{
  f.adminIds=['alice','bob'];f.memberEditInfo=true
  render(<GroupsScreen uid="bob"/>)
  fireEvent.click(await screen.findByRole('button',{name:'Open group Test group'}))
  fireEvent.click(screen.getByRole('button',{name:'Group settings'}))
  expect(screen.getByLabelText('Group name')).toBeInTheDocument()
  expect(screen.getByLabelText('Only admins can send messages')).toBeInTheDocument()
  expect(screen.queryByRole('button',{name:'Restrict to admins'})).not.toBeInTheDocument()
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
  await waitFor(()=>expect(f.set).toHaveBeenCalledWith(expect.anything(),expect.objectContaining({senderId:'alice',text:'Hello @bobby',recipientIds:['bob']})))
  expect(f.commit).toHaveBeenCalledTimes(1)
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
 it('queues multiple group files, preserves caption once, and retries only remaining files',async()=>{
  const upload=vi.mocked(uploadPrivateAttachment)
  upload.mockResolvedValueOnce({ticketId:'group-a',name:'a.txt',mime:'text/plain',size:4})
    .mockRejectedValueOnce(new Error('Synthetic group upload failure'))
    .mockResolvedValueOnce({ticketId:'group-b',name:'b.txt',mime:'text/plain',size:5})
  render(<GroupsScreen uid="alice"/>)
  fireEvent.click(await screen.findByRole('button',{name:'Open group Test group'}))
  const picker=screen.getByLabelText('Choose group attachment')
  expect(picker).toHaveAttribute('multiple')
  fireEvent.change(picker,{target:{files:[new File(['test'],'a.txt',{type:'text/plain'}),new File(['tests'],'b.txt',{type:'text/plain'})]}})
  expect(screen.getByText('2 files selected')).toBeInTheDocument()
  expect(screen.getByText(/9 B total/)).toBeInTheDocument()
  expect(upload).not.toHaveBeenCalled()
  fireEvent.change(screen.getByRole('textbox',{name:'Group message'}),{target:{value:'Group caption'}})
  fireEvent.click(screen.getByRole('button',{name:'Send group message'}))
  await screen.findByText(/1 file sent. Synthetic group upload failure/,{},{timeout:9000})
  expect(screen.getByText('1 file selected')).toBeInTheDocument()
  expect(screen.getByText(/5 B total/)).toBeInTheDocument()
  expect(screen.getByRole('textbox',{name:'Group message'})).toHaveValue('')
  expect(f.set).toHaveBeenCalledWith(expect.objectContaining({path:expect.arrayContaining(['att_group-a'])}),expect.objectContaining({text:'Group caption',recipientIds:['bob'],attachment:expect.objectContaining({ticketId:'group-a'})}))
  fireEvent.click(screen.getByRole('button',{name:'Send group message'}))
  await waitFor(()=>expect(screen.queryByRole('region',{name:'Selected attachments'})).not.toBeInTheDocument(),{timeout:9000})
  expect(upload.mock.calls.map(([file])=>file.name)).toEqual(['a.txt','b.txt','b.txt'])
  expect(f.set).toHaveBeenCalledWith(expect.objectContaining({path:expect.arrayContaining(['att_group-b'])}),expect.objectContaining({text:'',recipientIds:['bob'],attachment:expect.objectContaining({ticketId:'group-b'})}))
 },20000)

})
