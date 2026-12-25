// Isolated Auth emulator only; never create or sign in production test accounts.
import assert from 'node:assert/strict'
import {initializeApp,deleteApp} from 'firebase/app'
import {getAuth,connectAuthEmulator,createUserWithEmailAndPassword,sendEmailVerification,applyActionCode,reload,signOut} from 'firebase/auth'
import {createAccountSlotStore} from '../src/lib/accountSlots.ts'
const host=process.env.FIREBASE_AUTH_EMULATOR_HOST
if(!host||!/^127\.0\.0\.1:\d+$/.test(host))throw Error('Run only against a local Auth emulator.')
const projectId='demo-chater',apps=[]
const setup=name=>{const app=initializeApp({apiKey:'demo-key',projectId,authDomain:'demo-chater.firebaseapp.com'},name);apps.push(app);const auth=getAuth(app);connectAuthEmulator(auth,'http://'+host,{disableWarnings:true});return auth}
try {
 const active=setup('qa-default'),slots=[setup('qa-slot-1'),setup('qa-slot-2'),setup('qa-slot-3')],register=setup('qa-register')
 const password='synthetic-test-password'
 const emails=['alice','bob','cathy','david','extra'].map(name=>name+'@example.test')
 for(const email of emails){
  const credential=await createUserWithEmailAndPassword(register,email,password)
  await sendEmailVerification(credential.user)
  const result=await fetch('http://'+host+'/emulator/v1/projects/'+projectId+'/oobCodes').then(r=>r.json())
  const code=result.oobCodes.findLast(c=>c.email===email&&c.requestType==='VERIFY_EMAIL')
  if(!code)throw Error('Verification code missing')
  await applyActionCode(register,code.oobCode)
  await reload(credential.user);assert.equal(credential.user.emailVerified,true)
  await signOut(register)
 }
 const {signInWithEmailAndPassword}=await import('firebase/auth')
 await signInWithEmailAndPassword(active,emails[0],password)
 const store=createAccountSlotStore(active,slots)
 for(const email of emails.slice(1,4))await store.add(email,password)
 assert.equal(active.currentUser.email,emails[3])
 assert.equal((await store.list()).length,3)
 await assert.rejects(()=>store.add(emails[4],password),/four accounts/)
 const initial=(await store.list()).find(u=>u.email===emails[0]);assert.ok(initial)
 await store.switch(initial.slot)
 assert.equal(active.currentUser.email,emails[0]);assert.ok(await active.currentUser.getIdToken(true))
 const saved=(await store.list()).find(u=>u.email===emails[2]);assert.ok(saved);await store.remove(saved.slot)
 assert.equal((await store.list()).length,2);assert.equal(active.currentUser.email,emails[0])
 await signOut(active)
 const remaining=(await store.list()).find(u=>u.email===emails[1]);assert.ok(remaining)
 await store.switch(remaining.slot)
 assert.equal(active.currentUser.email,emails[1])
 console.log('Auth emulator regression: four verified accounts, actual SDK session swaps, limit, removal, sign-out and switch succeeded.')
} finally {await Promise.all(apps.map(app=>deleteApp(app)))}
