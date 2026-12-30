import {readGroupDraft} from '../lib/groupDraftRecovery'
import {act,cleanup,fireEvent,render,screen,waitFor,within} from '@testing-library/react'
import {afterEach,describe,expect,it,vi} from 'vitest'
import GroupsScreen from './GroupsScreen'
import {Timestamp,updateDoc,getDocFromServer,getDocsFromServer,doc} from 'firebase/firestore'
import {changeGroupAvatar} from '../lib/groupAvatar'
import {uploadPrivateAttachment} from '../lib/attachments'
const f=vi.hoisted(()=>({set:vi.fn(),update:vi.fn(),commit:vi.fn(async()=>undefined),messages:[] as Array<{id:string;data:()=>unknown}>,groupErrors:[] as Array<(e:unknown)=>void>,groupStops:[] as Array<ReturnType<typeof vi.fn>>,pin:null as null|{messageId:string;pinnedBy:string;pinnedAt:number},memberEditInfo:undefined as boolean|undefined,memberPinMessages:undefined as boolean|undefined,readSummary:{} as Record<string,unknown>,adminIds:['alice'],exportDownload:vi.fn()}))
vi.mock('../lib/groupAvatar',()=>({isGroupAvatarKey:(v:unknown)=>typeof v==='string'&&v.length===40,fetchGroupAvatar:vi.fn(),changeGroupAvatar:vi.fn(async()=>undefined)}))
vi.mock('./GroupInviteLinks',()=>({GroupInviteLinks:()=>null}))
vi.mock('../lib/firebase',()=>({firestoreDb:{},firebaseApp:{}}))
vi.mock('firebase/auth',()=>({getAuth:()=>({currentUser:{uid:'alice'}})}))
vi.mock('../lib/chatExport',async original=>({...await original<typeof import('../lib/chatExport')>(),downloadChatText:f.exportDownload}))
vi.mock('../lib/attachments',()=>({ATTACHMENT_LIMIT:10485760,ATTACHMENT_EXTENSIONS:['txt'],supportedAttachmentName:(name:string)=>name.endsWith('.txt'),uploadPrivateAttachment:vi.fn(async()=>({ticketId:'qa-ticket',name:'qa.txt',mime:'text/plain',size:4})),fetchPrivateAttachment:vi.fn(),fileSizeLabel:(n:number)=>n+' B'}))
vi.mock('firebase/firestore',async(importOriginal)=>({
 Timestamp:(await importOriginal<typeof import('firebase/firestore')>()).Timestamp,documentId:vi.fn(),startAfter:vi.fn(),endAt:vi.fn(),
 collection:vi.fn((...path:unknown[])=>({path})),doc:vi.fn((...path:unknown[])=>({path,id:'fixture-message'})),query:vi.fn((...path:unknown[])=>({path})),where:vi.fn(),orderBy:vi.fn(),limit:vi.fn(),serverTimestamp:vi.fn(()=> 'SERVER_TIMESTAMP'),setDoc:vi.fn(async()=>undefined),
 onSnapshot:vi.fn((ref:unknown,options:unknown,callback?:(s:unknown)=>void,error?:(e:unknown)=>void)=>{
  const next=typeof options==='function'?options:callback!,key=JSON.stringify(ref)
  if(JSON.stringify((ref as {path?:unknown[]}).path?.slice(1))==='["groups","test-group"]'){if(error)f.groupErrors.push(error);const stop=vi.fn();f.groupStops.push(stop);next({metadata:{fromCache:false,hasPendingWrites:false},exists:()=>true,data:()=>({memberIds:['alice','bob']})});return stop}
  if(key.includes('pins')){next({metadata:{fromCache:false,hasPendingWrites:false},exists:()=>!!f.pin,data:()=>f.pin});return vi.fn()}
  next({metadata:{fromCache:false,hasPendingWrites:false},docs:key.includes('messages')?f.messages:key.includes('presence')||key.includes('groupInvites')||key.includes('polls')||key.includes('events')?[]:[{id:'test-group',data:()=>({name:'Test group',ownerId:'alice',memberIds:['alice','bob'],adminIds:f.adminIds,memberEditInfo:f.memberEditInfo,memberPinMessages:f.memberPinMessages,...f.readSummary})}]});return vi.fn()
 }),
 getDocFromServer:vi.fn(),getDocsFromServer:vi.fn(),
 getDoc:vi.fn(async(ref:{path:unknown[]})=>({exists:()=>true,data:()=>ref.path.includes('usernames')?{uid:'cathy'}:ref.path.at(-1)==='cathy'?{displayName:'QA Cathy',username:'cathy'}:({displayName:ref.path.at(-1)==='bob'?'QA Bobby':'QA Alice',username:ref.path.at(-1)==='bob'?'bobby':'alice'})})),
 runTransaction:vi.fn(async(_db:unknown,fn:(tx:unknown)=>Promise<void>)=>fn({get:async(ref:{path:unknown[]})=>ref.path.includes('messages')?{exists:()=>false}:{exists:()=>true,data:()=>({memberIds:['alice','bob'],adminIds:['alice'],adminOnly:false})},set:f.set,update:f.update})),
 addDoc:vi.fn(),arrayUnion:vi.fn(),arrayRemove:vi.fn(),deleteDoc:vi.fn(),deleteField:vi.fn(),updateDoc:vi.fn(),writeBatch:vi.fn(()=>({set:f.set,update:f.update,commit:f.commit}))
}))
describe('Group media composer',()=>{
 afterEach(()=>{cleanup();sessionStorage.clear();vi.clearAllMocks();f.messages=[];f.pin=null;f.groupErrors=[];f.groupStops=[];f.memberEditInfo=undefined;f.memberPinMessages=undefined;f.readSummary={};f.adminIds=['alice']})
 it('journals an actual generated plain-text reference before commit and preserves it across group re-entry',async()=>{
  const id='Aa1234567890Bb123456'
  const original=vi.mocked(doc).getMockImplementation()
  vi.mocked(doc).mockImplementation(((...path:unknown[])=>({path,id:path.length===1?id:path.at(-1)})) as never)
  try{
   render(<GroupsScreen uid="alice" readReceiptsEnabled={false}/>)
   fireEvent.click(await screen.findByRole('button',{name:'Open group Test group'}))
   const input=await screen.findByRole('textbox',{name:'Group message'})
   fireEvent.change(input,{target:{value:'Recover this'}})
   f.commit.mockImplementationOnce(async()=>{
    expect(readGroupDraft('alice','test-group')).toMatchObject({kind:'pending',text:'Recover this',messageId:id,members:['alice','bob']})
    throw Error('Lost response')
   })
   fireEvent.click(screen.getByRole('button',{name:'Send group message'}))
   await screen.findByText(/Lost response/)
   expect(input).toBeDisabled()
   expect(f.commit).toHaveBeenCalledTimes(1)
   expect(readGroupDraft('alice','test-group')).toMatchObject({kind:'pending',messageId:id})
   fireEvent.click(screen.getByRole('button',{name:'Back to groups'}))
   fireEvent.click(await screen.findByRole('button',{name:'Open group Test group'}))
   await screen.findByText(/A previous send may have succeeded/)
   expect(f.commit).toHaveBeenCalledTimes(1)
   expect(screen.getByRole('textbox',{name:'Group message'})).toHaveValue('Recover this')
   fireEvent.click(screen.getByRole('button',{name:'Discard recovery'}))
   expect(readGroupDraft('alice','test-group')).toBeNull()
   expect(screen.getByRole('textbox',{name:'Group message'})).toHaveValue('')
   expect(f.commit).toHaveBeenCalledTimes(1)
  }finally{if(original)vi.mocked(doc).mockImplementation(original)}
 })
 it('exports unloaded recent group text only after the explicit settings action and excludes the server-hidden row',async()=>{
  const createdAt=Timestamp.fromMillis(new Date(2026,10,1,12).getTime()),metadata={fromCache:false,hasPendingWrites:false}
  f.messages=[{id:'loaded',data:()=>({senderId:'bob',text:'Loaded message',createdAt})}]
  const exportRows={metadata,docs:[
   {id:'loaded',metadata,data:()=>({senderId:'bob',text:'Loaded message',createdAt})},
   {id:'secret',metadata,data:()=>({senderId:'bob',text:'PRIVATE_HIDDEN_TEXT',createdAt:Timestamp.fromMillis(createdAt.toMillis()-1000)})},
   {id:'earlier',metadata,data:()=>({senderId:'bob',text:'Unloaded earlier message',createdAt:Timestamp.fromMillis(createdAt.toMillis()-2000)})}
  ]} as never
  vi.mocked(getDocsFromServer).mockResolvedValueOnce(exportRows).mockResolvedValueOnce(exportRows)
  vi.mocked(getDocFromServer).mockImplementation(async ref=>{
   const path=(ref as unknown as {path:string[]}).path
   return {metadata,exists:()=>true,data:()=>path.includes('hiddenMessageStates')?{scope:'group',threadId:'test-group',ids:['secret']}:{name:'Test group',memberIds:['alice','bob']}} as never
  })
  render(<GroupsScreen uid="alice" readReceiptsEnabled={false}/>)
  fireEvent.click(await screen.findByRole('button',{name:'Open group Test group'}))
  await screen.findByText('Loaded message')
  expect(getDocsFromServer).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'Group settings'}))
  const button=await screen.findByRole('button',{name:'Export recent group history (up to 300)'})
  await waitFor(()=>expect(button).toBeEnabled())
  fireEvent.click(button)
  await waitFor(()=>expect(f.exportDownload).toHaveBeenCalledTimes(1))
  const [text,name]=f.exportDownload.mock.calls[0]
  expect(name).toBe('chater-recent-group-chat.txt')
  expect(text).toContain('Unloaded earlier message')
  expect(text).toContain('Loaded message')
  expect(text).not.toContain('PRIVATE_HIDDEN_TEXT')
  expect(getDocsFromServer).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByRole('button',{name:'Export by date'}))
  const dialog=screen.getByRole('dialog',{name:'Export chat by date'})
  const date=new Date(createdAt.toMillis()),day=date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0')
  fireEvent.change(within(dialog).getByLabelText('From date'),{target:{value:day}})
  fireEvent.change(within(dialog).getByLabelText('Through date'),{target:{value:day}})
  fireEvent.click(within(dialog).getByRole('button',{name:'Download text'}))
  await waitFor(()=>expect(f.exportDownload).toHaveBeenCalledTimes(2))
  expect(f.exportDownload.mock.calls[1][0]).toContain('Selected local calendar dates')
  expect(f.exportDownload.mock.calls[1][0]).toContain('Unloaded earlier message')
  expect(f.exportDownload.mock.calls[1][0]).not.toContain('PRIVATE_HIDDEN_TEXT')
  expect(getDocsFromServer).toHaveBeenCalledTimes(2)
 })
 it('does not finish a recent export after closing the group settings',async()=>{
  const createdAt=Timestamp.fromMillis(Date.now()-1000),metadata={fromCache:false,hasPendingWrites:false}
  f.messages=[{id:'loaded',data:()=>({senderId:'bob',text:'Loaded message',createdAt})}]
  let finish!:(value:never)=>void
  vi.mocked(getDocsFromServer).mockReturnValueOnce(new Promise(resolve=>{finish=resolve}))
  render(<GroupsScreen uid="alice" readReceiptsEnabled={false}/>)
  fireEvent.click(await screen.findByRole('button',{name:'Open group Test group'}))
  await screen.findByText('Loaded message')
  fireEvent.click(screen.getByRole('button',{name:'Group settings'}))
  const button=await screen.findByRole('button',{name:'Export recent group history (up to 300)'})
  await waitFor(()=>expect(button).toBeEnabled())
  fireEvent.click(button)
  expect(getDocsFromServer).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByRole('button',{name:'Group settings'}))
  await act(async()=>finish({metadata,docs:[]} as never))
  expect(getDocFromServer).not.toHaveBeenCalled()
  expect(f.exportDownload).not.toHaveBeenCalled()
 })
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
 it('offers only loaded visible plain texts when forwarding from a group message',async()=>{
  const stamp=Date.now()-1000
  f.messages=[{id:'one',data:()=>({senderId:'bob',text:'First original',createdAt:stamp})},{id:'two',data:()=>({senderId:'alice',text:'Second original',createdAt:stamp+1})},{id:'gone',data:()=>({senderId:'bob',text:'Removed original',deletedAt:stamp,createdAt:stamp+2})}]
  render(<GroupsScreen uid="alice"/>)
  fireEvent.click(await screen.findByRole('button',{name:'Open group Test group'}))
  fireEvent.contextMenu(screen.getByText('Second original').closest('article')!)
  fireEvent.click(screen.getByRole('button',{name:/^Forward$/}))
  fireEvent.click(screen.getByRole('button',{name:/1 selected/}))
  expect(screen.getByRole('checkbox',{name:'Second original'})).toBeChecked()
  expect(screen.getByRole('checkbox',{name:'First original'})).not.toBeChecked()
  expect(screen.queryByRole('checkbox',{name:'Removed original'})).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('checkbox',{name:'First original'}))
  expect(screen.getByRole('button',{name:/2 selected/})).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Close forwarding'}))
  expect(screen.queryByRole('dialog',{name:'Forward message'})).not.toBeInTheDocument()
 })
 it('offers loaded group attachments from the message actions and excludes retracted files',async()=>{
  const stamp=Date.now()-1000
  const attachment=(name:string)=>({ticketId:'ticket-'+name,name:name+'.txt',mime:'text/plain',size:4})
  f.messages=[{id:'file1',data:()=>({senderId:'bob',text:'First caption',attachment:attachment('first'),createdAt:stamp})},{id:'file2',data:()=>({senderId:'alice',text:'Second caption',attachment:attachment('second'),createdAt:stamp+1})},{id:'gone',data:()=>({senderId:'bob',text:'Gone caption',attachment:attachment('gone'),deletedAt:stamp,createdAt:stamp+2})}]
  render(<GroupsScreen uid="alice"/>)
  fireEvent.click(await screen.findByRole('button',{name:'Open group Test group'}))
  fireEvent.contextMenu(screen.getByText('Second caption').closest('article')!)
  fireEvent.click(screen.getByRole('button',{name:/^Forward$/}))
  fireEvent.click(screen.getByRole('button',{name:/1 selected · Select files/}))
  expect(screen.getByRole('checkbox',{name:/second.txt/})).toBeChecked()
  expect(screen.getByRole('checkbox',{name:/first.txt/})).not.toBeChecked()
  expect(screen.queryByRole('checkbox',{name:/gone.txt/})).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('checkbox',{name:/first.txt/}))
  expect(screen.getByRole('button',{name:/2 selected/})).toBeInTheDocument()
  expect(uploadPrivateAttachment).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'Close forwarding'}))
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
 it('sends one paced invitation and reports success only after the atomic commit',async()=>{
  let settle!:()=>void
  f.commit.mockImplementationOnce(()=>new Promise<undefined>(resolve=>{settle=()=>resolve(undefined)}))
  render(<GroupsScreen uid="alice"/>)
  fireEvent.click(await screen.findByRole('button',{name:'Open group Test group'}))
  fireEvent.click(screen.getByRole('button',{name:'Group settings'}))
  expect(screen.getByText(/one direct invitation every 10 seconds/)).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Chater username'),{target:{value:'cathy'}})
  fireEvent.click(screen.getByRole('button',{name:'Find member'}))
  const send=await screen.findByRole('button',{name:'Send invitation'})
  fireEvent.click(send);fireEvent.click(send)
  expect(f.commit).toHaveBeenCalledTimes(1)
  expect(f.set).toHaveBeenCalledWith(expect.objectContaining({path:[{},'users','alice','settings','groupInviteRate']}),{lastAt:'SERVER_TIMESTAMP',inviteId:'test-group__cathy'})
  expect(screen.queryByText('Invitation sent.')).not.toBeInTheDocument()
  await act(async()=>settle())
  expect(await screen.findByText('Invitation sent.')).toBeInTheDocument()
 })
 it('leaves a denied invitation available for an explicit retry without claiming it was sent',async()=>{
  f.commit.mockRejectedValueOnce(Error('permission-denied'))
  render(<GroupsScreen uid="alice"/>)
  fireEvent.click(await screen.findByRole('button',{name:'Open group Test group'}))
  fireEvent.click(screen.getByRole('button',{name:'Group settings'}))
  fireEvent.change(screen.getByLabelText('Chater username'),{target:{value:'cathy'}})
  fireEvent.click(screen.getByRole('button',{name:'Find member'}))
  fireEvent.click(await screen.findByRole('button',{name:'Send invitation'}))
  expect(await screen.findByText(/Wait 10 seconds before trying again/)).toBeInTheDocument()
  expect(screen.getByRole('button',{name:'Send invitation'})).toBeEnabled()
  expect(screen.queryByText('Invitation sent.')).not.toBeInTheDocument()
  expect(f.commit).toHaveBeenCalledTimes(1)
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
  expect(within(screen.getByRole('region',{name:'Group information permissions'})).getByText('Admins only')).toBeInTheDocument()
 })
 it('owner can enable group pinning without changing other permissions',async()=>{
  render(<GroupsScreen uid="alice"/>)
  fireEvent.click(await screen.findByRole('button',{name:'Open group Test group'}))
  fireEvent.click(screen.getByRole('button',{name:'Group settings'}))
  const panel=screen.getByRole('region',{name:'Group pinning permissions'})
  expect(within(panel).getByText('Admins only')).toBeInTheDocument()
  const allow=within(panel).getByRole('button',{name:'Allow all members to pin'})
  await waitFor(()=>expect(allow).toBeEnabled())
  fireEvent.click(allow)
  await waitFor(()=>expect(updateDoc).toHaveBeenCalledWith(expect.anything(),{memberPinMessages:true,updatedAt:'SERVER_TIMESTAMP'}))
  expect(await screen.findByText('All members can now pin and unpin messages.')).toBeInTheDocument()
 })
 it('member sees pin controls only with the owner-enabled setting and cannot change it',async()=>{
  f.memberPinMessages=true
  f.messages=[{id:'first',data:()=>({senderId:'alice',text:'Pin this fixture',createdAt:Date.now()-1000})}]
  render(<GroupsScreen uid="bob"/>)
  fireEvent.click(await screen.findByRole('button',{name:'Open group Test group'}))
  fireEvent.contextMenu((await screen.findByText('Pin this fixture')).closest('article')!)
  expect(await screen.findByRole('button',{name:'Pin for group'})).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Cancel'}))
  fireEvent.click(screen.getByRole('button',{name:'Group settings'}))
  const panel=screen.getByRole('region',{name:'Group pinning permissions'})
  expect(within(panel).getByText('All members')).toBeInTheDocument()
  expect(within(panel).queryByRole('button')).not.toBeInTheDocument()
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
  f.messages=[{id:'one',data:()=>({senderId:'bob',text:'Hello @alice, not mail@alice',mentionBindings:[{handle:'alice',uid:'alice'}],createdAt:Date.now()-5000})}]
  render(<GroupsScreen uid="alice"/>)
  fireEvent.click(await screen.findByRole('button',{name:'Open group Test group'}))
  await waitFor(()=>expect(screen.getByText('@alice')).toHaveClass('own-mention'))
  const composer=screen.getByRole('textbox',{name:'Group message'})
  fireEvent.change(composer,{target:{value:'Hello @bo',selectionStart:9,selectionEnd:9}})
  fireEvent.click(await screen.findByRole('button',{name:/QA Bobby @bobby/}))
  expect(composer).toHaveValue('Hello @bobby ')
  fireEvent.click(screen.getByRole('button',{name:'Send group message'}))
  await waitFor(()=>expect(f.set).toHaveBeenCalledWith(expect.anything(),expect.objectContaining({senderId:'alice',text:'Hello @bobby',recipientIds:['bob'],mentionBindings:[{handle:'bobby',uid:'bob'}]})))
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
