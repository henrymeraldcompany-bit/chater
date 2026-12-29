import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,describe,expect,it,vi} from 'vitest'
import {GroupInviteLinks,GroupJoinLink} from './GroupInviteLinks'
import {setGroupInviteLink,loadGroupLink,requestGroupJoin,withdrawGroupJoin,resolveGroupJoin} from '../lib/groupInviteLinks'
const f=vi.hoisted(()=>({code:'a'.repeat(48),setting:{code:'',expiresAt:0,createdBy:''},requests:[] as {id:string;code:string}[],status:'',requestCode:'',respondedAt:0,statusCallback:null as null|((snapshot:unknown)=>void)}))
vi.mock('../lib/firebase',()=>({firestoreDb:{}}))
vi.mock('../lib/groupInviteLinks',()=>({
 isInviteCode:(v:unknown)=>typeof v==='string'&&/^[a-f0-9]{48}$/.test(v),
 invitationUrl:(code:string)=>'https://example.test/chater/#invite='+code,
 setGroupInviteLink:vi.fn(async()=>undefined),
 loadGroupLink:vi.fn(async()=>({groupId:'g',groupName:'Campus group',createdBy:'admin',expiresAt:Date.now()+86400000})),
 requestGroupJoin:vi.fn(async()=>undefined),withdrawGroupJoin:vi.fn(async()=>undefined),resolveGroupJoin:vi.fn(async()=>undefined)
}))
vi.mock('firebase/firestore',()=>({
 doc:vi.fn((_db,...path)=>path),collection:vi.fn((_db,...path)=>path),query:vi.fn((ref:unknown[],...filters:unknown[])=>({ref,filters})),where:vi.fn((...args)=>['where',...args]),limit:vi.fn(n=>['limit',n]),
 getDoc:vi.fn(async()=>({data:()=>({displayName:'QA Member'})})),
 onSnapshot:vi.fn((ref:unknown[]|{ref:unknown[];filters:unknown[][]},_options:unknown,next:(snapshot:unknown)=>void)=>{
  const meta={fromCache:false,hasPendingWrites:false}
  if(!Array.isArray(ref)){
   const code=ref.filters.find(filter=>filter[0]==='where'&&filter[1]==='code')?.[3]
   const cap=Number(ref.filters.find(filter=>filter[0]==='limit')?.[1]||20)
   const requests=f.requests.filter(x=>!code||x.code===code).slice(0,cap)
   next({docs:requests.map(x=>({id:x.id,data:()=>({code:x.code})})),metadata:meta})
  }else if(ref.includes('inviteSettings'))next({data:()=>f.setting,metadata:meta})
  else{f.statusCallback=next;next({data:()=>({status:f.status,code:f.requestCode,respondedAt:f.respondedAt}),metadata:meta})}
  return vi.fn()
 })
}))
describe('Group link management and approval',()=>{
 afterEach(()=>{cleanup();vi.clearAllMocks();f.setting={code:'',expiresAt:0,createdBy:''};f.requests=[];f.status='';f.requestCode='';f.respondedAt=0;f.statusCallback=null})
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
 it('renders an entirely local QR for the confirmed invite, then hides it on rotation',async()=>{
  f.setting={code:f.code,expiresAt:Date.now()+86400000,createdBy:'alice'}
  render(<GroupInviteLinks groupId="g" uid="alice" name="Campus group" adminIds={['alice']}/>)
  expect(screen.queryByRole('region',{name:'Group invitation QR code'})).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Show QR code'}))
  const img=screen.getByRole('img',{name:'Scan this QR code to request to join the group'})
  expect(img.getAttribute('src')).toMatch(/^data:image\/gif;base64,/)
  expect(screen.getByRole('link',{name:'Save QR image'})).toHaveAttribute('href',img.getAttribute('src'))
  expect(screen.getByRole('button',{name:'Copy link'})).toBeEnabled()
  fireEvent.click(screen.getByRole('button',{name:'Replace link'}))
  await waitFor(()=>expect(setGroupInviteLink).toHaveBeenCalledWith('g','alice','Campus group',f.code,true))
  expect(screen.queryByRole('region',{name:'Group invitation QR code'})).not.toBeInTheDocument()
 })
 it('admin can approve pending current link, but cannot approve a stale link',async()=>{
  f.setting={code:f.code,expiresAt:Date.now()+86400000,createdBy:'alice'}
  f.requests=[{id:'bob',code:f.code},{id:'cathy',code:'b'.repeat(48)}]
  render(<GroupInviteLinks groupId="g" uid="alice" name="Campus group" adminIds={['alice']}/>)
  await waitFor(()=>expect(screen.getAllByText('QA Member')).toHaveLength(1))
  expect(screen.getByRole('button',{name:'Approve'})).toBeEnabled()
  fireEvent.click(screen.getByRole('button',{name:'All pending'}))
  await waitFor(()=>expect(screen.getAllByText('QA Member')).toHaveLength(2))
  const buttons=screen.getAllByRole('button',{name:'Approve'})
  expect(buttons[0]).toBeEnabled();expect(buttons[1]).toBeDisabled()
  fireEvent.click(buttons[0])
  await waitFor(()=>expect(resolveGroupJoin).toHaveBeenCalledWith('alice','g','bob',true))
 })
 it('keeps current approvals visible with twenty older pending requests ahead',async()=>{
  f.setting={code:f.code,expiresAt:Date.now()+86400000,createdBy:'alice'}
  f.requests=[...Array.from({length:20},(_,i)=>({id:'a-stale-'+i,code:'b'.repeat(48)})),{id:'zz-active',code:f.code}]
  render(<GroupInviteLinks groupId="g" uid="alice" name="Campus group" adminIds={['alice']}/>)
  await waitFor(()=>expect(screen.getByRole('button',{name:'Approve'})).toBeEnabled())
  expect(screen.queryByText(/This link is no longer active/)).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Approve'}))
  await waitFor(()=>expect(resolveGroupJoin).toHaveBeenCalledWith('alice','g','zz-active',true))
  fireEvent.click(screen.getByRole('button',{name:'All pending'}))
  await waitFor(()=>expect(screen.getAllByRole('button',{name:'Approve'})).toHaveLength(20))
  expect(screen.getAllByRole('button',{name:'Approve'}).every(button=>(button as HTMLButtonElement).disabled)).toBe(true)
  expect(screen.getByText('Showing up to 20 pending requests. Resolve these to load more.')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Current link'}))
  await waitFor(()=>expect(screen.getByRole('button',{name:'Approve'})).toBeEnabled())
 })
 it('keeps guest invitation keyboard focus inside the dialog and closes without joining',()=>{
  const onClose=vi.fn(),onSignIn=vi.fn()
  render(<GroupJoinLink code={f.code} uid={null} onClose={onClose} onSignIn={onSignIn} onOpen={vi.fn()}/>)
  const close=screen.getByRole('button',{name:'Close group invitation'})
  expect(close).toHaveFocus()
  fireEvent.keyDown(window,{key:'Tab',shiftKey:true})
  expect(screen.getByRole('button',{name:'Sign in to Chater'})).toHaveFocus()
  fireEvent.keyDown(window,{key:'Tab'})
  expect(close).toHaveFocus()
  fireEvent.keyDown(window,{key:'Escape'})
  expect(onClose).toHaveBeenCalledTimes(1)
  expect(onSignIn).not.toHaveBeenCalled()
  expect(requestGroupJoin).not.toHaveBeenCalled()
 })
 it('explains old pending request recovery when opening a replacement link',async()=>{
  f.status='pending';f.requestCode='b'.repeat(48)
  render(<GroupJoinLink code={f.code} uid="bob" onClose={vi.fn()} onSignIn={vi.fn()} onOpen={vi.fn()}/>)
  await screen.findByText(/older link and cannot be approved/)
  expect(requestGroupJoin).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'Withdraw old request'}))
  await waitFor(()=>expect(withdrawGroupJoin).toHaveBeenCalledWith('bob','g'))
  expect(requestGroupJoin).not.toHaveBeenCalled()
  act(()=>f.statusCallback?.({data:()=>({status:'withdrawn',code:f.requestCode}),metadata:{fromCache:false,hasPendingWrites:false}}))
  await waitFor(()=>expect(screen.getByRole('button',{name:'Request with this link'})).toBeEnabled())
  fireEvent.click(screen.getByRole('button',{name:'Request with this link'}))
  await waitFor(()=>expect(requestGroupJoin).toHaveBeenCalledWith('bob',expect.objectContaining({groupId:'g'}),f.code))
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
  act(()=>f.statusCallback?.({data:()=>({status:'withdrawn',code:f.code,respondedAt:Date.now()}),metadata:{fromCache:false,hasPendingWrites:false}}))
  await waitFor(()=>expect(screen.getByRole('button',{name:'Request to join'})).toBeDisabled())
  expect(screen.getByText(/Request again after/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Request to join'}))
  expect(requestGroupJoin).toHaveBeenCalledTimes(1)
  act(()=>f.statusCallback?.({data:()=>({status:'withdrawn',code:f.code,respondedAt:Date.now()-121000}),metadata:{fromCache:false,hasPendingWrites:false}}))
  await waitFor(()=>expect(screen.getByRole('button',{name:'Request to join'})).toBeEnabled())
  fireEvent.click(screen.getByRole('button',{name:'Request to join'}))
  await waitFor(()=>expect(requestGroupJoin).toHaveBeenCalledTimes(2))
  act(()=>f.statusCallback?.({data:()=>({status:'approved'}),metadata:{fromCache:false,hasPendingWrites:false}}))
  fireEvent.click(screen.getByRole('button',{name:'Open Groups'}))
  expect(onOpen).toHaveBeenCalled()
 })
 it('automatically enables same-link retry when the confirmed cooldown ends',async()=>{
  f.status='withdrawn';f.requestCode=f.code;f.respondedAt=Date.now()-119700
  render(<GroupJoinLink code={f.code} uid="bob" onClose={vi.fn()} onSignIn={vi.fn()} onOpen={vi.fn()}/>)
  await screen.findByText('Campus group')
  expect(screen.getByRole('button',{name:'Request to join'})).toBeDisabled()
  await waitFor(()=>expect(screen.getByRole('button',{name:'Request to join'})).toBeEnabled(),{timeout:1500})
  expect(requestGroupJoin).not.toHaveBeenCalled()
 })
 it('honors admin declines for a day, then permits only an explicit retry',async()=>{
  f.status='declined';f.requestCode=f.code;f.respondedAt=Date.now()
  render(<GroupJoinLink code={f.code} uid="bob" onClose={vi.fn()} onSignIn={vi.fn()} onOpen={vi.fn()}/>)
  await screen.findByText('Your request was declined.')
  expect(screen.getByRole('button',{name:'Request to join'})).toBeDisabled()
  act(()=>f.statusCallback?.({data:()=>({status:'declined',code:f.code,respondedAt:Date.now()-86401000}),metadata:{fromCache:false,hasPendingWrites:false}}))
  expect(screen.getByRole('button',{name:'Request to join'})).toBeEnabled()
  expect(requestGroupJoin).not.toHaveBeenCalled()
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
