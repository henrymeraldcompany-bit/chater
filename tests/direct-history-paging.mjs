// Isolated Firestore emulator only. Node 22.18+ supports this type-only TS module.
// Run with firebase emulators:exec --only firestore --project demo-chater.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing'
import {collection,doc,getDoc,getDocsFromServer,onSnapshot,serverTimestamp,setDoc,updateDoc,deleteDoc,Timestamp,writeBatch} from 'firebase/firestore'
import {confirmedHistoryPage,discoverDirectHistoryPage,watchDirectHistoryRange,mergeDirectHistoryRanges} from '../src/lib/directHistoryPaging.ts'
import {createDirectHistorySession} from '../src/lib/directHistorySession.ts'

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
 // Exercise the same controller that powers ConversationScreen with real
 // Firestore snapshots and the existing production rules, not a query mock.
 let state,prepends=0
 const session=createDirectHistorySession(bob,conversation,'bob','alice',(next,prepend)=>{state=next;if(prepend)prepends++})
 stops.push(session.dispose)
 async function waitForState(predicate){
  const deadline=Date.now()+15000
  while(Date.now()<deadline){if(state&&predicate(state))return state;await new Promise(r=>setTimeout(r,30))}
  throw Error('Direct history session timed out: '+JSON.stringify({confirmed:state?.confirmed,count:state?.messages.length,older:state?.canLoadOlder,error:state?.error}))
 }
 const opened=await waitForState(s=>s.confirmed&&s.canLoadOlder)
 assert.equal(opened.messages.length,60)
 assert.equal(opened.messages.at(-1).id,'new-message')
 assert(session.loadOlder());assert(!session.loadOlder());assert(session.cancelOlder());assert(session.loadOlder())
 const paged=await waitForState(s=>s.confirmed&&!s.loadingOlder&&s.messages.length===120)
 assert.equal(prepends,1);assert.equal(new Set(paged.messages.map(m=>m.id)).size,120)
 assert(paged.messages.some(m=>m.id===record(900)&&m.deletedAt))
 await assertSucceeds(updateDoc(path(alice,record(890)),{text:'new controller edit',editedAt:serverTimestamp()}))
 await waitForState(s=>s.messages.find(m=>m.id===record(890))?.text==='new controller edit')
 await assertSucceeds(deleteDoc(path(alice,record(890))))
 await waitForState(s=>s.messages.length===119&&s.missingIds.has(record(890)))
 // A second client with no access must never render fixture rows.
 let deniedState
 const deniedSession=createDirectHistorySession(outsider,conversation,'outsider','alice',next=>{deniedState=next})
 stops.push(deniedSession.dispose)
 const deadline=Date.now()+15000
 while(!deniedState?.fatal&&Date.now()<deadline)await new Promise(r=>setTimeout(r,30))
 assert(deniedState?.fatal);assert.equal(deniedState.messages.length,0)
 session.dispose()
 const prior=state
 await env.withSecurityRulesDisabled(async ctx=>setDoc(path(ctx.firestore(),'newer-message'),{senderId:'alice',recipientId:'bob',text:'after teardown',createdAt:serverTimestamp()}))
 await new Promise(r=>setTimeout(r,150));assert.equal(state,prior)
 console.log('Live controller: real participant snapshots, 60+60 pages, older edit and delete, exact missing identity, denied outsider, and disposed callback isolation passed.')
 console.log('Direct history: 1,000 fixture documents, initial 60 returned in '+Math.round(initialMs)+'ms on local emulator; exact timestamp/ID cursors, live head arrival, older edit/retraction, boundary delete, all pages and participant denial passed.')
 console.log('Illustrative initial query returns 94% fewer documents; anchoring requires an additional confirmation snapshot. No production billing or latency measured.')
}finally{stops.forEach(stop=>stop());await env.cleanup()}
