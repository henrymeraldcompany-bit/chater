// Local emulator only; no production credentials or calls.
import fs from 'node:fs/promises'
import assert from 'node:assert/strict'
import {initializeTestEnvironment} from '@firebase/rules-unit-testing'
import {doc,setDoc,deleteDoc,Timestamp} from 'firebase/firestore'
import {createMockUserToken} from '@firebase/util'
if(!process.env.FIRESTORE_EMULATOR_HOST||! /^(localhost|127\.0\.0\.1|\[::1\]):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST))throw Error('Local emulator required')
const env=await initializeTestEnvironment({projectId:'demo-chater',firestore:{rules:await fs.readFile(new URL('../firestore.rules',import.meta.url),'utf8')}})
const url='http://'+process.env.FIRESTORE_EMULATOR_HOST+'/v1/projects/demo-chater/databases/(default)/documents/conversations/a__b:runQuery'
const check=async(uid,email_verified=true)=>{const token=createMockUserToken({sub:uid,email_verified},'demo-chater');const response=await fetch(url,{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify({structuredQuery:{select:{fields:[{fieldPath:'__name__'}]},from:[{collectionId:'presence'}],limit:1}})});const body=await response.json();return {status:response.status,body}}
try{
 await env.clearFirestore()
 await env.withSecurityRulesDisabled(async c=>{await setDoc(doc(c.firestore(),'conversations/a__b'),{participants:['a','b']})})
 const empty=await check('a');console.log('empty presence query',empty.status,empty.body);assert.equal(empty.status,200);assert(Array.isArray(empty.body)&&empty.body.length>0)
 await env.withSecurityRulesDisabled(async c=>{await setDoc(doc(c.firestore(),'conversations/a__b/presence/a'),{readAt:Timestamp.now()})})
 const yes=await check('a');assert.equal(yes.status,200);assert.equal(yes.body[0]?.document?.fields,undefined);console.log('authorized name-only query 200, no private fields')
 assert.equal((await check('outsider')).status,403);assert.equal((await check('a',false)).status,403)
 await env.withSecurityRulesDisabled(async c=>{await setDoc(doc(c.firestore(),'users/b/blocked/a'),{uid:'a'})})
 assert.equal((await check('a')).status,403)
 await env.withSecurityRulesDisabled(async c=>{await deleteDoc(doc(c.firestore(),'users/b/blocked/a'));await setDoc(doc(c.firestore(),'users/a/blocked/b'),{uid:'b'})})
 assert.equal((await check('a')).status,403)
 console.log('outsider, unverified and both directions of block denied')
}finally{await env.cleanup()}
