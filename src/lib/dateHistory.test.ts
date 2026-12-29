import {describe,expect,it} from 'vitest'
import {initializeApp,deleteApp} from 'firebase/app'
import {collection,documentId,getFirestore,query,queryEqual,orderBy,limit,startAfter,Timestamp,where,type QuerySnapshot} from 'firebase/firestore'
import {confirmedDatePage,dateHistoryQuery,localDateInput,localDayBounds,visibleDateRows} from './dateHistory'
describe('bounded historical date search',()=>{
 it('uses local calendar boundaries, checks dates, and excludes invalid rollover',()=>{
  const day='2026-03-08',b=localDayBounds(day)!
  expect(b.start.toMillis()).toBe(new Date(2026,2,8).getTime())
  expect(b.end.toMillis()).toBe(new Date(2026,2,9).getTime())
  expect(localDateInput(new Date(2026,2,8,23))).toBe(day)
  expect(localDayBounds('2026-02-29')).toBeNull()
  expect(localDayBounds('2024-02-29')).not.toBeNull()
  expect(localDayBounds('2026-12-32')).toBeNull()
  if(Intl.DateTimeFormat().resolvedOptions().timeZone==='America/New_York'){
   expect((b.end.toMillis()-b.start.toMillis())/3600000).toBe(23)
   const fall=localDayBounds('2026-11-01')!
   expect((fall.end.toMillis()-fall.start.toMillis())/3600000).toBe(25)
  }
 })
 it('queries one scope with exact Timestamp+ID cursor, date constraints and a hard limit',async()=>{
  const app=initializeApp({projectId:'demo-date-unit'},'date-unit')
  try{
   const db=getFirestore(app),bounds=localDayBounds('2026-12-24')!,cursor={createdAt:new Timestamp(bounds.end.seconds-1,999999999),id:'row'}
   for(const scope of ['conversations','groups'] as const){
    const ref=collection(db,scope,'fixture','messages')
    const constraints=[where('createdAt','>=',bounds.start),where('createdAt','<',bounds.end),orderBy('createdAt','desc'),orderBy(documentId(),'desc')]
    expect(queryEqual(dateHistoryQuery(db,scope,'fixture',bounds,null),query(ref,...constraints,limit(60)))).toBe(true)
    expect(queryEqual(dateHistoryQuery(db,scope,'fixture',bounds,cursor),query(ref,...constraints,startAfter(cursor.createdAt,cursor.id),limit(60)))).toBe(true)
    expect(queryEqual(dateHistoryQuery(db,scope,'fixture',null,null),query(ref,orderBy('createdAt','desc'),orderBy(documentId(),'desc'),limit(60)))).toBe(true)
    expect(queryEqual(dateHistoryQuery(db,scope,'fixture',null,cursor),query(ref,orderBy('createdAt','desc'),orderBy(documentId(),'desc'),startAfter(cursor.createdAt,cursor.id),limit(60)))).toBe(true)
   }
  }finally{await deleteApp(app)}
 })
 it('retains submillisecond end boundary and excludes cache, hidden, cleared, retracted and invalid rows from search',()=>{
  const b=localDayBounds('2026-12-24')!
  const row=(id:string,createdAt:Timestamp,extra={})=>({id,data:()=>({senderId:'bob',text:id,createdAt,...extra}),metadata:{hasPendingWrites:false}})
  const make=(docs:unknown[],fromCache=false,pending=false)=>({docs,metadata:{fromCache,hasPendingWrites:pending}}) as unknown as QuerySnapshot
  const beforeEnd=new Timestamp(b.end.seconds-1,999999999),stamp=new Timestamp(b.start.seconds+1,123456789)
  const docs=[row('edge',beforeEnd),row('hidden',stamp),row('deleted',stamp,{deletedAt:stamp,text:'SECRET'}),row('attachment',stamp,{text:'',attachment:{name:'Notes.PDF',url:'SECRET'}}),row('cleared',b.start)]
  const p=confirmedDatePage(make(docs),b)!
  expect(p.cursor?.id).toBe('cleared')
  expect(p.rows[0].stamp.nanoseconds).toBe(999999999)
  expect(p.rows[3]).not.toHaveProperty('attachment')
  expect(visibleDateRows(p.rows,new Set(['hidden']),b.start.toMillis(),'')).toEqual([p.rows[0],p.rows[3]])
  expect(visibleDateRows(p.rows,new Set(),b.start.toMillis(),'pdf').map(r=>r.id)).toEqual(['attachment'])
  expect(confirmedDatePage(make([row('tomorrow',b.end)]),b)).toBeNull()
  expect(confirmedDatePage(make([row('tomorrow',b.end)]),null)?.rows[0].id).toBe('tomorrow')
  expect(confirmedDatePage(make(docs,true),b)).toBeNull()
  expect(confirmedDatePage(make(docs,false,true),b)).toBeNull()
 })
})
