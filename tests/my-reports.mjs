// Local emulator only: reporter-filtered list access, pagination and denial.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing'
import {collection,doc,documentId,getDocFromServer,getDocsFromServer,limit,orderBy,query,serverTimestamp,setDoc,startAfter,updateDoc,deleteDoc,Timestamp,where,writeBatch} from 'firebase/firestore'
if(!process.env.FIRESTORE_EMULATOR_HOST||!/^localhost:|^127\.0\.0\.1:|^\[::1\]:/.test(process.env.FIRESTORE_EMULATOR_HOST))throw Error('Local emulator required')
const env=await initializeTestEnvironment({projectId:'demo-chater',firestore:{rules:await readFile(new URL('../firestore.rules',import.meta.url),'utf8')}})
const path=(db,g)=>g?collection(db,'groups',g,'reports'):collection(db,'reports')
const mine=(db,uid,g,n=20,cursor=null)=>query(path(db,g),where('reporterUid','==',uid),orderBy(documentId()),...(cursor?[startAfter(cursor)]:[]),limit(n))
try{
 await env.clearFirestore()
 const db=(uid,verified=true)=>env.authenticatedContext(uid,{email_verified:verified}).firestore()
 const alice=db('alice'),bob=db('bob'),carol=db('carol'),admin=db('admin'),unverified=db('alice',false),guest=env.unauthenticatedContext().firestore()
 await env.withSecurityRulesDisabled(async ctx=>{
  const s=ctx.firestore()
  for(const uid of ['alice','bob','admin','carol'])await setDoc(doc(s,'users',uid),{uid,username:uid,displayName:uid})
  await setDoc(doc(s,'groups','g'),{ownerId:'admin',adminIds:['admin'],memberIds:['admin','alice','bob'],name:'Synthetic',createdAt:Timestamp.now()})
  for(let i=0;i<21;i++){
   await setDoc(doc(s,'reports','a'+String(i).padStart(2,'0')),{reporterUid:'alice',reportedUid:'bob',conversationId:'direct',reason:'spam',createdAt:Timestamp.now()})
   await setDoc(doc(s,'groups','g','reports','m'+String(i).padStart(2,'0')+'__alice'),{reporterUid:'alice',reportedUid:'bob',messageId:'m'+String(i).padStart(2,'0'),reason:'Other',status:'pending',createdAt:Timestamp.now()})
  }
  await setDoc(doc(s,'reports','bob_report'),{reporterUid:'bob',reportedUid:'alice',conversationId:'direct',reason:'other',createdAt:Timestamp.now()})
  await setDoc(doc(s,'groups','g','reports','b__bob'),{reporterUid:'bob',reportedUid:'alice',messageId:'b',reason:'Other',status:'pending',createdAt:Timestamp.now()})
 })
 for(const g of [undefined,'g']){
  const p1=await assertSucceeds(getDocsFromServer(mine(alice,'alice',g)))
  assert.equal(p1.size,20);assert(p1.docs.every(d=>d.data().reporterUid==='alice'))
  const p2=await assertSucceeds(getDocsFromServer(mine(alice,'alice',g,20,p1.docs.at(-1).id)))
  assert.equal(p2.size,1);assert(!p1.docs.some(d=>d.id===p2.docs[0].id))
  await assertFails(getDocsFromServer(mine(alice,'alice',g,21)))
  await assertFails(getDocsFromServer(query(path(alice,g),where('reporterUid','==','alice'))))
  await assertFails(getDocsFromServer(query(path(alice,g),limit(20))))
  await assertFails(getDocsFromServer(mine(alice,'bob',g)))
  await assertFails(getDocsFromServer(mine(bob,'alice',g)))
  await assertFails(getDocsFromServer(mine(carol,'alice',g)))
  await assertFails(getDocsFromServer(mine(guest,'alice',g)))
  await assertFails(getDocsFromServer(mine(unverified,'alice',g)))
  const own=p1.docs[0].id
  await assertFails(updateDoc(doc(path(alice,g),own),{status:'reviewed'}))
  await assertFails(deleteDoc(doc(path(alice,g),own)))
 }
 await assertFails(getDocFromServer(doc(alice,'reports','bob_report')))
 const send=writeBatch(alice);send.set(doc(alice,'users','alice','settings','accountReportRate'),{reportId:'new_receipt',lastAt:serverTimestamp()});send.set(doc(alice,'reports','new_receipt'),{reporterUid:'alice',reportedUid:'bob',conversationId:'alice__bob',reason:'spam',createdAt:serverTimestamp()});await assertSucceeds(send.commit())
 await assertSucceeds(getDocsFromServer(query(path(admin,'g'),limit(20))))
 await assertSucceeds(updateDoc(doc(admin,'groups','g','reports','m00__alice'),{status:'reviewed',reviewedBy:'admin',reviewedAt:serverTimestamp()}))
 assert.equal((await getDocsFromServer(mine(alice,'alice','g'))).docs[0].data().status,'reviewed')
 await env.withSecurityRulesDisabled(async ctx=>updateDoc(doc(ctx.firestore(),'groups','g'),{memberIds:['admin','bob']}))
 await assertFails(getDocsFromServer(mine(alice,'alice','g')))
 console.log('PASS: owner-only bounded report pages, pagination, broad and cross-account denial, membership removal, immutable reports and existing administrator decision access.')
}finally{await env.cleanup()}
