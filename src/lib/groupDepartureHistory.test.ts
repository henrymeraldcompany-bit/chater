import {expect,it,vi} from 'vitest'
import {canPhysicallyDeleteEmptyGroup,commitGroupDeparture,groupHasAuditHistory} from './groupDepartureHistory'
const f=vi.hoisted(()=>({set:vi.fn(),update:vi.fn(),commit:vi.fn(async()=>undefined)}))
vi.mock('firebase/firestore',()=>({doc:(...p:unknown[])=>p,serverTimestamp:()=>0,arrayRemove:(x:string)=>({remove:x}),writeBatch:()=>f}))
it('never recycles a legacy or any audit-bearing empty group during closing account cleanup',()=>{
 expect(canPhysicallyDeleteEmptyGroup({lastMessageId:''})).toBe(true)
 expect(canPhysicallyDeleteEmptyGroup({lastMessageId:'existing'})).toBe(false)
 expect(canPhysicallyDeleteEmptyGroup({onlyAdminsCanSend:false})).toBe(false)
 for(const key of ['lastRoleEventId','lastPermissionEventId','lastPostingEventId','lastDepartureEventId','lastInfoEventId','lastAvatarEventId']){
  expect(groupHasAuditHistory({[key]:'marker'})).toBe(true)
  expect(canPhysicallyDeleteEmptyGroup({lastMessageId:'',[key]:'marker'})).toBe(false)
 }
 expect(canPhysicallyDeleteEmptyGroup({lastMessageId:'',lastDepartureEventId:null})).toBe(false)
})
it('uses exact member and admin removal and a single authentic self-leave event',async()=>{
 const db={} as never
 await commitGroupDeparture(db,'owner','group','owner',true)
 const value=f.update.mock.calls[0][1],marker=value.lastDepartureEventId
 expect(value).toEqual({memberIds:{remove:'owner'},adminIds:{remove:'owner'},lastDepartureEventId:expect.stringMatching(/^[a-f0-9-]{36}$/),updatedAt:0})
 expect(f.set).toHaveBeenCalledWith([db,'groups','group','departureHistory',marker],{actorId:'owner',kind:'memberLeft',subjectId:'owner',wasAdmin:true,createdAt:0})
 expect(f.commit).toHaveBeenCalledOnce()
 await expect(commitGroupDeparture(db,'../bad','group','owner',true)).rejects.toThrow('Invalid')
})
