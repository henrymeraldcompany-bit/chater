import {describe,expect,it} from 'vitest'
import {initializeApp,deleteApp} from 'firebase/app'
import {collection,documentId,getFirestore,query,queryEqual,orderBy,limit,startAfter,endAt,Timestamp,type QuerySnapshot} from 'firebase/firestore'
import {confirmedHistoryPage,DIRECT_HISTORY_PAGE_SIZE,discoverDirectHistoryPage,mergeDirectHistoryRanges,watchDirectHistoryRange} from './directHistoryPaging'

const cursor={createdAt:new Timestamp(1700000000,123456789),id:'row-060'}
const make=(count:number,pending=false,fromCache=false,invalid=false)=>({
 metadata:{hasPendingWrites:pending,fromCache},
 docs:Array.from({length:count},(_,i)=>({id:'row-'+String(i).padStart(3,'0'),data:()=>({createdAt:invalid?123:cursor.createdAt}),metadata:{hasPendingWrites:pending}}))
}) as unknown as QuerySnapshot
describe('direct history bounded query foundation',()=>{
 it('uses exactly 60 confirmed docs and retains nanosecond and ID boundary',()=>{
  const p=confirmedHistoryPage(make(60))
  expect(p?.docs).toHaveLength(60);expect(p?.mayHaveOlder).toBe(true)
  expect(p?.cursor).toEqual({createdAt:cursor.createdAt,id:'row-059'})
  expect(p?.cursor?.createdAt.nanoseconds).toBe(123456789)
  expect(confirmedHistoryPage(make(59))?.mayHaveOlder).toBe(false)
  expect(confirmedHistoryPage(make(0))).toEqual({docs:[],cursor:null,mayHaveOlder:false})
 })
 it('does not promote cache, pending, invalid or excess rows to a confirmed cursor',()=>{
  expect(confirmedHistoryPage(make(60,true))).toBeNull()
  expect(confirmedHistoryPage(make(60,false,true))).toBeNull()
  expect(confirmedHistoryPage(make(60,false,false,true))).toBeNull()
  expect(confirmedHistoryPage(make(61))).toBeNull()
  const mixed=make(60);Object.defineProperty(mixed.docs[0].metadata,'hasPendingWrites',{value:true})
  expect(confirmedHistoryPage(mixed)).toBeNull()
 })
 it('constructs exact stable disjoint query boundaries',async()=>{
  const app=initializeApp({projectId:'demo-direct-history-unit'},'direct-history-unit')
  try{
   const db=getFirestore(app),ref=collection(db,'conversations','a__b','messages')
   const order=[orderBy('createdAt','desc'),orderBy(documentId(),'desc')]
   const through={createdAt:new Timestamp(1700000000,123456001),id:'older'}
   expect(queryEqual(discoverDirectHistoryPage(db,'a__b'),query(ref,...order,limit(DIRECT_HISTORY_PAGE_SIZE)))).toBe(true)
   expect(queryEqual(discoverDirectHistoryPage(db,'a__b',cursor),query(ref,...order,startAfter(cursor.createdAt,cursor.id),limit(60)))).toBe(true)
   expect(queryEqual(watchDirectHistoryRange(db,'a__b',null,cursor),query(ref,...order,endAt(cursor.createdAt,cursor.id)))).toBe(true)
   expect(queryEqual(watchDirectHistoryRange(db,'a__b',cursor,through),query(ref,...order,startAfter(cursor.createdAt,cursor.id),endAt(through.createdAt,through.id)))).toBe(true)
   expect(queryEqual(watchDirectHistoryRange(db,'a__b',cursor,null),query(ref,...order,startAfter(cursor.createdAt,cursor.id)))).toBe(true)
   const group=collection(db,'groups','test-group','messages')
   expect(queryEqual(discoverDirectHistoryPage(db,'test-group',null,'groups'),query(group,...order,limit(60)))).toBe(true)
   expect(queryEqual(watchDirectHistoryRange(db,'test-group',cursor,through,'groups'),query(group,...order,startAfter(cursor.createdAt,cursor.id),endAt(through.createdAt,through.id)))).toBe(true)
  }finally{await deleteApp(app)}
 })
 it('replaces windows rather than retaining deleted rows or stale payloads',()=>{
  const row=(id:string,text=id)=>({id,text})
  const latest=[row('d'),row('c','edited')],older=[row('b'),row('a')]
  expect(mergeDirectHistoryRanges([latest,older]).map(x=>x.id)).toEqual(['a','b','c','d'])
  expect(mergeDirectHistoryRanges([latest,[row('c','old'),row('a')]])).toEqual([row('a'),row('c','edited'),row('d')])
  expect(mergeDirectHistoryRanges([[row('e'),row('d'),row('c','deleted tombstone')],[row('a')]])).toEqual([row('a'),row('c','deleted tombstone'),row('d'),row('e')])
  expect(mergeDirectHistoryRanges([])).toEqual([])
 })
})
