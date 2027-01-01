// Local isolated Firestore only; no production identities, messages or reports.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing'
import {collection,doc,getDocFromServer,getDocsFromServer,limit,query,serverTimestamp,setDoc,updateDoc,deleteDoc,Timestamp,where,writeBatch} from 'firebase/firestore'
if(!/^(localhost|127\.0\.0\.1|\[::1\]):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST||''))throw Error('Local emulator required')
const env=await initializeTestEnvironment({projectId:'demo-chater',firestore:{rules:await readFile(new URL('../firestore.rules',import.meta.url),'utf8')}})
const marker=(db,uid)=>doc(db,'users',uid,'settings','groupReportRate')
const report=(db,g,id)=>doc(db,'groups',g,'reports',id)
const data=(mid,from,to='owner')=>({messageId:mid,reporterUid:from,reportedUid:to,reason:'Spam or scam',createdAt:serverTimestamp(),status:'pending'})
const send=(db,g,mid,from,changes={},mark={},id=mid+'__'+from)=>{
 const b=writeBatch(db)
 b.set(marker(db,from),{groupId:g,reportId:id,lastAt:serverTimestamp(),...mark})
 b.set(report(db,g,id),{...data(mid,from),...changes})
 return b.commit()
}
try{
 await env.clearFirestore()
 const db=(uid,verified=true)=>env.authenticatedContext(uid,{email_verified:verified,auth_time:Math.floor(Date.now()/1000)}).firestore()
 const alice=db('alice'),bob=db('bob'),owner=db('owner'),outside=db('outside'),missing=db('missing'),closed=db('closed'),unverified=db('unverified',false),guest=env.unauthenticatedContext().firestore()
 await env.withSecurityRulesDisabled(async ctx=>{
  const f=ctx.firestore(),now=Timestamp.now()
  for(const uid of ['alice','bob','owner','outside','closed','unverified'])await setDoc(doc(f,'users',uid),{uid,displayName:uid})
  await setDoc(doc(f,'accountClosures','closed'),{profileRemovedAt:now})
  for(const g of ['g1','g2']){
   const members=['owner','alice','bob','missing','closed','unverified']
   // g2 intentionally uses an older group schema.
   await setDoc(doc(f,'groups',g),{name:g,description:'',ownerId:'owner',adminIds:['owner'],memberIds:members,...(g==='g1'?{adminOnly:false}:{onlyAdminsCanSend:false}),createdAt:now,updatedAt:now,lastMessageText:'',lastMessageAt:now,lastMessageId:''})
   for(const mid of ['m1','m2','m3','m4','m5','m6'])await setDoc(doc(f,'groups',g,'messages',mid),{senderId:'owner',text:'Synthetic',createdAt:now,recipientIds:members.slice(1)})
   await setDoc(doc(f,'groups',g,'messages','own'),{senderId:'alice',text:'Synthetic own',createdAt:now})
   await setDoc(doc(f,'groups',g,'messages','deleted'),{senderId:'owner',text:'',createdAt:now,deletedAt:now})
  }
  await setDoc(report(f,'g1','legacy__alice'),{...data('legacy','alice'),createdAt:now})
 })
 await assertFails(setDoc(report(alice,'g1','m1__alice'),data('m1','alice')))
 await assertFails(setDoc(marker(alice,'alice'),{groupId:'g1',reportId:'m1__alice',lastAt:serverTimestamp()}))
 await assertFails(send(alice,'g1','m1','alice',{}, {groupId:'g2'}))
 await assertFails(send(alice,'g1','m1','alice',{}, {reportId:'m2__alice'}))
 await assertFails(send(alice,'g1','m1','alice',{}, {lastAt:Timestamp.now()}))
 await assertFails(send(alice,'g1','m1','alice',{reporterUid:'bob'}))
 await assertFails(send(alice,'g1','m1','alice',{reportedUid:'bob'}))
 await assertFails(send(alice,'g1','m1','alice',{text:'copy'}))
 await assertFails(send(alice,'g1','m1','alice',{status:'reviewed'}))
 await assertFails(send(alice,'g1','own','alice',{reportedUid:'alice'}))
 await assertFails(send(alice,'g1','deleted','alice'))
 await assertFails(send(alice,'g1','missing','alice'))
 await assertFails(send(outside,'g1','m1','outside'))
 await assertFails(send(missing,'g1','m1','missing'))
 await assertFails(send(closed,'g1','m1','closed'))
 await assertFails(send(unverified,'g1','m1','unverified'))
 await assertFails(send(guest,'g1','m1','alice'))
 await assertFails(send(alice,'g1','m1','alice',{}, {},'wrong-id'))
 await assertSucceeds(send(alice,'g1','m1','alice'))
 const original=await assertSucceeds(getDocFromServer(marker(alice,'alice')))
 assert.equal(original.data().groupId,'g1');assert.equal(original.data().reportId,'m1__alice')
 await assertFails(send(alice,'g1','m2','alice'))
 await assertFails(send(alice,'g2','m1','alice'))
 await assertFails(send(db('alice'),'g2','m2','alice'))
 await assertFails(deleteDoc(marker(alice,'alice')))
 await assertFails(getDocFromServer(marker(bob,'alice')))
 await assertFails(getDocsFromServer(collection(alice,'users','alice','settings')))
 await assertFails(getDocFromServer(report(bob,'g1','m1__alice')))
 await assertSucceeds(getDocFromServer(report(alice,'g1','m1__alice')))
 await assertSucceeds(getDocFromServer(report(owner,'g1','m1__alice')))
 const own=await assertSucceeds(getDocsFromServer(query(collection(alice,'groups','g1','reports'),where('reporterUid','==','alice'),limit(20))))
 assert.deepEqual(own.docs.map(x=>x.id).sort(),['legacy__alice','m1__alice'])
 await assertSucceeds(updateDoc(report(owner,'g1','m1__alice'),{status:'reviewed',reviewedBy:'owner',reviewedAt:serverTimestamp()}))
 await assertFails(updateDoc(report(alice,'g1','m1__alice'),{status:'dismissed',reviewedBy:'alice',reviewedAt:serverTimestamp()}))
 await assertSucceeds(send(bob,'g2','m2','bob'))
 await assertSucceeds(writeBatch(alice).set(doc(alice,'users','alice','settings','accountReportRate'),{lastAt:serverTimestamp(),reportId:'direct-independent'}).set(doc(alice,'reports','direct-independent'),{reporterUid:'alice',reportedUid:'owner',conversationId:'alice__owner',reason:'spam',createdAt:serverTimestamp()}).commit())
 // Move only the fixture clock cutoff, never wait on production or modify live data.
 const age=()=>env.withSecurityRulesDisabled(async ctx=>updateDoc(marker(ctx.firestore(),'alice'),{lastAt:Timestamp.fromMillis(Date.now()-31000)}))
 await age();await assertSucceeds(send(alice,'g2','m3','alice'))
 await age()
 await assertFails(send(alice,'g1','m1','alice')) // unchanged/replayed report
 const double=writeBatch(alice);double.set(marker(alice,'alice'),{groupId:'g1',reportId:'m4__alice',lastAt:serverTimestamp()});double.set(report(alice,'g1','m4__alice'),data('m4','alice'));double.set(report(alice,'g2','m4__alice'),data('m4','alice'));await assertFails(double.commit())
 const crossClosure=writeBatch(alice);crossClosure.set(doc(alice,'accountClosures','alice'),{profileRemovedAt:serverTimestamp()});crossClosure.delete(doc(alice,'users','alice'));crossClosure.set(marker(alice,'alice'),{groupId:'g1',reportId:'m5__alice',lastAt:serverTimestamp()});crossClosure.set(report(alice,'g1','m5__alice'),data('m5','alice'));await assertFails(crossClosure.commit())
 const closure=writeBatch(alice);closure.set(doc(alice,'accountClosures','alice'),{profileRemovedAt:serverTimestamp()});closure.delete(doc(alice,'users','alice'));closure.delete(marker(alice,'alice'));await assertSucceeds(closure.commit())
 await assertFails(send(alice,'g1','m6','alice'))
 await env.withSecurityRulesDisabled(async ctx=>{const f=ctx.firestore();assert.equal((await getDocFromServer(marker(f,'alice'))).exists(),false);for(const [g,id,exists] of [['g1','legacy__alice',true],['g1','m1__alice',true],['g2','m3__alice',true],['g1','m4__alice',false],['g2','m4__alice',false],['g1','m5__alice',false]])assert.equal((await getDocFromServer(report(f,g,id))).exists(),exists)})
 console.log('PASS: group reports require active current verified reporter, exact paired marker/time, 30s across groups and sessions, independent accounts/scopes, existing review privacy, no replay/batch/closure bypass.')
}finally{await env.cleanup()}
