// Isolated Firestore server authorization. No production accounts or invites.
import fs from 'node:fs/promises'
import assert from 'node:assert/strict'
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing'
import {doc,setDoc,getDocFromServer,getDocsFromServer,collection,serverTimestamp,Timestamp,writeBatch,arrayUnion,deleteDoc} from 'firebase/firestore'
if(!process.env.FIRESTORE_EMULATOR_HOST||! /^(localhost|127\.0\.0\.1|\[::1\]):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST))throw Error('Local emulator required')
const env=await initializeTestEnvironment({projectId:'demo-chater',firestore:{rules:await fs.readFile(new URL('../firestore.rules',import.meta.url),'utf8')}})
const acct=(uid,verified=true)=>env.authenticatedContext(uid,{email_verified:verified,auth_time:Math.floor(Date.now()/1000)}).firestore()
const a=acct('a'),b=acct('b'),e=acct('e'),f=acct('f'),x=acct('x'),unverified=acct('e',false)
const privacy=(db,uid)=>doc(db,'users',uid,'settings','groupInvitePrivacy')
const rate=(db,uid)=>doc(db,'users',uid,'settings','groupInviteRate')
const group=(db,id)=>doc(db,'groups',id),invite=(db,g,to)=>doc(db,'groupInvites',g+'__'+to)
const choose=(db,uid,mode)=>setDoc(privacy(db,uid),{mode,updatedAt:serverTimestamp()})
const send=(db,g,actor,to)=>writeBatch(db).set(rate(db,actor),{lastAt:serverTimestamp(),inviteId:g+'__'+to}).set(invite(db,g,to),{groupId:g,name:'Synthetic group',invitedBy:actor,recipientId:to,status:'pending',createdAt:serverTimestamp()}).commit()
const accept=(db,g,to)=>writeBatch(db).update(invite(db,g,to),{status:'accepted',respondedAt:serverTimestamp()}).update(group(db,g),{memberIds:arrayUnion(to),updatedAt:serverTimestamp()}).commit()
const stamp=Timestamp.fromMillis(Date.now()-60000),common={name:'Synthetic group',description:'',ownerId:'a',adminIds:['a'],memberIds:['a','b'],memberInvitePeople:true,createdAt:stamp,updatedAt:stamp,lastMessageText:'',lastMessageAt:stamp,lastMessageId:'',adminOnly:false}
const seedRate=async(uid)=>env.withSecurityRulesDisabled(async ctx=>setDoc(rate(ctx.firestore(),uid),{lastAt:Timestamp.fromMillis(Date.now()-12000),inviteId:'old'}))
const seedContact=async(id,participants)=>env.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),'conversations',id),{participants,createdAt:stamp,updatedAt:stamp,lastMessageAt:stamp,lastMessageText:'test',lastMessageId:'test',lastMessageSenderId:'a'}))
try{
 await env.clearFirestore()
 await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore(),batch=writeBatch(db)
  for(const uid of ['a','b','e','f','x','closed'])batch.set(doc(db,'users',uid),{uid})
  for(const id of ['default','pending','none','contacts','reverse','blocked','forged','everyone','legacy','reinvite','closed'])batch.set(group(db,id),id==='legacy'?{...common,onlyAdminsCanSend:false,photoURL:'https://example.invalid/img',photoUpdatedAt:stamp}:common)
  batch.set(doc(db,'accountClosures','closed'),{profileRemovedAt:stamp})
  await batch.commit()
 })
 // Missing setting preserves old valid invitation path.
 assert.equal((await assertSucceeds(getDocFromServer(privacy(e,'e')))).exists(),false)
 await seedRate('a');await assertSucceeds(send(a,'default','a','e'))
 await assertFails(choose(a,'e','nobody'));await assertFails(choose(unverified,'e','nobody'))
 await assertFails(choose(acct('ghost'),'ghost','nobody'));await assertFails(choose(acct('closed'),'closed','nobody'))
 await assertFails(choose(e,'e','bad'))
 await assertFails(setDoc(privacy(e,'e'),{mode:'nobody',updatedAt:stamp}))
 await assertFails(setDoc(privacy(e,'e'),{mode:'nobody',updatedAt:serverTimestamp(),extra:true}))
 await assertSucceeds(choose(e,'e','nobody'))
 assert.equal((await assertSucceeds(getDocFromServer(privacy(e,'e')))).data().mode,'nobody')
 await assertFails(getDocFromServer(privacy(a,'e')))
 await assertFails(getDocsFromServer(collection(e,'users','e','settings')))
 await seedRate('a');await assertFails(send(a,'none','a','e'))
 const afterDenied=await assertSucceeds(getDocFromServer(rate(a,'a')))
 assert.equal(afterDenied.data().inviteId,'old')
 // Previously received invite remains voluntarily acceptable.
 await assertSucceeds(accept(e,'default','e'))
 await assertSucceeds(choose(e,'e','contacts'))
 await seedRate('a');await assertFails(send(a,'contacts','a','e'))
 await seedContact('a__e',['a','x']);await assertFails(send(a,'contacts','a','e'))
 await seedContact('e__a',['e','a']);await assertSucceeds(send(a,'contacts','a','e'))
 // Canonical forward order and non-admin member authorized by existing group setting.
 await assertSucceeds(choose(f,'f','contacts'));await seedContact('b__f',['b','f'])
 await seedRate('b');await assertSucceeds(send(b,'reverse','b','f'))
 await env.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),'users','f','blocked','b'),{uid:'b'}))
 await seedRate('b');await assertFails(send(b,'blocked','b','f'))
 await env.withSecurityRulesDisabled(async ctx=>deleteDoc(doc(ctx.firestore(),'users','f','blocked','b')))
 await assertSucceeds(choose(f,'f','everyone'));await seedRate('a');await assertSucceeds(send(a,'everyone','a','f'))
 // A sender cannot reset or forge the receiver's private preference.
 await assertFails(deleteDoc(privacy(a,'e')));await assertFails(deleteDoc(privacy(e,'e')))
 await seedRate('a');await assertFails(writeBatch(a).set(privacy(a,'e'),{mode:'everyone',updatedAt:serverTimestamp()}).set(rate(a,'a'),{lastAt:serverTimestamp(),inviteId:'forged__e'}).set(invite(a,'forged','e'),{groupId:'forged',name:'Synthetic group',invitedBy:'a',recipientId:'e',status:'pending',createdAt:serverTimestamp()}).commit())
 // Explicit owner choice applies to legacy groups as well, and re-invites.
 await assertSucceeds(choose(e,'e','nobody'));await seedRate('a');await assertFails(send(a,'legacy','a','e'))
 await env.withSecurityRulesDisabled(async ctx=>setDoc(invite(ctx.firestore(),'reinvite','e'),{groupId:'reinvite',name:'Synthetic group',invitedBy:'a',recipientId:'e',status:'declined',createdAt:Timestamp.fromMillis(Date.now()-3*86400000),respondedAt:Timestamp.fromMillis(Date.now()-2*86400000)}))
 await assertFails(send(a,'reinvite','a','e'))
 await assertSucceeds(choose(e,'e','everyone'));await assertSucceeds(send(a,'reinvite','a','e'))
 // Closed account cannot set privacy, and exact closure removes its record.
 await assertSucceeds(choose(x,'x','nobody'))
 await assertFails(writeBatch(x).set(doc(x,'accountClosures','x'),{profileRemovedAt:serverTimestamp()}).delete(doc(x,'users','x')).set(privacy(x,'x'),{mode:'everyone',updatedAt:serverTimestamp()}).commit())
 await assertSucceeds(writeBatch(x).set(doc(x,'accountClosures','x'),{profileRemovedAt:serverTimestamp()}).delete(doc(x,'users','x')).delete(privacy(x,'x')).commit())
 assert.equal((await assertSucceeds(getDocFromServer(privacy(x,'x')))).exists(),false)
 await assertFails(choose(x,'x','everyone'))
 console.log('Recipient privacy: default/owner-only, nobody including reinvite, contact proof and reverse order, member permission/block/rate retained, old pending acceptance, legacy and closure passed.')
}finally{await env.cleanup()}
