// Isolated Firestore emulator only. No production reads, no reminder writes.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing'
import {doc,getDocFromServer,setDoc,updateDoc,serverTimestamp,Timestamp} from 'firebase/firestore'
if(!process.env.FIRESTORE_EMULATOR_HOST||!/^localhost:|^127\.0\.0\.1:|^\[::1\]:/.test(process.env.FIRESTORE_EMULATOR_HOST))throw Error('Local emulator required')
const env=await initializeTestEnvironment({projectId:'demo-chater',firestore:{rules:await readFile(new URL('../firestore.rules',import.meta.url),'utf8')}})
const group=db=>doc(db,'groups','qa-reminder-group')
const event=db=>doc(db,'groups','qa-reminder-group','events','qa-event')
try{
 await env.clearFirestore()
 const db=(uid,email_verified=true)=>env.authenticatedContext(uid,{email_verified}).firestore()
 const alice=db('alice'),bob=db('bob'),outsider=db('outsider'),unverified=db('bob',false)
 const startAt=Date.now()+3600000
 await env.withSecurityRulesDisabled(async ctx=>{
  const f=ctx.firestore(),t=Timestamp.now()
  await setDoc(group(f),{name:'Synthetic group',description:'',ownerId:'alice',adminIds:['alice'],memberIds:['alice','bob'],adminOnly:false,createdAt:t,updatedAt:t,lastMessageAt:t,lastMessageText:'',lastMessageId:''})
 })
 await assertSucceeds(setDoc(event(alice),{title:'Synthetic event',description:'',location:'',startAt,createdBy:'alice',createdAt:serverTimestamp(),cancelled:false,rsvps:{}}))
 const [g,e]=await Promise.all([assertSucceeds(getDocFromServer(group(bob))),assertSucceeds(getDocFromServer(event(bob)))])
 assert.equal(g.metadata.fromCache,false);assert.equal(e.metadata.fromCache,false)
 assert(g.data().memberIds.includes('bob'));assert.equal(e.data().cancelled,false);assert.equal(e.data().startAt,startAt)
 await assertFails(getDocFromServer(event(outsider)));await assertFails(getDocFromServer(event(unverified)))
 await assertFails(updateDoc(event(bob),{cancelled:true,cancelledAt:serverTimestamp()}))
 await assertSucceeds(updateDoc(event(alice),{cancelled:true,cancelledAt:serverTimestamp()}))
 assert.equal((await assertSucceeds(getDocFromServer(event(bob)))).data().cancelled,true)
 await assertSucceeds(updateDoc(group(alice),{memberIds:['alice'],updatedAt:serverTimestamp()}))
 await assertFails(getDocFromServer(group(bob)));await assertFails(getDocFromServer(event(bob)))
 console.log('PASS: exact server group/event reads current verified member only, cancelled event visible to member, outsider and removed member denied.')
}finally{await env.cleanup()}
