// Local emulator only: synthetic profile and private detail access/migration.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing'
import {doc,getDocFromServer,setDoc,updateDoc,deleteDoc,writeBatch,serverTimestamp,Timestamp} from 'firebase/firestore'
if(!process.env.FIRESTORE_EMULATOR_HOST||!/^localhost:|^127\.0\.0\.1:|^\[::1\]:/.test(process.env.FIRESTORE_EMULATOR_HOST))throw Error('Local emulator required')
const env=await initializeTestEnvironment({projectId:'demo-chater',firestore:{rules:await readFile(new URL('../firestore.rules',import.meta.url),'utf8')}})
const profile=(db,uid='alice')=>doc(db,'users',uid),details=(db,uid='alice')=>doc(db,'users',uid,'settings','profileDetails')
const fields={about:'PRIVATE BIO',location:'PRIVATE LOCATION',occupation:'PRIVATE OCCUPATION'}
const blank={about:'',location:'',occupation:''}
const privateRecord=visibility=>({...fields,visibility,updatedAt:serverTimestamp()})
const switchTo=(db,visibility)=>{const x=writeBatch(db);x.set(profile(db),{...blank,profileDetailsVisibility:visibility},{merge:true});x.set(details(db),privateRecord(visibility));return x.commit()}
try{
 await env.clearFirestore()
 const db=(id,verified=true)=>env.authenticatedContext(id,{email_verified:verified}).firestore()
 const alice=db('alice'),bob=db('bob'),carol=db('carol'),unverified=db('bob',false),guest=env.unauthenticatedContext().firestore()
 await env.withSecurityRulesDisabled(async ctx=>{
  const f=ctx.firestore()
  for(const uid of ['alice','bob','carol'])await setDoc(profile(f,uid),{uid,username:uid,displayName:uid,...(uid==='alice'?fields:{})})
  await setDoc(doc(f,'conversations','alice__bob'),{participants:['alice','bob'],createdAt:Timestamp.now(),lastMessageAt:Timestamp.now(),lastMessageText:'fixture'})
 })
 assert.equal((await getDocFromServer(profile(carol))).data().location,fields.location)
 await assertFails(setDoc(details(alice),privateRecord('contacts')))
 await assertFails(updateDoc(profile(alice),{profileDetailsVisibility:'contacts',...blank}))
 await assertFails(updateDoc(profile(alice),{profileDetailsVisibility:'nobody'}))
 await assertSucceeds(switchTo(alice,'contacts'))
 assert.equal((await getDocFromServer(profile(carol))).data().location,'')
 assert.equal((await getDocFromServer(profile(bob))).data().about,'')
 assert.equal((await getDocFromServer(details(alice))).data().about,fields.about)
 assert.equal((await assertSucceeds(getDocFromServer(details(bob)))).data().occupation,fields.occupation)
 await assertFails(getDocFromServer(details(carol)))
 await assertFails(getDocFromServer(details(unverified)))
 await assertFails(getDocFromServer(details(guest)))
 await assertFails(updateDoc(details(bob),{location:'forged'}))
 await assertFails(updateDoc(profile(alice),{about:'OLD CLIENT LEAK'}))
 await assertFails(updateDoc(profile(alice),{profileDetailsVisibility:'everyone',...fields}))
 await assertFails(deleteDoc(details(alice)))
 await assertSucceeds(updateDoc(profile(alice),{displayName:'New name'}))
 for(const [from,to] of [['alice','bob'],['bob','alice']]){
  await env.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),'users',from,'blocked',to),{uid:to}))
  await assertFails(getDocFromServer(details(bob)))
  await env.withSecurityRulesDisabled(async ctx=>deleteDoc(doc(ctx.firestore(),'users',from,'blocked',to)))
 }
 // A restricted-to-restricted switch must atomically match both records.
 await assertFails(updateDoc(profile(alice),{profileDetailsVisibility:'only-me'}))
 await assertSucceeds(switchTo(alice,'only-me'))
 await assertFails(getDocFromServer(details(bob)))
 await assertSucceeds(getDocFromServer(details(alice)))
 const publish=writeBatch(alice);publish.set(profile(alice),{...fields,profileDetailsVisibility:'everyone'},{merge:true});publish.delete(details(alice))
 await assertSucceeds(publish.commit())
 assert.equal((await getDocFromServer(profile(carol))).data().about,fields.about)
 await assertSucceeds(switchTo(alice,'contacts'))
 const close=writeBatch(alice);close.delete(details(alice));close.delete(profile(alice));await assertSucceeds(close.commit())
 await assertFails(getDocFromServer(details(bob)))
 console.log('PASS: legacy, atomic split/restore, contact-only and only-me verified reads, both blocks, stale-client denial, ownership and cleanup.')
}finally{await env.cleanup()}
