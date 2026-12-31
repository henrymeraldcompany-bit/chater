import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {arrayRemove,arrayUnion,collection,doc,getDocFromServer,getDocsFromServer,limit,orderBy,query,serverTimestamp,setDoc,updateDoc,deleteDoc,writeBatch,deleteField,Timestamp} from 'firebase/firestore';
if(!process.env.FIRESTORE_EMULATOR_HOST||! /^(localhost|127\.0\.0\.1|\[::1\]):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST))throw Error('Local emulator required');
const env=await initializeTestEnvironment({projectId:'demo-chater',firestore:{rules:await fs.readFile(new URL('../firestore.rules',import.meta.url),'utf8')}});
const client=(uid,verified=true)=>env.authenticatedContext(uid,{email_verified:verified}).firestore();
const owner=client('owner'),peer=client('peer'),admin=client('admin'),other=client('other'),outsider=client('outsider'),unverified=client('owner',false);
const group=(db,id)=>doc(db,'groups',id);
const ev=(db,g,id)=>doc(db,'groups',g,'roleHistory',id);
const list=(db,g,n=20)=>query(collection(db,'groups',g,'roleHistory'),orderBy('createdAt','desc'),limit(n));
let seq=0;
const id=()=>('12345678-1234-4234-8234-'+(++seq).toString(16).padStart(12,'0'));
const event=(kind,actorId,subjectId)=>({kind,actorId,subjectId,createdAt:serverTimestamp()});
const batchChange=(db,g,actor,subject,kind,options={})=>{
 const eId=options.id??id(),b=writeBatch(db);
 const data={...(kind==='ownershipTransferred'?{ownerId:subject}:{}),adminIds:kind==='adminDemoted'?arrayRemove(subject):arrayUnion(subject),lastRoleEventId:eId,updatedAt:serverTimestamp(),...options.parent};
 b.update(group(db,g),data);
 if(!options.noEvent)b.set(ev(db,g,eId),{...event(kind,actor,subject),...options.event});
 if(options.extra)b.set(ev(db,g,id()),event(kind,actor,subject));
 return {eId,commit:()=>b.commit()};
};
const fields={name:'Role history fixture',description:'',ownerId:'owner',adminIds:['owner','admin'],memberIds:['owner','admin','peer','other'],adminOnly:false,createdAt:Timestamp.now(),updatedAt:Timestamp.now(),lastMessageText:'',lastMessageId:'',lastMessageAt:Timestamp.now()};
try{
 await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore();
  await setDoc(group(db,'modern'),fields);
  await setDoc(group(db,'empty-role'),{...fields,adminIds:['owner'],memberIds:['owner','peer']});
  const {adminOnly,...legacy}=fields;
  await setDoc(group(db,'legacy'),{...legacy,onlyAdminsCanSend:adminOnly,photoURL:'https://example.invalid/legacy.jpg',lastMessageSenderId:''});
 });
 const emptyRole=batchChange(owner,'empty-role','owner','peer','adminPromoted');await assertSucceeds(emptyRole.commit());
 await assertSucceeds(updateDoc(group(peer,'empty-role'),{memberIds:arrayRemove('peer'),adminIds:arrayRemove('peer'),updatedAt:serverTimestamp()}));
 await assertFails(deleteDoc(group(owner,'empty-role')));
 await assertSucceeds(updateDoc(group(owner,'empty-role'),{memberIds:[],adminIds:[],updatedAt:serverTimestamp()}));
 await assertFails(getDocFromServer(ev(owner,'empty-role',emptyRole.eId)));
 const creation={...fields,adminIds:['owner'],memberIds:['owner'],createdAt:serverTimestamp(),updatedAt:serverTimestamp(),lastMessageAt:serverTimestamp(),lastRoleEventId:id()};
 await assertFails(setDoc(group(owner,'forged-initial'),creation));
 for(const g of ['modern','legacy']){
  // The old untracked path is compatible until a real recorded event.
  await assertSucceeds(updateDoc(group(owner,g),{adminIds:arrayUnion('peer'),updatedAt:serverTimestamp()}));
  await assertSucceeds(updateDoc(group(owner,g),{adminIds:arrayRemove('peer'),updatedAt:serverTimestamp()}));
  await assertFails(setDoc(ev(owner,g,id()),event('adminPromoted','owner','peer')));
  await assertFails(batchChange(owner,g,'owner','peer','adminPromoted',{noEvent:true}).commit());
  await assertFails(batchChange(owner,g,'owner','peer','adminPromoted',{event:{subjectId:'other'}}).commit());
  await assertFails(batchChange(owner,g,'owner','peer','adminPromoted',{event:{actorId:'admin'}}).commit());
  await assertFails(batchChange(owner,g,'owner','peer','adminPromoted',{event:{kind:'ownershipTransferred'}}).commit());
  await assertFails(batchChange(owner,g,'owner','peer','adminPromoted',{event:{privateContent:'forged'}}).commit());
  await assertFails(batchChange(owner,g,'owner','peer','adminPromoted',{parent:{description:'tamper'}}).commit());
  await assertFails(batchChange(owner,g,'owner','peer','adminPromoted',{extra:true}).commit());
  await assertFails(batchChange(admin,g,'admin','peer','adminPromoted').commit());
  await assertFails(batchChange(unverified,g,'owner','peer','adminPromoted').commit());
  await assertFails(batchChange(owner,g,'owner','outsider','adminPromoted').commit());
  const first=batchChange(owner,g,'owner','peer','adminPromoted');
  await assertSucceeds(first.commit());
  const r=await getDocFromServer(ev(peer,g,first.eId));
  assert.equal(r.data().kind,'adminPromoted');assert.equal(r.data().actorId,'owner');assert.equal(r.data().subjectId,'peer');
  assert.equal((await getDocFromServer(group(owner,g))).data().lastRoleEventId,first.eId);
  await assertFails(getDocFromServer(ev(other,g,first.eId)));
  await assertFails(getDocFromServer(ev(outsider,g,first.eId)));
  await assertFails(getDocFromServer(ev(unverified,g,first.eId)));
  await assertFails(getDocsFromServer(list(other,g)));
  await assertFails(getDocsFromServer(list(admin,g,21)));
  await assertFails(getDocsFromServer(collection(admin,'groups',g,'roleHistory')));
  await assertSucceeds(getDocsFromServer(list(admin,g)));
  await assertFails(updateDoc(ev(owner,g,first.eId),{kind:'adminDemoted'}));
  await assertFails(deleteDoc(ev(owner,g,first.eId)));
  await assertFails(updateDoc(group(owner,g),{adminIds:arrayRemove('peer'),updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(group(owner,g),{ownerId:'peer',adminIds:arrayUnion('peer'),updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(group(owner,g),{lastRoleEventId:deleteField(),updatedAt:serverTimestamp()}));
  await assertFails(batchChange(owner,g,'owner','peer','adminDemoted',{id:first.eId,noEvent:true}).commit());
  await assertFails(batchChange(owner,g,'owner','peer','adminPromoted').commit());
  const demote=batchChange(owner,g,'owner','peer','adminDemoted');await assertSucceeds(demote.commit());
  await assertFails(getDocFromServer(ev(peer,g,first.eId)));
  await assertSucceeds(updateDoc(group(admin,g),{name:'Still editable',updatedAt:serverTimestamp()}));
  // An ordinary member message after role history initialization still uses
  // the pre-existing exact recipient snapshot and leaves the marker intact.
  const msgId='after-role-history';
  await assertSucceeds(writeBatch(peer).set(doc(peer,'groups',g,'messages',msgId),{senderId:'peer',text:'Synthetic ordinary message',recipientIds:['owner','admin','other'],createdAt:serverTimestamp()}).update(group(peer,g),{lastMessageText:'Synthetic ordinary message',lastMessageId:msgId,lastMessageAt:serverTimestamp(),lastMessageOrigin:{id:msgId,senderId:'peer'},updatedAt:serverTimestamp()}).commit());
  assert.equal((await getDocFromServer(group(owner,g))).data().lastRoleEventId,demote.eId);

  const transfer=batchChange(owner,g,'owner','other','ownershipTransferred');await assertSucceeds(transfer.commit());
  assert.equal((await getDocFromServer(group(other,g))).data().ownerId,'other');
  await assertFails(batchChange(owner,g,'owner','peer','adminPromoted').commit());
  await assertSucceeds(batchChange(other,g,'other','owner','adminDemoted').commit());
  await assertFails(getDocsFromServer(list(owner,g)));
  // Other membership transitions preserve the immutable marker and don't
  // create fake history. Existing member departure and messages remain usable.
  await assertSucceeds(updateDoc(group(peer,g),{memberIds:arrayRemove('peer'),adminIds:arrayRemove('peer'),updatedAt:serverTimestamp()}));
  await assertFails(getDocFromServer(ev(peer,g,first.eId)));
  const history=await getDocsFromServer(list(other,g));
  assert.equal(history.size,4);
  assert.deepEqual(new Set(history.docs.map(x=>x.data().kind)),new Set(['adminPromoted','adminDemoted','ownershipTransferred']));
  const parent=(await getDocFromServer(group(other,g))).data();
  assert.equal(parent.ownerId,'other');assert.ok(!parent.memberIds.includes('peer'));assert.ok(!parent.adminIds.includes('owner'));
  if(g==='legacy')assert.equal(parent.photoURL,'https://example.invalid/legacy.jpg');
  await assertSucceeds(updateDoc(group(owner,g),{memberIds:arrayRemove('owner'),adminIds:arrayRemove('owner'),updatedAt:serverTimestamp()}));
  await assertSucceeds(updateDoc(group(admin,g),{memberIds:arrayRemove('admin'),adminIds:arrayRemove('admin'),updatedAt:serverTimestamp()}));
  // A recorded group is sealed on close, never recycled to expose old role records.
  await assertFails(deleteDoc(group(other,g)));
  await assertSucceeds(updateDoc(group(other,g),{memberIds:[],adminIds:[],updatedAt:serverTimestamp()}));
  await assertFails(getDocsFromServer(list(other,g)));
  await assertFails(setDoc(group(other,g),{...fields,ownerId:'other',adminIds:['other'],memberIds:['other'],createdAt:serverTimestamp(),updatedAt:serverTimestamp(),lastMessageAt:serverTimestamp()}));
  console.log(g+': compatibility, atomic role evidence, owner and exact transition, immutable bounded history, revoked access, transfer and unrelated edits passed.');
 }
}finally{await env.cleanup()}
