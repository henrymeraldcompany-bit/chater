// Isolated actual query compatibility checks, never production.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing'
import {collection,doc,setDoc,query,where,limit,getDocsFromServer,writeBatch,Timestamp} from 'firebase/firestore'
if(!process.env.FIRESTORE_EMULATOR_HOST||! /^(localhost|127\.0\.0\.1|\[::1\]):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST))throw Error('Local emulator required')
const env=await initializeTestEnvironment({projectId:'demo-chater',firestore:{rules:await readFile(new URL('../firestore.rules',import.meta.url),'utf8')}})
const acct=(uid,verified=true)=>env.authenticatedContext(uid,{email_verified:verified}).firestore()
const now=Date.now(),alice=acct('alice'),bob=acct('bob'),stranger=acct('stranger'),unverified=acct('alice',false)
const ownerQuery=(db,owner,active=true,bounded=false)=>query(collection(db,'moments'),where('uid','==',owner),...(active?[where('expiresAt','>',now)]:[]),...(bounded?[limit(51)]:[]))
try{
 await env.clearFirestore()
 await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore(),batch=writeBatch(db)
  for(const uid of ['alice','bob','stranger'])batch.set(doc(db,'users',uid),{uid})
  batch.set(doc(db,'conversations','alice__bob'),{participants:['alice','bob']})
  const base={uid:'alice',displayName:'Alice',mediaType:'image',caption:'',createdAt:Timestamp.fromMillis(now-1000),mediaUrl:'https://example.invalid/legacy.jpg'}
  for(let i=0;i<50;i++)batch.set(doc(db,'moments','a-'+String(i).padStart(2,'0')),{...base,expiresAt:now-1})
  batch.set(doc(db,'moments','boundary'),{...base,expiresAt:now})
  batch.set(doc(db,'moments','z-active'),{...base,expiresAt:now+1000})
  batch.set(doc(db,'moments','z-legacy'),{...base,expiresAt:now+2000})
  batch.set(doc(db,'moments','z-other'),{...base,uid:'stranger',expiresAt:now+1000})
  await batch.commit()
 })
 const prior=await assertSucceeds(getDocsFromServer(ownerQuery(alice,'alice',false,true)))
 assert.equal(prior.size,51)
 assert.equal(prior.docs.slice(0,50).filter(d=>d.data().expiresAt>now).length,0)
 const current=await assertSucceeds(getDocsFromServer(ownerQuery(alice,'alice',true,true)))
 assert.deepEqual(current.docs.map(d=>d.id),['z-active','z-legacy'])
 assert.deepEqual((await assertSucceeds(getDocsFromServer(ownerQuery(bob,'alice')))).docs.map(d=>d.id),['z-active','z-legacy'])
 await assertFails(getDocsFromServer(ownerQuery(stranger,'alice')))
 await assertFails(getDocsFromServer(ownerQuery(unverified,'alice')))
 await assertFails(getDocsFromServer(query(collection(bob,'moments'),where('expiresAt','>',now))))
 await env.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),'users','alice','blocked','bob'),{uid:'bob'}))
 await assertFails(getDocsFromServer(ownerQuery(bob,'alice')))
 // A later view cutoff uses the original integer expiry and does not need an
 // expanded query; the parent records and legacy data are unchanged.
 assert.deepEqual(current.docs.filter(d=>d.data().expiresAt>now+1000).map(d=>d.id),['z-legacy'])
 console.log('Active Moment query: 51 historical rows (first 50 expired), 2 active returned including legacy; exact boundary excluded; own and established contact allowed; unverified, stranger, blocked and broad queries denied.')
}finally{await env.cleanup()}
