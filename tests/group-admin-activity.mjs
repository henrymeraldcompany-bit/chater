// Isolated Firestore emulator only. Existing rules, no production state.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing'
import {collection,doc,getDocsFromServer,limit,orderBy,query,serverTimestamp,setDoc,Timestamp,updateDoc,writeBatch} from 'firebase/firestore'
if(!/^(localhost|127\.0\.0\.1|\[::1\]):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST||''))throw Error('Local emulator required')
const env=await initializeTestEnvironment({projectId:'demo-chater',firestore:{rules:await readFile(new URL('../firestore.rules',import.meta.url),'utf8')}})
try{
 await env.clearFirestore()
 const db=(uid,email_verified=true)=>env.authenticatedContext(uid,{email_verified}).firestore()
 const owner=db('owner'),admin=db('admin'),member=db('member'),outsider=db('outsider'),unverified=db('admin',false),guest=env.unauthenticatedContext().firestore()
 const group='fixture-activity',g=f=>doc(f,'groups',group),ref=(f,source,id)=>doc(f,'groups',group,source,id)
 await env.withSecurityRulesDisabled(async ctx=>{
  const f=ctx.firestore(),now=Timestamp.now()
  for(const id of ['owner','admin','member','outsider'])await setDoc(doc(f,'users',id),{uid:id,displayName:id})
  await setDoc(g(f),{name:'Test group',description:'',ownerId:'owner',adminIds:['owner','admin'],memberIds:['owner','admin','member'],adminOnly:false,createdAt:now,updatedAt:now,lastMessageText:'',lastMessageAt:now,lastMessageId:''})
  await setDoc(ref(f,'joinRequests','outsider'),{requesterId:'outsider',code:'synthetic',status:'pending',requestedAt:now})
  await setDoc(ref(f,'messages','m1'),{senderId:'owner',text:'Synthetic',recipientIds:['admin','member'],createdAt:now})
 })
 await assertSucceeds(updateDoc(ref(admin,'joinRequests','outsider'),{status:'declined',respondedBy:'admin',respondedAt:serverTimestamp()}))
 await assertSucceeds(writeBatch(member).set(doc(member,'users','member','settings','groupReportRate'),{groupId:group,reportId:'m1__member',lastAt:serverTimestamp()}).set(ref(member,'reports','m1__member'),{messageId:'m1',reporterUid:'member',reportedUid:'owner',reason:'Other',createdAt:serverTimestamp(),status:'pending'}).commit())
 await assertSucceeds(updateDoc(ref(admin,'reports','m1__member'),{status:'reviewed',reviewedBy:'admin',reviewedAt:serverTimestamp()}))
 await assertSucceeds(setDoc(ref(admin,'announcements','a1'),{title:'Synthetic announcement',body:'Synthetic content',createdBy:'admin',createdAt:serverTimestamp(),archived:false}))
 await assertSucceeds(updateDoc(ref(owner,'announcements','a1'),{archived:true,archivedAt:serverTimestamp(),archivedBy:'owner'}))
 const read=(f,source,field,n=20)=>getDocsFromServer(query(collection(f,'groups',group,source),orderBy(field,'desc'),limit(n)))
 const specs=[['joinRequests','respondedAt'],['reports','reviewedAt'],['announcements','createdAt'],['announcements','archivedAt']]
 for(const [source,field] of specs){
  const result=await assertSucceeds(read(admin,source,field))
  assert.equal(result.size,1);assert.equal(result.metadata.fromCache,false);assert(result.docs[0].data()[field] instanceof Timestamp)
  await assertFails(read(admin,source,field,21))
  await assertFails(read(outsider,source,field));await assertFails(read(unverified,source,field));await assertFails(read(guest,source,field))
 }
 await assertFails(read(member,'joinRequests','respondedAt'));await assertFails(read(member,'reports','reviewedAt'))
 await assertSucceeds(updateDoc(g(owner),{adminIds:['owner'],updatedAt:serverTimestamp()}))
 await assertFails(read(admin,'joinRequests','respondedAt'));await assertFails(read(admin,'reports','reviewedAt'))
 console.log('PASS: real rule-accepted actions, four bounded ordered queries, private join/report list access, limits, outsider/unverified/guest blocked and admin demotion.')
}finally{await env.cleanup()}
