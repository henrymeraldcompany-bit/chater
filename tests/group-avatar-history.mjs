import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import {commitGroupAvatarReference} from '../src/lib/groupAvatarHistory.ts'
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing'
import {collection,doc,getDocFromServer,getDocsFromServer,limit,query,orderBy,serverTimestamp,setDoc,updateDoc,deleteDoc,writeBatch,deleteField,Timestamp} from 'firebase/firestore'
if(!process.env.FIRESTORE_EMULATOR_HOST||! /^(localhost|127\.0\.0\.1|\[::1\]):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST))throw Error('Local emulator required')
const env=await initializeTestEnvironment({projectId:'demo-chater',firestore:{rules:await fs.readFile(new URL('../firestore.rules',import.meta.url),'utf8')}})
const acct=(uid,verified=true)=>env.authenticatedContext(uid,{email_verified:verified}).firestore()
const owner=acct('a'),admin=acct('b'),peer=acct('c'),other=acct('d'),unverified=acct('b',false)
const group=(db,g)=>doc(db,'groups',g),ev=(db,g,id)=>doc(db,'groups',g,'avatarHistory',id)
const list=(db,g,n=20)=>query(collection(db,'groups',g,'avatarHistory'),orderBy('createdAt','desc'),limit(n))
let seq=0
const id=()=>('a2345678-1234-4234-8234-'+(++seq).toString(16).padStart(12,'0'))
const firstKey='12345678-1234-1234-1234-123456789abc.png',secondKey='22345678-1234-1234-1234-123456789abc.jpg'
const event=(actorId,kind)=>({actorId,kind,createdAt:serverTimestamp()})
const batched=(db,g,actor,after,kind,options={})=>{
 const eId=options.id??id(),b=writeBatch(db)
 b.update(group(db,g),{avatarKey:after,lastAvatarEventId:eId,updatedAt:serverTimestamp(),...options.parent})
 if(!options.noEvent)b.set(ev(db,g,eId),{...event(actor,kind),...options.event})
 if(options.extra)b.set(ev(db,g,id()),event(actor,kind))
 return {eId,commit:()=>b.commit()}
}
const t=Timestamp.now(),common={name:'Synthetic group',description:'Original',ownerId:'a',adminIds:['a','b'],memberIds:['a','b','c'],createdAt:t,updatedAt:t,lastMessageText:'',lastMessageAt:t,memberEditInfo:true}
const modern={...common,adminOnly:false,lastMessageId:''}
try{
 await env.clearFirestore()
 await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore()
  for(const uid of ['a','b','c','d'])await setDoc(doc(db,'users',uid),{uid,displayName:'Synthetic'})
  await setDoc(group(db,'modern'),modern)
  await setDoc(group(db,'legacy'),{...common,onlyAdminsCanSend:false,lastMessageSenderId:'',photoURL:'https://example.invalid/legacy.jpg',photoUpdatedAt:t})
  await setDoc(group(db,'empty'),{...modern,adminIds:['a'],memberIds:['a']})
 })
 await assertFails(setDoc(group(owner,'forged-created'),{...modern,adminIds:['a'],memberIds:['a'],createdAt:serverTimestamp(),updatedAt:serverTimestamp(),lastMessageAt:serverTimestamp(),lastAvatarEventId:id()}))
 for(const g of ['modern','legacy']){
  await assertSucceeds(updateDoc(group(admin,g),{avatarKey:firstKey,updatedAt:serverTimestamp()})) // prior client until first audit
  await assertFails(updateDoc(group(peer,g),{avatarKey:secondKey,updatedAt:serverTimestamp()})) // info-edit does not allow photo
  await assertFails(setDoc(ev(admin,g,id()),event('b','avatarReplaced')))
  await assertFails(batched(admin,g,'b',secondKey,'avatarReplaced',{noEvent:true}).commit())
  await assertFails(batched(admin,g,'b',firstKey,'avatarReplaced').commit())
  await assertFails(batched(admin,g,'b',secondKey,'avatarAdded').commit())
  await assertFails(batched(admin,g,'b',secondKey,'avatarReplaced',{event:{actorId:'a'}}).commit())
  await assertFails(batched(admin,g,'b',secondKey,'avatarReplaced',{event:{oldKey:firstKey}}).commit())
  await assertFails(batched(admin,g,'b',secondKey,'avatarReplaced',{parent:{name:'forged'}}).commit())
  await assertFails(batched(admin,g,'b','https://example.invalid/fake.png','avatarReplaced').commit())
  await assertFails(batched(admin,g,'b',secondKey,'avatarReplaced',{extra:true}).commit())
  await assertFails(batched(peer,g,'c',secondKey,'avatarReplaced').commit())
  await assertFails(batched(other,g,'d',secondKey,'avatarReplaced').commit())
  await assertFails(batched(unverified,g,'b',secondKey,'avatarReplaced').commit())
  await assertSucceeds(commitGroupAvatarReference(admin,'b',g,firstKey,secondKey))
  const first=(await getDocFromServer(group(admin,g))).data().lastAvatarEventId
  const row=(await getDocFromServer(ev(admin,g,first))).data()
  assert.equal(row.kind,'avatarReplaced');assert.equal(row.actorId,'b');assert.deepEqual(Object.keys(row).sort(),['actorId','createdAt','kind'])
  await assertFails(updateDoc(group(admin,g),{avatarKey:'',updatedAt:serverTimestamp()}))
  await assertFails(updateDoc(group(admin,g),{lastAvatarEventId:deleteField(),updatedAt:serverTimestamp()}))
  await assertFails(batched(admin,g,'b','', 'avatarRemoved',{id:first}).commit())
  await assertFails(batched(admin,g,'b',deleteField(),'avatarRemoved').commit())
  await assertFails(updateDoc(ev(admin,g,first),{kind:'avatarAdded'}))
  await assertFails(deleteDoc(ev(admin,g,first)))
  await assertFails(getDocFromServer(ev(peer,g,first)));await assertFails(getDocsFromServer(list(peer,g)))
  await assertFails(getDocsFromServer(list(admin,g,21)));await assertFails(getDocsFromServer(list(other,g)))
  await assertSucceeds(getDocsFromServer(list(owner,g)))
  await assert.rejects(commitGroupAvatarReference(admin,'b',g,firstKey,''),/changed/)
  await assertSucceeds(commitGroupAvatarReference(admin,'b',g,secondKey,''))
  await assertSucceeds(commitGroupAvatarReference(owner,'a',g,'',firstKey))
  assert.deepEqual(new Set((await getDocsFromServer(list(owner,g))).docs.map(d=>d.data().kind)),new Set(['avatarAdded','avatarReplaced','avatarRemoved']))
  await assertFails(updateDoc(group(admin,g),{avatarKey:'',updatedAt:serverTimestamp()}))
 }
 await assertSucceeds(commitGroupAvatarReference(owner,'a','empty','',firstKey))
 await assertFails(deleteDoc(group(owner,'empty')))
 await assertSucceeds(updateDoc(group(owner,'empty'),{memberIds:[],adminIds:[],updatedAt:serverTimestamp()}))
 await assertFails(getDocsFromServer(list(owner,'empty')))
 console.log('PASS private group photo pointer audit: modern/legacy, exact transition, current admin only, immutable bounded events, stale writes, sealed closure.')
}finally{await env.cleanup()}
