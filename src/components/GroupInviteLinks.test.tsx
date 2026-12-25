import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,describe,expect,it,vi} from 'vitest'
import {GroupInviteLinks,GroupJoinLink} from './GroupInviteLinks'
import {setGroupInviteLink,loadGroupLink,requestGroupJoin,withdrawGroupJoin,resolveGroupJoin} from '../lib/groupInviteLinks'
const f=vi.hoisted(()=>({code:'a'.repeat(48),setting:{code:'',expiresAt:0,createdBy:''},requests:[] as {id:string;code:string}[],status:'',statusCallback:null as null|((snapshot:unknown)=>void)}))
vi.mock('../lib/firebase',()=>({firestoreDb:{}}))
vi.mock('../lib/groupInviteLinks',()=>({
 isInviteCode:(v:unknown)=>typeof v==='string'&&/^[a-f0-9]{48}$/.test(v),
 invitationUrl:(code:string)=>'https://example.test/chater/#invite='+code,
 setGroupInviteLink:vi.fn(async()=>undefined),
 loadGroupLink:vi.fn(async()=>({groupId:'g',groupName:'Campus group',createdBy:'admin',expiresAt:Date.now()+86400000})),
 requestGroupJoin:vi.fn(async()=>undefined),withdrawGroupJoin:vi.fn(async()=>undefined),resolveGroupJoin:vi.fn(async()=>undefined)
}))
vi.mock('firebase/firestore',()=>({
 doc:vi.fn((_db,...path)=>path),collection:vi.fn((_db,...path)=>path),query:vi.fn(ref=>ref),where:vi.fn(),limit:vi.fn(),
 getDoc:vi.fn(async()=>({data:()=>({displayName:'QA Member'})})),
 onSnapshot:vi.fn((ref:unknown[],_options:unknown,next:(snapshot:unknown)=>void)=>{
  const meta={fromCache:false,hasPendingWrites:false}
  if(ref.includes('inviteSettings'))next({data:()=>f.setting,metadata:meta})
  else if(ref.at(-1)==='joinRequests')next({docs:f.requests.map(x=>({id:x.id,data:()=>({code:x.code})})),metadata:meta})
  else{f.statusCallback=next;next({data:()=>({status:f.status}),metadata:meta})}
  return vi.fn()
 })
}))
describe('Group link management and approval',()=>{
 afterEach(()=>{cleanup();vi.clearAllMocks();f.setting={code:'',expiresAt:0,createdBy:''};f.requests=[];f.status='';f.statusCallback=null})
 it('creates a private expiring invite and only copies or revokes by explicit action',async()=>{
  const view=render(<GroupInviteLinks groupId="g" uid="alice" name="Campus group" adminIds={['alice']}/>)
  fireEvent.click(screen.getByRole('button',{name:'Create invite link'}))
  await waitFor(()=>expect(setGroupInviteLink).toHaveBeenCalledWith('g','alice','Campus group','',true))
  view.unmount()
  f.setting={code:f.code,expiresAt:Date.now()+86400000,createdBy:'alice'}
  render(<GroupInviteLinks groupId="g" uid="alice" name="Campus group" adminIds={['alice']}/>)
  expect(screen.getByLabelText('Group invite link')).toHaveValue('https://example.test/chater/#invite='+f.code)
  fireEvent.click(screen.getByRole('button',{name:'Revoke link'}))
  await waitFor(()=>expect(setGroupInviteLink).toHaveBeenCalledWith('g','alice','Campus group',f.code,false))
 })
 it('admin can approve pending current link, but cannot approve a stale link',async()=>{
  f.setting={code:f.code,expiresAt:Date.now()+86400000,createdBy:'alice'}
  f.requests=[{id:'bob',code:f.code},{id:'cathy',code:'b'.repeat(48)}]
  render(<GroupInviteLinks groupId="g" uid="alice" name="Campus group" adminIds={['alice']}/>)
  await waitFor(()=>expect(screen.getAllByText('QA Member')).toHaveLength(2))
  const buttons=screen.getAllByRole('button',{name:'Approve'})
  expect(buttons[0]).toBeEnabled();expect(buttons[1]).toBeDisabled()
  fireEvent.click(buttons[0])
  await waitFor(()=>expect(resolveGroupJoin).toHaveBeenCalledWith('alice','g','bob',true))
 })
 it('does not autojoin: preview requests membership only on explicit click',async()=>{
  const onOpen=vi.fn()
  render(<GroupJoinLink code={f.code} uid="bob" onClose={vi.fn()} onSignIn={vi.fn()} onOpen={onOpen}/>)
  await screen.findByText('Campus group')
  expect(requestGroupJoin).not.toHaveBeenCalled()
  await waitFor(()=>expect(screen.getByRole('button',{name:'Request to join'})).toBeEnabled())
  fireEvent.click(screen.getByRole('button',{name:'Request to join'}))
  await waitFor(()=>expect(requestGroupJoin).toHaveBeenCalledWith('bob',expect.objectContaining({groupId:'g'}),f.code))
  act(()=>f.statusCallback?.({data:()=>({status:'pending'}),metadata:{fromCache:false,hasPendingWrites:false}}))
  fireEvent.click(screen.getByRole('button',{name:'Withdraw request'}))
  await waitFor(()=>expect(withdrawGroupJoin).toHaveBeenCalledWith('bob','g'))
  act(()=>f.statusCallback?.({data:()=>({status:'withdrawn'}),metadata:{fromCache:false,hasPendingWrites:false}}))
  await waitFor(()=>expect(screen.getByRole('button',{name:'Request to join'})).toBeEnabled())
  fireEvent.click(screen.getByRole('button',{name:'Request to join'}))
  await waitFor(()=>expect(requestGroupJoin).toHaveBeenCalledTimes(2))
  act(()=>f.statusCallback?.({data:()=>({status:'approved'}),metadata:{fromCache:false,hasPendingWrites:false}}))
  fireEvent.click(screen.getByRole('button',{name:'Open Groups'}))
  expect(onOpen).toHaveBeenCalled()
 })
 it('signed-out visitor must sign in and revoked invite never offers request',async()=>{
  const signIn=vi.fn()
  const view=render(<GroupJoinLink code={f.code} uid={null} onClose={vi.fn()} onSignIn={signIn} onOpen={vi.fn()}/>)
  fireEvent.click(screen.getByRole('button',{name:'Sign in to Chater'}))
  expect(signIn).toHaveBeenCalled()
  expect(loadGroupLink).not.toHaveBeenCalled()
  vi.mocked(loadGroupLink).mockRejectedValueOnce(Error('Revoked'))
  view.rerender(<GroupJoinLink code={f.code} uid="bob" onClose={vi.fn()} onSignIn={signIn} onOpen={vi.fn()}/>)
  await screen.findByText('This invite link is invalid, expired or revoked.')
  expect(screen.queryByRole('button',{name:'Request to join'})).not.toBeInTheDocument()
 })
})
