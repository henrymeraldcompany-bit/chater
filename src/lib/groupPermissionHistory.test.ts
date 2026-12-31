import {beforeEach,describe,expect,it,vi} from 'vitest'
import {writeBatch,doc,serverTimestamp} from 'firebase/firestore'
import {commitGroupPermissionChange,memberPermissionFields,type MemberPermissionField} from './groupPermissionHistory'
vi.mock('firebase/firestore',()=>({doc:vi.fn((...parts:unknown[])=>parts),serverTimestamp:vi.fn(()=> 'server-time'),writeBatch:vi.fn()}))
const db={} as never
let batch:{set:ReturnType<typeof vi.fn>;update:ReturnType<typeof vi.fn>;commit:ReturnType<typeof vi.fn>}
beforeEach(()=>{vi.clearAllMocks();batch={set:vi.fn(),update:vi.fn(),commit:vi.fn(async()=>undefined)};vi.mocked(writeBatch).mockReturnValue(batch as never)})
describe('atomic member permission history',()=>{
 it.each(memberPermissionFields)('writes exact change of %s in one batch',async field=>{
  await commitGroupPermissionChange(db,'owner','grp',field,false,true)
  const parent=batch.update.mock.calls[0][1]
  expect(parent).toEqual({[field]:true,lastPermissionEventId:expect.stringMatching(/^[a-f0-9-]{36}$/),updatedAt:'server-time'})
  expect(batch.update).toHaveBeenCalledWith([db,'groups','grp'],parent)
  expect(batch.set).toHaveBeenCalledWith([db,'groups','grp','permissionHistory',parent.lastPermissionEventId],{permission:field,actorId:'owner',before:false,after:true,createdAt:'server-time'})
  expect(batch.commit).toHaveBeenCalledTimes(1);expect(doc).toHaveBeenCalledTimes(2);expect(serverTimestamp).toHaveBeenCalledTimes(2)
 })
 it('rejects invalid permission, identity, no-op, and non-boolean values before writing',async()=>{
  for(const [field,before,after] of [['adminOnly',false,true],['memberPinMessages',true,true],['memberCreateTasks','false',true]] as [MemberPermissionField,boolean,boolean][])await expect(commitGroupPermissionChange(db,'owner','grp',field,before,after)).rejects.toThrow('Invalid')
  expect(writeBatch).not.toHaveBeenCalled()
 })
 it('does not attempt a separate fallback or duplicate on stale permission failure',async()=>{
  batch.commit.mockRejectedValueOnce(Error('permission-denied'))
  await expect(commitGroupPermissionChange(db,'owner','grp','memberInvitePeople',true,false)).rejects.toThrow('permission-denied')
  expect(batch.commit).toHaveBeenCalledTimes(1)
 })
})
