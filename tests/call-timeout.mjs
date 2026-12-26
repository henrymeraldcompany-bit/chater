// Isolated rules emulator. No actual media, signaling or production users.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing'
import {doc,getDoc,serverTimestamp,deleteField,setDoc,updateDoc,Timestamp,runTransaction} from 'firebase/firestore'
if(!process.env.FIRESTORE_EMULATOR_HOST||!/^localhost:|^127\.0\.0\.1:|^\[::1\]:/.test(process.env.FIRESTORE_EMULATOR_HOST))throw Error('Local emulator required')
const env=await initializeTestEnvironment({projectId:'demo-chater',firestore:{rules:await readFile(new URL('../firestore.rules',import.meta.url),'utf8')}})
const call=(db,id)=>doc(db,'calls',id)
const finish={state:'ended',endReason:'timeout',endedAt:serverTimestamp(),offer:deleteField(),answer:deleteField()}
const terminal={state:'ended',endedAt:serverTimestamp(),offer:deleteField(),answer:deleteField()}
const now=Date.now(),stamp=Timestamp.fromMillis(now-120000),fresh=Timestamp.fromMillis(now-1000)
try{
 await env.clearFirestore()
 const alice=env.authenticatedContext('alice',{email_verified:true}).firestore()
 const bob=env.authenticatedContext('bob',{email_verified:true}).firestore()
 const outsider=env.authenticatedContext('outsider',{email_verified:true}).firestore()
 await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore()
  await Promise.all(['alice','bob','outsider'].map(uid=>setDoc(doc(db,'users',uid),{uid})))
  await setDoc(doc(db,'conversations','alice__bob'),{participants:['alice','bob'],createdAt:stamp,lastMessageId:'synthetic',lastMessageText:'fixture',lastMessageAt:stamp,lastMessageSenderId:'alice',updatedAt:stamp})
  const base={callerId:'alice',calleeId:'bob',conversationId:'alice__bob',kind:'voice',state:'ringing',offer:'fixture',createdAt:stamp}
  for(const id of ['aged','race','blocked','decline','hangup','malformed','outsider'])await setDoc(call(db,id),base)
  await setDoc(call(db,'fresh'),{...base,createdAt:fresh})
  await setDoc(call(db,'answered'),{...base,state:'accepted',answeredAt:stamp,answer:'fixture-answer'})
  await setDoc(call(db,'attempt-answer'),{...base,createdAt:fresh})
  await setDoc(call(db,'malformed'),{...base,answeredAt:stamp})
 })
 await assertFails(updateDoc(call(alice,'fresh'),finish))
 await assertFails(updateDoc(call(bob,'fresh'),finish))
 await assertFails(updateDoc(call(outsider,'outsider'),finish))
 await assertFails(updateDoc(call(alice,'aged'),{...finish,endReason:'garbage'}))
 await assertFails(updateDoc(call(alice,'aged'),{...finish,endedAt:stamp}))
 await assertFails(updateDoc(call(alice,'aged'),{...finish,offer:'retained'}))
 await assertFails(updateDoc(call(alice,'malformed'),finish))
 await assertSucceeds(updateDoc(call(alice,'aged'),finish))
 const ended=(await getDoc(call(bob,'aged'))).data()
 assert.equal(ended.endReason,'timeout');assert.equal(ended.state,'ended');assert(!('offer' in ended));assert(ended.endedAt.toMillis()-ended.createdAt.toMillis()>=90000)
 await assertFails(updateDoc(call(bob,'aged'),finish))
 // Marked timeout cannot be forged after a callee explicitly declines,
 // an early/generic cancellation or an answer with no connected media.
 await assertSucceeds(updateDoc(call(bob,'decline'),{...terminal,state:'declined'}))
 await assertFails(updateDoc(call(alice,'decline'),finish))
 await assertSucceeds(updateDoc(call(alice,'hangup'),terminal))
 await assertFails(updateDoc(call(bob,'hangup'),finish))
 await assertFails(updateDoc(call(alice,'answered'),finish))
 await assertSucceeds(updateDoc(call(alice,'answered'),terminal))
 await assertSucceeds(updateDoc(call(bob,'attempt-answer'),{state:'accepted',answer:'fixture-answer',answeredAt:serverTimestamp()}))
 await assertFails(updateDoc(call(alice,'attempt-answer'),finish))
 // Competing transactions each read current state; exactly one records timeout.
 const expire=(db)=>runTransaction(db,async tx=>{
  const ref=call(db,'race'),s=await tx.get(ref)
  if(s.data().state!=='ringing')return false
  tx.update(ref,finish);return true
 })
 const race=await Promise.allSettled([expire(alice),expire(bob)])
 assert.equal(race.filter(result=>result.status==='fulfilled'&&result.value===true).length,1)
 assert.equal((await getDoc(call(bob,'race'))).data().endReason,'timeout')
 // A competing write may return false after retry or permission-denied
 // after the winning terminal state. Neither can change the marker.
 // Either party's block denies a timeout alert marker and current presence read.
 await assertSucceeds(setDoc(doc(alice,'users','alice','blocked','bob'),{uid:'bob',createdAt:serverTimestamp()}))
 await assertFails(updateDoc(call(bob,'blocked'),finish))
 await assertFails(getDoc(doc(bob,'conversations','alice__bob','presence','bob')))
 await assertSucceeds(updateDoc(call(bob,'blocked'),terminal))
 console.log('Server timeout: fresh/forged/outsider/answered/declined/cancel/blocked denied; aged allowed with exact timestamp and SDP removal; one atomic winner; legacy ends compatible.')
}finally{await env.cleanup()}
