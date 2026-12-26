import {expect,it} from 'vitest'
import {mergeCallHistoryPage} from './callHistoryPaging'
const row=(id:string,seconds:number,nanoseconds:number)=>({id,data:()=>({createdAt:{seconds,nanoseconds}})})
it('merges both directions with exact nanosecond and ASCII document ID ordering before limiting',()=>{
 const a=row('Z',100,100),b=row('a',100,100),c=row('m',100,99),d=row('Q',99,999_999_999)
 const p=mergeCallHistoryPage([[a,c],[b,d]],2)
 expect(p.rows.map(r=>r.id)).toEqual(['a','Z'])
 expect(p.cursor).toBe(a)
 expect(p.hasOlder).toBe(true)
 expect(mergeCallHistoryPage([[c],[d]],2)).toMatchObject({rows:[c,d],hasOlder:false,cursor:d})
})
it('deduplicates overlapping rows and uses the lookahead without including it in the page',()=>{
 const a=row('a',100,100),b=row('b',99,0),c=row('c',98,0)
 expect(mergeCallHistoryPage([[a,b],[b,c]],2)).toMatchObject({rows:[a,b],hasOlder:true,cursor:b})
 expect(mergeCallHistoryPage([[],[]],2)).toEqual({rows:[],hasOlder:false,cursor:null})
})
