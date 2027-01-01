import {afterEach,expect,it,vi} from 'vitest'
import {submitAccountReport} from './accountReport'
import type {Firestore} from 'firebase/firestore'
const f=vi.hoisted(()=>({set:vi.fn(),commit:vi.fn(async()=>undefined)}))
vi.mock('firebase/firestore',()=>({collection:(_db:unknown,path:string)=>({path}),doc:(_db:unknown,...path:string[])=>path.length?path:{id:'random_report_id',path:['reports','random_report_id']},serverTimestamp:()=> 'SERVER_TIME',writeBatch:()=>({set:f.set,commit:f.commit})}))
afterEach(()=>vi.clearAllMocks())
it('atomically commits only a metadata report and exact private pacing marker',async()=>{
 await submitAccountReport({} as Firestore,'zoe','amy','harassment')
 expect(f.set).toHaveBeenNthCalledWith(1,['users','zoe','settings','accountReportRate'],{reportId:'random_report_id',lastAt:'SERVER_TIME'})
 expect(f.set).toHaveBeenNthCalledWith(2,{id:'random_report_id',path:['reports','random_report_id']},{reporterUid:'zoe',reportedUid:'amy',conversationId:'amy__zoe',reason:'harassment',createdAt:'SERVER_TIME'})
 expect(f.set).toHaveBeenCalledTimes(2);expect(f.commit).toHaveBeenCalledTimes(1)
})
it('never sends self reports, arbitrary reason text or malformed identities',async()=>{
 for(const [from,to,reason] of [['a','a','spam'],['a','b','message content'],['a','b/c','spam'],['','b','other']]){
  await expect(submitAccountReport({} as Firestore,from,to,reason)).rejects.toThrow('Invalid account report.')
 }
 expect(f.set).not.toHaveBeenCalled();expect(f.commit).not.toHaveBeenCalled()
})
it('does not retry or imply success on interrupted or denied atomic commit',async()=>{
 f.commit.mockRejectedValueOnce(Error('not confirmed'))
 await expect(submitAccountReport({} as Firestore,'a','b','spam')).rejects.toThrow('not confirmed')
 expect(f.commit).toHaveBeenCalledTimes(1)
})
