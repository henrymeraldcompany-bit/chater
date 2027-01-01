// Isolated actual Firestore rules tests. Never seed or mutate production.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing'
import {doc,setDoc,updateDoc,getDocFromServer,deleteField,serverTimestamp,Timestamp,deleteDoc} from 'firebase/firestore'
if(!process.env.FIRESTORE_EMULATOR_HOST||! /^(localhost|127\.0\.0\.1|\[::1\]):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST))throw Error('Local emulator required')
const env=await initializeTestEnvironment({projectId:'demo-chater',firestore:{rules:await readFile(new URL('../firestore.rules',import.meta.url),'utf8')}})
const acct=(uid,verified=true)=>env.authenticatedContext(uid,{email_verified:verified}).firestore()
const alice=acct('alice'),bob=acct('bob'),unverified=acct('alice',false),anonymous=env.unauthenticatedContext().firestore()
const moment=(db,id)=>doc(db,'moments',id)
const now=Date.now(),recent=Timestamp.fromMillis(now-10000),old=Timestamp.fromMillis(now-16*60000)
const source={uid:'alice',displayName:'Alice',mediaUrl:'https://chater-media.henrymeraldcompany.workers.dev/moment-media/alice/live/12345678-1234-1234-1234-123456789abc.jpg',mediaType:'image',caption:'Original',createdAt:recent,expiresAt:now+3600000}
try{
 await env.clearFirestore()
 await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore()
  await setDoc(doc(db,'users','alice'),{uid:'alice'})
  await setDoc(doc(db,'users','bob'),{uid:'bob'})
  await setDoc(doc(db,'conversations','alice__bob'),{participants:['alice','bob']})
  for(const [id,fields] of Object.entries({live:{},old:{createdAt:old},expired:{expiresAt:now-1000},legacy:{createdAt:now-1000},future:{createdAt:Timestamp.fromMillis(now+600000)},empty:{caption:''},'missing-profile':{uid:'ghost'},closed:{}}))await setDoc(moment(db,id),{...source,...fields})
  await setDoc(doc(db,'moments','live','views','bob'),{viewerUid:'bob',seenAt:recent,liked:true})
 })
 await assertFails(updateDoc(moment(bob,'live'),{caption:'Not mine'}))
 await assertFails(updateDoc(moment(unverified,'live'),{caption:'Unverified'}))
 await assertFails(updateDoc(moment(anonymous,'live'),{caption:'Anonymous'}))
 for(const id of ['old','expired','legacy','future'])await assertFails(updateDoc(moment(alice,id),{caption:'Not current'}))
 await assertFails(updateDoc(moment(acct('ghost'),'missing-profile'),{caption:'No profile'}))
 for(const bad of [{caption:123},{caption:'x'.repeat(181)},{caption:deleteField()},{caption:'Original'},{caption:'New',uid:'bob'},{caption:'New',createdAt:serverTimestamp()},{caption:'New',expiresAt:now+7200000},{caption:'New',mediaUrl:'https://example.invalid'},{caption:'New',mediaType:'video'},{caption:'New',displayName:'Other'},{caption:'New',extra:true}])await assertFails(updateDoc(moment(alice,'live'),bad))
 await assertSucceeds(updateDoc(moment(alice,'live'),{caption:'x'.repeat(180)}))
 await assertSucceeds(updateDoc(moment(alice,'live'),{caption:''}))
 await assertSucceeds(updateDoc(moment(alice,'empty'),{caption:'New caption'}))
 const final=(await assertSucceeds(getDocFromServer(moment(bob,'live')))).data()
 assert.deepEqual(final,{...source,caption:''})
 const view=(await assertSucceeds(getDocFromServer(doc(alice,'moments','live','views','bob')))).data()
 assert.equal(view.liked,true);assert.equal(view.seenAt.toMillis(),recent.toMillis())
 await env.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),'accountClosures','alice'),{uid:'alice'}))
 await assertFails(updateDoc(moment(alice,'closed'),{caption:'Closed'}))
 await env.withSecurityRulesDisabled(async ctx=>deleteDoc(doc(ctx.firestore(),'accountClosures','alice')))
 console.log('Moment caption edit: owner, active window, strict 180 and caption-only; guest/peer/expired/legacy/future/closure/forged fields denied; views and source unchanged.')
}finally{await env.cleanup()}
