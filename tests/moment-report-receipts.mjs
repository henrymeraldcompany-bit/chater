// Isolated Firestore test: owner-only, bounded, immutable report receipts.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing'
import {collection,doc,getDocFromServer,getDocsFromServer,setDoc,updateDoc,deleteDoc,serverTimestamp,Timestamp,runTransaction,query,limit,orderBy,documentId,writeBatch} from 'firebase/firestore'
if(!process.env.FIRESTORE_EMULATOR_HOST||!/^localhost:|^127\.0\.0\.1:|^\[::1\]:/.test(process.env.FIRESTORE_EMULATOR_HOST))throw Error('Local emulator required')
const env=await initializeTestEnvironment({projectId:'demo-chater',firestore:{rules:await readFile(new URL('../firestore.rules',import.meta.url),'utf8')}})
const user=(uid,verified=true)=>env.authenticatedContext(uid,{email_verified:verified}).firestore()
const receipt=(db,id,uid='alice')=>doc(db,'users',uid,'momentReportReceipts',id)
const reports=(db,id,uid='alice')=>doc(db,'moments',id,'reports',uid)
const payload=(id,createdAt)=>({momentId:id,reporterUid:'alice',reportedUid:'bob',reason:'spam',createdAt,status:'pending'})
const now=Date.now(),stamp=Timestamp.fromMillis(now-1000)
try{
 await env.clearFirestore()
 const alice=user('alice'),bob=user('bob'),stranger=user('stranger'),guest=user('alice',false)
 await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore()
  for(const uid of ['alice','bob','stranger'])await setDoc(doc(db,'users',uid),{uid})
  await setDoc(doc(db,'conversations','alice__bob'),{participants:['alice','bob'],createdAt:stamp,lastMessageId:'x',lastMessageText:'x',lastMessageAt:stamp,lastMessageSenderId:'alice',updatedAt:stamp})
  for(const id of ['live','legacy','forged'])await setDoc(doc(db,'moments',id),{uid:'bob',displayName:'Bob',mediaUrl:'https://example.invalid/private',mediaType:'image',caption:'not copied',createdAt:stamp,expiresAt:now+86400000})
  await setDoc(reports(db,'legacy'),payload('legacy',stamp))
 })
 await assertFails(setDoc(receipt(alice,'forged'),{reason:'spam',createdAt:stamp}))
 const submit=()=>runTransaction(alice,async tx=>{
  const r=reports(alice,'live'),p=receipt(alice,'live'),existing=await tx.get(r),indexed=await tx.get(p)
  if(existing.exists()){assert(indexed.exists());return 'duplicate'}
  const at=serverTimestamp();tx.set(r,payload('live',at));tx.set(p,{reason:'spam',createdAt:at});tx.set(doc(alice,'users','alice','settings','momentReportRate'),{momentId:'live',lastAt:at});return 'created'
 })
 assert.equal(await assertSucceeds(submit()),'created')
 assert.equal(await assertSucceeds(submit()),'duplicate')
 const actual=(await assertSucceeds(getDocFromServer(receipt(alice,'live')))).data()
 assert.deepEqual(Object.keys(actual).sort(),['createdAt','reason'])
 assert.equal(actual.createdAt.toMillis(),(await getDocFromServer(reports(alice,'live'))).data().createdAt.toMillis())
 await assertFails(getDocFromServer(receipt(bob,'live')))
 await assertFails(getDocFromServer(receipt(stranger,'live')))
 await assertFails(getDocFromServer(receipt(guest,'live')))
 const list=db=>collection(db,'users','alice','momentReportReceipts')
 await assertFails(getDocsFromServer(list(alice)))
 await assertFails(getDocsFromServer(query(list(alice),limit(21))))
 await assertFails(getDocsFromServer(query(list(bob),limit(20))))
 await assertFails(getDocsFromServer(query(list(guest),limit(20))))
 await assertFails(setDoc(receipt(alice,'legacy'),{reason:'other',createdAt:stamp}))
 await assertFails(setDoc(receipt(alice,'legacy'),{reason:'spam',createdAt:serverTimestamp()}))
 await assertFails(setDoc(receipt(alice,'legacy'),{reason:'spam',createdAt:stamp,caption:'secret'}))
 await assertFails(setDoc(receipt(bob,'legacy','bob'),{reason:'spam',createdAt:stamp}))
 // An invalid original cannot authorize a mirror even in a batch.
 const batch=writeBatch(alice),at=serverTimestamp()
 batch.set(reports(alice,'forged'),{...payload('forged',at),reportedUid:'stranger'})
 batch.set(receipt(alice,'forged'),{reason:'spam',createdAt:at})
 batch.set(doc(alice,'users','alice','settings','momentReportRate'),{momentId:'forged',lastAt:at})
 await assertFails(batch.commit())
 // Legacy report can be recovered even after content was removed.
 await assertSucceeds(deleteDoc(doc(bob,'moments','legacy')))
 await assertSucceeds(setDoc(receipt(alice,'legacy'),{reason:'spam',createdAt:stamp}))
 await assertSucceeds(deleteDoc(doc(bob,'moments','live')))
 assert.equal((await assertSucceeds(getDocsFromServer(query(list(alice),orderBy(documentId()),limit(20))))).size,2)
 await assertFails(updateDoc(receipt(alice,'live'),{reason:'other'}))
 await assertFails(deleteDoc(receipt(alice,'live')))
 await env.withSecurityRulesDisabled(async ctx=>deleteDoc(doc(ctx.firestore(),'users','alice')))
 await assertFails(getDocFromServer(receipt(alice,'live')))
 await assertFails(getDocsFromServer(query(list(alice),limit(20))))
 console.log('Moment report receipts: atomic original/index, duplicate-safe, exact legacy recovery, bounded owner-only read; forged content, timestamps, outsiders, closed profiles and mutation denied.')
}finally{await env.cleanup()}
