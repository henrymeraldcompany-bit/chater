// Run only against an isolated local Firestore emulator.
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing'
import {arrayRemove,arrayUnion,collection,doc,getDocFromServer,getDocsFromServer,limit,orderBy,query,serverTimestamp,setDoc,updateDoc,deleteDoc,writeBatch,deleteField,Timestamp} from 'firebase/firestore'
if(!process.env.FIRESTORE_EMULATOR_HOST||! /^(localhost|127\.0\.0\.1|\[::1\]):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST))throw Error('Local emulator required')
const env=await initializeTestEnvironment({projectId:'demo-chater',firestore:{rules:await fs.readFile(new URL('../firestore.rules',import.meta.url),'utf8')}})
const acct=(uid,verified=true)=>env.authenticatedContext(uid,{email_verified:verified}).firestore()
const owner=acct('a'),admin=acct('b'),peer=acct('c'),other=acct('d'),unverified=acct('a',false)
const group=(db,g)=>doc(db,'groups',g),ev=(db,g,id)=>doc(db,'groups',g,'permissionHistory',id)
const list=(db,g,n=20)=>query(collection(db,'groups',g,'permissionHistory'),orderBy('createdAt','desc'),limit(n))
let seq=0
const id=()=>('12345678-1234-4234-8234-'+(++seq).toString(16).padStart(12,'0'))
const event=(actorId,permission,before,after)=>({actorId,permission,before,after,createdAt:serverTimestamp()})
const change=(db,g,actor,permission,before,after,options={})=>{
 const eId=options.id??id(),b=writeBatch(db)
 b.update(group(db,g),{[permission]:after,lastPermissionEventId:eId,updatedAt:serverTimestamp(),...options.parent})
 if(!options.noEvent)b.set(ev(db,g,eId),{...event(actor,permission,before,after),...options.event})
 if(options.extra)b.set(ev(db,g,id()),event(actor,permission,before,after))
 return {eId,commit:()=>b.commit()}
}
const t=Timestamp.now(),common={name:'Synthetic group',description:'',ownerId:'a',adminIds:['a','b'],memberIds:['a','b','c'],createdAt:t,updatedAt:t,lastMessageText:'',lastMessageAt:t}
const modern={...common,adminOnly:false,lastMessageId:''}
try{
 await env.clearFirestore()
 await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore()
  for(const uid of ['a','b','c','d'])await setDoc(doc(db,'users',uid),{uid,displayName:'Synthetic'})
  await setDoc(group(db,'modern'),modern)
  await setDoc(group(db,'legacy'),{...common,onlyAdminsCanSend:false,lastMessageSenderId:'',photoURL:'https://example.invalid/legacy.jpg',photoUpdatedAt:t})
  await setDoc(group(db,'empty'),{...modern,adminIds:['a'],memberIds:['a']})
 })
 const newGroup={...modern,adminIds:['a'],memberIds:['a'],createdAt:serverTimestamp(),updatedAt:serverTimestamp(),lastMessageAt:serverTimestamp(),lastPermissionEventId:id()}
 await assertFails(setDoc(group(owner,'forged-created'),newGroup))
 for(const g of ['modern','legacy']){
  // Older clients still work before the first permission event.
  await assertSucceeds(updateDoc(group(owner,g),{memberInvitePeople:true,updatedAt:serverTimestamp()}))
  await assertSucceeds(updateDoc(group(owner,g),{memberInvitePeople:false,updatedAt:serverTimestamp()}))
  await assertFails(setDoc(ev(owner,g,id()),event('a','memberInvitePeople',false,true)))
  await assertFails(change(owner,g,'a','memberInvitePeople',false,true,{noEvent:true}).commit())
  await assertFails(change(owner,g,'a','memberInvitePeople',true,false).commit())
  await assertFails(change(owner,g,'a','memberInvitePeople',false,false).commit())
  await assertFails(change(owner,g,'a','memberInvitePeople',false,true,{event:{actorId:'b'}}).commit())
  await assertFails(change(owner,g,'a','memberInvitePeople',false,true,{event:{permission:'memberPinMessages'}}).commit())
  await assertFails(change(owner,g,'a','memberInvitePeople',false,true,{event:{before:true}}).commit())
  await assertFails(change(owner,g,'a','memberInvitePeople',false,true,{event:{after:false}}).commit())
  await assertFails(change(owner,g,'a','memberInvitePeople',false,true,{event:{extra:'private'}}).commit())
  await assertFails(change(owner,g,'a','memberInvitePeople',false,true,{parent:{memberPinMessages:true}}).commit())
  await assertFails(change(owner,g,'a','memberInvitePeople',false,true,{parent:{name:'wrong'}}).commit())
  await assertFails(change(owner,g,'a','memberInvitePeople',false,true,{extra:true}).commit())
  await assertFails(change(owner,g,'a','adminOnly',false,true).commit())
  await assertFails(change(admin,g,'b','memberInvitePeople',false,true).commit())
  await assertFails(change(peer,g,'c','memberInvitePeople',false,true).commit())
  await assertFails(change(unverified,g,'a','memberInvitePeople',false,true).commit())
  const first=change(owner,g,'a','memberInvitePeople',false,true)
  await assertSucceeds(first.commit())
  const received=(await getDocFromServer(ev(admin,g,first.eId))).data()
  assert.equal(received.permission,'memberInvitePeople');assert.equal(received.actorId,'a');assert.equal(received.before,false);assert.equal(received.after,true)
  assert.equal((await getDocFromServer(group(owner,g))).data().lastPermissionEventId,first.eId)
  await assertFails(getDocFromServer(ev(peer,g,first.eId)));await assertFails(getDocFromServer(ev(other,g,first.eId)));await assertFails(getDocFromServer(ev(unverified,g,first.eId)))
  await assertFails(getDocsFromServer(list(peer,g)));await assertFails(getDocsFromServer(list(admin,g,21)));await assertFails(getDocsFromServer(collection(admin,'groups',g,'permissionHistory')))
  await assertSucceeds(getDocsFromServer(list(admin,g)))
  await assertFails(updateDoc(ev(owner,g,first.eId),{after:false}));await assertFails(deleteDoc(ev(owner,g,first.eId)))
  await assertFails(updateDoc(group(owner,g),{memberInvitePeople:false,updatedAt:serverTimestamp()}))
  await assertFails(updateDoc(group(owner,g),{memberCreateEvents:false,memberCreateTasks:false,updatedAt:serverTimestamp()}))
  await assertFails(updateDoc(group(owner,g),{lastPermissionEventId:deleteField(),updatedAt:serverTimestamp()}))
  await assertFails(change(owner,g,'a','memberInvitePeople',true,false,{id:first.eId,noEvent:true}).commit())
  // Stale before value cannot report a duplicate change.
  await assertFails(change(owner,g,'a','memberInvitePeople',false,true).commit())
  const second=change(owner,g,'a','memberInvitePeople',true,false);await assertSucceeds(second.commit())
  for(const p of ['memberEditInfo','memberPinMessages'])await assertSucceeds(change(owner,g,'a',p,false,true).commit())
  for(const p of ['memberCreatePolls','memberCreateEvents','memberCreateTasks'])await assertSucceeds(change(owner,g,'a',p,true,false).commit())
  // Admin-only posting and name remain separate existing admin edits.
  await assertSucceeds(updateDoc(group(admin,g),{name:'Still editable',adminOnly:true,updatedAt:serverTimestamp()}))
  await assertSucceeds(updateDoc(group(admin,g),{adminOnly:false,updatedAt:serverTimestamp()}))
  // Role history stays independent: explicit transfer then prior owner loses
  // permission-edit authority; the new owner can make the next change.
  const roleId=id(),roleBatch=writeBatch(owner)
  roleBatch.update(group(owner,g),{ownerId:'b',adminIds:arrayUnion('b'),lastRoleEventId:roleId,updatedAt:serverTimestamp()})
  roleBatch.set(doc(owner,'groups',g,'roleHistory',roleId),{kind:'ownershipTransferred',actorId:'a',subjectId:'b',createdAt:serverTimestamp()})
  await assertSucceeds(roleBatch.commit())
  await assertFails(change(owner,g,'a','memberPinMessages',true,false).commit())
  const last=change(admin,g,'b','memberPinMessages',true,false);await assertSucceeds(last.commit())
  const after=(await getDocFromServer(group(admin,g))).data()
  assert.equal(after.lastRoleEventId,roleId);assert.equal(after.lastPermissionEventId,last.eId)
  assert.equal((await getDocsFromServer(list(admin,g))).size,8)
  // Removed admin cannot read the history after explicit demotion.
  const demoteId=id(),demotion=writeBatch(admin)
  demotion.update(group(admin,g),{adminIds:arrayRemove('a'),lastRoleEventId:demoteId,updatedAt:serverTimestamp()})
  demotion.set(doc(admin,'groups',g,'roleHistory',demoteId),{kind:'adminDemoted',actorId:'b',subjectId:'a',createdAt:serverTimestamp()})
  await assertSucceeds(demotion.commit());await assertFails(getDocsFromServer(list(owner,g)))
  if(g==='legacy')assert.equal(after.photoURL,'https://example.invalid/legacy.jpg')
  console.log(g+': six independent permission defaults, actual before/after, exact event, stale/forged denial, owner transition, independent role history and bounded admin reads passed.')
 }
 const only=change(owner,'empty','a','memberPinMessages',false,true);await assertSucceeds(only.commit())
 await assertFails(deleteDoc(group(owner,'empty')))
 await assertSucceeds(updateDoc(group(owner,'empty'),{memberIds:[],adminIds:[],updatedAt:serverTimestamp()}))
 await assertFails(getDocFromServer(ev(owner,'empty',only.eId)))
 await assertFails(setDoc(group(owner,'empty'),{...modern,adminIds:['a'],memberIds:['a'],createdAt:serverTimestamp(),updatedAt:serverTimestamp(),lastMessageAt:serverTimestamp()}))
 console.log('Empty permission-audited group seals and cannot be recycled.')
}finally{await env.cleanup()}
