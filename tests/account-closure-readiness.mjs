// Isolated Firestore read-only query compatibility. Never use production.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing'
import {collection,doc,getDocFromServer,getDocsFromServer,query,where,limit,writeBatch,Timestamp} from 'firebase/firestore'
if(!process.env.FIRESTORE_EMULATOR_HOST||! /^(localhost|127\.0\.0\.1|\[::1\]):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST))throw Error('Local emulator required')
const env=await initializeTestEnvironment({projectId:'demo-chater',firestore:{rules:await readFile(new URL('../firestore.rules',import.meta.url),'utf8')}})
const acct=(uid,verified=true)=>env.authenticatedContext(uid,{email_verified:verified}).firestore()
const alice=acct('alice'),bob=acct('bob'),unverified=acct('alice',false)
const membership=(db,uid)=>query(collection(db,'groups'),where('memberIds','array-contains',uid),limit(101))
try{
 await env.clearFirestore()
 await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore(),batch=writeBatch(db)
  for(const uid of ['alice','bob','closing'])batch.set(doc(db,'users',uid),{uid})
  batch.set(doc(db,'accountClosures','closing'),{profileRemovedAt:Timestamp.now()})
  batch.set(doc(db,'groups','owned'),{ownerId:'alice',memberIds:['alice','bob'],name:'Owned'})
  batch.set(doc(db,'groups','sole'),{ownerId:'alice',memberIds:['alice'],name:'Sole'})
  batch.set(doc(db,'groups','member'),{ownerId:'bob',memberIds:['alice','bob'],name:'Member',onlyAdminsCanSend:true})
  batch.set(doc(db,'groups','not-member'),{ownerId:'bob',memberIds:['bob'],name:'Other'})
  await batch.commit()
 })
 const result=await assertSucceeds(getDocsFromServer(membership(alice,'alice')))
 assert.deepEqual(result.docs.map(d=>d.id),['member','owned','sole'])
 assert.equal(result.metadata.fromCache,false)
 assert.ok(result.docs.every(d=>!d.metadata.hasPendingWrites))
 assert.equal((await assertSucceeds(getDocFromServer(doc(alice,'accountClosures','alice')))).exists(),false)
 assert.equal((await assertSucceeds(getDocFromServer(doc(acct('closing'),'accountClosures','closing')))).exists(),true)
 await assertFails(getDocFromServer(doc(bob,'accountClosures','alice')))
 await assertFails(getDocsFromServer(membership(bob,'alice')))
 await assertFails(getDocsFromServer(membership(unverified,'alice')))
 await assertFails(getDocsFromServer(query(collection(alice,'groups'),limit(101))))
 console.log('Closure readiness: confirmed own group query and own marker only; legacy membership included, stranger/unverified/broad reads denied.')
}finally{await env.cleanup()}
