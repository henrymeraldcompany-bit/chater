// Isolated Firestore emulator only; never uses a production account.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing'
import {doc,getDocsFromServer,getDocFromServer,getDoc,serverTimestamp,setDoc,updateDoc,Timestamp,writeBatch} from 'firebase/firestore'
import {confirmedHistoryPage,discoverDirectHistoryPage} from '../src/lib/directHistoryPaging.ts'
import {createGroupHistorySession} from '../src/lib/directHistorySession.ts'
if(!process.env.FIRESTORE_EMULATOR_HOST||!/^localhost:|^127\.0\.0\.1:|^\[::1\]:/.test(process.env.FIRESTORE_EMULATOR_HOST))throw Error('Local emulator required')
const env=await initializeTestEnvironment({projectId:'demo-chater',firestore:{rules:await readFile(new URL('../firestore.rules',import.meta.url),'utf8')}})
const group='synthetic-group'
const row=i=>'message-'+String(i).padStart(4,'0')
const message=(db,id)=>doc(db,'groups',group,'messages',id)
const parent=db=>doc(db,'groups',group)
const stops=[]
const wait=async(predicate,description)=>{
 const end=Date.now()+15000
 while(Date.now()<end){const result=predicate();if(result)return result;await new Promise(r=>setTimeout(r,30))}
 throw Error('Timed out: '+description)
}
try{
 await env.clearFirestore()
 const alice=env.authenticatedContext('alice',{email_verified:true}).firestore()
 const bob=env.authenticatedContext('bob',{email_verified:true}).firestore()
 const outsider=env.authenticatedContext('outsider',{email_verified:true}).firestore()
 const stamp=new Timestamp(Math.floor(Date.now()/1000)-60,123456000)
 await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore()
  await Promise.all(['alice','bob','outsider','former'].map(uid=>setDoc(doc(db,'users',uid),{uid})))
  await setDoc(parent(db),{name:'QA group',description:'',ownerId:'alice',adminIds:['alice'],memberIds:['alice','bob'],adminOnly:false,createdAt:stamp,updatedAt:stamp,lastMessageAt:stamp,lastMessageId:row(999),lastMessageText:'Fixture'})
  for(let base=0;base<1000;base+=250){
   const batch=writeBatch(db)
   for(let i=base;i<base+250;i++)batch.set(message(db,row(i)),{senderId:i===901?'bob':'alice',recipientIds:i===901?['alice','former']:['bob','former'],text:'Fixture '+i,createdAt:stamp,...(i===999?{replyToId:row(500)}:{})})
   await batch.commit()
  }
 })
 const started=performance.now()
 const opening=confirmedHistoryPage(await assertSucceeds(getDocsFromServer(discoverDirectHistoryPage(bob,group,null,'groups'))))
 assert.equal(opening.docs.length,60);assert.equal(opening.cursor.id,row(940));assert.equal(opening.cursor.createdAt.nanoseconds,123456000)
 console.log('Group discovery returned 60 of 1,000 documents in '+Math.round(performance.now()-started)+'ms (local emulator, not production).')
 await assertFails(getDocsFromServer(discoverDirectHistoryPage(outsider,group,null,'groups')))
 // R70 export reads exactly the parent online to confirm current membership.
 const exportGroup=await assertSucceeds(getDocFromServer(parent(bob)))
 assert.equal(exportGroup.metadata.fromCache,false);assert.equal(exportGroup.metadata.hasPendingWrites,false);assert(exportGroup.data().memberIds.includes('bob'))
 await assertFails(getDocFromServer(parent(outsider)))
 let state,prepends=0
 const session=createGroupHistorySession(bob,group,'bob',(next,prepend)=>{state=next;if(prepend)prepends++})
 stops.push(session.dispose)
 await wait(()=>state?.confirmed&&state.canLoadOlder,'confirmed newest page')
 assert.equal(state.messages.length,60);assert.equal(state.headMessages.length,60);assert.deepEqual(state.membershipIds,['alice','bob'])
 assert.deepEqual(state.messages.at(-1).recipientIds,['bob','former'])
 assert.equal(state.messages.at(-1).replyToId,row(500))
 assert(session.loadOlder());assert(!session.loadOlder());assert(session.cancelOlder());assert(session.loadOlder())
 await wait(()=>state?.confirmed&&state.messages.length===120&&!state.loadingOlder,'explicit older page')
 assert.equal(prepends,1);assert.equal(state.headMessages.length,60)
 assert.equal(state.messages[0].id,row(880));assert.equal(new Set(state.messages.map(m=>m.id)).size,120)
 assert.deepEqual(state.messages.find(m=>m.id===row(901)).recipientIds,['alice','former'])
 await env.withSecurityRulesDisabled(async ctx=>setDoc(message(ctx.firestore(),'new-message'),{senderId:'alice',recipientIds:['bob'],createdAt:serverTimestamp(),text:'New'}))
 await wait(()=>state.messages.length===121&&state.headMessages.length===61,'new head arrival after paging')
 await assertSucceeds(updateDoc(message(alice,row(900)),{text:'Edited',editedAt:serverTimestamp()}))
 await wait(()=>state.messages.find(m=>m.id===row(900))?.text==='Edited','older edit')
 await assertSucceeds(updateDoc(message(alice,row(901)),{text:'',deletedAt:serverTimestamp(),deletedBy:'alice',reactions:{}}))
 await wait(()=>state.messages.find(m=>m.id===row(901))?.deletedBy==='alice','admin older retraction')
 assert.deepEqual(state.messages.find(m=>m.id===row(901)).recipientIds,['alice','former'])
 // Physical delete is denied for groups. Simulate a server maintenance deletion.
 await env.withSecurityRulesDisabled(async ctx=>{const {deleteDoc}=await import('firebase/firestore');await deleteDoc(message(ctx.firestore(),row(940)))})
 await wait(()=>state.messages.length===120&&state.missingIds.has(row(940)),'known deleted boundary')
 let denied
 const deniedSession=createGroupHistorySession(outsider,group,'outsider',next=>denied=next)
 stops.push(deniedSession.dispose)
 await wait(()=>denied?.fatal,'outsider denied');assert.equal(denied.messages.length,0)
 // Remove the active member using actual authorization rules. All active
 // ranges clear even without any new message writes after membership changes.
 await assertSucceeds(updateDoc(parent(alice),{memberIds:['alice'],adminIds:['alice'],updatedAt:serverTimestamp()}))
 await wait(()=>state?.fatal,'active removal')
 assert.equal(state.membershipIds,undefined);assert.equal(state.messages.length,0);assert.equal(state.canLoadOlder,false);assert(!session.loadOlder())
 await assertFails(getDoc(message(bob,row(900))))
 await assertFails(getDocFromServer(parent(bob)))
 const prior=state
 await env.withSecurityRulesDisabled(async ctx=>setDoc(message(ctx.firestore(),'after-removal'),{senderId:'alice',recipientIds:[],text:'Not accessible',createdAt:serverTimestamp()}))
 await new Promise(r=>setTimeout(r,150));assert.equal(state,prior)
 console.log('Group history passed: exact cursors, 60+60, cancel/retry, head-only receipt candidates, immutable original recipient snapshots, older edit/admin retraction, known deletion, denied outsider and live removal clearing all ranges.')
}finally{stops.forEach(stop=>stop());await env.cleanup()}
