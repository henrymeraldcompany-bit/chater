// Local emulator only: actual Firestore timestamp/document-ID continuation.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing'
import {collection,doc,documentId,getDocsFromServer,limit,orderBy,query,startAfter,Timestamp,where,writeBatch,deleteDoc,updateDoc} from 'firebase/firestore'
if(!process.env.FIRESTORE_EMULATOR_HOST||!/^localhost:|^127\.0\.0\.1:|^\[::1\]:/.test(process.env.FIRESTORE_EMULATOR_HOST))throw Error('Local emulator required')
const env=await initializeTestEnvironment({projectId:'demo-chater',firestore:{rules:await readFile(new URL('../firestore.rules',import.meta.url),'utf8')}})
const path=(db,group)=>group?collection(db,'groups','g','messages'):collection(db,'conversations','alice__bob','messages')
const stamp=new Timestamp(1780000000,123456000)
const page=(db,g,after,range)=>query(path(db,g),...(range?[where('createdAt','>=',new Timestamp(stamp.seconds-1,0)),where('createdAt','<',new Timestamp(stamp.seconds+1,0))]:[]),orderBy('createdAt','desc'),orderBy(documentId(),'desc'),...(after?[startAfter(after.data().createdAt,after.id)]:[]),limit(301))
try{
 await env.clearFirestore()
 const alice=env.authenticatedContext('alice',{email_verified:true}).firestore()
 const outsider=env.authenticatedContext('outsider',{email_verified:true}).firestore()
 await env.withSecurityRulesDisabled(async ctx=>{
  const s=ctx.firestore(),seed=writeBatch(s)
  for(const uid of ['alice','bob','outsider'])seed.set(doc(s,'users',uid),{uid,displayName:uid})
  seed.set(doc(s,'conversations','alice__bob'),{participants:['alice','bob']})
  seed.set(doc(s,'groups','g'),{ownerId:'alice',memberIds:['alice','bob'],adminIds:['alice'],name:'Synthetic'})
  await seed.commit()
  for(const g of [false,true]){
   const batch=writeBatch(s)
   for(let i=0;i<305;i++)batch.set(doc(path(s,g),'m'+String(i).padStart(3,'0')),{senderId:'bob',recipientId:'alice',text:'Synthetic '+i,createdAt:stamp})
   await batch.commit()
  }
 })
 for(const g of [false,true]){
  const first=await assertSucceeds(getDocsFromServer(page(alice,g,undefined,g)))
  assert.equal(first.size,301)
  const last=first.docs[299]
  assert.equal(last.id,'m005');assert.equal(last.data().createdAt.nanoseconds,123456000)
  // Value-based continuation must survive deletion of the anchor itself.
  await env.withSecurityRulesDisabled(ctx=>deleteDoc(doc(path(ctx.firestore(),g),last.id)))
  const second=await assertSucceeds(getDocsFromServer(page(alice,g,last,g)))
  assert.deepEqual(second.docs.map(d=>d.id),['m004','m003','m002','m001','m000'])
  assert.equal(new Set([...first.docs.slice(0,300),...second.docs].map(d=>d.id)).size,305)
  await assertFails(getDocsFromServer(page(outsider,g,last,g)))
 }
 await env.withSecurityRulesDisabled(ctx=>updateDoc(doc(ctx.firestore(),'groups','g'),{memberIds:['bob'],adminIds:['bob'],ownerId:'bob'}))
 await assertFails(getDocsFromServer(page(alice,true,undefined,true)))
 console.log('PASS: actual 301-row direct and dated-group queries, exact equal-timestamp/ID cursor, deleted anchor, zero missing or duplicate rows, outsider and removed-member denial.')
}finally{await env.cleanup()}
