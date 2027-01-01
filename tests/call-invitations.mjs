// Isolated synthetic accounts only. Explicit test environment required.
import fs from 'node:fs/promises'
import assert from 'node:assert/strict'
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing'
import {doc,setDoc,deleteDoc,getDoc,getDocFromServer,getDocs,collection,serverTimestamp,Timestamp,writeBatch,updateDoc} from 'firebase/firestore'
if(!process.env.FIRESTORE_EMULATOR_HOST||! /^(localhost|127\.0\.0\.1|\[::1\]):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST))throw Error('Local emulator required')
const env=await initializeTestEnvironment({projectId:'demo-chater',firestore:{rules:await fs.readFile(new URL('../firestore.rules',import.meta.url),'utf8')}})
const u=(id,verified=true)=>env.authenticatedContext(id,{email_verified:verified}).firestore()
const a=u('alice'),b=u('bob'),c=u('cathy'),unverified=u('bob',false)
const code='a'.repeat(48),other='b'.repeat(48),third='c'.repeat(48)
const pointer=(db,owner='alice')=>doc(db,'callInviteSettings',owner)
const link=(db,k=code)=>doc(db,'callInviteLinks',k)
const row=(k,kind='video')=>({ownerUid:'alice',recipientUid:'bob',conversationId:'alice__bob',kind,createdAt:serverTimestamp()})
const create=(db,k,body=row(k))=>writeBatch(db).set(link(db,k),body).set(pointer(db),{code:k,updatedAt:serverTimestamp()}).commit()
const ring=(db,id,sender='bob',owner='alice',k=code,kind='video')=>writeBatch(db).set(doc(db,'users',sender,'settings','callRate'),{callId:id,lastAt:serverTimestamp()}).set(doc(db,'calls',id),{callerId:sender,calleeId:owner,conversationId:sender<owner?sender+'__'+owner:owner+'__'+sender,kind,offer:'synthetic offer',iceRestart:true,state:'ringing',createdAt:serverTimestamp(),...(k?{inviteCode:k}:{})}).commit()
// Derive expired fixture times from actual server timestamps, not the
// runner clock close to a security-rule boundary.
const oldPointer=async()=>{const stamp=(await getDocFromServer(pointer(a))).data().updatedAt;await env.withSecurityRulesDisabled(ctx=>updateDoc(pointer(ctx.firestore()),{updatedAt:Timestamp.fromMillis(stamp.toMillis()-60000)}))}
try{
 await env.clearFirestore()
 await env.withSecurityRulesDisabled(async ctx=>{const db=ctx.firestore();for(const uid of ['alice','bob','cathy'])await setDoc(doc(db,'users',uid),{uid,displayName:uid});await setDoc(doc(db,'conversations','alice__bob'),{participants:['alice','bob']});await setDoc(doc(db,'conversations','alice__cathy'),{participants:['alice','cathy']})})
 await assertFails(setDoc(link(a),row(code)))
 await assertFails(setDoc(pointer(a),{code,updatedAt:serverTimestamp()}))
 await assertFails(create(c,code))
 await assertFails(create(a,code,{...row(code),recipientUid:'cathy'}))
 await assertSucceeds(create(a,code))
 await assertSucceeds(getDoc(pointer(a)));await assertFails(getDoc(pointer(b)))
 await assertSucceeds(getDoc(link(a)));await assertSucceeds(getDoc(link(b)));await assertFails(getDoc(link(c)));await assertFails(getDoc(link(unverified)))
 await assertFails(getDocs(collection(a,'callInviteLinks')));await assertFails(getDocs(collection(a,'callInviteSettings')))
 await assertFails(ring(c,'wrong-recipient','cathy'));await assertFails(ring(b,'wrong-kind','bob','alice',code,'voice'));await assertFails(ring(b,'wrong-owner','bob','cathy'))
 await assertFails(create(a,other))
 await assertSucceeds(ring(b,'correct'))
 await assertFails(updateDoc(link(a),{recipientUid:'cathy'}))
 await assertSucceeds(setDoc(pointer(a),{code:'',updatedAt:serverTimestamp()}))
 await assertFails(getDoc(link(b)))
 await env.withSecurityRulesDisabled(ctx=>deleteDoc(doc(ctx.firestore(),'users','bob','settings','callRate')))
 await assertFails(ring(b,'revoked'))
 await oldPointer();await assertSucceeds(create(a,other))
 await assertFails(getDoc(link(b,code)));await assertSucceeds(getDoc(link(b,other)))
 // Rotation/expiry and two-way block checked at call creation, not only lookup.
 const rotatedStamp=(await getDocFromServer(link(a,other))).data().createdAt
 await env.withSecurityRulesDisabled(ctx=>updateDoc(link(ctx.firestore(),other),{createdAt:Timestamp.fromMillis(rotatedStamp.toMillis()-7200000)}))
 await assertFails(getDocFromServer(link(b,other)));await assertFails(ring(b,'expired','bob','alice',other))
 await oldPointer();await assertSucceeds(create(a,third))
 await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),'users','alice','blocked','bob'),{uid:'bob'}))
 await assertFails(getDoc(link(b,third)));await assertFails(ring(b,'blocked','bob','alice',third))
 await env.withSecurityRulesDisabled(async ctx=>{await deleteDoc(doc(ctx.firestore(),'users','alice','blocked','bob'));await setDoc(doc(ctx.firestore(),'users','bob','blocked','alice'),{uid:'alice'})})
 await assertFails(getDoc(link(b,third)));await assertFails(ring(b,'blocked2','bob','alice',third))
 await env.withSecurityRulesDisabled(async ctx=>{await deleteDoc(doc(ctx.firestore(),'users','bob','blocked','alice'));await deleteDoc(doc(ctx.firestore(),'users','alice'))})
 await assertFails(getDoc(link(b,third)));await assertFails(ring(b,'closed','bob','alice',third))
 await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),'users','alice'),{uid:'alice'}))
 await assertSucceeds(ring(b,'normal','bob','alice',null))
 assert.equal((await getDoc(doc(b,'calls','normal'))).data().inviteCode,undefined)
 console.log('Call links: atomic current pointer, intended verified contact, expiry/revoke/rotation, blocks, account closure, precise ring kind and normal call compatibility passed.')
}finally{await env.cleanup()}
