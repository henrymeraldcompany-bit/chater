// Run only against an isolated local Firestore emulator.
import fs from 'node:fs/promises'
import assert from 'node:assert/strict'
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing'
import {doc,setDoc,updateDoc,getDocFromServer,serverTimestamp,Timestamp,writeBatch,arrayUnion,deleteDoc} from 'firebase/firestore'
if(!process.env.FIRESTORE_EMULATOR_HOST||! /^(localhost|127\.0\.0\.1|\[::1\]):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST))throw Error('Local emulator required')
const env=await initializeTestEnvironment({projectId:'demo-chater',firestore:{rules:await fs.readFile(new URL('../firestore.rules',import.meta.url),'utf8')}})
const acct=uid=>env.authenticatedContext(uid,{email_verified:true}).firestore()
const owner=acct('a'),member=acct('b'),admin=acct('c'),outsider=acct('d'),target=acct('e'),second=acct('f'),unverified=env.authenticatedContext('b',{email_verified:false}).firestore()
const group=(db,g)=>doc(db,'groups',g),invite=(db,g,to)=>doc(db,'groupInvites',g+'__'+to),rate=(db,uid)=>doc(db,'users',uid,'settings','groupInviteRate')
const stamp=Timestamp.fromMillis(Date.now()-10000)
const common={name:'Synthetic group',description:'',ownerId:'a',adminIds:['a','c'],memberIds:['a','b','c'],createdAt:stamp,updatedAt:stamp,lastMessageText:'',lastMessageAt:stamp}
const change=(db,g,value)=>updateDoc(group(db,g),{memberInvitePeople:value,updatedAt:serverTimestamp()})
const send=(db,g,actor,to)=>writeBatch(db).set(rate(db,actor),{lastAt:serverTimestamp(),inviteId:g+'__'+to}).set(invite(db,g,to),{groupId:g,name:'Synthetic group',invitedBy:actor,recipientId:to,status:'pending',createdAt:serverTimestamp()}).commit()
const accept=(db,g,to)=>writeBatch(db).update(invite(db,g,to),{status:'accepted',respondedAt:serverTimestamp()}).update(group(db,g),{memberIds:arrayUnion(to),updatedAt:serverTimestamp()}).commit()
const age=async uid=>env.withSecurityRulesDisabled(async x=>{await setDoc(rate(x.firestore(),uid),{lastAt:Timestamp.fromMillis(Date.now()-12000),inviteId:'old'})})
try{
 await env.clearFirestore()
 await env.withSecurityRulesDisabled(async x=>{
  const db=x.firestore()
  for(const uid of ['a','b','c','d','e','f','g','h'])await setDoc(doc(db,'users',uid),{uid,displayName:'QA'})
  await setDoc(group(db,'modern'),{...common,adminOnly:false,lastMessageId:''})
  await setDoc(group(db,'legacy'),{...common,onlyAdminsCanSend:false,lastMessageSenderId:'',photoURL:'https://example.invalid/legacy.jpg',photoUpdatedAt:stamp})
 })
 await assertFails(setDoc(group(owner,'bad-create'),{...common,memberIds:['a'],adminIds:['a'],adminOnly:false,lastMessageId:'',createdAt:serverTimestamp(),updatedAt:serverTimestamp(),lastMessageAt:serverTimestamp(),memberInvitePeople:true}))
 for(const g of ['modern','legacy']){
  await age('b');await age('c')
  await assertFails(send(member,g,'b','d'))
  await assertFails(change(member,g,true));await assertFails(change(admin,g,true));await assertFails(change(outsider,g,true));await assertFails(change(owner,g,'true'))
  await assertFails(updateDoc(group(owner,g),{memberInvitePeople:true,name:'Mixed',updatedAt:serverTimestamp()}))
  await assertSucceeds(change(owner,g,true))
  await assertFails(send(outsider,g,'d','e'));await assertFails(send(unverified,g,'b','e'));await assertFails(send(member,g,'b','a'))
  await assertFails(setDoc(invite(member,g,'e'),{groupId:g,name:'Synthetic group',invitedBy:'b',recipientId:'e',status:'pending',createdAt:serverTimestamp()}))
  await env.withSecurityRulesDisabled(async x=>await setDoc(doc(x.firestore(),'users','e','blocked','b'),{uid:'b'}))
  await assertFails(send(member,g,'b','e'))
  await env.withSecurityRulesDisabled(async x=>await deleteDoc(doc(x.firestore(),'users','e','blocked','b')))
  await assertSucceeds(send(member,g,'b','e'))
  await assertFails(send(member,g,'b','f'))
  await assertFails(getDocFromServer(group(target,g)))
  await assertFails(updateDoc(invite(target,g,'e'),{status:'accepted',respondedAt:serverTimestamp()}))
  // Revocation invalidates a member's already pending invitation.
  await assertSucceeds(change(owner,g,false))
  await assertFails(accept(target,g,'e'))
  await assertSucceeds(change(owner,g,true))
  // Even with members allowed to invite, current membership is required.
  await env.withSecurityRulesDisabled(async x=>await updateDoc(group(x.firestore(),g),{memberIds:['a','c']}))
  await assertFails(accept(target,g,'e'))
  await env.withSecurityRulesDisabled(async x=>await updateDoc(group(x.firestore(),g),{memberIds:['a','b','c']}))
  await assertSucceeds(accept(target,g,'e'))
  await assertSucceeds(getDocFromServer(group(target,g)))
  await assertSucceeds(change(owner,g,false))
  await assertSucceeds(send(admin,g,'c','f'))
  await assertSucceeds(accept(second,g,'f'))
  const snapshot=(await getDocFromServer(group(owner,g))).data()
  assert.equal(snapshot.memberInvitePeople,false)
  assert.deepEqual(snapshot.adminIds,['a','c'])
  assert.ok(snapshot.memberIds.includes('e')&&snapshot.memberIds.includes('f'))
  if(g==='legacy')assert.equal(snapshot.photoURL,'https://example.invalid/legacy.jpg')
  console.log(g+': owner-only invite permission, default denial, blocked and unverified denial, pacing, recipient acceptance, revocation/current membership, admin override and legacy preservation passed.')
 }
}finally{await env.cleanup()}
