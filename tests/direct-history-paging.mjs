// Isolated Firestore emulator only. Node 22.18+ supports this type-only TS module.
// Run with firebase emulators:exec --only firestore --project demo-chater.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing'
import {collection,doc,getDoc,getDocsFromServer,onSnapshot,serverTimestamp,setDoc,updateDoc,deleteDoc,Timestamp,writeBatch} from 'firebase/firestore'
import {confirmedHistoryPage,discoverDirectHistoryPage,watchDirectHistoryRange,mergeDirectHistoryRanges} from '../src/lib/directHistoryPaging.ts'

if(!process.env.FIRESTORE_EMULATOR_HOST||!/^localhost:|^127\.0\.0\.1:|^\[::1\]:/.test(process.env.FIRESTORE_EMULATOR_HOST))throw Error('Local emulator required')
const env=await initializeTestEnvironment({projectId:'demo-chater',firestore:{rules:await readFile(new URL('../firestore.rules',import.meta.url),'utf8')}})
const conversation='alice__bob'
const stops=[]
const record=(i)=>'message-'+String(i).padStart(4,'0')
const path=(db,id)=>doc(db,'conversations',conversation,'messages',id)
const watch=(q,accept)=>{
 let current
 const waiting=new Set()
 const stop=onSnapshot(q,{includeMetadataChanges:true},s=>{
  if(s.metadata.fromCache||s.metadata.hasPendingWrites)return
  current=s
  for(const fn of waiting)fn()
 },e=>{for(const fn of waiting)fn(e)})
 stops.push(stop)
 return (predicate=accept)=>new Promise((resolve,reject)=>{
  let timeout
  const check=error=>{
   if(error){clearTimeout(timeout);waiting.delete(check);reject(error);return}
   if(current&&predicate(current)){clearTimeout(timeout);waiting.delete(check);resolve(current)}
  }
  waiting.add(check);timeout=setTimeout(()=>{waiting.delete(check);reject(Error('Live snapshot timeout'))},15000);check()
 })
}
try{
 await env.clearFirestore()
 const alice=env.authenticatedContext('alice',{email_verified:true}).firestore()
 const bob=env.authenticatedContext('bob',{email_verified:true}).firestore()
 const outsider=env.authenticatedContext('outsider',{email_verified:true}).firestore()
 const guest=env.unauthenticatedContext().firestore()
 const stamp=new Timestamp(Math.floor(Date.now()/1000)-60,123456000)
 await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore()
  await Promise.all(['alice','bob','outsider'].map(uid=>setDoc(doc(db,'users',uid),{uid})))
  await setDoc(doc(db,'conversations',conversation),{participants:['alice','bob'],createdAt:stamp,lastMessageId:record(999),lastMessageAt:stamp,lastMessageSenderId:'alice',lastMessageText:'fixture 999',updatedAt:stamp})
  for(let base=0;base<1000;base+=250){
   const batch=writeBatch(db)
   for(let i=base;i<base+250;i++)batch.set(path(db,record(i)),{senderId:'alice',recipientId:'bob',createdAt:stamp,text:'fixture '+i})
   await batch.commit()
  }
 })
 const t=performance.now()
 const initial=confirmedHistoryPage(await assertSucceeds(getDocsFromServer(discoverDirectHistoryPage(bob,conversation))))
 assert(initial?.cursor)
 assert.equal(initial.docs.length,60);assert.equal(initial.cursor.id,record(940));assert.equal(initial.cursor.createdAt.nanoseconds,123456000)
 const initialMs=performance.now()-t
 await assertFails(getDocsFromServer(discoverDirectHistoryPage(outsider,conversation)))
 await assertFails(getDocsFromServer(watchDirectHistoryRange(guest,conversation,null,initial.cursor)))
 // Exact lookup for a quoted or pinned message must remain participant-scoped.
 assert.equal((await assertSucceeds(getDoc(path(bob,record(12))))).data().text,'fixture 12')
 await assertFails(getDoc(path(outsider,record(12))))
 const head=watch(watchDirectHistoryRange(bob,conversation,null,initial.cursor),s=>s.size===60)
 assert.equal((await head()).size,60)
 const next=confirmedHistoryPage(await assertSucceeds(getDocsFromServer(discoverDirectHistoryPage(bob,conversation,initial.cursor))))
 assert(next?.cursor)
 assert.equal(next.docs.length,60);assert.equal(next.cursor.id,record(880))
 const older=watch(watchDirectHistoryRange(bob,conversation,initial.cursor,next.cursor),s=>s.size===60)
 assert.equal((await older()).size,60)
 // New message arrives AFTER the older-page cursor is chosen; fixed head
 // retains row 940, unlike a rolling latest-60 result.
 await env.withSecurityRulesDisabled(async ctx=>setDoc(path(ctx.firestore(),'new-message'),{senderId:'alice',recipientId:'bob',createdAt:serverTimestamp(),text:'new'}))
 const liveHead=await head(s=>s.size===61&&s.docs[0].id==='new-message')
 assert.equal(liveHead.docs.at(-1).id,record(940))
 const liveOlder=await older()
 const merged=mergeDirectHistoryRanges([liveHead.docs,liveOlder.docs])
 assert.equal(merged.length,121);assert.equal(merged[0].id,record(880));assert.equal(merged.at(-1).id,'new-message')
 // A real authorized edit and retraction of older loaded rows must reach
 // the fixed live range, not leave a stale copy after pagination.
 await assertSucceeds(updateDoc(path(alice,record(900)),{text:'edited fixture',editedAt:serverTimestamp()}))
 await older(s=>s.docs.find(d=>d.id===record(900))?.data().text==='edited fixture')
 await assertSucceeds(updateDoc(path(alice,record(900)),{text:'',deletedAt:serverTimestamp(),reactions:{}}))
 await older(s=>!!s.docs.find(d=>d.id===record(900))?.data().deletedAt)
 // Legacy physical delete remains permitted under current rules. Deleting
 // a boundary must not shift the other page or resurrect the deleted row.
 await assertSucceeds(deleteDoc(path(alice,record(940))))
 const shrunk=await head(s=>s.size===60&&!s.docs.some(d=>d.id===record(940)))
 assert.equal(shrunk.docs.at(-1).id,record(941))
 assert.equal((await older()).docs[0].id,record(939))
 // Walk the exact server cursor across all original rows after deletion.
 // Start over to avoid conflating head growth with the sample query count.
 const ids=[]
 let cursor=null
 while(true){
  const p=confirmedHistoryPage(await getDocsFromServer(discoverDirectHistoryPage(bob,conversation,cursor)))
  assert(p);ids.push(...p.docs.map(d=>d.id))
  if(!p.mayHaveOlder)break
  cursor=p.cursor;assert(cursor);assert(ids.length<=1020)
 }
 assert.equal(ids.length,1000);assert.equal(new Set(ids).size,1000)
 assert.equal(ids[0],'new-message');assert.equal(ids.at(-1),record(0))
 assert(!ids.includes(record(940)))
 console.log('Direct history: 1,000 fixture documents, initial 60 returned in '+Math.round(initialMs)+'ms on local emulator; exact timestamp/ID cursors, live head arrival, older edit/retraction, boundary delete, all pages and participant denial passed.')
 console.log('Illustrative initial query returns 94% fewer documents; anchoring requires an additional confirmation snapshot. No production billing or latency measured.')
}finally{stops.forEach(stop=>stop());await env.cleanup()}
