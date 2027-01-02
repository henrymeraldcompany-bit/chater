import {InterfaceLanguageContext} from '../lib/interfaceLanguage'
import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest'
import {fetchGroupAdminActivity,type AdminActivityResult} from '../lib/groupAdminActivity'
import GroupAdminActivity from './GroupAdminActivity'
vi.mock('../lib/groupAdminActivity',()=>({fetchGroupAdminActivity:vi.fn()}))
const props={db:{} as never,uid:'owner',groupId:'grp',memberName:(id:string)=>({owner:'You',peer:'Peer'}[id]||'Chater member')}
const activity:AdminActivityResult={rows:[{key:'1',kind:'joinApproved',actorId:'owner',subjectId:'peer',at:1000},{key:'2',kind:'reportDismissed',actorId:'',at:500}],possiblyMore:true}
beforeEach(()=>vi.clearAllMocks());afterEach(cleanup)
describe('private admin activity panel',()=>{
 it('queries only on explicit request, displays safe names and explains limited history',async()=>{
  vi.mocked(fetchGroupAdminActivity).mockResolvedValue(activity)
  render(<GroupAdminActivity {...props}/>)
  expect(fetchGroupAdminActivity).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'Load recent activity'}))
  expect(await screen.findByText('Join request approved')).toBeInTheDocument()
  expect(screen.getByText('Member: Peer')).toBeInTheDocument()
  expect(screen.getByText(/Former or unavailable member/)).toBeInTheDocument()
  expect(screen.getByText(/older or replaced records/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Hide activity'}))
  expect(screen.queryByText('Join request approved')).not.toBeInTheDocument()
 })
 it('cancels on unmount, rejects late display and supports explicit retries',async()=>{
  let active:(()=>boolean)|undefined,finish:((r:AdminActivityResult)=>void)|undefined
  vi.mocked(fetchGroupAdminActivity).mockImplementationOnce((_db,_uid,_group,a)=>{active=a;return new Promise(r=>finish=r)}).mockRejectedValueOnce(Error('offline'))
  const view=render(<GroupAdminActivity key="owner" {...props}/>)
  fireEvent.click(screen.getByRole('button',{name:'Load recent activity'}))
  expect(screen.getByRole('button',{name:'Loading activity…'})).toBeDisabled()
  view.rerender(<GroupAdminActivity key="other" {...props} uid="other"/>)
  expect(active?.()).toBe(false)
  await act(async()=>finish?.(activity))
  expect(screen.queryByText('Join request approved')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Load recent activity'}))
  await waitFor(()=>expect(screen.getByRole('alert')).toHaveTextContent('Could not confirm'))
  expect(screen.getByRole('button',{name:'Refresh activity'})).toBeEnabled()
 })
 it('displays the exact member permission setting transition without claiming a posting-policy change',async()=>{
  vi.mocked(fetchGroupAdminActivity).mockResolvedValue({rows:[{key:'permission',kind:'permissionChanged',actorId:'owner',permissionChange:{field:'memberCreatePolls',before:true,after:false},at:1000}],possiblyMore:false})
  render(<GroupAdminActivity {...props}/>)
  fireEvent.click(screen.getByRole('button',{name:'Load recent activity'}))
  expect(await screen.findByText('Member permission changed')).toBeInTheDocument()
  expect(screen.getByText('Create polls: All members → Admins only')).toBeInTheDocument()
  expect(screen.getByText(/Admin-only posting may override/)).toBeInTheDocument()
 })
 it('renders translated permission event and before/after labels',async()=>{
  vi.mocked(fetchGroupAdminActivity).mockResolvedValue({rows:[{key:'permission',kind:'permissionChanged',actorId:'owner',permissionChange:{field:'memberInvitePeople',before:false,after:true},at:1000}],possiblyMore:false})
  render(<InterfaceLanguageContext.Provider value="fr"><GroupAdminActivity {...props}/></InterfaceLanguageContext.Provider>)
  fireEvent.click(screen.getByRole('button',{name:'Load recent activity'}))
  expect(await screen.findByText('Permission des membres modifiée')).toBeInTheDocument()
  expect(screen.getByText(/Envoyer des invitations directes/)).toHaveTextContent('Administrateurs uniquement → Tous les membres')
 })
 it('renders at most 20 entries initially and expands remaining locally',async()=>{
  vi.mocked(fetchGroupAdminActivity).mockResolvedValue({rows:Array.from({length:22},(_,i)=>({key:String(i),kind:'reportReviewed',actorId:'owner',at:1000+i})),possiblyMore:false})
  render(<GroupAdminActivity {...props}/>)
  fireEvent.click(screen.getByRole('button',{name:'Load recent activity'}))
  await screen.findByRole('button',{name:'Show more (2)'})
  expect(screen.getAllByText('Message report reviewed')).toHaveLength(20)
  fireEvent.click(screen.getByRole('button',{name:'Show more (2)'}))
  expect(screen.getAllByText('Message report reviewed')).toHaveLength(22)
  expect(fetchGroupAdminActivity).toHaveBeenCalledTimes(1)
 })
})

it('renders posting restriction and reopening distinctly from member permissions',async()=>{
 vi.mocked(fetchGroupAdminActivity).mockResolvedValue({rows:[{key:'posting',kind:'postingChanged',actorId:'owner',postingChange:{before:false,after:true},at:1000},{key:'reopen',kind:'postingChanged',actorId:'owner',postingChange:{before:true,after:false},at:2000}],possiblyMore:false})
 render(<GroupAdminActivity {...props}/>)
 fireEvent.click(screen.getByRole('button',{name:'Load recent activity'}))
 expect(await screen.findByText('Send messages: All members → Admins only')).toBeInTheDocument()
 expect(screen.getByText('Send messages: Admins only → All members')).toBeInTheDocument()
})

it('gives anonymous departure records truthful distinct labels and prior role',async()=>{
 vi.mocked(fetchGroupAdminActivity).mockResolvedValue({rows:[{key:'left',kind:'memberLeft',actorId:'',departureWasAdmin:true,at:1000},{key:'removed',kind:'memberRemoved',actorId:'owner',departureWasAdmin:false,at:2000}],possiblyMore:false})
 render(<GroupAdminActivity {...props}/>)
 fireEvent.click(screen.getByRole('button',{name:'Load recent activity'}))
 expect(await screen.findByText('Member left the group')).toBeInTheDocument()
 expect(screen.getByText('Member removed from group')).toBeInTheDocument()
 expect(screen.getByText('Was an admin')).toBeInTheDocument()
 expect(screen.getByText('Was a member')).toBeInTheDocument()
})

it('displays information-change flags without copying the old group metadata',async()=>{
 vi.mocked(fetchGroupAdminActivity).mockResolvedValue({rows:[{key:'info',kind:'infoChanged',actorId:'owner',infoChange:{nameChanged:true,descriptionChanged:true},at:1000}],possiblyMore:false})
 render(<InterfaceLanguageContext.Provider value="fr"><GroupAdminActivity {...props}/></InterfaceLanguageContext.Provider>)
 fireEvent.click(screen.getByRole('button',{name:'Load recent activity'}))
 expect(await screen.findByText('Informations du groupe modifiées')).toBeInTheDocument()
 expect(screen.getByText('Nom et description modifiés')).toBeInTheDocument()
})

it('renders added/replaced/removed photo reference events without photo keys or images',async()=>{
 vi.mocked(fetchGroupAdminActivity).mockResolvedValue({rows:[{key:'1',kind:'avatarAdded',actorId:'owner',at:1000},{key:'2',kind:'avatarReplaced',actorId:'owner',at:2000},{key:'3',kind:'avatarRemoved',actorId:'',at:3000}],possiblyMore:false})
 render(<GroupAdminActivity {...props}/>)
 fireEvent.click(screen.getByRole('button',{name:'Load recent activity'}))
 expect(await screen.findByText('Group photo added')).toBeInTheDocument()
 expect(screen.getByText('Group photo replaced')).toBeInTheDocument()
 expect(screen.getByText('Group photo removed')).toBeInTheDocument()
 expect(screen.queryByRole('img')).toBeNull()
})
