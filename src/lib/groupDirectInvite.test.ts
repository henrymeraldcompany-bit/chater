import {afterEach,describe,expect,it,vi} from 'vitest'
import type {Firestore} from 'firebase/firestore'
import {sendDirectGroupInvite} from './groupDirectInvite'
const f=vi.hoisted(()=>({set:vi.fn(),commit:vi.fn(async()=>undefined)}))
vi.mock('firebase/firestore',()=>({doc:(_db:unknown,...path:string[])=>path,serverTimestamp:()=> 'SERVER_TIME',writeBatch:()=>({set:f.set,commit:f.commit})}))
describe('direct group invitation pacing',()=>{
 afterEach(()=>vi.clearAllMocks())
 it('atomically sends one exact invitation with its private server-time pacing record',async()=>{
  await sendDirectGroupInvite({} as Firestore,'owner','group','Study','peer')
  expect(f.set).toHaveBeenCalledTimes(2)
  expect(f.set).toHaveBeenNthCalledWith(1,['users','owner','settings','groupInviteRate'],{lastAt:'SERVER_TIME',inviteId:'group__peer'})
  expect(f.set).toHaveBeenNthCalledWith(2,['groupInvites','group__peer'],{groupId:'group',name:'Study',invitedBy:'owner',recipientId:'peer',status:'pending',createdAt:'SERVER_TIME'})
  expect(f.commit).toHaveBeenCalledTimes(1)
 })
 it('propagates a server rejection without retrying or claiming success',async()=>{
  f.commit.mockRejectedValueOnce(Error('Rate or permission denied'))
  await expect(sendDirectGroupInvite({} as Firestore,'owner','group','Study','peer')).rejects.toThrow('Rate or permission denied')
  expect(f.commit).toHaveBeenCalledTimes(1)
 })
})
