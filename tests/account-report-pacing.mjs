// Local isolated Firestore fixture; no production account, content or report.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing'
import {collection,doc,getDocFromServer,getDocsFromServer,limit,query,serverTimestamp,setDoc,updateDoc,deleteDoc,Timestamp,where,writeBatch} from 'firebase/firestore'
if(!process.env.FIRESTORE_EMULATOR_HOST||!/^localhost:|^127\.0\.0\.1:|^\[::1\]:/.test(process.env.FIRESTORE_EMULATOR_HOST))throw Error('Local emulator required')
const env=await initializeTestEnvironment({projectId:'demo-chater',firestore:{rules:await readFile(new URL('../firestore.rules',import.meta.url),'utf8')}})
const marker=(db,uid)=>doc(db,'users',uid,'settings','accountReportRate')
const report=(db,id)=>doc(db,'reports',id)
const data=(from,to)=>({reporterUid:from,reportedUid:to,conversationId:[from,to].sort().join('__'),reason:'spam',createdAt:serverTimestamp()})
const send=(db,id,from,to,changes={},mark={})=>{
 const batch=writeBatch(db)
 batch.set(marker(db,from),{reportId:id,lastAt:serverTimestamp(),...mark})
 batch.set(report(db,id),{...data(from,to),...changes})
 return batch.commit()
}
try{
 await env.clearFirestore()
 const db=(uid,verified=true)=>env.authenticatedContext(uid,{email_verified:verified,auth_time:Math.floor(Date.now()/1000)}).firestore()
 const alice=db('alice'),bob=db('bob'),carol=db('carol'),unverified=db('unverified',false),guest=env.unauthenticatedContext().firestore(),missing=db('missing'),closed=db('closed')
 await env.withSecurityRulesDisabled(async ctx=>{
  const s=ctx.firestore()
  for(const uid of ['alice','bob','carol','unverified','closed'])await setDoc(doc(s,'users',uid),{uid,username:uid,displayName:uid})
  await setDoc(doc(s,'accountClosures','closed'),{profileRemovedAt:Timestamp.now()})
  await setDoc(doc(s,'users','bob','blocked','alice'),{uid:'alice',createdAt:Timestamp.now()})
  await setDoc(report(s,'legacy'),{reporterUid:'alice',reportedUid:'bob',conversationId:'direct',reason:'other',createdAt:Timestamp.now()})
 })
 await assertFails(setDoc(report(alice,'no_marker'),data('alice','bob')))
 await assertFails(setDoc(marker(alice,'alice'),{reportId:'orphan',lastAt:serverTimestamp()}))
 await assertFails(send(alice,'mismatch','alice','bob',{}, {reportId:'another'}))
 await assertFails(send(alice,'wrong_conversation','alice','bob',{conversationId:'unrelated'}))
 await assertFails(send(alice,'self','alice','alice'))
 await assertFails(send(alice,'forged','alice','bob',{reporterUid:'carol'}))
 await assertFails(send(alice,'content','alice','bob',{text:'private message'}))
 await assertFails(send(alice,'device_time','alice','bob',{}, {lastAt:Timestamp.now()}))
 await assertFails(send(alice,'nonexistent','alice','missing'))
 await assertFails(send(unverified,'unverified','unverified','bob'))
 await assertFails(send(guest,'guest','alice','bob'))
 await assertFails(send(missing,'missing','missing','bob'))
 await assertFails(send(closed,'closed','closed','bob'))
 // No prior conversation is required; blocking must not disable reporting.
 await assertSucceeds(send(alice,'first','alice','bob'))
 const m=await assertSucceeds(getDocFromServer(marker(alice,'alice')))
 assert.equal(m.data().reportId,'first')
 await assertFails(send(alice,'too_soon_other','alice','carol'))
 await assertFails(send(db('alice'),'another_session','alice','carol'))
 await assertFails(send(alice,'too_soon_same','alice','bob'))
 await assertFails(setDoc(marker(alice,'alice'),{reportId:'first',lastAt:serverTimestamp()}))
 await assertFails(deleteDoc(marker(alice,'alice')))
 await assertFails(getDocFromServer(marker(bob,'alice')))
 await assertFails(getDocFromServer(report(bob,'first')))
 await assertFails(getDocFromServer(report(alice,'first')))
 const q=query(collection(alice,'reports'),where('reporterUid','==','alice'),limit(20))
 assert.deepEqual((await assertSucceeds(getDocsFromServer(q))).docs.map(d=>d.id).sort(),['first','legacy'])
 await assertFails(updateDoc(report(alice,'first'),{reason:'other'}))
 await assertFails(deleteDoc(report(alice,'first')))
 // Independent users can report without waiting for Alice, and actual server
 // time allows Alice again once the fixture advances her stored cutoff.
 await assertSucceeds(send(bob,'independent','bob','alice'))
 await env.withSecurityRulesDisabled(async ctx=>updateDoc(marker(ctx.firestore(),'alice'),{lastAt:Timestamp.fromMillis(Date.now()-31000)}))
 await assertSucceeds(send(alice,'after_cooldown','alice','carol'))
 // One marker cannot authorize two creates in the same batch.
 await env.withSecurityRulesDisabled(async ctx=>updateDoc(marker(ctx.firestore(),'alice'),{lastAt:Timestamp.fromMillis(Date.now()-31000)}))
 const duplicate=writeBatch(alice)
 duplicate.set(marker(alice,'alice'),{reportId:'batch1',lastAt:serverTimestamp()});duplicate.set(report(alice,'batch1'),data('alice','bob'));duplicate.set(report(alice,'batch2'),data('alice','carol'))
 await assertFails(duplicate.commit())
 // A normal closure marker and profile removal allow only cleanup of the
 // private pacing document, never erasing historical reports.
 const closure=writeBatch(alice);closure.set(doc(alice,'accountClosures','alice'),{profileRemovedAt:serverTimestamp()});closure.delete(doc(alice,'users','alice'));closure.delete(marker(alice,'alice'))
 await assertSucceeds(closure.commit())
 await assertFails(send(alice,'after_closure','alice','carol'))
 await env.withSecurityRulesDisabled(async ctx=>{
  const s=ctx.firestore();assert.equal((await getDocFromServer(marker(s,'alice'))).exists(),false)
  assert.equal((await getDocFromServer(report(s,'first'))).exists(),true)
  assert.equal((await getDocFromServer(report(s,'batch1'))).exists(),false)
  assert.equal((await getDocFromServer(report(s,'batch2'))).exists(),false)
 })
 console.log('PASS: verified active reporter, exact atomic marker, server-time 30-second cross-recipient pacing, metadata only, blocked account reporting, independent users, immutable receipts and closure cleanup.')
}finally{await env.cleanup()}
