import {act,cleanup,render,screen,waitFor} from '@testing-library/react'
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest'
import GroupAvatar,{GroupAvatarDisplay} from './GroupAvatar'
import {useGroupAvatar} from '../lib/useGroupAvatar'
import {fetchGroupAvatar} from '../lib/groupAvatar'
vi.mock('../lib/groupAvatar',()=>({isGroupAvatarKey:(value:unknown)=>typeof value==='string'&&value.endsWith('.png'),fetchGroupAvatar:vi.fn()}))
class VisibilityObserver {
 static all:VisibilityObserver[]=[]
 callback: (entries:{isIntersecting:boolean;target:Element}[])=>void
 node:Element|null=null
 disconnected=false
 constructor(callback:VisibilityObserver['callback']) {this.callback=callback;VisibilityObserver.all.push(this)}
 observe(node:Element){this.node=node}
 disconnect(){this.disconnected=true}
 enter(){if(!this.disconnected&&this.node)this.callback([{isIntersecting:true,target:this.node}])}
}
let counter=0
const create=vi.fn(()=> 'blob:group-photo-'+(++counter))
const revoke=vi.fn()
describe('private group photo loading',()=>{
 beforeEach(()=>{
  VisibilityObserver.all=[];counter=0
  vi.stubGlobal('IntersectionObserver',VisibilityObserver)
  vi.stubGlobal('URL',Object.assign(class extends URL {},{createObjectURL:create,revokeObjectURL:revoke}))
  vi.mocked(fetchGroupAvatar).mockResolvedValue(new Blob(['picture'],{type:'image/png'}))
 })
 afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.clearAllMocks()})
 it('requests only six near-viewport photos in a 30-group list, then newly visible rows',async()=>{
  const view=render(<div>{Array.from({length:30},(_,i)=><GroupAvatar key={i} uid="alice" groupId={'group'+i} avatarKey={'photo'+i+'.png'}/>)}</div>)
  expect(VisibilityObserver.all).toHaveLength(30)
  expect(fetchGroupAvatar).not.toHaveBeenCalled()
  act(()=>VisibilityObserver.all.slice(0,6).forEach(observer=>observer.enter()))
  await waitFor(()=>expect(create).toHaveBeenCalledTimes(6))
  expect(fetchGroupAvatar).toHaveBeenCalledTimes(6)
  expect(view.container.querySelectorAll('img')).toHaveLength(6)
  act(()=>VisibilityObserver.all.slice(6,10).forEach(observer=>observer.enter()))
  await waitFor(()=>expect(view.container.querySelectorAll('img')).toHaveLength(10))
  expect(fetchGroupAvatar).toHaveBeenCalledTimes(10)
  view.unmount()
  expect(revoke).toHaveBeenCalledTimes(10)
  expect(VisibilityObserver.all.every(observer=>observer.disconnected)).toBe(true)
 })
 it('aborts an in-flight photo on replacement and requires a new viewport observation',async()=>{
  let finish:(blob:Blob)=>void=()=>undefined
  vi.mocked(fetchGroupAvatar).mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve}))
  const view=render(<GroupAvatar uid="alice" groupId="group1" avatarKey="old.png"/>)
  act(()=>VisibilityObserver.all[0].enter())
  expect(fetchGroupAvatar).toHaveBeenCalledTimes(1)
  const oldSignal=vi.mocked(fetchGroupAvatar).mock.calls[0][3]!
  view.rerender(<GroupAvatar uid="alice" groupId="group1" avatarKey="new.png"/>)
  expect(oldSignal.aborted).toBe(true)
  await act(async()=>finish(new Blob(['old'])))
  expect(create).not.toHaveBeenCalled()
  act(()=>VisibilityObserver.all.at(-1)?.enter())
  await waitFor(()=>expect(create).toHaveBeenCalledTimes(1))
  expect(fetchGroupAvatar).toHaveBeenLastCalledWith('alice','group1','new.png',expect.any(AbortSignal))
 })
 it('shares one mounted thread photo between header/settings, without caching across threads',async()=>{
  function Thread({settings}:{settings:boolean}){
   const url=useGroupAvatar('alice','group1','photo.png')
   return <><GroupAvatarDisplay url={url}/>{settings&&<GroupAvatarDisplay url={url}/>}</>
  }
  const view=render(<Thread settings={false}/>)
  await waitFor(()=>expect(view.container.querySelectorAll('img')).toHaveLength(1))
  view.rerender(<Thread settings/>)
  expect(view.container.querySelectorAll('img')).toHaveLength(2)
  expect(fetchGroupAvatar).toHaveBeenCalledTimes(1)
  expect(view.container.querySelectorAll('img')[0].src).toBe(view.container.querySelectorAll('img')[1].src)
  view.unmount()
  expect(revoke).toHaveBeenCalledTimes(1)
  vi.mocked(fetchGroupAvatar).mockRejectedValueOnce(new Error('Membership revoked'))
  render(<Thread settings/>)
  await waitFor(()=>expect(fetchGroupAvatar).toHaveBeenCalledTimes(2))
  expect(screen.getAllByLabelText('Group profile picture')).toHaveLength(2)
  expect(document.querySelectorAll('img')).toHaveLength(0)
 })
})
