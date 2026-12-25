// Run against a local Firestore emulator only. No live project or credentials.
import {initializeTestEnvironment, assertSucceeds, assertFails} from '@firebase/rules-unit-testing';
import {doc, collection, getDoc, getDocs, query, where, setDoc, serverTimestamp, runTransaction, writeBatch, deleteDoc, updateDoc, deleteField} from 'firebase/firestore';
import {readFile} from 'node:fs/promises';
const projectId = 'demo-chater';
const rules = await readFile(new URL('../firestore.rules', import.meta.url), 'utf8');
const env = await initializeTestEnvironment({projectId, firestore:{rules}});
try {
 await env.clearFirestore();
 const alice = env.authenticatedContext('alice',{email_verified:true}).firestore();
 const bob = env.authenticatedContext('bob',{email_verified:true}).firestore();
 const cathy = env.authenticatedContext('cathy',{email_verified:true}).firestore();
 const unverified = env.authenticatedContext('unverified',{email_verified:false}).firestore();
 const guest = env.unauthenticatedContext().firestore();
 await env.withSecurityRulesDisabled(async ctx=>{
  for(const uid of ['alice','bob','cathy','unverified']) await setDoc(doc(ctx.firestore(),'users',uid),{uid,displayName:uid});
 });
 const id='alice__bob';
 const thread=db=>doc(db,'conversations',id);
 const message=(db,key)=>doc(db,'conversations',id,'messages',key);
 const moment=(db,owner)=>doc(db,'moments',owner);
 const momentData=owner=>({uid:owner,displayName:owner,mediaUrl:'https://example.test/image',mediaType:'image',caption:'test only',createdAt:serverTimestamp(),expiresAt:Date.now()+86400000});
 const summary=(sender,text,key)=>({lastMessageText:text,lastMessageSenderId:sender,lastMessageId:key,lastMessageAt:serverTimestamp(),updatedAt:serverTimestamp()});
 const send=(db,sender,recipient,key,text)=>runTransaction(db,async tx=>{
  const snap=await tx.get(thread(db));
  const info=summary(sender,text,key);
  if(snap.exists())tx.update(thread(db),info);
  else tx.set(thread(db),{participants:['alice','bob'],createdAt:serverTimestamp(),...info});
  tx.set(message(db,key),{senderId:sender,recipientId:recipient,text,createdAt:serverTimestamp()});
 });
 await assertSucceeds(setDoc(moment(alice,'alice'),momentData('alice')));
 await assertSucceeds(setDoc(moment(bob,'bob'),momentData('bob')));
 await assertSucceeds(getDoc(moment(alice,'alice')));
 await assertFails(getDoc(moment(bob,'alice')));
 await assertFails(getDoc(moment(guest,'alice')));
 await assertFails(setDoc(moment(unverified,'unverified'),momentData('unverified')));
 await assertFails(getDocs(collection(alice,'moments')));
 // Cannot fabricate a conversation to get access to another user's Moments.
 await assertFails(setDoc(thread(alice),{participants:['alice','bob'],createdAt:serverTimestamp(),...summary('alice','fake','not-present')}));
 await assertSucceeds(send(alice,'alice','bob','first','Hello'));
 await assertSucceeds(getDoc(message(bob,'first')));
 await assertFails(getDoc(message(cathy,'first')));
 await assertFails(getDoc(thread(cathy)));
 await assertSucceeds(getDoc(moment(bob,'alice')));
 await assertFails(getDoc(moment(cathy,'alice')));
 await assertSucceeds(getDocs(query(collection(bob,'moments'),where('uid','==','alice'))));
 await assertSucceeds(send(bob,'bob','alice','second','Reply'));
 await assertSucceeds(setDoc(doc(alice,'users','alice','blocked','bob'),{uid:'bob',createdAt:serverTimestamp()}));
 await assertFails(send(bob,'bob','alice','blocked','Blocked'));
 await assertFails(send(alice,'alice','bob','blocked2','Blocked'));
 await assertFails(getDoc(moment(bob,'alice')));
 await assertSucceeds(deleteDoc(doc(alice,'users','alice','blocked','bob')));
 await assertSucceeds(send(bob,'bob','alice','third','Unblocked'));
 await assertFails(setDoc(message(bob,'forged'),{senderId:'alice',recipientId:'bob',text:'Forgery',createdAt:serverTimestamp()}));
 await assertFails(writeBatch(cathy).update(thread(cathy),summary('cathy','No','bad')).commit());
 // Editing and deleting for everyone are sender-only. A reply references a
 // message in the same conversation and reactions cannot impersonate a peer.
 await assertFails(updateDoc(message(bob,'first'),{text:'Forged edit',editedAt:serverTimestamp()}));
 await assertSucceeds(writeBatch(bob).update(message(bob,'third'),{text:'Edited',editedAt:serverTimestamp()}).update(thread(bob),{lastMessageText:'Message edited'}).commit());
 await assertSucceeds(updateDoc(message(alice,'third'),{'reactions.alice':'👍'}));
 await assertFails(updateDoc(message(alice,'third'),{'reactions.bob':'❤️'}));
 await assertSucceeds(updateDoc(message(alice,'third'),{'reactions.alice':deleteField()}));
 await assertSucceeds(runTransaction(alice,async tx=>{
  await tx.get(thread(alice));
  tx.update(thread(alice),summary('alice','Quoted reply','quoted'));
  tx.set(message(alice,'quoted'),{senderId:'alice',recipientId:'bob',text:'Quoted reply',replyToId:'third',createdAt:serverTimestamp()});
 }));
 await assertFails(updateDoc(message(bob,'quoted'),{text:'',deletedAt:serverTimestamp(),reactions:{}}));
 await assertSucceeds(writeBatch(alice).update(message(alice,'quoted'),{text:'',deletedAt:serverTimestamp(),reactions:{}}).update(thread(alice),{lastMessageText:'Message deleted'}).commit());
 await assertFails(updateDoc(message(alice,'quoted'),{text:'Recovered',editedAt:serverTimestamp()}));
 console.log('Firestore regression: owner access, real initial message, reply, unrelated-account denial, scoped Moments query, verified email and two-way block passed.');
} finally { await env.cleanup(); }
