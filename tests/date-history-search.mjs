// Isolated emulator only: query actual private paths, boundaries and authorization.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing'
import {doc,getDocFromServer,getDocsFromServer,onSnapshot,setDoc,updateDoc,serverTimestamp,Timestamp,writeBatch} from 'firebase/firestore'
import {dateHistoryQuery,localDayBounds,confirmedDatePage,visibleDateRows} from '../src/lib/dateHistory.ts'
if(!process.env.FIRESTORE_EMULATOR_HOST||!/^localhost:|^127\.0\.0\.1:|^\[::1\]:/.test(process.env.FIRESTORE_EMULATOR_HOST))throw Error('Local emulator required')
const env=await initializeTestEnvironment({projectId:'demo-chater',firestore:{rules:await readFile(new URL('../firestore.rules',import.meta.url),'utf8')}})
const b=localDayBounds('2026-12-24'),stamp=new Timestamp(b.start.seconds+60,123456789),prior=new Timestamp(b.start.seconds-1,999999999),edge=new Timestamp(b.end.seconds-1,999999999)
const direct='alice__bob',group='qa-group'
const scopes=[['conversations',direct],['groups',group]]
const row=i=>'row-'+String(i).padStart(3,'0')
const wait=async(predicate,label)=>{const end=Date.now()+15000;while(Date.now()<end){if(predicate())return;await new Promise(r=>setTimeout(r,30))}throw Error('Timed out '+label)}
const stops=[]
try{
 await env.clearFirestore()
 const user=(id,verified=true)=>env.authenticatedContext(id,{email_verified:verified}).firestore()
 const alice=user('alice'),bob=user('bob'),outsider=user('outsider'),guest=user('bob',false)
 await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore()
  for(const uid of ['alice','bob','outsider'])await setDoc(doc(db,'users',uid),{uid})
  await setDoc(doc(db,'conversations',direct),{participants:['alice','bob'],createdAt:stamp,lastMessageAt:stamp,lastMessageId:'row-064',lastMessageSenderId:'alice',lastMessageText:'fixture',updatedAt:stamp})
  await setDoc(doc(db,'groups',group),{name:'QA',ownerId:'alice',memberIds:['alice','bob'],adminIds:['alice'],description:'',adminOnly:false,createdAt:stamp,updatedAt:stamp,lastMessageAt:stamp,lastMessageId:'row-064',lastMessageText:'fixture'})
  for(const [scope,id] of scopes){
   const batch=writeBatch(db)
   for(let i=0;i<65;i++)batch.set(doc(db,scope,id,'messages',row(i)),{senderId:'alice',recipientId:'bob',recipientIds:['bob'],text:'Fixture '+i,createdAt:stamp})
   for(const [key,time] of [['before',prior],['start',b.start],['last-nanosecond',edge],['next',b.end]])batch.set(doc(db,scope,id,'messages',key),{senderId:'alice',recipientId:'bob',recipientIds:['bob'],text:key,createdAt:time})
   await batch.commit()
  }
 })
 for(const [scope,id] of scopes){
  let p=confirmedDatePage(await assertSucceeds(getDocsFromServer(dateHistoryQuery(bob,scope,id,b,null))),b)
  assert.equal(p.rows.length,60);assert.equal(p.rows[0].id,'last-nanosecond');assert.equal(p.rows[0].stamp.nanoseconds,999999000)
  assert(p.mayHaveOlder);assert.equal(p.cursor.createdAt.nanoseconds,123456000)
  let tail=confirmedDatePage(await assertSucceeds(getDocsFromServer(dateHistoryQuery(bob,scope,id,b,p.cursor))),b)
  assert.equal(tail.rows.length,7);assert.equal(tail.rows.at(-1).id,'start');assert(!tail.mayHaveOlder)
  assert.equal(new Set([...p.rows,...tail.rows].map(x=>x.id)).size,67)
  assert(![...p.rows,...tail.rows].some(x=>['before','next'].includes(x.id)))
  await assertFails(getDocsFromServer(dateHistoryQuery(outsider,scope,id,b,null)))
  await assertFails(getDocsFromServer(dateHistoryQuery(guest,scope,id,b,null)))
  let state=null
  stops.push(onSnapshot(dateHistoryQuery(bob,scope,id,b,null),{includeMetadataChanges:true},s=>{state=confirmedDatePage(s,b)},()=>{state=null}))
  await wait(()=>state?.rows.some(x=>x.id===row(64)),'first page')
  await env.withSecurityRulesDisabled(async ctx=>updateDoc(doc(ctx.firestore(),scope,id,'messages',row(64)),{text:'',deletedAt:serverTimestamp(),deletedBy:'alice',reactions:{}}))
  await wait(()=>state?.rows.find(x=>x.id===row(64))?.retracted,'retraction observed')
  assert(!visibleDateRows(state.rows,new Set([row(63)]),0,'').some(x=>[row(64),row(63)].includes(x.id)))
 }
 // The group thread watches its exact membership document independently.
 // SDKs can reuse an existing query target before server listener invalidation.
 // Wait for the parent membership listener to revoke access, then close the
 // bounded page (the UI does this), and check a fresh server query.
 let membership=null
 stops.push(onSnapshot(doc(bob,'groups',group),{includeMetadataChanges:true},s=>{if(!s.metadata.fromCache&&!s.metadata.hasPendingWrites)membership=!!s.exists()&&s.data().memberIds.includes('bob')},()=>{membership=false}))
 await wait(()=>membership===true,'confirmed membership')
 await assertSucceeds(updateDoc(doc(alice,'groups',group),{memberIds:['alice'],adminIds:['alice'],updatedAt:serverTimestamp()}))
 await wait(()=>membership===false,'membership revoked')
 assert.deepEqual((await assertSucceeds(getDocFromServer(doc(alice,'groups',group)))).data().memberIds,['alice'])
 stops.splice(0).forEach(stop=>stop())
 const freshBob=user('bob')
 await assertFails(getDocFromServer(doc(freshBob,'groups',group)))
 await assertFails(getDocsFromServer(dateHistoryQuery(freshBob,'groups',group,b,null)))
 await assertSucceeds(getDocsFromServer(dateHistoryQuery(alice,'groups',group,b,null)))
 console.log('Date history verified: exact day boundaries incl. final stored microsecond, tied Timestamp/ID 60+7, independent private paths, outsiders/unverified denied, live retraction and membership revocation.')
}finally{stops.forEach(stop=>stop());await env.cleanup()}
