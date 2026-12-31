import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing'
import {arrayRemove,arrayUnion,collection,doc,getDocFromServer,getDocsFromServer,limit,orderBy,query,serverTimestamp,setDoc,updateDoc,deleteDoc,writeBatch,deleteField,Timestamp} from 'firebase/firestore'
if(!process.env.FIRESTORE_EMULATOR_HOST||! /^(localhost|127\.0\.0\.1|\[::1\]):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST))throw Error('Local emulator required')
const env=await initializeTestEnvironment({projectId:'demo-chater',firestore:{rules:await fs.readFile(new URL('../firestore.rules',import.meta.url),'utf8')}})
const acct=(uid,verified=true)=>env.authenticatedContext(uid,{email_verified:verified}).firestore()
const owner=acct('a'),admin=acct('b'),peer=acct('c'),peer2=acct('d'),other=acct('z'),unverified=acct('b',false)
const group=(db,g)=>doc(db,'groups',g),ev=(db,g,id)=>doc(db,'groups',g,'departureHistory',id)
const list=(db,g,n=20)=>query(collection(db,'groups',g,'departureHistory'),orderBy('createdAt','desc'),limit(n))
let seq=0
const id=()=>('a2345678-1234-4234-8234-'+(++seq).toString(16).padStart(12,'0'))
const event=(actorId,subjectId,wasAdmin)=>({kind:actorId===subjectId?'memberLeft':'memberRemoved',actorId,subjectId,wasAdmin,createdAt:serverTimestamp()})
const change=(db,g,actor,subject,wasAdmin,options={})=>{
 const eId=options.id??id(),b=writeBatch(db)
 b.update(group(db,g),{memberIds:arrayRemove(subject),adminIds:arrayRemove(subject),lastDepartureEventId:eId,updatedAt:serverTimestamp(),...options.parent})
 if(!options.noEvent)b.set(ev(db,g,eId),{...event(actor,subject,wasAdmin),...options.event})
 if(options.extra)b.set(ev(db,g,id()),event(actor,subject,wasAdmin))
 return {eId,commit:()=>b.commit()}
}
const t=Timestamp.now(),common={name:'Synthetic group',description:'',ownerId:'a',adminIds:['a','b'],memberIds:['a','b','c','d','e'],createdAt:t,updatedAt:t,lastMessageText:'',lastMessageAt:t}
const modern={...common,adminOnly:false,lastMessageId:''}
try{
 await env.clearFirestore()
 await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore()
  for(const uid of ['a','b','c','d','e','z'])await setDoc(doc(db,'users',uid),{uid,displayName:'Synthetic'})
  await setDoc(group(db,'modern'),modern)
  await setDoc(group(db,'legacy'),{...common,onlyAdminsCanSend:false,lastMessageSenderId:'',photoURL:'https://example.invalid/legacy.jpg',photoUpdatedAt:t})
  await setDoc(group(db,'legacy-exit'),modern)
  await setDoc(group(db,'sole-after'),{...modern,adminIds:['a'],memberIds:['a','c']})
 })
 await assertFails(setDoc(group(owner,'forged-created'),{...modern,adminIds:['a'],memberIds:['a'],createdAt:serverTimestamp(),updatedAt:serverTimestamp(),lastMessageAt:serverTimestamp(),lastDepartureEventId:id()}))
 // Old client remains compatible before first event.
 await assertSucceeds(updateDoc(group(peer,'legacy-exit'),{memberIds:arrayRemove('c'),adminIds:arrayRemove('c'),updatedAt:serverTimestamp()}))
 for(const g of ['modern','legacy']){
  await assertFails(setDoc(ev(admin,g,id()),event('b','c',false)))
  await assertFails(change(admin,g,'b','c',false,{noEvent:true}).commit())
  await assertFails(change(admin,g,'b','c',true).commit())
  await assertFails(change(admin,g,'b','c',false,{event:{kind:'memberLeft'}}).commit())
  await assertFails(change(admin,g,'b','c',false,{event:{actorId:'a'}}).commit())
  await assertFails(change(admin,g,'b','c',false,{event:{subjectId:'d'}}).commit())
  await assertFails(change(admin,g,'b','c',false,{event:{extra:'private'}}).commit())
  await assertFails(change(admin,g,'b','c',false,{parent:{name:'Mixed'}}).commit())
  await assertFails(change(admin,g,'b','c',false,{extra:true}).commit())
  await assertFails(change(peer,g,'c','d',false).commit())
  await assertFails(change(other,g,'z','c',false).commit())
  await assertFails(change(unverified,g,'b','c',false).commit())
  await assertFails(change(admin,g,'b','a',true).commit())
  const first=change(admin,g,'b','c',false);await assertSucceeds(first.commit())
  const actual=(await getDocFromServer(ev(owner,g,first.eId))).data()
  assert.equal(actual.kind,'memberRemoved');assert.equal(actual.actorId,'b');assert.equal(actual.subjectId,'c');assert.equal(actual.wasAdmin,false)
  await assertFails(getDocFromServer(ev(peer,g,first.eId)));await assertFails(getDocsFromServer(list(peer2,g)));await assertFails(getDocsFromServer(list(admin,g,21)));await assertFails(getDocsFromServer(collection(admin,'groups',g,'departureHistory')))
  await assertFails(updateDoc(ev(owner,g,first.eId),{kind:'memberLeft'}));await assertFails(deleteDoc(ev(owner,g,first.eId)))
  await assertFails(updateDoc(group(peer2,g),{memberIds:arrayRemove('d'),adminIds:arrayRemove('d'),updatedAt:serverTimestamp()}))
  await assertFails(updateDoc(group(owner,g),{lastDepartureEventId:deleteField(),updatedAt:serverTimestamp()}))
  await assertFails(change(owner,g,'a','d',false,{id:first.eId,noEvent:true}).commit())
  await assertFails(change(owner,g,'a','c',false).commit())
  const second=change(peer2,g,'d','d',false);await assertSucceeds(second.commit())
  await assertFails(getDocsFromServer(list(peer2,g)))
  // Owner can remove another admin; a self-leaving admin is also permitted.
  const third=change(admin,g,'b','b',true);await assertSucceeds(third.commit())
  await assertFails(getDocsFromServer(list(admin,g)))
  const history=await getDocsFromServer(list(owner,g));assert.equal(history.size,3)
  assert.equal(history.docs[0].data().kind,'memberLeft');assert.equal(history.docs[0].data().wasAdmin,true)
  const after=(await getDocFromServer(group(owner,g))).data()
  assert.deepEqual(after.memberIds,['a','e']);assert.deepEqual(after.adminIds,['a']);assert.equal(after.lastDepartureEventId,third.eId)
  // Other settings and regular sends remain available under the marker.
  await assertSucceeds(updateDoc(group(owner,g),{name:'Still editable',updatedAt:serverTimestamp()}))
  await assertSucceeds(writeBatch(owner).set(doc(owner,'groups',g,'messages','next'),{senderId:'a',recipientIds:['e'],text:'Synthetic message',createdAt:serverTimestamp()}).update(group(owner,g),{lastMessageText:'Synthetic message',lastMessageAt:serverTimestamp(),lastMessageId:'next',lastMessageOrigin:{id:'next',senderId:'a'},updatedAt:serverTimestamp()}).commit())
  if(g==='legacy')assert.equal(after.photoURL,'https://example.invalid/legacy.jpg')
  console.log(g+': exact immutable removal/self-leave/role bit, legacy compatibility, history access, marker and ordinary group updates verified.')
 }
 const only=change(peer,'sole-after','c','c',false);await assertSucceeds(only.commit())
 await assertFails(deleteDoc(group(owner,'sole-after')))
 await assertSucceeds(updateDoc(group(owner,'sole-after'),{memberIds:[],adminIds:[],updatedAt:serverTimestamp()}))
 await assertFails(getDocFromServer(ev(owner,'sole-after',only.eId)))
 await assertFails(setDoc(group(owner,'sole-after'),{...modern,adminIds:['a'],memberIds:['a'],createdAt:serverTimestamp(),updatedAt:serverTimestamp(),lastMessageAt:serverTimestamp()}))
 console.log('Departure-audited sole-owner group seals and cannot be recycled.')
}finally{await env.cleanup()}
