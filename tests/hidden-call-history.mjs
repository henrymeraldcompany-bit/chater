// Isolated emulator only: individual call history visibility preferences.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing'
import {collection,doc,documentId,getDocFromServer,getDocsFromServer,limit,query,serverTimestamp,setDoc,updateDoc,deleteDoc,Timestamp,where,runTransaction} from 'firebase/firestore'
if(!process.env.FIRESTORE_EMULATOR_HOST||!/^localhost:|^127\.0\.0\.1:|^\[::1\]:/.test(process.env.FIRESTORE_EMULATOR_HOST))throw Error('Local emulator required')
const env=await initializeTestEnvironment({projectId:'demo-chater',firestore:{rules:await readFile(new URL('../firestore.rules',import.meta.url),'utf8')}})
const hidden=(db,uid,id)=>doc(db,'users',uid,'hiddenCalls',id)
const shared=(db,id)=>doc(db,'calls',id)
const privatePage=(db,uid,ids)=>query(collection(db,'users',uid,'hiddenCalls'),where(documentId(),'in',ids),limit(20))
const verified=uid=>env.authenticatedContext(uid,{email_verified:true}).firestore()
try{
 await env.clearFirestore()
 const alice=verified('alice'),bob=verified('bob'),outsider=verified('outsider'),guest=env.authenticatedContext('alice',{email_verified:false}).firestore()
 const base={callerId:'alice',calleeId:'bob',conversationId:'alice__bob',kind:'voice',state:'ended',createdAt:Timestamp.fromMillis(1000),endedAt:Timestamp.fromMillis(2000)}
 await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore()
  await Promise.all([
   setDoc(shared(db,'ended'),base),
   setDoc(shared(db,'declined'),{...base,callerId:'bob',calleeId:'alice',state:'declined'}),
   setDoc(shared(db,'ringing'),{...base,state:'ringing',offer:'fake'}),
   setDoc(shared(db,'accepted'),{...base,state:'accepted'}),
   setDoc(shared(db,'unrelated'),{...base,callerId:'bob',calleeId:'outsider'})
  ])
 })
 const preference={hiddenAt:serverTimestamp()}
 await assertFails(setDoc(hidden(bob,'alice','ended'),preference))
 await assertFails(setDoc(hidden(guest,'alice','ended'),preference))
 await assertFails(setDoc(hidden(alice,'alice','missing'),preference))
 await assertFails(setDoc(hidden(alice,'alice','unrelated'),preference))
 await assertFails(setDoc(hidden(alice,'alice','ringing'),preference))
 await assertFails(setDoc(hidden(alice,'alice','accepted'),preference))
 await assertFails(setDoc(hidden(alice,'alice','ended'),{hiddenAt:Timestamp.now()}))
 await assertFails(setDoc(hidden(alice,'alice','ended'),{...preference,private:'extra'}))
 await assertSucceeds(runTransaction(alice,async tx=>{
  const ref=hidden(alice,'alice','ended'),prior=await tx.get(ref),call=await tx.get(shared(alice,'ended'))
  assert(!prior.exists());assert.equal(call.data().state,'ended');tx.set(ref,preference)
 }))
 await assertSucceeds(setDoc(hidden(alice,'alice','declined'),preference))
 assert((await getDocFromServer(hidden(alice,'alice','ended'))).exists())
 await assertFails(updateDoc(hidden(alice,'alice','ended'),preference))
 await assertFails(getDocFromServer(hidden(bob,'alice','ended')))
 await assertFails(getDocsFromServer(privatePage(bob,'alice',['ended','declined'])))
 await assertFails(getDocsFromServer(privatePage(guest,'alice',['ended'])))
 await assertFails(getDocsFromServer(collection(alice,'users','alice','hiddenCalls')))
 await assertFails(getDocsFromServer(query(collection(alice,'users','alice','hiddenCalls'),limit(41))))
 assert.equal((await getDocsFromServer(privatePage(alice,'alice',['ended','declined','ringing']))).docs.length,2)
 assert.equal((await getDocsFromServer(privatePage(bob,'bob',['ended','declined']))).docs.length,0)
 assert.deepEqual((await getDocFromServer(shared(bob,'ended'))).data(),base)
 assert.deepEqual((await getDocFromServer(shared(alice,'ended'))).data(),base)
 // Account deletion can enumerate bounded pages of its markers; other owner cannot delete them.
 await assertFails(deleteDoc(hidden(bob,'alice','ended')))
 const cleanup=await getDocsFromServer(query(collection(alice,'users','alice','hiddenCalls'),limit(40)))
 assert.equal(cleanup.docs.length,2)
 await Promise.all(cleanup.docs.map(row=>assertSucceeds(deleteDoc(hidden(alice,'alice',row.id)))))
 assert.equal((await getDocsFromServer(privatePage(alice,'alice',['ended','declined']))).docs.length,0)
 assert((await getDocFromServer(shared(bob,'ended'))).exists())
 console.log('Private hidden-call markers: only verified participant on terminal calls, immutable server timestamp, bounded page queries, owner isolation, cleanup and shared record preservation passed.')
}finally{await env.cleanup()}
