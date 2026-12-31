// Run only against an isolated local Firestore emulator.
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing'
import {arrayRemove,arrayUnion,collection,doc,getDocFromServer,getDocsFromServer,limit,orderBy,query,serverTimestamp,setDoc,updateDoc,deleteDoc,writeBatch,deleteField,Timestamp} from 'firebase/firestore'
if(!process.env.FIRESTORE_EMULATOR_HOST||! /^(localhost|127\.0\.0\.1|\[::1\]):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST))throw Error('Local emulator required')
const env=await initializeTestEnvironment({projectId:'demo-chater',firestore:{rules:await fs.readFile(new URL('../firestore.rules',import.meta.url),'utf8')}})
const acct=(uid,verified=true)=>env.authenticatedContext(uid,{email_verified:verified}).firestore()
const owner=acct('a'),admin=acct('b'),peer=acct('c'),other=acct('d'),unverified=acct('b',false),recipient=acct('e')
const group=(db,g)=>doc(db,'groups',g),ev=(db,g,id)=>doc(db,'groups',g,'postingHistory',id)
const list=(db,g,n=20)=>query(collection(db,'groups',g,'postingHistory'),orderBy('createdAt','desc'),limit(n))
let seq=0
const id=()=>('92345678-1234-4234-8234-'+(++seq).toString(16).padStart(12,'0'))
const event=(actorId,before,after)=>({actorId,before,after,createdAt:serverTimestamp()})
const change=(db,g,actor,before,after,options={})=>{
 const eId=options.id??id(),b=writeBatch(db)
 b.update(group(db,g),{adminOnly:after,lastPostingEventId:eId,updatedAt:serverTimestamp(),...options.parent})
 if(!options.noEvent)b.set(ev(db,g,eId),{...event(actor,before,after),...options.event})
 if(options.extra)b.set(ev(db,g,id()),event(actor,before,after))
 return {eId,commit:()=>b.commit()}
}
const t=Timestamp.now(),common={name:'Synthetic group',description:'',ownerId:'a',adminIds:['a','b'],memberIds:['a','b','c'],createdAt:t,updatedAt:t,lastMessageText:'',lastMessageAt:t,memberInvitePeople:true}
const modern={...common,adminOnly:false,lastMessageId:''}
const poll=(db,g,key,actor)=>setDoc(doc(db,'groups',g,'polls',key),{question:'Synthetic question?',options:['One','Two'],createdBy:actor,createdAt:serverTimestamp(),closed:false,votes:{}})
const message=(db,g,key,actor,to)=>writeBatch(db).set(doc(db,'groups',g,'messages',key),{senderId:actor,recipientIds:to,text:'Synthetic message',createdAt:serverTimestamp()}).update(group(db,g),{lastMessageText:'Synthetic message',lastMessageAt:serverTimestamp(),lastMessageId:key,lastMessageOrigin:{id:key,senderId:actor},updatedAt:serverTimestamp()}).commit()
try{
 await env.clearFirestore()
 await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore()
  for(const uid of ['a','b','c','d','e'])await setDoc(doc(db,'users',uid),{uid,displayName:'Synthetic'})
  await setDoc(group(db,'modern'),modern)
  await setDoc(group(db,'legacy'),{...common,onlyAdminsCanSend:false,lastMessageSenderId:'',photoURL:'https://example.invalid/legacy.jpg',photoUpdatedAt:t})
  await setDoc(group(db,'empty'),{...modern,adminIds:['a'],memberIds:['a']})
 })
 await assertFails(setDoc(group(owner,'forged-created'),{...modern,memberInvitePeople:false,adminIds:['a'],memberIds:['a'],createdAt:serverTimestamp(),updatedAt:serverTimestamp(),lastMessageAt:serverTimestamp(),lastPostingEventId:id()}))
 for(const g of ['modern','legacy']){
  // An older client may still change posting before first audit activation.
  if(g==='modern'){
   await assertSucceeds(updateDoc(group(admin,g),{adminOnly:true,updatedAt:serverTimestamp()}))
   await assertSucceeds(updateDoc(group(admin,g),{adminOnly:false,updatedAt:serverTimestamp()}))
  }
  await assertSucceeds(poll(peer,g,'before','c'))
  await assertFails(setDoc(ev(admin,g,id()),event('b',false,true)))
  await assertFails(change(admin,g,'b',false,true,{noEvent:true}).commit())
  await assertFails(change(admin,g,'b',true,false).commit())
  await assertFails(change(admin,g,'b',false,false).commit())
  await assertFails(change(admin,g,'b',false,true,{event:{actorId:'a'}}).commit())
  await assertFails(change(admin,g,'b',false,true,{event:{after:false}}).commit())
  await assertFails(change(admin,g,'b',false,true,{event:{extra:'private'}}).commit())
  await assertFails(change(admin,g,'b',false,true,{parent:{name:'Wrong'}}).commit())
  await assertFails(change(admin,g,'b',false,true,{extra:true}).commit())
  await assertFails(change(peer,g,'c',false,true).commit())
  await assertFails(change(other,g,'d',false,true).commit())
  await assertFails(change(unverified,g,'b',false,true).commit())
  const first=change(admin,g,'b',false,true);await assertSucceeds(first.commit())
  const recorded=(await getDocFromServer(ev(owner,g,first.eId))).data()
  assert.equal(recorded.actorId,'b');assert.equal(recorded.before,false);assert.equal(recorded.after,true)
  assert.equal((await getDocFromServer(group(owner,g))).data().lastPostingEventId,first.eId)
  await assertFails(getDocFromServer(ev(peer,g,first.eId)));await assertFails(getDocFromServer(ev(other,g,first.eId)))
  await assertFails(getDocsFromServer(list(peer,g)));await assertFails(getDocsFromServer(list(admin,g,21)));await assertFails(getDocsFromServer(collection(admin,'groups',g,'postingHistory')))
  await assertFails(updateDoc(ev(owner,g,first.eId),{after:false}));await assertFails(deleteDoc(ev(owner,g,first.eId)))
  await assertFails(updateDoc(group(owner,g),{adminOnly:false,updatedAt:serverTimestamp()}))
  await assertFails(updateDoc(group(owner,g),{lastPostingEventId:deleteField(),updatedAt:serverTimestamp()}))
  await assertFails(change(owner,g,'a',true,false,{id:first.eId,noEvent:true}).commit())
  await assertSucceeds(updateDoc(group(admin,g),{name:'Still editable',adminOnly:true,updatedAt:serverTimestamp()}))
  // An audited posting restriction doesn't change direct-invitation or
  // already-created poll participation rights.
  await assertFails(poll(peer,g,'denied','c'))
  await assertSucceeds(updateDoc(doc(peer,'groups',g,'polls','before'),{'votes.c':1}))
  await assertFails(message(peer,g,'no-message','c',['a','b']))
  await assertSucceeds(message(admin,g,'admin-message','b',['a','c']))
  await env.withSecurityRulesDisabled(async x=>await setDoc(doc(x.firestore(),'users','c','settings','groupInviteRate'),{lastAt:Timestamp.fromMillis(Date.now()-12000),inviteId:'old'}))
  const inviteId=g+'__e'
  await assertSucceeds(writeBatch(peer).set(doc(peer,'users','c','settings','groupInviteRate'),{lastAt:serverTimestamp(),inviteId}).set(doc(peer,'groupInvites',inviteId),{groupId:g,name:'Still editable',invitedBy:'c',recipientId:'e',status:'pending',createdAt:serverTimestamp()}).commit())
  // Decline separately; no membership change.
  await assertSucceeds(updateDoc(doc(recipient,'groupInvites',inviteId),{status:'declined',respondedAt:serverTimestamp()}))
  const second=change(owner,g,'a',true,false);await assertSucceeds(second.commit());await assertSucceeds(poll(peer,g,'restored','c'));await assertSucceeds(message(peer,g,'restored-message','c',['a','b']))
  // Independent role and permission event markers remain valid.
  const perm=id(),role=id()
  await assertSucceeds(writeBatch(owner).update(group(owner,g),{memberPinMessages:true,lastPermissionEventId:perm,updatedAt:serverTimestamp()}).set(doc(owner,'groups',g,'permissionHistory',perm),{permission:'memberPinMessages',before:false,after:true,actorId:'a',createdAt:serverTimestamp()}).commit())
  await assertSucceeds(writeBatch(owner).update(group(owner,g),{adminIds:arrayUnion('c'),lastRoleEventId:role,updatedAt:serverTimestamp()}).set(doc(owner,'groups',g,'roleHistory',role),{kind:'adminPromoted',actorId:'a',subjectId:'c',createdAt:serverTimestamp()}).commit())
  const after=(await getDocFromServer(group(owner,g))).data()
  assert.equal(after.lastPostingEventId,second.eId);assert.equal(after.lastPermissionEventId,perm);assert.equal(after.lastRoleEventId,role)
  assert.equal(after.memberInvitePeople,true)
  assert.equal((await getDocsFromServer(list(admin,g))).size,2)
  const demote=id()
  await assertSucceeds(writeBatch(owner).update(group(owner,g),{adminIds:arrayRemove('b'),lastRoleEventId:demote,updatedAt:serverTimestamp()}).set(doc(owner,'groups',g,'roleHistory',demote),{kind:'adminDemoted',actorId:'a',subjectId:'b',createdAt:serverTimestamp()}).commit())
  await assertFails(getDocsFromServer(list(admin,g)));await assertSucceeds(getDocsFromServer(list(peer,g)));await assertFails(change(admin,g,'b',false,true).commit())
  if(g==='legacy')assert.equal(after.onlyAdminsCanSend,false)
  console.log(g+': exact admin posting event, independent invitation/vote/poll/message/role/member settings, historic access and legacy preservation passed.')
 }
 const only=change(owner,'empty','a',false,true);await assertSucceeds(only.commit())
 await assertFails(deleteDoc(group(owner,'empty')))
 await assertSucceeds(updateDoc(group(owner,'empty'),{memberIds:[],adminIds:[],updatedAt:serverTimestamp()}))
 await assertFails(getDocFromServer(ev(owner,'empty',only.eId)))
 await assertFails(setDoc(group(owner,'empty'),{...modern,memberInvitePeople:false,adminIds:['a'],memberIds:['a'],createdAt:serverTimestamp(),updatedAt:serverTimestamp(),lastMessageAt:serverTimestamp()}))
 console.log('Posting-audited empty group seals and cannot be recycled.')
}finally{await env.cleanup()}
