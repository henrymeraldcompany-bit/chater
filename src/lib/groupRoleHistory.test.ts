import {beforeEach,describe,expect,it,vi} from 'vitest'
import {writeBatch,doc,arrayUnion,arrayRemove,serverTimestamp} from 'firebase/firestore'
import {commitGroupRoleChange,type GroupRoleAction} from './groupRoleHistory'
vi.mock('firebase/firestore',()=>({
 doc:vi.fn((...args:unknown[])=>args),
 writeBatch:vi.fn(),arrayUnion:vi.fn((id:string)=>['union',id]),arrayRemove:vi.fn((id:string)=>['remove',id]),serverTimestamp:vi.fn(()=> 'server-time')
}))
const db={} as never
let batch:{set:ReturnType<typeof vi.fn>;update:ReturnType<typeof vi.fn>;commit:ReturnType<typeof vi.fn>}
beforeEach(()=>{vi.clearAllMocks();batch={set:vi.fn(),update:vi.fn(),commit:vi.fn(async()=>undefined)};vi.mocked(writeBatch).mockReturnValue(batch as never)})
describe('atomic group role changes',()=>{
 it.each([
  ['adminPromoted',['union','peer'],false],
  ['adminDemoted',['remove','peer'],false],
  ['ownershipTransferred',['union','peer'],true]
 ] as const)('records %s only in the same commit',async(kind,transform,transfer)=>{
  await commitGroupRoleChange(db,'owner','grp','peer',kind)
  const parent=batch.update.mock.calls[0][1]
  expect(parent).toEqual({adminIds:transform,lastRoleEventId:expect.stringMatching(/^[a-f0-9-]{36}$/),updatedAt:'server-time',...(transfer?{ownerId:'peer'}:{})})
  expect(batch.update).toHaveBeenCalledWith([db,'groups','grp'],parent)
  expect(batch.set).toHaveBeenCalledWith([db,'groups','grp','roleHistory',parent.lastRoleEventId],{kind,actorId:'owner',subjectId:'peer',createdAt:'server-time'})
  expect(batch.commit).toHaveBeenCalledTimes(1)
  expect(doc).toHaveBeenCalledTimes(2)
  expect(serverTimestamp).toHaveBeenCalledTimes(2)
  expect(kind==='adminDemoted'?arrayRemove:arrayUnion).toHaveBeenCalledWith('peer')
 })
 it('fails without attempting a write for invalid targets or action',async()=>{
  for(const [subject,kind] of [['owner','adminPromoted'],['bad/slash','adminDemoted'],['peer','not-real']] as [string,GroupRoleAction][])await expect(commitGroupRoleChange(db,'owner','grp',subject,kind)).rejects.toThrow('Invalid')
  expect(writeBatch).not.toHaveBeenCalled()
 })
 it('surfaces atomic failure without an independent fallback or duplicate write',async()=>{
  batch.commit.mockRejectedValueOnce(Error('permission-denied'))
  await expect(commitGroupRoleChange(db,'owner','grp','peer','adminPromoted')).rejects.toThrow('permission-denied')
  expect(batch.commit).toHaveBeenCalledTimes(1)
 })
})
