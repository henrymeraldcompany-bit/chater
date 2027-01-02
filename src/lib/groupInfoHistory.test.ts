import {beforeEach,expect,it,vi} from 'vitest'
import {commitGroupInfoChange} from './groupInfoHistory'
const f=vi.hoisted(()=>({get:vi.fn(),set:vi.fn(),update:vi.fn(),run:vi.fn()}))
vi.mock('firebase/firestore',()=>({doc:(...p:unknown[])=>p,serverTimestamp:()=>0,runTransaction:(_db:unknown,fn:(tx:unknown)=>Promise<void>)=>{f.run();return fn(f)}}))
const db={} as never,before={name:'Old name',description:'Original details'},after={name:'New name',description:'Original details'}
const snapshot=(overrides={})=>({exists:()=>true,data:()=>({...before,memberIds:['owner','peer'],adminIds:['owner'],memberEditInfo:true,...overrides})})
beforeEach(()=>{vi.clearAllMocks();f.get.mockResolvedValue(snapshot())})
it('records only actual changed field and booleans in the same transaction',async()=>{
 await commitGroupInfoChange(db,'peer','group',before,after)
 const event=f.update.mock.calls[0][1].lastInfoEventId
 expect(f.update).toHaveBeenCalledWith([db,'groups','group'],{name:'New name',lastInfoEventId:expect.stringMatching(/^[a-f0-9-]{36}$/),updatedAt:0})
 expect(f.set).toHaveBeenCalledWith([db,'groups','group','infoHistory',event],{actorId:'peer',nameChanged:true,descriptionChanged:false,createdAt:0})
})
it('avoids network and log creation for a no-op',async()=>{
 await commitGroupInfoChange(db,'owner','group',before,before)
 expect(f.run).not.toHaveBeenCalled()
})
it.each([{name:'Other edit'},{description:'Concurrent edit'}])('refuses a concurrent edit without overwriting it: %o',async change=>{
 f.get.mockResolvedValue(snapshot(change))
 await expect(commitGroupInfoChange(db,'peer','group',before,after)).rejects.toThrow('changed')
 expect(f.update).not.toHaveBeenCalled();expect(f.set).not.toHaveBeenCalled()
})
it.each([{memberEditInfo:false},{memberIds:['owner']}])('refuses stale authority: %o',async change=>{
 f.get.mockResolvedValue(snapshot(change))
 await expect(commitGroupInfoChange(db,'peer','group',before,after)).rejects.toThrow('no longer permitted')
 expect(f.set).not.toHaveBeenCalled()
})
