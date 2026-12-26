// Isolated Firestore rule checks; synthetic data only, no production posts.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing'
import {collection,doc,getDocFromServer,getDocsFromServer,limit,orderBy,query,setDoc,deleteDoc,serverTimestamp,Timestamp,where} from 'firebase/firestore'
if(!process.env.FIRESTORE_EMULATOR_HOST||!/^localhost:|^127\.0\.0\.1:|^\[::1\]:/.test(process.env.FIRESTORE_EMULATOR_HOST))throw Error('Local emulator required')
const env=await initializeTestEnvironment({projectId:'demo-chater',firestore:{rules:await readFile(new URL('../firestore.rules',import.meta.url),'utf8')}})
const base=Date.now()-1000,stamp=Timestamp.fromMillis(base)
const moment=(db,id)=>doc(db,'moments',id)
const feed=(db,owner)=>query(collection(db,'moments'),where('uid','==',owner),orderBy('createdAt','desc'),limit(20))
try{
 await env.clearFirestore()
 const alice=env.authenticatedContext('alice',{email_verified:true}).firestore()
 const bob=env.authenticatedContext('bob',{email_verified:true}).firestore()
 const stranger=env.authenticatedContext('stranger',{email_verified:true}).firestore()
 await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore()
  await Promise.all(['alice','bob','stranger'].map(uid=>setDoc(doc(db,'users',uid),{uid})))
  await setDoc(doc(db,'conversations','alice__bob'),{participants:['alice','bob'],createdAt:stamp,lastMessageId:'fixture',lastMessageText:'fixture',lastMessageAt:stamp,lastMessageSenderId:'alice',updatedAt:stamp})
  for(let i=0;i<25;i++)await setDoc(moment(db,'row-'+String(i).padStart(2,'0')),{uid:'bob',displayName:'QA',mediaUrl:'https://example.invalid/private',mediaType:'image',caption:'private',createdAt:Timestamp.fromMillis(base-i*1000),expiresAt:base-i*1000+86400000})
 })
 const first=await assertSucceeds(getDocsFromServer(feed(alice,'bob')))
 assert.equal(first.size,20);assert.equal(first.docs[0].id,'row-00');assert.equal(first.docs.at(-1).id,'row-19')
 await assertFails(getDocsFromServer(feed(stranger,'bob')))
 await assertFails(getDocFromServer(moment(stranger,'row-00')))
 assert.equal((await assertSucceeds(getDocFromServer(doc(alice,'moments','row-00','views','alice')))).exists(),false)
 assert.equal((await assertSucceeds(getDocFromServer(doc(alice,'users','alice','mutedMoments','bob')))).exists(),false)
 await assertSucceeds(setDoc(doc(alice,'users','alice','mutedMoments','bob'),{uid:'bob',updatedAt:serverTimestamp()}))
 assert((await getDocFromServer(doc(alice,'users','alice','mutedMoments','bob'))).exists())
 await assertFails(getDocFromServer(doc(bob,'users','alice','mutedMoments','bob')))
 await assertSucceeds(setDoc(doc(alice,'moments','row-00','views','alice'),{viewerUid:'alice',seenAt:serverTimestamp()}))
 assert((await getDocFromServer(doc(alice,'moments','row-00','views','alice'))).exists())
 await assertSucceeds(setDoc(doc(bob,'users','bob','settings','momentAudience'),{mode:'except',peerUids:['alice'],updatedAt:serverTimestamp()}))
 await assertFails(getDocsFromServer(feed(alice,'bob')))
 await assertFails(getDocFromServer(moment(alice,'row-00')))
 await assertSucceeds(setDoc(doc(bob,'users','bob','settings','momentAudience'),{mode:'contacts',peerUids:[],updatedAt:serverTimestamp()}))
 await assertSucceeds(setDoc(doc(bob,'users','bob','blocked','alice'),{uid:'alice',createdAt:serverTimestamp()}))
 await assertFails(getDocFromServer(moment(alice,'row-00')))
 await assertSucceeds(deleteDoc(doc(bob,'users','bob','blocked','alice')))
 await assertSucceeds(deleteDoc(moment(bob,'row-00')))
 assert.equal((await getDocsFromServer(feed(alice,'bob'))).docs[0].id,'row-01')
 console.log('Moment alert authorization: exact newest20 participant query, outsider denial, private mute/view checks, audience revocation, reciprocal block, deletion passed.')
}finally{await env.cleanup()}
