// Local synthetic Firestore emulator only. No live accounts or calls.
import fs from 'node:fs/promises'
import assert from 'node:assert/strict'
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing'
import {doc,setDoc,updateDoc,deleteDoc,getDoc,deleteField,serverTimestamp,Timestamp,writeBatch} from 'firebase/firestore'
if(!process.env.FIRESTORE_EMULATOR_HOST||! /^(localhost|127\.0\.0\.1|\[::1\]):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST))throw Error('Local emulator required')
const env=await initializeTestEnvironment({projectId:'demo-chater',firestore:{rules:await fs.readFile(new URL('../firestore.rules',import.meta.url),'utf8')}})
const user=(uid,verified=true)=>env.authenticatedContext(uid,{email_verified:verified}).firestore()
const a=user('a'),b=user('b'),other=user('c'),unverified=user('a',false)
const ref=(db,id)=>doc(db,'calls',id)
const now=()=>Timestamp.now()
const baseline=()=>({callerId:'a',calleeId:'b',conversationId:'a__b',kind:'voice',state:'accepted',createdAt:now(),answeredAt:now(),callerConnectedAt:now(),calleeConnectedAt:now(),offer:'original offer',answer:'original answer',iceRestart:true,iceRestartAccepted:true})
const seed=(id,data)=>env.withSecurityRulesDisabled(c=>setDoc(ref(c.firestore(),id),data))
const offer=(db,id,sdp='new offer')=>updateDoc(ref(db,id),{offer:sdp,answer:deleteField(),restartOfferAt:serverTimestamp()})
const answer=(db,id)=>updateDoc(ref(db,id),{answer:'new answer',restartAnsweredAt:serverTimestamp()})
const request=(db,id)=>updateDoc(ref(db,id),{restartRequestedAt:serverTimestamp()})
try{
 await env.clearFirestore()
 await env.withSecurityRulesDisabled(async c=>{
  for(const uid of ['a','b','c'])await setDoc(doc(c.firestore(),'users',uid),{uid,displayName:uid})
  await setDoc(doc(c.firestore(),'conversations/a__b'),{participants:['a','b']})
 })
 // Real creation and capability handshake, not backfilled by clients.
 const initial={callerId:'a',calleeId:'b',conversationId:'a__b',kind:'voice',state:'ringing',offer:'original offer',createdAt:serverTimestamp()}
 const create=(id,data)=>writeBatch(a).set(doc(a,'users/a/settings/callRate'),{lastAt:serverTimestamp(),callId:id}).set(ref(a,id),{...initial,...data}).commit()
 await assertFails(create('forged',{iceRestart:true,iceRestartAccepted:true}))
 await assertFails(create('false',{iceRestart:false}))
 await assertSucceeds(create('real',{iceRestart:true}))
 await assertFails(updateDoc(ref(a,'real'),{state:'accepted',answer:'original answer',answeredAt:serverTimestamp(),iceRestartAccepted:true}))
 await assertSucceeds(updateDoc(ref(b,'real'),{state:'accepted',answer:'original answer',answeredAt:serverTimestamp(),iceRestartAccepted:true}))
 await assertFails(offer(a,'real'))
 await assertSucceeds(updateDoc(ref(a,'real'),{callerConnectedAt:serverTimestamp()}))
 await assertFails(request(b,'real'))
 await assertSucceeds(updateDoc(ref(b,'real'),{calleeConnectedAt:serverTimestamp()}))
 await assertFails(request(a,'real'))
 await assertFails(request(other,'real'))
 await assertSucceeds(request(b,'real'))
 await assertFails(request(b,'real'))
 await assertFails(offer(b,'real'))
 await assertFails(offer(other,'real'))
 await assertFails(offer(unverified,'real'))
 await assertFails(offer(a,'real','original offer'))
 await assertFails(updateDoc(ref(a,'real'),{offer:'new offer',restartOfferAt:serverTimestamp()}))
 await assertFails(updateDoc(ref(a,'real'),{offer:'new offer',answer:deleteField(),restartOfferAt:serverTimestamp(),calleeId:'c'}))
 await assertFails(answer(b,'real'))
 await assertSucceeds(offer(a,'real'))
 await assertFails(offer(a,'real','another offer'))
 await assertFails(answer(a,'real'))
 await assertFails(answer(other,'real'))
 await assertSucceeds(answer(b,'real'))
 await assertFails(answer(b,'real'))
 const restarted=(await getDoc(ref(a,'real'))).data()
 assert.equal(restarted.offer,'new offer');assert.equal(restarted.answer,'new answer')
 assert(restarted.callerConnectedAt&&restarted.calleeConnectedAt&&restarted.restartOfferAt&&restarted.restartAnsweredAt)
 await assertSucceeds(updateDoc(ref(a,'real'),{state:'ended',endedAt:serverTimestamp(),offer:deleteField(),answer:deleteField()}))
 const ended=(await getDoc(ref(b,'real'))).data()
 assert(!('offer' in ended)&&!('answer' in ended)&&ended.restartAnsweredAt)
 await assertFails(offer(a,'real'))
 // Legacy calls never gain restart support retroactively.
 await seed('legacy',{...baseline(),iceRestartAccepted:false})
 await assertFails(updateDoc(ref(b,'legacy'),{iceRestartAccepted:true}))
 await assertFails(offer(a,'legacy'));await assertFails(request(b,'legacy'))
 await seed('legacy-ring',{...initial,createdAt:now()})
 await assertFails(updateDoc(ref(b,'legacy-ring'),{state:'accepted',answer:'x',answeredAt:serverTimestamp(),iceRestartAccepted:true}))
 await assertSucceeds(updateDoc(ref(b,'legacy-ring'),{state:'accepted',answer:'x',answeredAt:serverTimestamp()}))
 // Caller initiation without a request is valid, but not a second request after it.
 await seed('direct',baseline());await assertSucceeds(offer(a,'direct'));await assertFails(request(b,'direct'))
 // A stale restart answer and both directions of a block must fail closed.
 const expired={...baseline(),offer:'new offer',restartOfferAt:Timestamp.fromMillis(Date.now()-41000)};delete expired.answer
 await seed('expired',expired);await assertFails(answer(b,'expired'))
 await seed('blocked',baseline())
 await env.withSecurityRulesDisabled(c=>setDoc(doc(c.firestore(),'users/b/blocked/a'),{uid:'a'}))
 await assertFails(request(b,'blocked'));await assertFails(offer(a,'blocked'))
 await env.withSecurityRulesDisabled(async c=>{await deleteDoc(doc(c.firestore(),'users/b/blocked/a'));await setDoc(doc(c.firestore(),'users/a/blocked/b'),{uid:'b'})})
 await assertFails(answer(b,'direct'))
 // Hang-up remains possible even after blocking.
 await assertSucceeds(updateDoc(ref(b,'direct'),{state:'ended',endedAt:serverTimestamp(),offer:deleteField(),answer:deleteField()}))
 console.log('Call restart: capability handshake, both confirmed markers, one-shot roles, immutable identity, deadline, block/outsider denial and terminal SDP cleanup passed.')
}finally{await env.cleanup()}
