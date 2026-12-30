// Local emulator only; no production project or credentials.
import fs from 'node:fs/promises'
import assert from 'node:assert/strict'
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing'
import {doc,setDoc,updateDoc,getDocFromServer,serverTimestamp,Timestamp,writeBatch} from 'firebase/firestore'
if(!process.env.FIRESTORE_EMULATOR_HOST||! /^(localhost|127\.0\.0\.1|\[::1\]):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST))throw Error('Local emulator required')
const env=await initializeTestEnvironment({projectId:'demo-chater',firestore:{rules:await fs.readFile(new URL('../firestore.rules',import.meta.url),'utf8')}})
const account=uid=>env.authenticatedContext(uid,{email_verified:true}).firestore()
const owner=account('a'),member=account('b'),admin=account('c'),outsider=account('d'),unverified=env.authenticatedContext('b',{email_verified:false}).firestore()
const stamp=Timestamp.fromMillis(Date.now()-10000)
const common={name:'Synthetic group',description:'',ownerId:'a',adminIds:['a','c'],memberIds:['a','b','c'],createdAt:stamp,updatedAt:stamp,lastMessageText:'',lastMessageAt:stamp}
const fields=['memberCreatePolls','memberCreateEvents','memberCreateTasks'],collections=['polls','events','tasks']
const activities=(kind,uid)=>kind==='polls'?{question:'Synthetic question?',options:['One','Two'],createdBy:uid,createdAt:serverTimestamp(),closed:false,votes:{}}:kind==='events'?{title:'Synthetic event',description:'',location:'',startAt:Date.now()+3600000,createdBy:uid,createdAt:serverTimestamp(),cancelled:false,rsvps:{}}:{title:'Synthetic task',description:'',createdBy:uid,createdAt:serverTimestamp(),assigneeId:'b',status:'open'}
const create=(db,group,kind,id,uid)=>setDoc(doc(db,'groups',group,kind,id),activities(kind,uid))
const perm=(db,g,field,value)=>updateDoc(doc(db,'groups',g),{[field]:value,updatedAt:serverTimestamp()})
try{
 await env.clearFirestore()
 await env.withSecurityRulesDisabled(async c=>{
  const db=c.firestore()
  await setDoc(doc(db,'groups','modern'),{...common,adminOnly:false,lastMessageId:''})
  await setDoc(doc(db,'groups','legacy'),{...common,onlyAdminsCanSend:false,lastMessageSenderId:'',photoURL:'https://example.invalid/legacy.jpg',photoUpdatedAt:stamp})
 })
 for(const g of ['modern','legacy']){
  for(const kind of collections)await assertSucceeds(create(member,g,kind,'before','b'))
  await assertFails(perm(admin,g,fields[0],false));await assertFails(perm(member,g,fields[0],false));await assertFails(perm(outsider,g,fields[0],false))
  await assertFails(perm(owner,g,fields[0],'false'))
  await assertFails(updateDoc(doc(owner,'groups',g),{[fields[0]]:false,name:'Mixed edit',updatedAt:serverTimestamp()}))
  await assertSucceeds(perm(owner,g,fields[0],false))
  await assertFails(create(member,g,'polls','denied','b'))
  await assertSucceeds(create(member,g,'events','separate-event','b'));await assertSucceeds(create(member,g,'tasks','separate-task','b'))
  await assertSucceeds(perm(owner,g,fields[1],false));await assertSucceeds(perm(owner,g,fields[2],false))
  for(const kind of collections){await assertFails(create(member,g,kind,'denied2','b'));await assertSucceeds(create(admin,g,kind,'admin','c'));await assertFails(create(outsider,g,kind,'outsider','d'));await assertFails(create(unverified,g,kind,'unverified','b'))}
  await assertSucceeds(updateDoc(doc(member,'groups',g,'polls','admin'),{'votes.b':1}))
  await assertSucceeds(updateDoc(doc(member,'groups',g,'events','admin'),{'rsvps.b':'going'}))
  await assertSucceeds(updateDoc(doc(member,'groups',g,'tasks','admin'),{status:'completed',closedBy:'b',closedAt:serverTimestamp()}))
  // Activity restrictions must not prevent a regular group message or alter legacy fields.
  const batch=writeBatch(member);batch.set(doc(member,'groups',g,'messages','message'),{senderId:'b',recipientIds:['a','c'],text:'Synthetic message',createdAt:serverTimestamp()});batch.update(doc(member,'groups',g),{lastMessageText:'Synthetic message',lastMessageAt:serverTimestamp(),lastMessageId:'message',lastMessageOrigin:{id:'message',senderId:'b'},updatedAt:serverTimestamp()});await assertSucceeds(batch.commit())
  const snapshot=(await getDocFromServer(doc(owner,'groups',g))).data()
  for(const field of fields)assert.equal(snapshot[field],false)
  if(g==='legacy'){assert.equal(snapshot.onlyAdminsCanSend,false);assert.equal(snapshot.photoURL,'https://example.invalid/legacy.jpg');assert.equal(snapshot.lastMessageSenderId,'')}
  for(const field of fields)await assertSucceeds(perm(owner,g,field,true))
  for(const kind of collections)await assertSucceeds(create(member,g,kind,'restored','b'))
  await assertSucceeds(updateDoc(doc(admin,'groups',g),{adminOnly:true,updatedAt:serverTimestamp()}))
  for(const kind of collections){await assertFails(create(member,g,kind,'posting-denied','b'));await assertSucceeds(create(admin,g,kind,'posting-admin','c'))}
  console.log(g+': independent creation rights, owner-only mutations, admin override, voting/RSVP/completion, regular message, legacy preservation, posting override verified')
 }
}finally{await env.cleanup()}
