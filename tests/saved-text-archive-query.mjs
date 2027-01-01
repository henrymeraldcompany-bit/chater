// Local-only rule and bounded query compatibility fixture. Never run on production.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing'
import {collection,doc,documentId,getDocsFromServer,query,where,orderBy,limit,writeBatch,deleteDoc,Timestamp} from 'firebase/firestore'
if(!process.env.FIRESTORE_EMULATOR_HOST||! /^(localhost|127\.0\.0\.1|\[::1\]):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST))throw Error('Local emulator required')
const env=await initializeTestEnvironment({projectId:'demo-chater',firestore:{rules:await readFile(new URL('../firestore.rules',import.meta.url),'utf8')}})
const acct=(uid,verified=true)=>env.authenticatedContext(uid,{email_verified:verified}).firestore()
const alice=acct('alice'),bob=acct('bob'),unverified=acct('alice',false)
const target=(db,uid,dates=false)=>query(collection(db,'users',uid,'notes'),...(dates?[where('createdAt','>=',Timestamp.fromMillis(1000)),where('createdAt','<',Timestamp.fromMillis(3000))]:[]),orderBy('createdAt','desc'),orderBy(documentId(),'desc'),limit(301))
try{
 await env.clearFirestore()
 await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore(),batch=writeBatch(db)
  for(let i=0;i<302;i++)batch.set(doc(db,'users','alice','notes','n'+String(i).padStart(3,'0')),{text:'Synthetic '+i,createdAt:Timestamp.fromMillis(1000+i*1000)})
  batch.set(doc(db,'users','bob','notes','other'),{text:'Other',createdAt:Timestamp.now()})
  await batch.commit()
 })
 const first=await assertSucceeds(getDocsFromServer(target(alice,'alice')))
 assert.equal(first.docs.length,301);assert.equal(first.docs[0].id,'n301');assert.equal(first.docs.at(-1).id,'n001')
 assert.equal(first.metadata.fromCache,false);assert.ok(first.docs.every(d=>!d.metadata.hasPendingWrites))
 const dated=await assertSucceeds(getDocsFromServer(target(alice,'alice',true)))
 assert.deepEqual(dated.docs.map(d=>d.id),['n001','n000'])
 await assertFails(getDocsFromServer(target(bob,'alice')))
 await assertFails(getDocsFromServer(target(unverified,'alice',true)))
 await assertFails(getDocsFromServer(target(alice,'bob')))
 await assertSucceeds(deleteDoc(doc(alice,'users','alice','notes','n301')))
 const after=await assertSucceeds(getDocsFromServer(target(alice,'alice')))
 assert.equal(after.docs.length,301);assert.equal(after.docs[0].id,'n300');assert.equal(after.docs.at(-1).id,'n000')
 console.log('Saved text archive: 301-row owner-only order and date boundaries confirmed; deleted record disappears and stranger/unverified reads denied.')
}finally{await env.cleanup()}
