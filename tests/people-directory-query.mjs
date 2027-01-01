// Local-only query fixture: no production read/write or rule mutation.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {initializeTestEnvironment} from '@firebase/rules-unit-testing'
import {doc,writeBatch} from 'firebase/firestore'
import {searchPeople,scanMorePeople,canScanMorePeople} from '../src/lib/peopleDirectory.ts'
if(!process.env.FIRESTORE_EMULATOR_HOST||! /^(localhost|127\.0\.0\.1|\[::1\]):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST))throw Error('Local emulator required')
const env=await initializeTestEnvironment({projectId:'demo-chater',firestore:{rules:await readFile(new URL('../firestore.rules',import.meta.url),'utf8')}})
const owner='search-test',db=env.authenticatedContext(owner,{email_verified:true}).firestore()
const current=()=>true
try{
 await env.clearFirestore()
 await env.withSecurityRulesDisabled(async ctx=>{
  const d=ctx.firestore(),batch=writeBatch(d)
  // More than five scan pages, and index hits beyond the document-ID window.
  for(let i=0;i<225;i++){
   const uid='a-'+String(i).padStart(3,'0'),name=i===45?'Mee Maw':i===89?'Free Member':'Fixture '+i
   batch.set(doc(d,'users',uid),{uid,username:'fixture_'+i,usernameLower:'fixture_'+i,displayName:name,displayNameLower:name.toLowerCase()})
  }
  for(let i=0;i<28;i++){
   const uid='z-ada-'+String(i).padStart(2,'0'),username='ada_'+i
   batch.set(doc(d,'users',uid),{uid,username,usernameLower:username,displayName:'Ada '+i,displayNameLower:'ada '+i,extra:'not a search field'})
  }
  batch.set(doc(d,'users','z-legacy'),{uid:'z-legacy',username:'unique_legacy',displayName:'Old profile'})
  batch.set(doc(d,'usernames','unique_legacy'),{uid:'z-legacy',username:'unique_legacy'})
  batch.set(doc(d,'users','z-unicode'),{uid:'z-unicode',username:'unicode_profile',usernameLower:'unicode_profile',displayName:'🧑🏽 Henry',displayNameLower:'🧑🏽 henry'})
  await batch.commit()
 })
 const prefix=await searchPeople(db,owner,'ada',current)
 assert.equal(prefix.pages,0);assert.equal(prefix.prefixLimited,true);assert.ok(prefix.results.length>=20&&prefix.results.length<=40)
 assert.ok(prefix.results.every(r=>r.uid.startsWith('z-ada-')&&!('extra' in r)))
 const legacy=await searchPeople(db,owner,'unique_legacy',current)
 assert.deepEqual(legacy.results.map(r=>r.uid),['z-legacy']);assert.equal(legacy.pages,0)
 const unicode=await searchPeople(db,owner,'🧑🏽',current)
 assert.deepEqual(unicode.results.map(r=>r.uid),['z-unicode'])
 const first=await searchPeople(db,owner,'e m',current)
 assert.equal(first.pages,1);assert.equal(first.cursor,'a-039');assert.equal(first.results.length,0)
 const second=await scanMorePeople(db,owner,first,current)
 assert.equal(second.cursor,'a-079');assert.deepEqual(second.results.map(r=>r.uid),['a-045'])
 const third=await scanMorePeople(db,owner,second,current)
 assert.deepEqual(third.results.map(r=>r.uid).sort(),['a-045','a-089'])
 const fourth=await scanMorePeople(db,owner,third,current),fifth=await scanMorePeople(db,owner,fourth,current)
 assert.equal(fifth.cursor,'a-199');assert.equal(fifth.exhausted,false);assert.equal(canScanMorePeople(fifth),false)
 await assert.rejects(()=>scanMorePeople(db,owner,fifth,current))
 await assert.rejects(()=>searchPeople(env.unauthenticatedContext().firestore(),owner,'ada',current))
 console.log('Actual isolated Firestore: 255 synthetic profiles; bounded prefix hits beyond scan window, exact legacy claim, Unicode, empty first substring page, exact 40-row cursors, five-page cap, and unauthenticated denial verified. Existing rules unchanged.')
}finally{await env.cleanup()}
