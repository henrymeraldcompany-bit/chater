import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import {commitGroupInfoChange} from '../src/lib/groupInfoHistory.ts'
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing'
import {collection,doc,getDocFromServer,getDocsFromServer,limit,query,orderBy,serverTimestamp,setDoc,updateDoc,deleteDoc,writeBatch,deleteField,Timestamp} from 'firebase/firestore'
if(!process.env.FIRESTORE_EMULATOR_HOST||! /^(localhost|127\.0\.0\.1|\[::1\]):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST))throw Error('Local emulator required')
const env=await initializeTestEnvironment({projectId:'demo-chater',firestore:{rules:await fs.readFile(new URL('../firestore.rules',import.meta.url),'utf8')}})
const acct=(uid,verified=true)=>env.authenticatedContext(uid,{email_verified:verified}).firestore()
const owner=acct('a'),admin=acct('b'),peer=acct('c'),other=acct('d'),unverified=acct('c',false)
const group=(db,g)=>doc(db,'groups',g),ev=(db,g,id)=>doc(db,'groups',g,'infoHistory',id)
const list=(db,g,n=20)=>query(collection(db,'groups',g,'infoHistory'),orderBy('createdAt','desc'),limit(n))
let seq=0
const id=()=>('a2345678-1234-4234-8234-'+(++seq).toString(16).padStart(12,'0'))
const event=(actorId,nameChanged,descriptionChanged)=>({actorId,nameChanged,descriptionChanged,createdAt:serverTimestamp()})
const change=(db,g,actor,patch,flags,options={})=>{
 const eId=options.id??id(),b=writeBatch(db)
 b.update(group(db,g),{...patch,lastInfoEventId:eId,updatedAt:serverTimestamp(),...options.parent})
 if(!options.noEvent)b.set(ev(db,g,eId),{...event(actor,...flags),...options.event})
 if(options.extra)b.set(ev(db,g,id()),event(actor,...flags))
 return {eId,commit:()=>b.commit()}
}
const t=Timestamp.now(),common={name:'Synthetic group',description:'Original',ownerId:'a',adminIds:['a','b'],memberIds:['a','b','c'],createdAt:t,updatedAt:t,lastMessageText:'',lastMessageAt:t,memberEditInfo:false}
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
 await assertFails(setDoc(group(owner,'forged-created'),{...modern,adminIds:['a'],memberIds:['a'],createdAt:serverTimestamp(),updatedAt:serverTimestamp(),lastMessageAt:serverTimestamp(),lastInfoEventId:id()}))
 for(const g of ['modern','legacy']){
  // Older clients retain the existing permission before the first recorded change.
  await assertSucceeds(updateDoc(group(admin,g),{name:'Pre-audit',updatedAt:serverTimestamp()}))
  await assertFails(updateDoc(group(peer,g),{name:'Unauthorized',updatedAt:serverTimestamp()}))
  await assertFails(setDoc(ev(admin,g,id()),event('b',true,false)))
  await assertFails(change(admin,g,'b',{name:'New name'},[true,false],{noEvent:true}).commit())
  await assertFails(change(admin,g,'b',{name:'Pre-audit'},[true,false]).commit())
  await assertFails(change(admin,g,'b',{name:'New name'},[false,true]).commit())
  await assertFails(change(admin,g,'b',{name:'New name'},[true,false],{event:{actorId:'a'}}).commit())
  await assertFails(change(admin,g,'b',{name:'New name'},[true,false],{event:{oldName:'private'}}).commit())
  await assertFails(change(admin,g,'b',{name:'New name'},[true,false],{parent:{adminOnly:true}}).commit())
  await assertFails(change(admin,g,'b',{name:'New name'},[true,false],{extra:true}).commit())
  await assertFails(change(peer,g,'c',{name:'New name'},[true,false]).commit())
  await assertFails(change(other,g,'d',{name:'New name'},[true,false]).commit())
  const first=change(admin,g,'b',{name:'New name'},[true,false]);await assertSucceeds(first.commit())
  const recorded=(await getDocFromServer(ev(owner,g,first.eId))).data()
  assert.deepEqual(Object.keys(recorded).sort(),['actorId','createdAt','descriptionChanged','nameChanged'].sort())
  assert.equal(recorded.actorId,'b');assert.equal(recorded.nameChanged,true);assert.equal(recorded.descriptionChanged,false)
  await assertFails(getDocFromServer(ev(peer,g,first.eId)));await assertFails(getDocFromServer(ev(other,g,first.eId)))
  await assertFails(getDocsFromServer(list(peer,g)));await assertFails(getDocsFromServer(list(admin,g,21)));await assertFails(getDocsFromServer(collection(admin,'groups',g,'infoHistory')))
  await assertFails(updateDoc(ev(owner,g,first.eId),{nameChanged:false}));await assertFails(deleteDoc(ev(owner,g,first.eId)))
  await assertFails(updateDoc(group(owner,g),{name:'Unrecorded',updatedAt:serverTimestamp()}))
  await assertFails(updateDoc(group(owner,g),{lastInfoEventId:deleteField(),updatedAt:serverTimestamp()}))
  await assertFails(change(owner,g,'a',{name:'Replay'},[true,false],{id:first.eId,noEvent:true}).commit())
  // Unlike information changes, photo & posting settings have independent authority.
  await assertSucceeds(updateDoc(group(admin,g),{avatarKey:'12345678-1234-4234-8234-123456789abc.jpg',updatedAt:serverTimestamp()}))
  const perm=id()
  await assertSucceeds(writeBatch(owner).update(group(owner,g),{memberEditInfo:true,lastPermissionEventId:perm,updatedAt:serverTimestamp()}).set(doc(owner,'groups',g,'permissionHistory',perm),{permission:'memberEditInfo',actorId:'a',before:false,after:true,createdAt:serverTimestamp()}).commit())
  await assertFails(change(unverified,g,'c',{description:'Unverified'},[false,true]).commit())
  const second=change(peer,g,'c',{description:'New description'},[false,true]);await assertSucceeds(second.commit())
  const third=change(owner,g,'a',{name:'Third name',description:'Third description'},[true,true]);await assertSucceeds(third.commit())
  const after=(await getDocFromServer(group(owner,g))).data()
  assert.equal(after.lastInfoEventId,third.eId);assert.equal(after.lastPermissionEventId,perm)
  assert.equal(after.name,'Third name');assert.equal(after.description,'Third description')
  assert.equal((await getDocsFromServer(list(admin,g))).size,3)
  const baseline={name:'Third name',description:'Third description'}
  await assertSucceeds(commitGroupInfoChange(admin,'b',g,baseline,{name:'Transaction name',description:baseline.description}))
  await assert.rejects(commitGroupInfoChange(peer,'c',g,baseline,{name:baseline.name,description:'Stale transaction'}),/Group information changed/)
  const latest=(await getDocFromServer(group(owner,g))).data()
  assert.equal(latest.name,'Transaction name');assert.equal(latest.description,'Third description')
  assert.equal((await getDocsFromServer(list(admin,g))).size,4)
  const revoke=id()
  await assertSucceeds(writeBatch(owner).update(group(owner,g),{memberEditInfo:false,lastPermissionEventId:revoke,updatedAt:serverTimestamp()}).set(doc(owner,'groups',g,'permissionHistory',revoke),{permission:'memberEditInfo',actorId:'a',before:true,after:false,createdAt:serverTimestamp()}).commit())
  await assertFails(change(peer,g,'c',{name:'Not allowed now'},[true,false]).commit())
  if(g==='legacy')assert.equal(after.onlyAdminsCanSend,false)
  console.log(g+': exact flags, independent permissions, member edit and revocation, private immutable history passed.')
 }
 const only=change(owner,'empty','a',{name:'Seal this group'},[true,false]);await assertSucceeds(only.commit())
 await assertFails(deleteDoc(group(owner,'empty')))
 await assertSucceeds(updateDoc(group(owner,'empty'),{memberIds:[],adminIds:[],updatedAt:serverTimestamp()}))
 await assertFails(getDocFromServer(ev(owner,'empty',only.eId)))
 console.log('Info-audited empty group seals and cannot recycle.')
}finally{await env.cleanup()}
