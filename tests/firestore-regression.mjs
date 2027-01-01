// Run against a local Firestore emulator only. No live project or credentials.
import {initializeTestEnvironment, assertSucceeds, assertFails} from '@firebase/rules-unit-testing';
import {doc, collection, getDoc, getDocs, query, where, orderBy, limit, startAfter, documentId, Timestamp, setDoc, serverTimestamp, runTransaction, writeBatch, deleteDoc, updateDoc, deleteField, arrayUnion, arrayRemove, onSnapshot, disableNetwork, enableNetwork, getDocFromServer} from 'firebase/firestore';
import {readFile} from 'node:fs/promises';
const projectId = 'demo-chater';
const rules = await readFile(new URL('../firestore.rules', import.meta.url), 'utf8');
const env = await initializeTestEnvironment({projectId, firestore:{rules}});
try {
 await env.clearFirestore();
 const alice = env.authenticatedContext('alice',{email_verified:true}).firestore();
 const bob = env.authenticatedContext('bob',{email_verified:true}).firestore();
 const cathy = env.authenticatedContext('cathy',{email_verified:true}).firestore();
 const unverified = env.authenticatedContext('unverified',{email_verified:false}).firestore();
 const guest = env.unauthenticatedContext().firestore();
 await env.withSecurityRulesDisabled(async ctx=>{
  for(const uid of ['alice','bob','cathy','unverified']) await setDoc(doc(ctx.firestore(),'users',uid),{uid,displayName:uid});
 });
 const organization=(db,owner,peer)=>doc(db,'users',owner,'inboxPreferences',peer);
 await assertSucceeds(setDoc(organization(alice,'alice','bob'),{favorite:true,pinned:true,updatedAt:serverTimestamp()}));
 await assertSucceeds(setDoc(organization(alice,'alice','bob'),{archived:true,updatedAt:serverTimestamp()},{merge:true}));
 const org=(await getDoc(organization(alice,'alice','bob'))).data();
 if(!org.favorite||!org.pinned||!org.archived)throw Error('Independent inbox flag merge failed');
 await assertFails(getDoc(organization(bob,'alice','bob')));
 await assertFails(getDocs(collection(bob,'users','alice','inboxPreferences')));
 await assertFails(setDoc(organization(bob,'alice','bob'),{favorite:false,updatedAt:serverTimestamp()}));
 await assertFails(setDoc(organization(unverified,'unverified','bob'),{favorite:true,updatedAt:serverTimestamp()}));
 await assertFails(setDoc(organization(alice,'alice','alice'),{favorite:true,updatedAt:serverTimestamp()}));
 await assertFails(setDoc(organization(alice,'alice','bob'),{readAt:100,updatedAt:serverTimestamp()},{merge:true}));
 await assertFails(setDoc(organization(alice,'alice','bob'),{archived:'yes',updatedAt:serverTimestamp()},{merge:true}));
 await assertSucceeds(setDoc(organization(alice,'alice','bob'),{readAt:100,forceUnread:false,updatedAt:serverTimestamp()},{merge:true}));
 await assertSucceeds(setDoc(organization(alice,'alice','bob'),{readAt:100,forceUnread:true,updatedAt:serverTimestamp()},{merge:true}));
 await assertSucceeds(setDoc(organization(alice,'alice','bob'),{favorite:false,updatedAt:serverTimestamp()},{merge:true}));
 if((await getDoc(organization(alice,'alice','bob'))).data().forceUnread!==true)throw Error('Organization edit erased read state');
 await assertFails(setDoc(organization(alice,'alice','bob'),{readAt:99,forceUnread:false,updatedAt:serverTimestamp()},{merge:true}));
 await assertFails(setDoc(organization(alice,'alice','bob'),{readAt:Date.now()+60000,forceUnread:false,updatedAt:serverTimestamp()},{merge:true}));
 await assertFails(setDoc(organization(alice,'alice','bob'),{readAt:101,forceUnread:'false',updatedAt:serverTimestamp()},{merge:true}));
 await assertFails(setDoc(organization(bob,'alice','bob'),{readAt:101,forceUnread:false,updatedAt:serverTimestamp()},{merge:true}));
 await assertFails(getDoc(organization(bob,'alice','bob')));
 await assertSucceeds(setDoc(organization(alice,'alice','bob'),{readAt:102.5,forceUnread:false,updatedAt:serverTimestamp()},{merge:true}));

 await assertSucceeds(setDoc(organization(alice,'alice','bob'),{clearedThrough:serverTimestamp(),updatedAt:serverTimestamp()},{merge:true}));
 const clearedThrough=(await getDoc(organization(alice,'alice','bob'))).data().clearedThrough;
 await assertSucceeds(setDoc(organization(alice,'alice','bob'),{pinned:false,updatedAt:serverTimestamp()},{merge:true}));
 if(!(await getDoc(organization(alice,'alice','bob'))).data().clearedThrough.isEqual(clearedThrough))throw Error('Unrelated option erased clear cutoff');
 await assertFails(setDoc(organization(alice,'alice','bob'),{clearedThrough:Timestamp.fromMillis(1),updatedAt:serverTimestamp()},{merge:true}));
 await assertFails(updateDoc(organization(alice,'alice','bob'),{clearedThrough:deleteField(),updatedAt:serverTimestamp()}));
 await assertFails(setDoc(organization(bob,'alice','bob'),{clearedThrough:serverTimestamp(),updatedAt:serverTimestamp()},{merge:true}));
 await assertFails(getDoc(organization(bob,'alice','bob')));
 await assertSucceeds(setDoc(organization(bob,'bob','alice'),{clearedThrough:serverTimestamp(),updatedAt:serverTimestamp()},{merge:true}));
 await assertFails(getDoc(organization(alice,'bob','alice')));
 console.log('Private clear cutoff: server timestamp, owner scope, preserved organization and anti-rewind passed.');
 await assertSucceeds(deleteDoc(organization(alice,'alice','bob')));
 console.log('Owner-only cross-device inbox flags: merge, privacy, receipt isolation and cleanup passed.');
 await assertSucceeds(setDoc(organization(alice,'alice','bob'),{favorite:true,pinned:true,updatedAt:serverTimestamp()}));
 await assertSucceeds(setDoc(organization(alice,'alice','cathy'),{favorite:false,archived:true,updatedAt:serverTimestamp()}));
 const favoritePage=(db,owner)=>query(collection(db,'users',owner,'inboxPreferences'),where('favorite','==',true),orderBy(documentId()),limit(21));
 const selected=await assertSucceeds(getDocs(favoritePage(alice,'alice')));
 if(selected.docs.length!==1||selected.docs[0].id!=='bob')throw Error('Call favorites query included wrong preference');
 await assertFails(getDocs(favoritePage(bob,'alice')));
 await assertSucceeds(runTransaction(alice,async tx=>{
  const ref=organization(alice,'alice','bob');
  const state=await tx.get(ref);
  if(state.data().favorite===true)tx.set(ref,{favorite:false,updatedAt:serverTimestamp()},{merge:true});
 }));
 const retained=(await getDoc(organization(alice,'alice','bob'))).data();
 if(retained.favorite!==false||retained.pinned!==true||!(await getDocs(favoritePage(alice,'alice'))).empty)throw Error('Favorite removal changed another field');
 await assertSucceeds(deleteDoc(organization(alice,'alice','bob')));
 await assertSucceeds(deleteDoc(organization(alice,'alice','cathy')));
 console.log('Call favorites: owner scoped filtered query and independent favorite removal passed.');

 const directMute=(db,owner,peer)=>doc(db,'users',owner,'directMutes',peer);
 const directMuteData=(peer,muted)=>({peerUid:peer,muted,updatedAt:serverTimestamp()});
 await assertSucceeds(setDoc(directMute(alice,'alice','bob'),directMuteData('bob',true)));
 await assertSucceeds(setDoc(directMute(alice,'alice','bob'),directMuteData('bob',false)));
 if((await getDoc(directMute(alice,'alice','bob'))).data().muted!==false)throw Error('Explicit unmute not persisted');
 await assertSucceeds(getDocs(collection(alice,'users','alice','directMutes')));
 await assertFails(getDoc(directMute(bob,'alice','bob')));
 await assertFails(getDocs(collection(bob,'users','alice','directMutes')));
 await assertFails(setDoc(directMute(bob,'alice','bob'),directMuteData('bob',true)));
 await assertFails(setDoc(directMute(alice,'alice','alice'),directMuteData('alice',true)));
 await assertFails(setDoc(directMute(alice,'alice','missing'),directMuteData('missing',true)));
 await assertFails(setDoc(directMute(alice,'alice','bob'),directMuteData('cathy',true)));
 await assertFails(setDoc(directMute(alice,'alice','bob'),directMuteData('bob','yes')));
 await assertFails(setDoc(directMute(unverified,'unverified','bob'),directMuteData('bob',true)));
 await assertFails(getDoc(directMute(guest,'alice','bob')));
 await assertSucceeds(deleteDoc(directMute(alice,'alice','bob')));
 console.log('Direct mute regression: verified owner-only choice, explicit false, peer validation, account cleanup passed.');
 const id='alice__bob';
 const thread=db=>doc(db,'conversations',id);
 const message=(db,key)=>doc(db,'conversations',id,'messages',key);
 const moment=(db,owner)=>doc(db,'moments',owner);
 const momentData=owner=>({uid:owner,displayName:owner,mediaUrl:'https://chater-media.henrymeraldcompany.workers.dev/moment-media/'+owner+'/'+owner+'/12345678-1234-1234-1234-123456789abc.png',mediaType:'image',caption:'test only',createdAt:serverTimestamp(),expiresAt:Date.now()+86400000});
 const summary=(sender,text,key)=>({lastMessageText:text,lastMessageSenderId:sender,lastMessageId:key,lastMessageAt:serverTimestamp(),updatedAt:serverTimestamp()});
 const send=(db,sender,recipient,key,text)=>runTransaction(db,async tx=>{
  const snap=await tx.get(thread(db));
  const info=summary(sender,text,key);
  if(snap.exists())tx.update(thread(db),info);
  else tx.set(thread(db),{participants:['alice','bob'],createdAt:serverTimestamp(),...info});
  tx.set(message(db,key),{senderId:sender,recipientId:recipient,text,createdAt:serverTimestamp()});
 });
 await assertFails(setDoc(moment(alice,'alice'),{...momentData('alice'),mediaUrl:'https://example.test/image'}));
 await assertFails(setDoc(moment(alice,'alice'),{...momentData('alice'),mediaUrl:momentData('bob').mediaUrl}));
 await assertFails(setDoc(moment(alice,'wrong-id'),momentData('alice')));
 await assertSucceeds(setDoc(moment(alice,'alice'),momentData('alice')));
 await assertSucceeds(setDoc(moment(bob,'bob'),momentData('bob')));
 // Reproduce the transport handoff after a hypothetical completed R2 upload.
 // Firestore may expose a local queued row even when remote acknowledgement
 // is pending; reconnect must confirm precisely that same row.
 const offlineWriter=env.authenticatedContext('cathy',{email_verified:true}).firestore();
 const offlineId='cathy-offline-moment';
 const offlineRef=doc(offlineWriter,'moments',offlineId);
 const offlineData={...momentData('cathy'),mediaUrl:momentData('cathy').mediaUrl.replace('/cathy/cathy/','/cathy/'+offlineId+'/')};
 let observePending,observeConfirmed;
 const pendingObserved=new Promise(resolve=>{observePending=resolve});
 const confirmedObserved=new Promise(resolve=>{observeConfirmed=resolve});
 let acknowledged=false,stopOffline;
 const bounded=(promise,label)=>{
  let timer;
  return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label)),12000)})]).finally(()=>clearTimeout(timer));
 };
 try{
  await disableNetwork(offlineWriter);
  stopOffline=onSnapshot(query(collection(offlineWriter,'moments'),where('uid','==','cathy')),{includeMetadataChanges:true},snapshot=>{
   const row=snapshot.docs.find(item=>item.id===offlineId);
   if(row?.metadata.hasPendingWrites)observePending();
   if(row&&row.metadata.hasPendingWrites===false&&!row.metadata.fromCache)observeConfirmed();
  });
  const write=setDoc(offlineRef,offlineData).then(()=>{acknowledged=true;});
  await bounded(pendingObserved,'Local pending Moment was not observed');
  if(acknowledged)throw Error('Offline Moment was acknowledged prematurely');
  await env.withSecurityRulesDisabled(async ctx=>{
   if((await getDocFromServer(doc(ctx.firestore(),'moments',offlineId))).exists())throw Error('Offline Moment already existed on server');
  });
  await enableNetwork(offlineWriter);
  await bounded(write,'Moment write did not acknowledge after reconnection');
  await bounded(confirmedObserved,'Metadata acknowledgement was not observed');
  const owned=await getDocs(query(collection(offlineWriter,'moments'),where('uid','==','cathy')));
  if(owned.size!==1||owned.docs[0].id!==offlineId||owned.docs[0].metadata.hasPendingWrites)throw Error('Expected one confirmed Moment');
  console.log('Moment pending write: local metadata, no server row before reconnect, one acknowledged row passed.');
 }finally{stopOffline?.();await offlineWriter.terminate();}
 await assertSucceeds(deleteDoc(doc(cathy,'moments',offlineId)));

 await assertSucceeds(getDoc(moment(alice,'alice')));
 await assertFails(getDoc(moment(bob,'alice')));
 await assertFails(getDoc(moment(guest,'alice')));
 await assertFails(setDoc(moment(unverified,'unverified'),momentData('unverified')));
 await assertFails(getDocs(collection(alice,'moments')));
 // Cannot fabricate a conversation to get access to another user's Moments.
 await assertFails(setDoc(thread(alice),{participants:['alice','bob'],createdAt:serverTimestamp(),...summary('alice','fake','not-present')}));
 await assertSucceeds(send(alice,'alice','bob','first','Hello'));
 await assertSucceeds(getDoc(message(bob,'first')));
 // R95: the established-chat fast path makes one atomic write, no client read.
 const fastDirect=(db,sender,recipient,key,extra={})=>writeBatch(db).update(thread(db),summary(sender,'Fast message',key)).set(message(db,key),{senderId:sender,recipientId:recipient,text:'Fast message',createdAt:serverTimestamp(),...extra}).commit();
 await assertSucceeds(fastDirect(alice,'alice','bob','fast-established'));
 await assertSucceeds(fastDirect(bob,'bob','alice','fast-reply',{replyToId:'first'}));
 await assertFails(fastDirect(alice,'alice','cathy','fast-wrong-peer'));
 await assertFails(fastDirect(cathy,'cathy','alice','fast-outsider'));
 await assertFails(fastDirect(alice,'alice','bob','fast-missing-reply',{replyToId:'nope'}));
 if((await getDoc(thread(alice))).data().lastMessageId!=='fast-reply')throw Error('Rejected fast message changed preview');
 console.log('Established direct fast send: atomic summary, valid reply and denied wrong peer, outsider and missing reply passed.');
 await assertFails(getDoc(message(cathy,'first')));
 await assertFails(getDoc(thread(cathy)));
 await assertSucceeds(getDoc(moment(bob,'alice')));
 await assertFails(getDoc(moment(cathy,'alice')));
 await assertSucceeds(getDocs(query(collection(bob,'moments'),where('uid','==','alice'))));
 // R110 uses the existing private audio Moment schema, not a public audio URL.
 const audioMomentId='alice-voice-qa';
 const audioMoment=db=>doc(db,'moments',audioMomentId);
 const audioMomentData={...momentData('alice'),mediaType:'audio',caption:'Synthetic voice',
  mediaUrl:momentData('alice').mediaUrl.replace('/alice/alice/','/alice/'+audioMomentId+'/').replace('.png','.weba')};
 await assertFails(setDoc(audioMoment(bob),audioMomentData));
 await assertFails(setDoc(audioMoment(alice),{...audioMomentData,mediaUrl:'https://example.test/voice.webm'}));
 await assertSucceeds(setDoc(audioMoment(alice),audioMomentData));
 await assertSucceeds(getDoc(audioMoment(alice)));
 await assertSucceeds(getDoc(audioMoment(bob)));
 await assertFails(getDoc(audioMoment(cathy)));
 await assertFails(getDoc(audioMoment(guest)));
 await assertFails(updateDoc(audioMoment(bob),{caption:'tampered'}));
 await assertSucceeds(deleteDoc(audioMoment(alice)));
 console.log('Private audio Moment regression: exact owner/id, authorized audience, outsider, public URL and mutation denial passed.');
 const view=(db,owner,uid)=>doc(db,'moments',owner,'views',uid);
 await assertSucceeds(setDoc(view(bob,'alice','bob'),{viewerUid:'bob',seenAt:serverTimestamp()}));
 await assertSucceeds(updateDoc(view(bob,'alice','bob'),{liked:true}));
 await assertSucceeds(getDocs(collection(alice,'moments','alice','views')));
 await assertFails(getDocs(collection(bob,'moments','alice','views')));
 await assertFails(setDoc(view(cathy,'alice','cathy'),{viewerUid:'cathy',seenAt:serverTimestamp(),liked:true}));
 await assertFails(setDoc(view(bob,'alice','cathy'),{viewerUid:'cathy',seenAt:serverTimestamp()}));
 await assertSucceeds(runTransaction(bob,async tx=>{
  await tx.get(thread(bob));
  tx.update(thread(bob),summary('bob','Nice Moment','moment-reply'));
  tx.set(message(bob,'moment-reply'),{senderId:'bob',recipientId:'alice',text:'Nice Moment',momentReplyId:'alice',createdAt:serverTimestamp()});
 }));
 await assertFails(runTransaction(bob,async tx=>{
  await tx.get(thread(bob));
  tx.update(thread(bob),summary('bob','invalid','fake-reply'));
  tx.set(message(bob,'fake-reply'),{senderId:'bob',recipientId:'alice',text:'invalid',momentReplyId:'bob',createdAt:serverTimestamp()});
 }));
 // Account-private current Moment audience applies to existing posts,
 // view/reaction records and Moment replies without changing ordinary chats.
 const audience=(db,uid='alice')=>doc(db,'users',uid,'settings','momentAudience');
 const audienceData=(mode,peerUids)=>({mode,peerUids,updatedAt:serverTimestamp()});
 await assertSucceeds(setDoc(audience(alice),audienceData('except',['bob'])));
 await assertSucceeds(getDoc(audience(alice)));
 await assertFails(getDoc(audience(bob)));
 await assertFails(setDoc(audience(bob),audienceData('contacts',[])));
 await assertFails(deleteDoc(audience(bob)));
 await assertFails(setDoc(audience(unverified,'unverified'),audienceData('only',[])));
 await assertFails(setDoc(audience(alice),audienceData('everyone',[])));
 await assertFails(setDoc(audience(alice),audienceData('contacts',['bob'])));
 await assertFails(setDoc(audience(alice),audienceData('only',['alice'])));
 await assertFails(setDoc(audience(alice),audienceData('only',['bob','bob'])));
 await assertFails(setDoc(audience(alice),audienceData('only',Array.from({length:101},(_,i)=>'p'+i))));
 await assertFails(setDoc(audience(alice),audienceData('only',[{uid:'bob'}])));
 await assertSucceeds(getDoc(moment(alice,'alice')));
 await assertFails(getDoc(moment(bob,'alice')));
 await assertFails(getDocs(query(collection(bob,'moments'),where('uid','==','alice'))));
 await assertFails(getDoc(view(bob,'alice','bob')));
 await assertFails(updateDoc(view(bob,'alice','bob'),{liked:false}));
 await assertFails(runTransaction(bob,async tx=>{
  await tx.get(thread(bob));tx.update(thread(bob),summary('bob','Hidden story','denied-moment-reply'));
  tx.set(message(bob,'denied-moment-reply'),{senderId:'bob',recipientId:'alice',text:'Hidden story',momentReplyId:'alice',createdAt:serverTimestamp()});
 }));
 await assertSucceeds(getDoc(message(bob,'first')));
 await assertSucceeds(getDocs(collection(alice,'moments','alice','views')));
 await assertSucceeds(setDoc(audience(alice),audienceData('only',['bob','cathy'])));
 await assertSucceeds(getDoc(moment(bob,'alice')));
 await assertSucceeds(getDocs(query(collection(bob,'moments'),where('uid','==','alice'))));
 await assertFails(getDoc(moment(cathy,'alice')));
 await assertSucceeds(setDoc(doc(bob,'users','bob','blocked','alice'),{uid:'alice',createdAt:serverTimestamp()}));
 await assertFails(getDoc(moment(bob,'alice')));
 await assertSucceeds(deleteDoc(doc(bob,'users','bob','blocked','alice')));
 await assertSucceeds(setDoc(audience(alice),audienceData('only',[])));
 await assertFails(getDoc(moment(bob,'alice')));
 await assertSucceeds(getDoc(moment(alice,'alice')));
 await assertSucceeds(setDoc(audience(alice),audienceData('contacts',[])));
 await assertSucceeds(getDoc(moment(bob,'alice')));
 await assertSucceeds(deleteDoc(audience(alice)));
 await assertSucceeds(getDoc(moment(bob,'alice')));
 console.log('Moment audience regression: private preference, exclusion, allowlist, only me, existing chat and block enforcement, actual scoped queries, reactions and replies passed.');
 const muted=db=>doc(db,'users','bob','mutedMoments','alice');
 await assertSucceeds(setDoc(muted(bob),{uid:'alice',updatedAt:serverTimestamp()}));
 await assertFails(getDoc(muted(alice)));
 await assertFails(deleteDoc(muted(alice)));
 await assertSucceeds(deleteDoc(muted(bob)));
 console.log('Moments regression: per-viewer ownership, likes, owner viewer lists and authorized private replies passed.');
 const directPin=db=>doc(db,'conversations',id,'pins','current');
 const pinData=(messageId,pinnedBy)=>({messageId,pinnedBy,pinnedAt:serverTimestamp()});
 await assertSucceeds(setDoc(directPin(alice),pinData('first','alice')));
 await assertSucceeds(getDoc(directPin(bob)));
 await assertFails(getDoc(directPin(cathy)));
 await assertFails(setDoc(directPin(cathy),pinData('first','cathy')));
 await assertFails(setDoc(directPin(bob),pinData('first','alice')));
 await assertFails(setDoc(directPin(bob),pinData('nonexistent','bob')));
 await assertFails(setDoc(directPin(bob),{...pinData('first','bob'),text:'Copied contents'}));
 await assertFails(setDoc(doc(bob,'conversations',id,'pins','other'),pinData('first','bob')));
 await assertSucceeds(setDoc(directPin(bob),pinData('moment-reply','bob')));
 await assertSucceeds(deleteDoc(directPin(alice)));
 await assertFails(deleteDoc(directPin(cathy)));
 await assertSucceeds(setDoc(directPin(alice),pinData('first','alice')));
 await assertSucceeds(send(bob,'bob','alice','second','Reply'));
 await assertSucceeds(setDoc(doc(alice,'users','alice','blocked','bob'),{uid:'bob',createdAt:serverTimestamp()}));
 await assertFails(send(bob,'bob','alice','blocked','Blocked'));
 await assertFails(fastDirect(bob,'bob','alice','fast-blocked'));
 await assertFails(fastDirect(alice,'alice','bob','fast-blocked-back'));
 await assertFails(getDoc(directPin(bob)));
 await assertFails(setDoc(directPin(alice),pinData('first','alice')));
 await assertFails(send(alice,'alice','bob','blocked2','Blocked'));
 await assertFails(getDoc(moment(bob,'alice')));
 await assertSucceeds(deleteDoc(doc(alice,'users','alice','blocked','bob')));
 await assertSucceeds(deleteDoc(directPin(bob)));
 await assertSucceeds(send(bob,'bob','alice','third','Unblocked'));
 await assertFails(setDoc(message(bob,'forged'),{senderId:'alice',recipientId:'bob',text:'Forgery',createdAt:serverTimestamp()}));
 await assertFails(writeBatch(cathy).update(thread(cathy),summary('cathy','No','bad')).commit());
 // Editing and deleting for everyone are sender-only. A reply references a
 // message in the same conversation and reactions cannot impersonate a peer.
 await assertFails(updateDoc(message(bob,'first'),{text:'Forged edit',editedAt:serverTimestamp()}));
 await assertSucceeds(writeBatch(bob).update(message(bob,'third'),{text:'Edited',editedAt:serverTimestamp()}).update(thread(bob),{lastMessageText:'Message edited'}).commit());
 await assertSucceeds(updateDoc(message(alice,'third'),{'reactions.alice':'👍'}));
 await assertFails(updateDoc(message(alice,'third'),{'reactions.bob':'❤️'}));
 await assertSucceeds(updateDoc(message(alice,'third'),{'reactions.alice':'🔥'}));
 await assertFails(updateDoc(message(alice,'third'),{'reactions.alice':'not-an-emoji'}));
 await assertSucceeds(updateDoc(message(alice,'third'),{'reactions.alice':deleteField()}));
 await assertSucceeds(runTransaction(alice,async tx=>{
  await tx.get(thread(alice));
  tx.update(thread(alice),summary('alice','Quoted reply','quoted'));
  tx.set(message(alice,'quoted'),{senderId:'alice',recipientId:'bob',text:'Quoted reply',replyToId:'third',createdAt:serverTimestamp()});
 }));
 await assertFails(updateDoc(message(bob,'quoted'),{text:'',deletedAt:serverTimestamp(),reactions:{}}));
 await assertSucceeds(writeBatch(alice).update(message(alice,'quoted'),{text:'',deletedAt:serverTimestamp(),reactions:{}}).update(thread(alice),{lastMessageText:'Message deleted'}).commit());
 await assertFails(updateDoc(message(alice,'quoted'),{text:'Recovered',editedAt:serverTimestamp()}));
 await assertFails(setDoc(directPin(alice),pinData('quoted','alice')));
 console.log('Direct pin regression: actual same-chat message, both participants, blocking, timestamps, pointer only and tombstones passed.');
 const presence=(db,uid)=>doc(db,'conversations',id,'presence',uid);
 const firstStamp=(await getDoc(message(bob,'first'))).data().createdAt;
 const quotedStamp=(await getDoc(message(bob,'quoted'))).data().createdAt;
 await assertSucceeds(setDoc(presence(bob,'bob'),{deliveredAt:firstStamp,deliveredMessageId:'first'}));
 await assertSucceeds(updateDoc(presence(bob,'bob'),{readAt:firstStamp,readMessageId:'first'}));
 await assertFails(updateDoc(presence(bob,'bob'),{deliveredAt:serverTimestamp(),deliveredMessageId:'first'}));
 await assertFails(updateDoc(presence(bob,'bob'),{deliveredAt:(await getDoc(message(bob,'third'))).data().createdAt,deliveredMessageId:'third'}));
 await assertSucceeds(updateDoc(presence(bob,'bob'),{deliveredAt:quotedStamp,deliveredMessageId:'quoted'}));
 await assertFails(updateDoc(presence(bob,'bob'),{deliveredAt:firstStamp,deliveredMessageId:'first'}));
 await assertSucceeds(getDoc(presence(alice,'bob')));
 await assertFails(getDoc(presence(cathy,'bob')));
 await assertFails(updateDoc(presence(alice,'bob'),{readAt:serverTimestamp()}));
 await assertSucceeds(setDoc(presence(alice,'alice'),{typing:true,typingAt:serverTimestamp()}));
 await assertSucceeds(updateDoc(presence(alice,'alice'),{typing:false,typingAt:serverTimestamp()}));
 await assertSucceeds(setDoc(doc(alice,'users','alice','blocked','bob'),{uid:'bob',createdAt:serverTimestamp()}));
 await assertFails(getDoc(presence(bob,'alice')));
 await assertFails(updateDoc(presence(bob,'bob'),{readAt:quotedStamp,readMessageId:'quoted'}));
 await assertSucceeds(deleteDoc(doc(alice,'users','alice','blocked','bob')));
 await assertSucceeds(deleteDoc(directPin(bob)));
 const privacy=db=>doc(db,'users','bob','settings','privacy');
 await assertSucceeds(setDoc(privacy(bob),{readReceipts:false,updatedAt:serverTimestamp()}));
 await assertFails(getDoc(privacy(alice)));
 await assertFails(updateDoc(presence(bob,'bob'),{readAt:quotedStamp,readMessageId:'quoted'}));
 await assertSucceeds(updateDoc(presence(bob,'bob'),{typing:true,typingAt:serverTimestamp()}));
 await assertSucceeds(send(alice,'alice','bob','privacy-delivery','Delivery with read receipts off'));
 const privateStamp=(await getDoc(message(bob,'privacy-delivery'))).data().createdAt;
 await assertSucceeds(updateDoc(presence(bob,'bob'),{deliveredAt:privateStamp,deliveredMessageId:'privacy-delivery'}));
 await assertFails(updateDoc(presence(bob,'bob'),{readAt:privateStamp,readMessageId:'privacy-delivery'}));
 await assertSucceeds(setDoc(privacy(bob),{readReceipts:true,updatedAt:serverTimestamp()}));
 await assertSucceeds(updateDoc(presence(bob,'bob'),{readAt:quotedStamp,readMessageId:'quoted'}));
 // Client presentation acknowledgments now compare the actual prior
 // server watermark before merging just the read fields.
 const advanceRead=(db,ref,msgId,stamp)=>runTransaction(db,async tx=>{
  const prior=await tx.get(ref);
  if((prior.data()?.readAt?.toMillis()||0)>=stamp.toMillis())return;
  tx.set(ref,{readAt:stamp,readMessageId:msgId},{merge:true});
 });
 await assertSucceeds(advanceRead(bob,presence(bob,'bob'),'privacy-delivery',privateStamp));
 await assertSucceeds(advanceRead(bob,presence(bob,'bob'),'first',firstStamp));
 let actualRead=(await getDoc(presence(alice,'bob'))).data();
 if(actualRead.readMessageId!=='privacy-delivery'||actualRead.deliveredMessageId!=='privacy-delivery'||actualRead.typing!==true)throw Error('Read transaction regressed delivery or typing');
 await assertFails(updateDoc(presence(bob,'bob'),{readAt:firstStamp,readMessageId:'first'}));
 console.log('Presence regression: receipt and typing ownership, participant access and blocking passed.');
 // An attachment ticket is private, rate limited and destination scoped.
 const ticket=(db,uid,key)=>doc(db,'users',uid,'attachmentTickets',key);
 const rate=(db,uid)=>doc(db,'users',uid,'settings','uploadRate');
 const ticketData=(scope,targetUid,conversationId)=>({scope,targetUid,conversationId,name:'qa.txt',mime:'text/plain',size:4,createdAt:serverTimestamp()});
 const noteMeta={ticketId:'note-token',name:'qa.txt',mime:'text/plain',size:4};
 await assertFails(setDoc(ticket(alice,'alice','bad'),ticketData('notes','alice','')));
 await assertSucceeds(writeBatch(alice).set(rate(alice,'alice'),{lastAt:serverTimestamp(),ticketId:'note-token'}).set(ticket(alice,'alice','note-token'),ticketData('notes','alice','')).commit());
 await assertFails(getDoc(ticket(bob,'alice','note-token')));
 const note=(db,uid)=>doc(db,'users',uid,'notes','note-token');
 await assertSucceeds(setDoc(note(alice,'alice'),{text:'',attachment:noteMeta,createdAt:serverTimestamp()}));
 await assertFails(getDoc(note(bob,'alice')));
 await assertFails(deleteDoc(rate(alice,'alice')));
 const fileMeta={ticketId:'file-token',name:'qa.txt',mime:'text/plain',size:4};
 await assertSucceeds(writeBatch(bob).set(rate(bob,'bob'),{lastAt:serverTimestamp(),ticketId:'file-token'}).set(ticket(bob,'bob','file-token'),ticketData('direct','alice',id)).commit());
 await assertFails(runTransaction(alice,async tx=>{
  await tx.get(thread(alice));tx.update(thread(alice),summary('alice','Forged file','fake-file'));tx.set(message(alice,'fake-file'),{senderId:'alice',recipientId:'bob',text:'',attachment:fileMeta,createdAt:serverTimestamp()});
 }));
 await assertSucceeds(runTransaction(bob,async tx=>{
  await tx.get(thread(bob));tx.update(thread(bob),summary('bob','Attachment: qa.txt','attached'));tx.set(message(bob,'attached'),{senderId:'bob',recipientId:'alice',text:'',attachment:fileMeta,createdAt:serverTimestamp()});
 }));
 await assertSucceeds(getDoc(message(alice,'attached')));
 await assertFails(getDoc(message(cathy,'attached')));
 await assertSucceeds(writeBatch(bob).update(message(bob,'attached'),{text:'',deletedAt:serverTimestamp(),reactions:{},attachment:deleteField()}).update(thread(bob),{lastMessageText:'Message deleted'}).commit());
 console.log('Attachment regression: rate-bound tickets, private notes, destination-bound direct files and retraction passed.');
 // Saved files use the exact immutable ticket-derived ID. An ambiguous
 // confirmation retry must read, not overwrite, that same owner's note.
 const notesUid='qa-notes-owner',notesPeer='qa-notes-outsider';
 const notesDb=env.authenticatedContext(notesUid,{email_verified:true}).firestore();
 const notesOther=env.authenticatedContext(notesPeer,{email_verified:true}).firestore();
 const notesUnverified=env.authenticatedContext(notesUid,{email_verified:false}).firestore();
 const notesTicket=key=>writeBatch(notesDb).set(rate(notesDb,notesUid),{lastAt:serverTimestamp(),ticketId:key}).set(ticket(notesDb,notesUid,key),ticketData('notes',notesUid,'')).commit();
 const noteRef=(db,key)=>doc(db,'users',notesUid,'notes',key);
 const savedFile=key=>({ticketId:key,name:'qa.txt',mime:'text/plain',size:4});
 const saveNote=(db,key,caption,attachment=savedFile(key))=>runTransaction(db,async tx=>{
  const ref=noteRef(db,key),prior=await tx.get(ref);
  if(prior.exists()){
   const file=prior.data().attachment;
   if(file?.ticketId===attachment.ticketId&&file.name===attachment.name&&file.mime===attachment.mime&&file.size===attachment.size)return;
   throw Error('Existing saved file mismatch');
  }
  tx.set(ref,{text:caption,attachment,createdAt:serverTimestamp()});
 });
 await assertSucceeds(notesTicket('saved-a'));
 await assertFails(notesTicket('saved-too-fast'));
 await new Promise(resolve=>setTimeout(resolve,3300));
 await assertSucceeds(notesTicket('saved-b'));
 await assertSucceeds(saveNote(notesDb,'saved-a','One caption'));
 const firstSaved=(await getDoc(noteRef(notesDb,'saved-a'))).data();
 await assertSucceeds(saveNote(notesDb,'saved-a','One caption'));
 await assertSucceeds(saveNote(notesDb,'saved-b',''));
 const again=(await getDoc(noteRef(notesDb,'saved-a'))).data();
 if(again.text!==firstSaved.text||!again.createdAt.isEqual(firstSaved.createdAt))throw Error('Saved attachment retry rewrote the original');
 if((await getDocs(collection(notesDb,'users',notesUid,'notes'))).size!==2)throw Error('Duplicate note');
 await assertFails(setDoc(noteRef(notesDb,'saved-a'),{text:'overwrite',attachment:savedFile('saved-a'),createdAt:serverTimestamp()}));
 await assertFails(setDoc(noteRef(notesDb,'wrong-id'),{text:'',attachment:savedFile('saved-a'),createdAt:serverTimestamp()}));
 await assertFails(saveNote(notesOther,'saved-a','Not mine'));
 await assertFails(saveNote(notesUnverified,'saved-a','Not verified'));
 await assertFails(getDocs(collection(notesOther,'users',notesUid,'notes')));
 await assertFails(deleteDoc(noteRef(notesOther,'saved-a')));
 console.log('Saved file queue: rate-bound tickets, immutable idempotent note, exact IDs and owner-only reads/writes passed.');
 // R162: only fresh explicit text IDs are written. A recovery check reads
 // the exact server record, never a cache result or an absent-note rewrite.
 const r162id='abcdefghijklmnopqrst',r162ref=noteRef(notesDb,r162id);
 await assertSucceeds(runTransaction(notesDb,async tx=>{
  if((await tx.get(r162ref)).exists())throw Error('Existing note identity');
  tx.set(r162ref,{text:'Saved text',createdAt:serverTimestamp()});
 },{maxAttempts:1}));
 const r162read=await assertSucceeds(getDocFromServer(r162ref));
 if(!r162read.exists()||r162read.metadata.fromCache||r162read.metadata.hasPendingWrites||r162read.data().text!=='Saved text'||!r162read.data().createdAt.toMillis())throw Error('Saved text server confirmation mismatch');
 await assertFails(getDocFromServer(noteRef(notesOther,r162id)));
 await assertFails(getDocFromServer(noteRef(notesUnverified,r162id)));
 await assertFails(setDoc(r162ref,{text:'Overwrite',createdAt:serverTimestamp()}));
 await assertSucceeds(deleteDoc(r162ref));
 if((await getDocFromServer(r162ref)).exists())throw Error('Deleted note still exists');
 const r162file=await getDocFromServer(noteRef(notesDb,'saved-a'));
 if(r162file.data().text!=='One caption'||r162file.data().attachment.ticketId!=='saved-a')throw Error('Saved file server confirmation mismatch');
 await assertSucceeds(deleteDoc(noteRef(notesDb,'saved-a')));
 if((await getDocFromServer(noteRef(notesDb,'saved-a'))).exists())throw Error('Deleted file note still exists');
 console.log('Saved-note recovery: fresh transaction, exact server read, owner-only isolation, immutable content and deleted-note absence passed.');

 // The updated direct client commits a ticket-derived message ID, then on
 // ambiguous retry checks that exact message without touching the summary.
 const qaSender='qa-file-alice',qaPeer='qa-file-bob',qaConversation=qaSender+'__'+qaPeer;
 const qa=env.authenticatedContext(qaSender,{email_verified:true}).firestore();
 const qaOther=env.authenticatedContext(qaPeer,{email_verified:true}).firestore();
 await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore();
  await setDoc(doc(db,'users',qaSender),{uid:qaSender,displayName:'synthetic'});
  await setDoc(doc(db,'users',qaPeer),{uid:qaPeer,displayName:'synthetic'});
 });
 const qaThread=doc(qa,'conversations',qaConversation);
 const makeTicket=key=>writeBatch(qa).set(rate(qa,qaSender),{lastAt:serverTimestamp(),ticketId:key}).set(ticket(qa,qaSender,key),ticketData('direct',qaPeer,qaConversation)).commit();
 await assertSucceeds(makeTicket('queued-a'));
 await assertFails(makeTicket('queued-too-fast'));
 await new Promise(resolve=>setTimeout(resolve,3300));
 await assertSucceeds(makeTicket('queued-b'));
 const qaSend=(key,caption,forwarded=false)=>runTransaction(qa,async tx=>{
  const ref=doc(qa,'conversations',qaConversation,'messages','att_'+key);
  const snap=await tx.get(qaThread);
  if(snap.exists()){
   const prior=await tx.get(ref);
   if(prior.exists()){
    const d=prior.data();
    if(d.senderId===qaSender&&d.recipientId===qaPeer&&d.attachment?.ticketId===key)return;
    throw Error('Conflicting attachment');
   }
   tx.update(qaThread,summary(qaSender,caption||'Attachment: qa.txt','att_'+key));
  }else tx.set(qaThread,{participants:[qaSender,qaPeer],createdAt:serverTimestamp(),...summary(qaSender,caption||'Attachment: qa.txt','att_'+key)});
  tx.set(ref,{senderId:qaSender,recipientId:qaPeer,text:caption,attachment:{ticketId:key,name:'qa.txt',mime:'text/plain',size:4},...(forwarded?{forwarded:true}:{}),createdAt:serverTimestamp()});
 });
 await assertSucceeds(qaSend('queued-a','Batch caption'));
 const qaForward=(key,meta,extra={})=>writeBatch(qa).set(doc(qa,'conversations',qaConversation,'messages',key),{senderId:qaSender,recipientId:qaPeer,text:'',attachment:meta,forwarded:true,createdAt:serverTimestamp(),...extra}).update(qaThread,summary(qaSender,'Attachment: qa.txt',key)).commit();
 const qaMeta={ticketId:'queued-b',name:'qa.txt',mime:'text/plain',size:4};
 await assertFails(qaForward('wrong-id',qaMeta));
 await assertFails(qaForward('att_queued-b',qaMeta,{replyToId:'att_queued-a'}));
 await assertFails(qaForward('att_file-token',{...qaMeta,ticketId:'file-token'})); // other owner's source ticket
 await assertFails(qaForward('att_queued-b',qaMeta,{forwarded:false}));
 await assertSucceeds(qaSend('queued-b','',true));
 if((await getDoc(doc(qaOther,'conversations',qaConversation,'messages','att_queued-b'))).data().forwarded!==true)throw Error('Forwarded file marker not visible to recipient');
 await assertFails(qaForward('second-id',qaMeta));
 const lastBefore=(await getDoc(qaThread)).data();
 await assertSucceeds(qaSend('queued-a','Batch caption'));
 const lastAfter=(await getDoc(qaThread)).data();
 if(lastAfter.lastMessageId!=='att_queued-b'||!lastBefore.lastMessageAt.isEqual(lastAfter.lastMessageAt))throw Error('Retry rewrote latest summary');
 const queueDocs=await assertSucceeds(getDocs(collection(qaOther,'conversations',qaConversation,'messages')));
 if(queueDocs.docs.length!==2||queueDocs.docs.filter(d=>d.data().text==='Batch caption').length!==1)throw Error('Duplicate attachment or caption');
 await assertFails(getDoc(doc(cathy,'conversations',qaConversation,'messages','att_queued-a')));
 console.log('Queued direct attachments: real first conversation, rate guard, two exact messages, one caption, idempotent retry and outsider denial passed.');
 // R164 read-only exact-ID recovery uses the server parent and message,
 // including server-confirmed metadata. A retracted or missing file is
 // not a fresh send, and an outsider/guest cannot use this read path.
 const recoverFile=doc(qa,'conversations',qaConversation,'messages','att_queued-a');
 const recoveredParent=await assertSucceeds(getDocFromServer(qaThread));
 const recoveredFile=await assertSucceeds(getDocFromServer(recoverFile));
 if(recoveredParent.metadata.fromCache||recoveredFile.metadata.hasPendingWrites||recoveredFile.data().text!=='Batch caption'||recoveredFile.data().attachment.ticketId!=='queued-a')throw Error('Exact server recovery data mismatch');
 await assertFails(getDocFromServer(doc(cathy,'conversations',qaConversation,'messages','att_queued-a')));
 await assertFails(getDocFromServer(doc(guest,'conversations',qaConversation,'messages','att_queued-a')));
 const missingFile=await assertSucceeds(getDocFromServer(doc(qa,'conversations',qaConversation,'messages','att_missing-ticket')));
 if(missingFile.exists())throw Error('Missing file falsely present');
 await assertSucceeds(updateDoc(recoverFile,{text:'',deletedAt:serverTimestamp(),reactions:{},attachment:deleteField()}));
 const retractedFile=await assertSucceeds(getDocFromServer(recoverFile));
 if(!retractedFile.data().deletedAt||retractedFile.data().attachment)throw Error('Retracted attachment wrongly available');
 console.log('R164 exact direct file recovery: server reads, missing/retracted markers and outsider denial passed.');

 // Private text retry: new parent creation may read only the deterministic
 // parent; established retry reads an exact immutable committed child.
 const retrySender='qa-retry-alice',retryPeer='qa-retry-bob',retryCid=retrySender+'__'+retryPeer;
 const retryDb=env.authenticatedContext(retrySender,{email_verified:true}).firestore(),retryOther=env.authenticatedContext(retryPeer,{email_verified:true}).firestore();
 await env.withSecurityRulesDisabled(async ctx=>{
  for(const uid of [retrySender,retryPeer])await setDoc(doc(ctx.firestore(),'users',uid),{uid,displayName:'Synthetic retry'});
 });
 const retryThread=db=>doc(db,'conversations',retryCid),retryMessage=(db,id)=>doc(db,'conversations',retryCid,'messages',id);
 const retryPayload=(text)=>({senderId:retrySender,recipientId:retryPeer,text,createdAt:serverTimestamp()});
 const retrySend=(id,text,retry)=>runTransaction(retryDb,async tx=>{
  const parent=await tx.get(retryThread(retryDb));
  if(parent.exists()){
   if(retry){
    const old=await tx.get(retryMessage(retryDb,id));
    if(old.exists()){
     const row=old.data();
     if(row.senderId!==retrySender||row.recipientId!==retryPeer||(!row.editedAt&&!row.deletedAt&&row.text!==text))throw Error('Reference mismatch');
     return;
    }
   }
   tx.update(retryThread(retryDb),summary(retrySender,text,id));
  }else tx.set(retryThread(retryDb),{participants:[retrySender,retryPeer],createdAt:serverTimestamp(),...summary(retrySender,text,id)});
  tx.set(retryMessage(retryDb,id),retryPayload(text));
 });
 await assertFails(getDoc(retryMessage(retryDb,'first')));
 await assertSucceeds(retrySend('first','Original first',false));
 const beforeRetry=(await getDoc(retryMessage(retryOther,'first'))).data();
 await assertSucceeds(writeBatch(retryDb).update(retryThread(retryDb),summary(retrySender,'Newer message','newer')).set(retryMessage(retryDb,'newer'),retryPayload('Newer message')).commit());
 const beforePreview=(await getDoc(retryThread(retryDb))).data();
 await assertSucceeds(retrySend('first','Original first',true));
 const afterPreview=(await getDoc(retryThread(retryDb))).data(),afterRetry=(await getDoc(retryMessage(retryOther,'first'))).data();
 if(afterPreview.lastMessageId!=='newer'||!beforePreview.lastMessageAt.isEqual(afterPreview.lastMessageAt)||!beforeRetry.createdAt.isEqual(afterRetry.createdAt))throw Error('Text retry overwrote committed message or latest preview');
 await assertFails(writeBatch(retryDb).update(retryThread(retryDb),summary(retrySender,'Original first','first')).set(retryMessage(retryDb,'first'),retryPayload('Original first')).commit());
 await assertFails(getDoc(retryMessage(cathy,'first')));
 await assertSucceeds(retrySend('uncommitted','Retry absent row',true));
 if((await getDocs(collection(retryOther,'conversations',retryCid,'messages'))).size!==3)throw Error('Direct text retry created duplicate rows');
 console.log('Direct text retry: first parent, original ID, newer preview, denied duplicate and outsider, absent retry passed.');

 // Group membership is invitation-only, admins control membership and
 // posting permissions, and a removed member loses access immediately.
 const linkGroup=db=>doc(db,'groups','link-group');
 const linkSettings=db=>doc(db,'groups','link-group','inviteSettings','current');
 const linkDoc=(db,code)=>doc(db,'groupInviteLinks',code);
 const joinRequest=(db,uid)=>doc(db,'groups','link-group','joinRequests',uid);
 const code1='a'.repeat(48), code2='b'.repeat(48), expiry=Date.now()+86400000;
 await assertSucceeds(setDoc(linkGroup(alice),{name:'Link group',description:'',ownerId:'alice',memberIds:['alice'],adminIds:['alice'],adminOnly:false,createdAt:serverTimestamp(),updatedAt:serverTimestamp(),lastMessageId:'',lastMessageText:'',lastMessageAt:serverTimestamp()}));
 function createLink(db,code,uid='alice',expiresAt=expiry){
  return writeBatch(db).set(linkDoc(db,code),{groupId:'link-group',groupName:'Link group',createdBy:uid,createdAt:serverTimestamp(),expiresAt}).set(linkSettings(db),{code,expiresAt,createdBy:uid,updatedAt:serverTimestamp()}).commit()
 }
 await assertSucceeds(createLink(alice,code1));
 await assertFails(getDoc(linkSettings(bob)));
 await assertSucceeds(getDoc(linkDoc(bob,code1)));
 await assertFails(getDoc(linkDoc(unverified,code1)));
 await assertFails(getDocs(collection(bob,'groupInviteLinks')));
 await assertFails(getDoc(linkGroup(bob)));
 await assertFails(updateDoc(linkGroup(bob),{memberIds:arrayUnion('bob'),updatedAt:serverTimestamp()}));
 const requestLink=(db,uid,code)=>setDoc(joinRequest(db,uid),{requesterId:uid,code,status:'pending',requestedAt:serverTimestamp()});
 await assertSucceeds(requestLink(bob,'bob',code1));
 await assertFails(requestLink(cathy,'bob',code1));
 await assertFails(getDoc(joinRequest(cathy,'bob')));
 await assertFails(getDocs(query(collection(bob,'groups','link-group','joinRequests'),limit(20))));
 await assertSucceeds(getDocs(query(collection(alice,'groups','link-group','joinRequests'),where('status','==','pending'),limit(20))));
 function approveLink(db,admin,uid){
  return writeBatch(db).update(joinRequest(db,uid),{status:'approved',respondedBy:admin,respondedAt:serverTimestamp()}).update(linkGroup(db),{memberIds:arrayUnion(uid),updatedAt:serverTimestamp()}).commit();
 }
 await assertFails(approveLink(bob,'bob','bob'));
 await assertFails(updateDoc(linkGroup(alice),{memberIds:arrayUnion('bob'),updatedAt:serverTimestamp()}));
 await assertFails(updateDoc(joinRequest(alice,'bob'),{status:'approved',respondedBy:'alice',respondedAt:serverTimestamp()}));
 await assertSucceeds(approveLink(alice,'alice','bob'));
 await assertSucceeds(getDoc(linkGroup(bob)));
 await assertFails(createLink(bob,code2,'bob'));
 await assertFails(setDoc(linkSettings(bob),{code:'',expiresAt:0,createdBy:'',updatedAt:serverTimestamp()}));
 await assertSucceeds(requestLink(cathy,'cathy',code1));
 const withdrawCathy=()=>updateDoc(joinRequest(cathy,'cathy'),{status:'withdrawn',respondedAt:serverTimestamp(),respondedBy:'cathy'});
 await assertSucceeds(withdrawCathy());
 await assertFails(requestLink(cathy,'cathy',code1));
 await assertFails(deleteDoc(joinRequest(cathy,'cathy')));
 await env.withSecurityRulesDisabled(async ctx=>await updateDoc(joinRequest(ctx.firestore(),'cathy'),{respondedAt:Timestamp.fromMillis(Date.now()-121000)}));
 await assertSucceeds(requestLink(cathy,'cathy',code1));
 await assertSucceeds(setDoc(linkSettings(alice),{code:'',expiresAt:0,createdBy:'',updatedAt:serverTimestamp()}));
 await assertFails(getDoc(linkDoc(cathy,code1)));
 await assertFails(approveLink(alice,'alice','cathy'));
 await assertSucceeds(updateDoc(joinRequest(cathy,'cathy'),{status:'withdrawn',respondedAt:serverTimestamp(),respondedBy:'cathy'}));
 await assertSucceeds(createLink(alice,code2));
 await assertFails(getDoc(linkDoc(cathy,code1)));
 // Twenty stale requests precede the current applicant in default ID order.
 await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore()
  await Promise.all(Array.from({length:20},(_,i)=>setDoc(joinRequest(db,'a-stale-'+String(i).padStart(2,'0')),{requesterId:'a-stale-'+i,code:code1,status:'pending',requestedAt:serverTimestamp()})))
 })
 await assertSucceeds(requestLink(cathy,'cathy',code2));
 const pending=collection(alice,'groups','link-group','joinRequests');
 const allPending=await assertSucceeds(getDocs(query(pending,where('status','==','pending'),limit(20))));
 if(allPending.size!==20||allPending.docs.some(d=>d.id==='cathy'))throw Error('Overflow fixture did not reproduce stale request hiding')
 const currentPending=await assertSucceeds(getDocs(query(pending,where('status','==','pending'),where('code','==',code2),limit(20))));
 if(currentPending.size!==1||currentPending.docs[0].id!=='cathy')throw Error('Current invite request hidden by stale queue')
 await assertFails(getDocs(query(collection(bob,'groups','link-group','joinRequests'),where('status','==','pending'),where('code','==',code2),limit(20))));
 await assertSucceeds(approveLink(alice,'alice','cathy'));
 await assertSucceeds(getDoc(linkGroup(cathy)));
 console.log('Group invite link regression: private admin settings, verified preview, explicit approval, revocation, replacement and denied bypass passed.');

 const group=db=>doc(db,'groups','demo-group');
 const invite=(db,uid)=>doc(db,'groupInvites','demo-group__'+uid);
 const groupMessage=(db,key)=>doc(db,'groups','demo-group','messages',key);
 const groupFields={name:'Test group',description:'Local test',ownerId:'alice',adminIds:['alice'],memberIds:['alice'],adminOnly:false,createdAt:serverTimestamp(),updatedAt:serverTimestamp(),lastMessageText:'',lastMessageId:'',lastMessageAt:serverTimestamp()};
 await assertFails(setDoc(group(alice),{...groupFields,memberIds:['alice','cathy']}));
 await assertFails(setDoc(group(alice),{...groupFields,memberEditInfo:true}));
 await assertFails(setDoc(group(alice),{...groupFields,memberEditInfo:'true'}));
 await assertFails(setDoc(group(alice),{...groupFields,memberPinMessages:true}));
 await assertFails(setDoc(group(alice),{...groupFields,memberPinMessages:'true'}));
 await assertSucceeds(setDoc(group(alice),groupFields));
 await assertFails(getDoc(group(bob)));
 await assertFails(updateDoc(group(bob),{memberIds:arrayUnion('bob'),updatedAt:serverTimestamp()}));
 const invitation=(recipient)=>({groupId:'demo-group',name:'Test group',invitedBy:'alice',recipientId:recipient,status:'pending',createdAt:serverTimestamp()});
 const invitationRate=(db,uid)=>doc(db,'users',uid,'settings','groupInviteRate');
 const sendInvitation=(db,recipient,groupId='demo-group',name='Test group',inviter='alice',rateId=groupId+'__'+recipient)=>
  writeBatch(db).set(invitationRate(db,inviter),{lastAt:serverTimestamp(),inviteId:rateId})
   .set(doc(db,'groupInvites',groupId+'__'+recipient),{groupId,name,invitedBy:inviter,recipientId:recipient,status:'pending',createdAt:serverTimestamp()}).commit();
 await assertFails(setDoc(invite(alice,'bob'),invitation('bob')));
 await assertFails(setDoc(invitationRate(alice,'alice'),{inviteId:'demo-group__bob',lastAt:serverTimestamp()}));
 await assertFails(sendInvitation(alice,'bob','demo-group','Test group','alice','demo-group__cathy'));
 await assertFails(writeBatch(alice).set(invitationRate(alice,'alice'),{lastAt:Timestamp.fromMillis(1),inviteId:'demo-group__bob'}).set(invite(alice,'bob'),invitation('bob')).commit());
 await assertSucceeds(sendInvitation(alice,'bob'));
 await assertFails(getDoc(invitationRate(bob,'alice')));
 await assertFails(deleteDoc(invitationRate(alice,'alice')));
 // Even a different group or another signed-in device cannot bypass pacing.
 const otherInviteGroup=db=>doc(db,'groups','rate-group');
 await assertSucceeds(setDoc(otherInviteGroup(alice),{...groupFields,name:'Rate group'}));
 await assertFails(sendInvitation(alice,'cathy','rate-group','Rate group'));
 const aliceAnother=env.authenticatedContext('alice',{email_verified:true}).firestore();
 await assertFails(sendInvitation(aliceAnother,'cathy'));
 await assertFails(sendInvitation(bob,'cathy','rate-group','Rate group','bob'));
 const ageInvitationRate=()=>env.withSecurityRulesDisabled(async ctx=>await updateDoc(invitationRate(ctx.firestore(),'alice'),{lastAt:Timestamp.fromMillis(Date.now()-11000)}));
 await ageInvitationRate();
 await assertFails(writeBatch(alice).set(invitationRate(alice,'alice'),{lastAt:serverTimestamp(),inviteId:'rate-group__cathy'})
  .set(doc(alice,'groupInvites','rate-group__cathy'),{...invitation('cathy'),groupId:'rate-group',name:'Rate group'})
  .set(invite(alice,'cathy'),invitation('cathy')).commit());
 await assertSucceeds(sendInvitation(alice,'cathy','rate-group','Rate group'));
 const secondInvite=db=>doc(db,'groupInvites','rate-group__cathy');
 await assertSucceeds(updateDoc(secondInvite(cathy),{status:'declined',respondedAt:serverTimestamp()}));
 await ageInvitationRate();
 await assertFails(sendInvitation(alice,'cathy','rate-group','Rate group'));
 await env.withSecurityRulesDisabled(async ctx=>await updateDoc(secondInvite(ctx.firestore()),{respondedAt:Timestamp.fromMillis(Date.now()-86401000)}));
 await assertSucceeds(sendInvitation(alice,'cathy','rate-group','Rate group'));
 await assertFails(sendInvitation(alice,'cathy','rate-group','Rate group'));
 console.log('Invitation spam protection: exact atomic binding, multi-device/group server-time pace, multi-invite/pending/reset denial, and existing one-day resend guard passed.');
 await assertFails(getDoc(invite(cathy,'bob')));
 await assertSucceeds(getDocs(query(collection(bob,'groupInvites'),where('recipientId','==','bob'),where('status','==','pending'))));
 await assertFails(updateDoc(invite(bob,'bob'),{status:'accepted',respondedAt:serverTimestamp()}));
 await assertSucceeds(writeBatch(bob).update(invite(bob,'bob'),{status:'accepted',respondedAt:serverTimestamp()}).update(group(bob),{memberIds:arrayUnion('bob'),updatedAt:serverTimestamp()}).commit());
 await assertSucceeds(getDoc(group(bob)));
 await assertSucceeds(getDocs(query(collection(bob,'groups'),where('memberIds','array-contains','bob'))));
 // Old groups without a setting remain admin-only. The owner can enable
 // only name/description editing, not confer administrative powers.
 await assertFails(updateDoc(group(bob),{name:'Member change',updatedAt:serverTimestamp()}));
 await assertFails(updateDoc(group(bob),{memberEditInfo:true,updatedAt:serverTimestamp()}));
 await assertFails(updateDoc(group(alice),{memberEditInfo:'true',updatedAt:serverTimestamp()}));
 await assertFails(updateDoc(group(alice),{memberEditInfo:true,adminOnly:true,updatedAt:serverTimestamp()}));
 await assertSucceeds(updateDoc(group(alice),{memberEditInfo:true,updatedAt:serverTimestamp()}));
 await assertSucceeds(updateDoc(group(bob),{name:'Member change',description:'Member description',updatedAt:serverTimestamp()}));
 await assertFails(updateDoc(group(bob),{name:'',updatedAt:serverTimestamp()}));
 await assertFails(updateDoc(group(bob),{description:'x'.repeat(501),updatedAt:serverTimestamp()}));
 await assertFails(updateDoc(group(bob),{memberEditInfo:false,updatedAt:serverTimestamp()}));
 await assertFails(updateDoc(group(bob),{adminOnly:true,updatedAt:serverTimestamp()}));
 await assertFails(updateDoc(group(bob),{avatarKey:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.jpg',updatedAt:serverTimestamp()}));
 await assertFails(updateDoc(group(bob),{adminIds:arrayUnion('bob'),updatedAt:serverTimestamp()}));
 await assertFails(updateDoc(group(cathy),{name:'Outside change',updatedAt:serverTimestamp()}));
 await assertFails(updateDoc(group(alice),{memberEditInfo:deleteField(),updatedAt:serverTimestamp()}));
 await assertSucceeds(updateDoc(group(alice),{memberEditInfo:false,updatedAt:serverTimestamp()}));
 await assertFails(updateDoc(group(bob),{name:'Stale offline edit',updatedAt:serverTimestamp()}));
 await assertSucceeds(updateDoc(group(alice),{name:'Test group',description:'Local test',updatedAt:serverTimestamp()}));
 console.log('Group detail permissions: old default, owner enable/revoke, member field limits, outsider and stale writes denied.');

 const groupMute=(db,owner,id='demo-group')=>doc(db,'users',owner,'groupMutes',id);
 const muteData={groupId:'demo-group',updatedAt:serverTimestamp()};
 await assertSucceeds(setDoc(groupMute(bob,'bob'),muteData));
 await assertSucceeds(getDoc(groupMute(bob,'bob')));
 await assertSucceeds(getDocs(collection(bob,'users','bob','groupMutes')));
 await assertFails(getDoc(groupMute(alice,'bob')));
 await assertFails(getDocs(collection(alice,'users','bob','groupMutes')));
 await assertFails(setDoc(groupMute(alice,'bob'),muteData));
 await assertFails(setDoc(groupMute(cathy,'cathy'),muteData));
 await assertFails(setDoc(groupMute(unverified,'unverified'),muteData));
 await assertFails(setDoc(groupMute(bob,'bob','missing'),{groupId:'missing',updatedAt:serverTimestamp()}));
 await assertFails(setDoc(groupMute(bob,'bob'),{groupId:'other',updatedAt:serverTimestamp()}));
 await assertSucceeds(deleteDoc(groupMute(bob,'bob')));
 await assertSucceeds(setDoc(groupMute(bob,'bob'),muteData));
 // Private group read state: owner-only, independent of receipt settings.
 const groupRead=(db,owner,id='demo-group')=>doc(db,'users',owner,'groupReadStates',id);
 const readState=(readAt,forceUnread=false)=>({readAt,forceUnread,updatedAt:serverTimestamp()});
 const readStamp=Date.now()-1000;
 await assertSucceeds(setDoc(groupRead(bob,'bob'),readState(readStamp)));
 await assertSucceeds(getDocs(collection(bob,'users','bob','groupReadStates')));
 await assertFails(getDoc(groupRead(alice,'bob')));
 await assertFails(getDocs(collection(alice,'users','bob','groupReadStates')));
 await assertFails(setDoc(groupRead(alice,'bob'),readState(readStamp)));
 await assertFails(setDoc(groupRead(cathy,'cathy'),readState(readStamp)));
 await assertFails(setDoc(groupRead(unverified,'unverified'),readState(readStamp)));
 await assertFails(setDoc(groupRead(bob,'bob','missing'),readState(readStamp)));
 await assertFails(setDoc(groupRead(bob,'bob'),readState(readStamp-1)));
 await assertFails(setDoc(groupRead(bob,'bob'),readState(Date.now()+60000)));
 await assertFails(setDoc(groupRead(bob,'bob'),{...readState(readStamp),other:true}));
 await assertSucceeds(setDoc(groupRead(bob,'bob'),readState(readStamp,true)));
 const bobOther=env.authenticatedContext('bob',{email_verified:true}).firestore();
 if((await getDoc(groupRead(bobOther,'bob'))).data().forceUnread!==true)throw Error('Group unread did not sync');
 await assertSucceeds(setDoc(groupRead(bobOther,'bob'),readState(readStamp,false)));
 if((await getDoc(groupRead(bob,'bob'))).data().forceUnread!==false)throw Error('Group read did not sync');
 console.log('Group private read state: account isolation, monotonicity and cross-device read/unread passed.');
 console.log('Group mute regression: verified owner and current group membership, admin cannot inspect, independent owner deletion passed.');
 const poll=(db,id)=>doc(db,'groups','demo-group','polls',id);
 const pollData=(uid)=>({question:'Which day?',options:['Monday','Tuesday'],createdBy:uid,createdAt:serverTimestamp(),closed:false,votes:{}});
 await assertSucceeds(setDoc(poll(alice,'one'),pollData('alice')));
 await assertSucceeds(setDoc(poll(bob,'two'),pollData('bob')));
 await assertFails(setDoc(poll(cathy,'outside'),pollData('cathy')));
 await assertFails(setDoc(poll(bob,'forged'),pollData('alice')));
 await assertFails(setDoc(poll(bob,'bad-option'),{...pollData('bob'),options:['Monday',10]}));
 await assertFails(setDoc(poll(bob,'duplicate'),{...pollData('bob'),options:['Monday','Monday']}));
 await assertFails(setDoc(poll(bob,'preset-vote'),{...pollData('bob'),votes:{alice:0}}));
 await assertFails(setDoc(poll(bob,'long'),{...pollData('bob'),question:'x'.repeat(201)}));
 await assertSucceeds(getDoc(poll(bob,'one')));
 await assertSucceeds(getDocs(query(collection(bob,'groups','demo-group','polls'),orderBy('createdAt','desc'),limit(20))));
 await assertFails(getDocs(collection(bob,'groups','demo-group','polls')));
 await assertFails(getDoc(poll(cathy,'one')));
 await assertFails(getDoc(poll(guest,'one')));
 await assertFails(updateDoc(poll(cathy,'one'),{'votes.cathy':0}));
 await assertFails(updateDoc(poll(bob,'one'),{'votes.alice':0}));
 await assertFails(updateDoc(poll(bob,'one'),{'votes.bob':2}));
 await assertFails(updateDoc(poll(bob,'one'),{'votes.bob':0.5}));
 await assertSucceeds(updateDoc(poll(alice,'one'),{'votes.alice':0}));
 await assertSucceeds(updateDoc(poll(bob,'one'),{'votes.bob':1}));
 await assertSucceeds(updateDoc(poll(bob,'one'),{'votes.bob':0}));
 const tally=(await getDoc(poll(alice,'one'))).data().votes;
 if(tally.alice!==0||tally.bob!==0||Object.keys(tally).length!==2)throw Error('Poll votes did not preserve independent member choices');
 await assertSucceeds(updateDoc(poll(bob,'one'),{'votes.bob':deleteField()}));
 await assertFails(updateDoc(poll(bob,'one'),{question:'Tampered'}));
 await assertFails(updateDoc(poll(bob,'one'),{closed:true,closedAt:serverTimestamp()}));
 await assertSucceeds(updateDoc(poll(alice,'one'),{closed:true,closedAt:serverTimestamp()}));
 await assertFails(updateDoc(poll(bob,'one'),{'votes.bob':1}));
 await assertFails(updateDoc(poll(alice,'one'),{closed:false,closedAt:deleteField()}));
 await assertFails(deleteDoc(poll(alice,'one')));
 await assertSucceeds(updateDoc(poll(bob,'two'),{closed:true,closedAt:serverTimestamp()}));
 await assertSucceeds(setDoc(poll(alice,'open'),pollData('alice')));
 const avatar='12345678-1234-1234-1234-123456789abc.png';
 await assertSucceeds(updateDoc(group(alice),{avatarKey:avatar,updatedAt:serverTimestamp()}));
 await assertFails(updateDoc(group(bob),{avatarKey:'',updatedAt:serverTimestamp()}));
 await assertFails(updateDoc(group(cathy),{avatarKey:avatar,updatedAt:serverTimestamp()}));
 await assertFails(updateDoc(group(alice),{avatarKey:'https://example.test/pic.jpg',updatedAt:serverTimestamp()}));
 await assertSucceeds(updateDoc(group(alice),{avatarKey:'',updatedAt:serverTimestamp()}));
 console.log('Group avatar rules regression: admin pointer updates, no foreign URI, non-admin denial passed.');
 const event=(db,key)=>doc(db,'groups','demo-group','events',key);
 const eventData=uid=>({title:'Meetup',description:'Test',location:'Hall',startAt:Date.now()+3600000,createdBy:uid,createdAt:serverTimestamp(),cancelled:false,rsvps:{}});
 await assertSucceeds(setDoc(event(alice,'one'),eventData('alice')));
 await assertFails(setDoc(event(bob,'past'),{...eventData('bob'),startAt:Date.now()-1000}));
 await assertFails(setDoc(event(bob,'long'),{...eventData('bob'),startAt:Date.now()+366*86400000}));
 await assertFails(setDoc(event(bob,'forged'),eventData('alice')));
 await assertFails(setDoc(event(cathy,'outside'),eventData('cathy')));
 await assertFails(setDoc(event(bob,'preset'),{...eventData('bob'),rsvps:{alice:'going'}}));
 await assertSucceeds(getDoc(event(bob,'one')));
 await assertSucceeds(getDocs(query(collection(bob,'groups','demo-group','events'),orderBy('createdAt','desc'),limit(20))));
 await assertFails(getDocs(collection(bob,'groups','demo-group','events')));
 await assertFails(getDoc(event(cathy,'one')));
 await assertFails(updateDoc(event(bob,'one'),{'rsvps.alice':'going'}));
 await assertFails(updateDoc(event(bob,'one'),{'rsvps.bob':'forged'}));
 await assertFails(updateDoc(event(cathy,'one'),{'rsvps.cathy':'going'}));
 await assertSucceeds(updateDoc(event(alice,'one'),{'rsvps.alice':'going'}));
 await assertSucceeds(updateDoc(event(bob,'one'),{'rsvps.bob':'maybe'}));
 const attendance=(await getDoc(event(alice,'one'))).data().rsvps;
 if(attendance.alice!=='going'||attendance.bob!=='maybe')throw Error('Independent RSVP integrity failed');
 await assertSucceeds(updateDoc(event(bob,'one'),{'rsvps.bob':deleteField()}));
 await assertFails(updateDoc(event(bob,'one'),{title:'Tampered'}));
 await assertFails(updateDoc(event(bob,'one'),{cancelled:true,cancelledAt:serverTimestamp()}));
 await assertSucceeds(updateDoc(event(alice,'one'),{cancelled:true,cancelledAt:serverTimestamp()}));
 await assertFails(updateDoc(event(bob,'one'),{'rsvps.bob':'going'}));
 await assertFails(updateDoc(event(alice,'one'),{cancelled:false,cancelledAt:deleteField()}));
 await assertFails(deleteDoc(event(alice,'one')));
 await assertSucceeds(setDoc(event(alice,'open'),eventData('alice')));
 await env.withSecurityRulesDisabled(async ctx=>setDoc(event(ctx.firestore(),'past'),{...eventData('alice'),startAt:Date.now()-1000}));
 await assertFails(updateDoc(event(bob,'past'),{'rsvps.bob':'going'}));
 const upcomingAt=Date.now();
 const announcement=(db,key)=>doc(db,'groups','demo-group','announcements',key);
 const announcementData=uid=>({title:'Important update',body:'Synthetic meeting notice',createdBy:uid,createdAt:serverTimestamp(),archived:false});
 await assertSucceeds(setDoc(announcement(alice,'one'),announcementData('alice')));
 await assertSucceeds(getDoc(announcement(bob,'one')));
 await assertFails(getDoc(announcement(cathy,'one')));
 await assertFails(getDoc(announcement(guest,'one')));
 await assertFails(getDoc(announcement(unverified,'one')));
 await assertFails(setDoc(announcement(bob,'member-post'),announcementData('bob')));
 await assertFails(setDoc(announcement(alice,'forged'),announcementData('bob')));
 await assertFails(setDoc(announcement(alice,'long'),{...announcementData('alice'),body:'x'.repeat(2001)}));
 await assertFails(updateDoc(announcement(bob,'one'),{archived:true,archivedAt:serverTimestamp(),archivedBy:'bob'}));
 await assertFails(updateDoc(announcement(alice,'one'),{body:'Changed'}));
 await assertFails(updateDoc(announcement(alice,'one'),{archived:true,archivedAt:serverTimestamp(),archivedBy:'bob'}));
 await assertSucceeds(updateDoc(announcement(alice,'one'),{archived:true,archivedAt:serverTimestamp(),archivedBy:'alice'}));
 await assertFails(updateDoc(announcement(alice,'one'),{archived:false}));
 await assertFails(deleteDoc(announcement(alice,'one')));
 for(let i=0;i<21;i++)await assertSucceeds(setDoc(announcement(alice,'page-'+i),announcementData('alice')));
 const announcementPath=db=>collection(db,'groups','demo-group','announcements');
 const announcementQuery=db=>query(announcementPath(db),orderBy('createdAt','desc'),limit(20));
 const firstAnnouncements=await assertSucceeds(getDocs(announcementQuery(bob)));
 if(firstAnnouncements.size!==20)throw Error('Announcement page incorrect');
 const olderAnnouncements=await assertSucceeds(getDocs(query(announcementPath(bob),orderBy('createdAt','desc'),startAfter(firstAnnouncements.docs.at(-1)),limit(20))));
 if(olderAnnouncements.size!==2)throw Error('Announcement history cursor incorrect');
 await assertFails(getDocs(announcementPath(bob)));
 await assertFails(getDocs(query(announcementPath(bob),limit(21))));
 await assertFails(getDocs(announcementQuery(cathy)));
 console.log('Group announcements regression: current members, admin-only immutable publishing and archival, bounded 20-plus-2 history passed.');
 const eventPath=db=>collection(db,'groups','demo-group','events');
 const nearestId='nearest-early-created';
 await assertSucceeds(setDoc(event(alice,nearestId),{...eventData('alice'),startAt:upcomingAt+120000}));
 // More than one page of future events, including cancelled entries, must never hide the nearest active event.
 for(let i=0;i<27;i++){
  const key='later-'+i;
  await assertSucceeds(setDoc(event(alice,key),{...eventData('alice'),startAt:upcomingAt+7200000+i*60000}));
  if(i%5===0)await assertSucceeds(updateDoc(event(alice,key),{cancelled:true,cancelledAt:serverTimestamp()}));
 }
 const upcomingQuery=db=>query(eventPath(db),where('cancelled','==',false),where('startAt','>',upcomingAt),orderBy('startAt','asc'),limit(20));
 const nextEvents=await assertSucceeds(getDocs(upcomingQuery(bob)));
 if(nextEvents.docs[0]?.id!==nearestId||nextEvents.docs.some(d=>d.data().cancelled)||nextEvents.size>20)throw Error('Nearest active event vanished or query included cancelled records');
 const laterEvents=await assertSucceeds(getDocs(query(eventPath(bob),where('cancelled','==',false),where('startAt','>',upcomingAt),orderBy('startAt','asc'),startAfter(nextEvents.docs.at(-1)),limit(20))));
 if(!laterEvents.size||laterEvents.docs.some(d=>nextEvents.docs.some(previous=>previous.id===d.id)))throw Error('Event cursor overlap');
 await assertSucceeds(updateDoc(event(bob,nearestId),{'rsvps.bob':'going'}));
 await assertFails(getDocs(upcomingQuery(cathy)));
 const cancelledEvents=await assertSucceeds(getDocs(query(eventPath(bob),orderBy('cancelledAt','desc'),limit(20))));
 if(!cancelledEvents.size||cancelledEvents.docs.some(d=>!d.data().cancelled))throw Error('Cancelled history mismatch');
 const pastEvents=await assertSucceeds(getDocs(query(eventPath(bob),where('startAt','<=',upcomingAt),orderBy('startAt','desc'),limit(20))));
 if(!pastEvents.docs.some(d=>d.id==='past'))throw Error('Past event missing');
 console.log('Group event ordering regression: nearest active event survives newer event overflow; bounded history and membership passed.');



 const sendGroup=(db,sender,key,text)=>writeBatch(db).set(groupMessage(db,key),{senderId:sender,text,createdAt:serverTimestamp()}).update(group(db),{lastMessageText:text,lastMessageId:key,lastMessageAt:serverTimestamp(),updatedAt:serverTimestamp()}).commit();
 const sendGroupOrigin=(db,sender,key,origin)=>writeBatch(db).set(groupMessage(db,key),{senderId:sender,text:'Origin test',createdAt:serverTimestamp()}).update(group(db),{lastMessageText:'Origin test',lastMessageId:key,lastMessageOrigin:origin,lastMessageAt:serverTimestamp(),updatedAt:serverTimestamp()}).commit();
 await assertFails(sendGroupOrigin(bob,'bob','forge-origin',{id:'forge-origin',senderId:'alice'}));
 await assertFails(sendGroupOrigin(bob,'bob','forge-id',{id:'other',senderId:'bob'}));
 await assertSucceeds(sendGroupOrigin(bob,'bob','origin',{id:'origin',senderId:'bob'}));
 await assertFails(updateDoc(group(alice),{lastMessageOrigin:{id:'origin',senderId:'alice'},updatedAt:serverTimestamp()}));
 await assertSucceeds(sendGroup(bob,'bob','one','Hi group'));
 const mixedOrigin=(await getDoc(group(bob))).data();
 if(mixedOrigin.lastMessageOrigin.id===mixedOrigin.lastMessageId||mixedOrigin.lastMessageId!=='one')throw Error('Mixed client origin must become stale');

 const groupPin=db=>doc(db,'groups','demo-group','pins','current');
 await assertSucceeds(setDoc(groupPin(alice),pinData('one','alice')));
 await assertSucceeds(getDoc(groupPin(bob)));
 await assertFails(getDoc(groupPin(cathy)));
 await assertFails(setDoc(groupPin(bob),pinData('one','bob')));
 await assertFails(deleteDoc(groupPin(bob)));
 await assertFails(setDoc(groupPin(alice),pinData('nonexistent','alice')));
 await assertFails(setDoc(groupPin(alice),pinData('one','bob')));
 await assertFails(setDoc(groupPin(alice),{...pinData('one','alice'),text:'copied'}));
 await assertFails(updateDoc(group(bob),{memberPinMessages:true,updatedAt:serverTimestamp()}));
 await assertFails(updateDoc(group(alice),{memberPinMessages:'true',updatedAt:serverTimestamp()}));
 await assertFails(updateDoc(group(alice),{memberPinMessages:true,memberEditInfo:true,updatedAt:serverTimestamp()}));
 await assertSucceeds(updateDoc(group(alice),{memberPinMessages:true,updatedAt:serverTimestamp()}));
 await assertSucceeds(setDoc(groupPin(bob),pinData('one','bob')));
 await assertFails(setDoc(groupPin(bob),pinData('missing','bob')));
 await assertFails(setDoc(groupPin(cathy),pinData('one','cathy')));
 await assertSucceeds(deleteDoc(groupPin(bob)));
 await assertSucceeds(setDoc(groupPin(bob),pinData('one','bob')));
 await assertFails(updateDoc(group(bob),{memberPinMessages:false,updatedAt:serverTimestamp()}));
 await assertFails(updateDoc(group(alice),{memberPinMessages:deleteField(),updatedAt:serverTimestamp()}));
 await assertSucceeds(updateDoc(group(alice),{memberPinMessages:false,updatedAt:serverTimestamp()}));
 await assertFails(deleteDoc(groupPin(bob)));
 await assertFails(setDoc(groupPin(bob),pinData('one','bob')));
 await assertSucceeds(setDoc(groupPin(alice),pinData('one','alice')));
 console.log('Group pin permission: owner-only exact setting, verified member pin/unpin, outsider and stale permission denial passed.');
 await assertSucceeds(getDoc(groupMessage(alice,'one')));
 await assertFails(getDoc(groupMessage(cathy,'one')));
 await assertSucceeds(updateDoc(groupMessage(alice,'one'),{'reactions.alice':'🔥'}));
 await assertFails(updateDoc(groupMessage(bob,'one'),{'reactions.alice':'❤️'}));
 await assertFails(updateDoc(groupMessage(cathy,'one'),{'reactions.cathy':'👍'}));
 await assertSucceeds(updateDoc(groupMessage(alice,'one'),{'reactions.alice':deleteField()}));
 const replyGroup=(key,replyToId)=>writeBatch(alice).set(groupMessage(alice,key),{senderId:'alice',text:'Reply',replyToId,createdAt:serverTimestamp()}).update(group(alice),{lastMessageText:'Reply',lastMessageId:key,lastMessageAt:serverTimestamp(),updatedAt:serverTimestamp()}).commit();
 await assertFails(replyGroup('invalid-reply','missing'));
 await assertSucceeds(replyGroup('valid-reply','one'));
 const groupReport=(db,key)=>doc(db,'groups','demo-group','reports',key);
 const reportData=(messageId,reporterUid,reportedUid)=>({messageId,reporterUid,reportedUid,reason:'Spam or scam',status:'pending',createdAt:serverTimestamp()});
 const sendGroupReport=(db,key,data)=>writeBatch(db).set(doc(db,'users',data.reporterUid,'settings','groupReportRate'),{groupId:'demo-group',reportId:key,lastAt:serverTimestamp()}).set(groupReport(db,key),data).commit();
 await assertSucceeds(sendGroupReport(alice,'one__alice',reportData('one','alice','bob')));
 await assertSucceeds(sendGroupReport(bob,'valid-reply__bob',reportData('valid-reply','bob','alice')));
 await assertSucceeds(getDoc(groupReport(bob,'valid-reply__bob')));
 await assertSucceeds(getDoc(groupReport(alice,'valid-reply__bob')));
 await assertFails(getDoc(groupReport(bob,'one__alice')));
 await assertFails(getDoc(groupReport(cathy,'valid-reply__bob')));
 await assertFails(getDoc(groupReport(guest,'valid-reply__bob')));
 await assertFails(sendGroupReport(bob,'one__bob',reportData('one','bob','bob')));
 await assertFails(sendGroupReport(bob,'forged__bob',reportData('forged','bob','alice')));
 await assertFails(sendGroupReport(bob,'valid-reply__other',reportData('valid-reply','bob','alice')));
 await assertFails(sendGroupReport(bob,'valid-reply__bob',reportData('valid-reply','bob','alice')));
 await assertFails(sendGroupReport(cathy,'valid-reply__cathy',reportData('valid-reply','cathy','alice')));
 await assertFails(updateDoc(groupReport(bob,'valid-reply__bob'),{status:'dismissed',reviewedBy:'bob',reviewedAt:serverTimestamp()}));
 await assertFails(updateDoc(groupReport(alice,'valid-reply__bob'),{status:'reviewed',reviewedBy:'bob',reviewedAt:serverTimestamp()}));
 await assertFails(updateDoc(groupReport(alice,'valid-reply__bob'),{reason:'Other'}));
 const reportPath=db=>collection(db,'groups','demo-group','reports');
 await assertSucceeds(getDocs(query(reportPath(alice),where('status','==','pending'),limit(20))));
 await assertSucceeds(getDocs(query(reportPath(alice),orderBy('createdAt','desc'),limit(20))));
 await assertFails(getDocs(query(reportPath(bob),limit(20))));
 await assertFails(getDocs(reportPath(alice)));
 await assertSucceeds(updateDoc(groupReport(alice,'valid-reply__bob'),{status:'reviewed',reviewedBy:'alice',reviewedAt:serverTimestamp()}));
 await assertFails(updateDoc(groupReport(alice,'valid-reply__bob'),{status:'dismissed',reviewedBy:'alice',reviewedAt:serverTimestamp()}));
 await assertFails(deleteDoc(groupReport(alice,'valid-reply__bob')));
 if((await getDoc(groupMessage(alice,'valid-reply'))).data().text!=='Reply')throw Error('Report decision changed original message');
 console.log('Group reports regression: immutable exact-message reports, one per member/message, reporter/admin privacy and final verified decisions passed.');
 // Forwarded text is a new message, not a transferable private attachment or original identity.
 const forwardDirect=(db,sender,recipient,key,extra={})=>writeBatch(db).set(message(db,key),{senderId:sender,recipientId:recipient,text:'Forwarded QA text',forwarded:true,createdAt:serverTimestamp(),...extra}).update(thread(db),summary(sender,'Forwarded QA text',key)).commit();
 const forwardGroup=(db,sender,key,extra={})=>writeBatch(db).set(groupMessage(db,key),{senderId:sender,text:'Forwarded QA text',forwarded:true,createdAt:serverTimestamp(),...extra}).update(group(db),{lastMessageText:'Forwarded QA text',lastMessageId:key,lastMessageAt:serverTimestamp(),updatedAt:serverTimestamp()}).commit();
 await assertSucceeds(forwardDirect(alice,'alice','bob','direct-forward'));
 if((await getDoc(message(bob,'direct-forward'))).data().forwarded!==true)throw Error('Missing forwarded marker');
 await assertFails(forwardDirect(alice,'bob','alice','forged-forward'));
 await assertFails(forwardDirect(alice,'alice','bob','invalid-forward',{forwarded:'true'}));
 await assertFails(forwardDirect(alice,'alice','bob','reply-forward',{replyToId:'third'}));
 await assertFails(updateDoc(message(bob,'direct-forward'),{forwarded:false}));
 await assertSucceeds(forwardGroup(bob,'bob','group-forward'));
 await assertFails(forwardGroup(cathy,'cathy','outside-forward'));
 await assertFails(forwardGroup(bob,'bob','bad-forward',{forwarded:false}));
 await assertFails(forwardGroup(bob,'bob','quote-forward',{replyToId:'one'}));
 await assertFails(updateDoc(groupMessage(bob,'group-forward'),{forwarded:false}));
 console.log('Forwarding regression: actual direct/group messages, immutable label, destination permissions and invalid payloads passed.');
 // Group editing and retraction must be server-authorized and update the latest preview atomically.
 const editGroup=(db,key,text,latest=false)=>{
   const b=writeBatch(db).update(groupMessage(db,key),{text,editedAt:serverTimestamp()});
   if(latest)b.update(group(db),{lastMessageText:'Message edited',updatedAt:serverTimestamp()});return b.commit();
 };
 const retractGroup=(db,key,by,latest=false)=>{
   const b=writeBatch(db).update(groupMessage(db,key),{text:'',deletedAt:serverTimestamp(),deletedBy:by,reactions:{}});
   if(latest)b.update(group(db),{lastMessageText:'Message deleted',updatedAt:serverTimestamp()});return b.commit();
 };
 await assertFails(editGroup(alice,'group-forward','Not my message',true));
 await assertFails(editGroup(bob,'group-forward','Missing preview'));
 await assertSucceeds(editGroup(bob,'group-forward','Edited fixture',true));
 await assertSucceeds(editGroup(alice,'valid-reply','Older edited text'));
 await assertFails(retractGroup(cathy,'group-forward','cathy',true));
 await assertFails(retractGroup(bob,'valid-reply','bob'));
 await assertFails(retractGroup(alice,'group-forward','bob',true));
 await assertSucceeds(retractGroup(alice,'group-forward','alice',true));
 const mod=(await getDoc(groupMessage(bob,'group-forward'))).data();
 if(mod.text!==''||mod.deletedBy!=='alice'||!mod.deletedAt)throw Error('Missing moderation tombstone');
 await assertFails(editGroup(bob,'group-forward','Resurrect',true));
 await assertFails(setDoc(groupPin(alice),pinData('group-forward','alice')));
 await assertFails(updateDoc(groupMessage(bob,'group-forward'),{'reactions.bob':'👍'}));
 await assertFails(replyGroup('deleted-target-reply','group-forward'));
 await assertSucceeds(sendGroup(bob,'bob','own-retract','Fixture'));
 await assertSucceeds(retractGroup(bob,'own-retract','bob',true));
 await env.withSecurityRulesDisabled(async ctx=>setDoc(groupMessage(ctx.firestore(),'old-message'),{senderId:'bob',text:'old',createdAt:new Date(Date.now()-49*60*60*1000)}));
 await assertFails(editGroup(bob,'old-message','too late'));
 await assertFails(retractGroup(alice,'old-message','alice'));
 await assertFails(updateDoc(group(alice),{lastMessageText:'Fake preview',updatedAt:serverTimestamp()}));
 console.log('Group message edit/delete regression: sender, admin, atomic previews, expiry and tombstones passed.');
 // Recipient snapshots and group presence cannot be fabricated by unrelated/other participants.
 const ackGroup=(db,key,sender,recipients)=>writeBatch(db).set(groupMessage(db,key),{senderId:sender,text:'Receipt fixture',recipientIds:recipients,createdAt:serverTimestamp()}).update(group(db),{lastMessageText:'Receipt fixture',lastMessageId:key,lastMessageAt:serverTimestamp(),updatedAt:serverTimestamp()}).commit();
 const groupPresence=(db,uid)=>doc(db,'groups','demo-group','presence',uid);
 await assertFails(ackGroup(alice,'missing-recipient','alice',[]));
 await assertFails(ackGroup(alice,'wrong-recipient','alice',['cathy']));
 await assertFails(ackGroup(cathy,'fast-group-outsider','cathy',['alice','bob']));
 await assertSucceeds(ackGroup(alice,'group-receipt','alice',['bob']));
 const groupStamp=(await getDoc(groupMessage(bob,'group-receipt'))).data().createdAt;
 await assertFails(setDoc(groupPresence(alice,'bob'),{deliveredAt:groupStamp,deliveredMessageId:'group-receipt'}));
 await assertFails(setDoc(groupPresence(cathy,'cathy'),{deliveredAt:groupStamp,deliveredMessageId:'group-receipt'}));
 await assertFails(setDoc(groupPresence(bob,'bob'),{deliveredAt:serverTimestamp(),deliveredMessageId:'group-receipt'}));
 await assertSucceeds(setDoc(groupPresence(bob,'bob'),{deliveredAt:groupStamp,deliveredMessageId:'group-receipt'}));
 await assertSucceeds(updateDoc(groupPresence(bob,'bob'),{readAt:groupStamp,readMessageId:'group-receipt'}));
 await assertSucceeds(getDocs(collection(alice,'groups','demo-group','presence')));
 await assertFails(getDocs(collection(cathy,'groups','demo-group','presence')));
 await assertFails(updateDoc(groupMessage(alice,'group-receipt'),{recipientIds:[]}));
 await assertSucceeds(setDoc(doc(bob,'users','bob','settings','privacy'),{readReceipts:false,updatedAt:serverTimestamp()}));
 await assertSucceeds(ackGroup(alice,'group-receipt-next','alice',['bob']));
 const nextGroupStamp=(await getDoc(groupMessage(bob,'group-receipt-next'))).data().createdAt;
 await assertFails(updateDoc(groupPresence(bob,'bob'),{readAt:nextGroupStamp,readMessageId:'group-receipt-next'}));
 await assertSucceeds(updateDoc(groupPresence(bob,'bob'),{deliveredAt:nextGroupStamp,deliveredMessageId:'group-receipt-next'}));
 await assertFails(updateDoc(groupPresence(bob,'bob'),{deliveredAt:groupStamp,deliveredMessageId:'group-receipt'}));
 await assertSucceeds(updateDoc(groupPresence(bob,'bob'),{typing:true,typingAt:serverTimestamp()}));
 await assertSucceeds(updateDoc(groupPresence(bob,'bob'),{typing:false,typingAt:serverTimestamp()}));
 await assertSucceeds(setDoc(doc(bob,'users','bob','settings','privacy'),{readReceipts:true,updatedAt:serverTimestamp()}));
 await assertSucceeds(advanceRead(bob,groupPresence(bob,'bob'),'group-receipt-next',nextGroupStamp));
 await assertSucceeds(advanceRead(bob,groupPresence(bob,'bob'),'group-receipt',groupStamp));
 actualRead=(await getDoc(groupPresence(alice,'bob'))).data();
 if(actualRead.readMessageId!=='group-receipt-next'||actualRead.deliveredMessageId!=='group-receipt-next'||actualRead.typing!==false)throw Error('Group read transaction regressed receipt or typing');
 console.log('Group delivery/read regression: original recipients, ownership, monotonic confirmations, privacy and typing passed.');
 await assertFails(updateDoc(group(bob),{adminIds:arrayUnion('bob'),updatedAt:serverTimestamp()}));
 await assertSucceeds(updateDoc(group(alice),{adminOnly:true,updatedAt:serverTimestamp()}));
 await assertFails(sendGroup(bob,'bob','two','Not an admin'));
 await assertFails(setDoc(poll(bob,'admin-only'),pollData('bob')));
 await assertFails(setDoc(event(bob,'admin-only'),eventData('bob')));
 await assertSucceeds(updateDoc(event(bob,'open'),{'rsvps.bob':'declined'}));
 await assertSucceeds(updateDoc(poll(bob,'open'),{'votes.bob':1}));
 await assertFails(forwardGroup(bob,'bob','admin-only-forward'));
 await assertFails(updateDoc(groupPresence(bob,'bob'),{typing:true,typingAt:serverTimestamp()}));
 await assertSucceeds(updateDoc(group(alice),{adminIds:arrayUnion('bob'),updatedAt:serverTimestamp()}));
 await assertFails(updateDoc(group(bob),{memberEditInfo:true,updatedAt:serverTimestamp()}));
 await assertFails(updateDoc(group(bob),{memberPinMessages:true,updatedAt:serverTimestamp()}));
 await assertSucceeds(updateDoc(group(bob),{description:'Admin edit',updatedAt:serverTimestamp()}));
 await assertSucceeds(sendGroup(bob,'bob','two','Admin now'));
 await assertSucceeds(setDoc(groupPin(bob),pinData('two','bob')));
 await assertSucceeds(deleteDoc(groupPin(alice)));
 await assertSucceeds(setDoc(groupPin(bob),pinData('one','bob')));
 await assertFails(updateDoc(group(bob),{memberIds:arrayRemove('alice'),adminIds:arrayRemove('alice'),updatedAt:serverTimestamp()}));
 await assertSucceeds(updateDoc(group(alice),{memberEditInfo:true,updatedAt:serverTimestamp()}));
 await assertSucceeds(updateDoc(group(alice),{memberPinMessages:true,updatedAt:serverTimestamp()}));
 await assertSucceeds(updateDoc(group(alice),{memberIds:arrayRemove('bob'),adminIds:arrayRemove('bob'),updatedAt:serverTimestamp()}));
 await assertFails(setDoc(groupRead(bob,'bob'),readState(Math.max(readStamp,Date.now()-1000))));
 await assertSucceeds(deleteDoc(groupRead(bob,'bob')));

 await assertFails(updateDoc(group(bob),{name:'Removed member edit',updatedAt:serverTimestamp()}));
 await assertSucceeds(updateDoc(group(alice),{memberEditInfo:false,updatedAt:serverTimestamp()}));
 await assertFails(getDoc(groupMessage(bob,'one')));
 await assertFails(getDoc(poll(bob,'open')));
 await assertFails(getDoc(event(bob,'open')));
 await assertFails(getDoc(announcement(bob,'one')));
 await assertFails(getDoc(groupReport(bob,'valid-reply__bob')));
 await assertFails(setDoc(groupMute(bob,'bob'),muteData));
 await assertSucceeds(deleteDoc(groupMute(bob,'bob')));
 await assertFails(getDocs(query(reportPath(bob),limit(20))));
 await assertFails(getDocs(announcementQuery(bob)));
 await assertFails(updateDoc(event(bob,'open'),{'rsvps.bob':'going'}));
 console.log('Group events regression: valid future schedule, member-only reads and RSVP ownership, cancellation and removed member denial passed.');
 await assertFails(updateDoc(poll(bob,'open'),{'votes.bob':0}));
 console.log('Group polls regression: actual member votes, independent keys, bounded queries, immutable questions and close permissions passed.');
 await assertFails(getDoc(groupPresence(bob,'bob')));
 await assertFails(getDoc(groupPin(bob)));
 await assertFails(deleteDoc(groupPin(bob)));
 console.log('Group pin regression: admin-only management, member read, forged pointers and removal passed.');
 await assertSucceeds(updateDoc(group(alice),{memberIds:[],adminIds:[],updatedAt:serverTimestamp()}));
 await assertFails(getDoc(groupMessage(alice,'one')));
 const empty=doc(alice,'groups','empty-group');await assertSucceeds(setDoc(empty,groupFields));await assertSucceeds(deleteDoc(empty));
 // Private group file ticket and group messages use the same destination-bound authorization.
 const mediaGroup=db=>doc(db,'groups','media-group');
 const mediaMsg=(db,id)=>doc(db,'groups','media-group','messages',id);
 await assertSucceeds(setDoc(mediaGroup(cathy),{...groupFields,ownerId:'cathy',memberIds:['cathy'],adminIds:['cathy']}));
 const ticketGroup=(db,uid,id)=>writeBatch(db).set(rate(db,uid),{lastAt:serverTimestamp(),ticketId:id}).set(ticket(db,uid,id),ticketData('group','media-group','media-group')).commit();
 await assertFails(ticketGroup(bob,'bob','outside-group'));
 await assertSucceeds(ticketGroup(cathy,'cathy','group-file'));
 const mediaMeta={ticketId:'group-file',name:'qa.txt',mime:'text/plain',size:4};
 const sendMedia=(db,key,meta,extra={})=>writeBatch(db).set(mediaMsg(db,key),{senderId:'cathy',text:'',recipientIds:[],attachment:meta,createdAt:serverTimestamp(),...extra}).update(mediaGroup(db),{lastMessageText:'Attachment: qa.txt',lastMessageAt:serverTimestamp(),lastMessageId:key,updatedAt:serverTimestamp()}).commit();
 await assertFails(sendMedia(cathy,'forged-file',{...mediaMeta,ticketId:'missing'}));
 await assertFails(sendMedia(cathy,'forwarded-file',mediaMeta,{forwarded:true}));
 await assertFails(sendMedia(cathy,'att_file-token',{...mediaMeta,ticketId:'file-token'},{forwarded:true}));
 await assertFails(sendMedia(cathy,'att_group-file',mediaMeta,{forwarded:'true'}));
 await assertSucceeds(sendMedia(cathy,'att_group-file',mediaMeta,{forwarded:true}));
 if((await getDoc(mediaMsg(cathy,'att_group-file'))).data().forwarded!==true)throw Error('Group forward marker missing');
 await assertFails(getDoc(mediaMsg(alice,'att_group-file')));
 await assertSucceeds(getDoc(mediaMsg(cathy,'att_group-file')));
 const change=writeBatch(cathy).update(mediaMsg(cathy,'att_group-file'),{text:'',deletedAt:serverTimestamp(),deletedBy:'cathy',reactions:{},attachment:deleteField()}).update(mediaGroup(cathy),{lastMessageText:'Message deleted',updatedAt:serverTimestamp()});
 await assertSucceeds(change.commit());
 if((await getDoc(mediaMsg(cathy,'att_group-file'))).data().attachment)throw Error('Private attachment remained on tombstone');
 console.log('Group attachment regression: scoped tickets, nonmember denial, immutable metadata and retraction passed.');
 const qOwner='qa-group-owner',qSender='qa-group-sender',qJoin='qa-group-new',qGroup='qa-attachment-group';
 const qdb=env.authenticatedContext(qSender,{email_verified:true}).firestore();
 const qOwnerDb=env.authenticatedContext(qOwner,{email_verified:true}).firestore();
 const qJoinDb=env.authenticatedContext(qJoin,{email_verified:true}).firestore();
 const qRef=db=>doc(db,'groups',qGroup);
 const qMsg=(db,key)=>doc(db,'groups',qGroup,'messages','att_'+key);
 await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore();
  for(const uid of [qOwner,qSender,qJoin])await setDoc(doc(db,'users',uid),{uid,displayName:'synthetic'});
  await setDoc(qRef(db),{...groupFields,ownerId:qOwner,memberIds:[qOwner,qSender],adminIds:[qOwner],adminOnly:false});
  await setDoc(doc(db,'usernames','qowner'),{uid:qOwner,username:'qowner'});
 });
 const qTicket=key=>writeBatch(qdb).set(rate(qdb,qSender),{lastAt:serverTimestamp(),ticketId:key}).set(ticket(qdb,qSender,key),ticketData('group',qGroup,qGroup)).commit();
 const qSend=(key,caption,expected,forwarded=false,mentionBindings=[])=>runTransaction(qdb,async tx=>{
  const ref=qMsg(qdb,key),group=await tx.get(qRef(qdb)),g=group.data();
  const prior=await tx.get(ref);
  if(prior.exists()){
   if(prior.data().senderId===qSender&&prior.data().attachment?.ticketId===key&&(!forwarded||prior.data().forwarded===true))return;
   throw Error('Conflicting attachment');
  }
  if(expected.length!==g.memberIds.length||!expected.every(id=>g.memberIds.includes(id)))throw Error('Group membership changed');
  tx.set(ref,{senderId:qSender,text:caption,recipientIds:g.memberIds.filter(id=>id!==qSender),attachment:{ticketId:key,name:'qa.txt',mime:'text/plain',size:4},...(forwarded?{forwarded:true}:{}),...(mentionBindings.length?{mentionBindings}:{}),createdAt:serverTimestamp()});
  tx.update(qRef(qdb),{lastMessageText:caption||'Attachment: qa.txt',lastMessageAt:serverTimestamp(),lastMessageId:'att_'+key,...(forwarded?{lastMessageOrigin:{id:'att_'+key,senderId:qSender}}:{}),updatedAt:serverTimestamp()});
 });
 await assertSucceeds(qTicket('q-first'));
 await assertFails(qTicket('q-too-fast'));
 await assertSucceeds(qSend('q-first','First group caption @qowner',[qOwner,qSender],false,[{handle:'qowner',uid:qOwner}]));
 await new Promise(resolve=>setTimeout(resolve,3300));
 await assertSucceeds(qTicket('q-second'));
 await env.withSecurityRulesDisabled(async ctx=>updateDoc(qRef(ctx.firestore()),{memberIds:[qOwner,qSender,qJoin]}));
 let stopped=false;
 try{await qSend('q-second','',[qOwner,qSender])}catch(error){stopped=String(error).includes('Group membership changed')}
 if(!stopped||(await getDoc(qMsg(qdb,'q-second'))).exists())throw Error('Stale group queue did not stop');
 await assertSucceeds(updateDoc(qRef(qOwnerDb),{adminOnly:true,updatedAt:serverTimestamp()}));
 await assertFails(qSend('q-second','',[qOwner,qSender,qJoin]));
 await assertSucceeds(updateDoc(qRef(qOwnerDb),{adminOnly:false,updatedAt:serverTimestamp()}));
 await assertSucceeds(qSend('q-second','',[qOwner,qSender,qJoin]));
 const latestBefore=(await getDoc(qRef(qdb))).data();
 await assertSucceeds(qSend('q-first','First group caption',[qOwner,qSender,qJoin]));
 const latestAfter=(await getDoc(qRef(qdb))).data();
 if(latestAfter.lastMessageId!=='att_q-second'||!latestAfter.lastMessageAt.isEqual(latestBefore.lastMessageAt))throw Error('Retry changed group summary');
 const first=(await assertSucceeds(getDoc(qMsg(qOwnerDb,'q-first')))).data();
 const second=(await assertSucceeds(getDoc(qMsg(qJoinDb,'q-second')))).data();
 const groupQueueDocs=await assertSucceeds(getDocs(collection(qOwnerDb,'groups',qGroup,'messages')));
 if(groupQueueDocs.docs.length!==2||first.text!=='First group caption @qowner'||first.mentionBindings?.[0]?.uid!==qOwner||second.text!==''||first.recipientIds.join(',')!==qOwner||second.recipientIds.join(',')!==qOwner+','+qJoin)throw Error('Queued group recipients, caption or message count incorrect');
 // R104: separate paced destination-bound tickets, true forwarding markers,
 // exact retry, and no overwritten latest-row summary.
 const recipients=[qOwner,qSender,qJoin];
 await new Promise(resolve=>setTimeout(resolve,3300));
 await assertSucceeds(qTicket('forward-copy-one'));
 await assertSucceeds(qSend('forward-copy-one','Original first caption',recipients,true));
 await new Promise(resolve=>setTimeout(resolve,3300));
 await assertSucceeds(qTicket('forward-copy-two'));
 await assertSucceeds(qSend('forward-copy-two','Original second caption',recipients,true));
 await assertSucceeds(qSend('forward-copy-one','Original first caption',recipients,true));
 const f1=(await assertSucceeds(getDoc(qMsg(qOwnerDb,'forward-copy-one')))).data();
 const f2=(await assertSucceeds(getDoc(qMsg(qOwnerDb,'forward-copy-two')))).data();
 const forwardedGroup=(await getDoc(qRef(qdb))).data();
 if(f1.forwarded!==true||f2.forwarded!==true||f1.text!=='Original first caption'||f2.text!=='Original second caption'||f1.attachment.ticketId===f2.attachment.ticketId||forwardedGroup.lastMessageOrigin.id!=='att_forward-copy-two'||(await getDocs(collection(qOwnerDb,'groups',qGroup,'messages'))).size!==4)throw Error('Multi-file forwarding duplicate or metadata mismatch');
 await assertFails(getDoc(qMsg(bob,'forward-copy-two')));
 console.log('Multi-file forwarding: paced distinct scoped tickets, captions, two true markers, retry and outsider denial passed.');
 await assertFails(getDoc(qMsg(bob,'q-first')));
 // R165: a server-only check may confirm an older sent file with its original
 // recipient and mention identities even after another member joins or
 // posting rights change. It must never create or rewrite a message.
 await assertSucceeds(updateDoc(qRef(qOwnerDb),{adminOnly:true,updatedAt:serverTimestamp()}));
 const qParentConfirmed=await assertSucceeds(getDocFromServer(qRef(qdb)));
 const qFileConfirmed=await assertSucceeds(getDocFromServer(qMsg(qdb,'q-first')));
 if(qParentConfirmed.metadata.fromCache||qFileConfirmed.metadata.hasPendingWrites||qFileConfirmed.data().recipientIds.join(',')!==qOwner||qFileConfirmed.data().mentionBindings[0].uid!==qOwner||qFileConfirmed.data().attachment.ticketId!=='q-first')throw Error('Group exact file recovery mismatch');
 const qMissing=await assertSucceeds(getDocFromServer(qMsg(qdb,'missing-file')));
 if(qMissing.exists())throw Error('Absent group file falsely present');
 await assertFails(getDocFromServer(qMsg(bob,'q-first')));
 await assertFails(getDocFromServer(qMsg(guest,'q-first')));
 await assertSucceeds(updateDoc(qRef(qOwnerDb),{adminOnly:false,updatedAt:serverTimestamp()}));
 await assertSucceeds(updateDoc(qMsg(qdb,'q-first'),{text:'',deletedAt:serverTimestamp(),deletedBy:qSender,reactions:{},attachment:deleteField(),mentionBindings:deleteField()}));
 const qRetracted=await assertSucceeds(getDocFromServer(qMsg(qdb,'q-first')));
 if(!qRetracted.data().deletedAt||qRetracted.data().attachment)throw Error('Retracted group file wrongly available');
 await assertSucceeds(updateDoc(qRef(qOwnerDb),{memberIds:arrayRemove(qSender),updatedAt:serverTimestamp()}));
 await assertFails(getDocFromServer(qRef(qdb)));
 await assertFails(getDocFromServer(qMsg(qdb,'q-first')));
 console.log('R165 group file recovery: exact server recipients/mentions, changed posting rights, missing/retracted and removed-member denial passed.');
 console.log('Queued group files: rate guard, changed membership stop, admin-only deny, immutable recipients, idempotent retry and removed member denial passed.');

 console.log('Group regression: invitation-only admission, role enforcement, real group messages and immediate removal passed.');
 // Private call signaling: an established direct conversation, rate-bound offer, receiver-only answer, terminal SDP removal.
 const call=(db,key)=>doc(db,'calls',key);
 const callRate=(db,uid)=>doc(db,'users',uid,'settings','callRate');
 const offerCall=(db,key,caller,callee,threadId=id)=>writeBatch(db).set(callRate(db,caller),{lastAt:serverTimestamp(),callId:key}).set(call(db,key),{callerId:caller,calleeId:callee,conversationId:threadId,kind:'voice',state:'ringing',offer:'v=0 fixture',createdAt:serverTimestamp()}).commit();
 await assertFails(offerCall(cathy,'not-established','cathy','alice','alice__cathy'));
 await assertFails(offerCall(alice,'forged-caller','bob','alice'));
 await assertSucceeds(offerCall(alice,'call-one','alice','bob'));
 await assertFails(offerCall(alice,'call-rate-limit','alice','bob'));
 await assertFails(getDoc(call(cathy,'call-one')));
 await assertSucceeds(getDoc(call(bob,'call-one')));
 await assertFails(updateDoc(call(alice,'call-one'),{callerConnectedAt:serverTimestamp()}));
 await assertSucceeds(getDocs(query(collection(bob,'calls'),where('calleeId','==','bob'),where('state','==','ringing'))));
 await assertFails(getDocs(query(collection(cathy,'calls'),where('calleeId','==','bob'),where('state','==','ringing'))));
 await assertFails(updateDoc(call(alice,'call-one'),{state:'accepted',answer:'forged',answeredAt:serverTimestamp()}));
 await assertSucceeds(updateDoc(call(bob,'call-one'),{state:'accepted',answer:'v=0 answer fixture',answeredAt:serverTimestamp()}));
 await assertFails(updateDoc(call(bob,'call-one'),{offer:'tampered'}));
 await assertFails(updateDoc(call(alice,'call-one'),{calleeConnectedAt:serverTimestamp()}));
 await assertFails(updateDoc(call(cathy,'call-one'),{callerConnectedAt:serverTimestamp()}));
 await assertSucceeds(updateDoc(call(alice,'call-one'),{callerConnectedAt:serverTimestamp()}));
 await assertFails(updateDoc(call(alice,'call-one'),{callerConnectedAt:serverTimestamp()}));
 await assertSucceeds(updateDoc(call(bob,'call-one'),{calleeConnectedAt:serverTimestamp()}));
 const outgoingHistory=await assertSucceeds(getDocs(query(collection(alice,'calls'),where('callerId','==','alice'),orderBy('createdAt','desc'),limit(40))));
 const incomingHistory=await assertSucceeds(getDocs(query(collection(bob,'calls'),where('calleeId','==','bob'),orderBy('createdAt','desc'),limit(40))));
 if(outgoingHistory.docs[0]?.id!=='call-one'||incomingHistory.docs[0]?.id!=='call-one')throw Error('Actual call missing from participant history');
 await assertFails(getDocs(query(collection(cathy,'calls'),where('calleeId','==','bob'),orderBy('createdAt','desc'),limit(40))));
 await assertFails(updateDoc(call(alice,'call-one'),{state:'ended',endedAt:serverTimestamp()}));
 await assertSucceeds(updateDoc(call(alice,'call-one'),{state:'ended',endedAt:serverTimestamp(),offer:deleteField(),answer:deleteField()}));
 const ended=(await getDoc(call(bob,'call-one'))).data();
 if(ended.offer||ended.answer||ended.state!=='ended'||!ended.callerConnectedAt||!ended.calleeConnectedAt)throw Error('Call signal or connection history was not correctly retained');
 await assertFails(updateDoc(call(bob,'call-one'),{calleeConnectedAt:serverTimestamp()}));
 await assertFails(updateDoc(call(bob,'call-one'),{state:'accepted',answer:'reopened',answeredAt:serverTimestamp()}));
 await env.withSecurityRulesDisabled(async ctx=>setDoc(call(ctx.firestore(),'expired-call'),{callerId:'alice',calleeId:'bob',conversationId:id,kind:'video',state:'ringing',offer:'fixture',createdAt:new Date(Date.now()-100000)}));
 await assertFails(updateDoc(call(bob,'expired-call'),{state:'accepted',answer:'late',answeredAt:serverTimestamp()}));
 await assertSucceeds(updateDoc(call(bob,'expired-call'),{state:'declined',endedAt:serverTimestamp(),offer:deleteField()}));
 // Equal timestamp on both directions, including exact nanoseconds and ID
 // tie-breaking: reproduce the two participant queries with the global cursor.
 const historyStamp=new Timestamp(1700000000,123456789);
 await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore(), batch=writeBatch(db);
  for(let i=0;i<84;i++){
   const incoming=i%2===0;
   batch.set(call(db,'history-page-'+String(i).padStart(3,'0')),{callerId:incoming?'bob':'alice',calleeId:incoming?'alice':'bob',conversationId:id,kind:'voice',state:'ended',createdAt:historyStamp});
  }
  batch.set(call(db,'history-page-outsider'),{callerId:'bob',calleeId:'cathy',conversationId:'bob__cathy',kind:'voice',state:'ended',createdAt:historyStamp});
  await batch.commit();
 });
 const historyQuery=(db,field,user,cursor)=>query(collection(db,'calls'),where(field,'==',user),orderBy('createdAt','desc'),orderBy(documentId(),'desc'),...(cursor?[startAfter(cursor.data().createdAt,cursor.id)]:[]),limit(41));
 const loaded=[];
 let historyCursor=null;
 for(let i=0;i<3;i++){
  const queries=await Promise.all(['callerId','calleeId'].map(field=>assertSucceeds(getDocs(historyQuery(alice,field,'alice',historyCursor)))));
  const sorted=queries.flatMap(result=>result.docs).sort((a,b)=>{
   const t1=a.data().createdAt,t2=b.data().createdAt;
   return t2.seconds-t1.seconds||t2.nanoseconds-t1.nanoseconds||(a.id===b.id?0:a.id<b.id?1:-1);
  });
  const page=sorted.slice(0,40);
  if(!page.length)throw Error('Unexpected empty history page');
  loaded.push(...page.map(row=>row.id));historyCursor=page.at(-1);
 }
 const fixtureIds=loaded.filter(id=>id.startsWith('history-page-'));
 if(fixtureIds.length!==84||new Set(fixtureIds).size!==84||fixtureIds.some((id,i)=>id!=='history-page-'+String(83-i).padStart(3,'0')))throw Error('Call cursor gaps, duplicate rows or incorrect equal-time order');
 await assertFails(getDocs(historyQuery(cathy,'callerId','alice',historyCursor)));
 await assertFails(getDocs(historyQuery(unverified,'callerId','alice',historyCursor)));
 console.log('Participant call-history pagination: 84 same-timestamp records, exact two-direction cursors, no gaps/duplicates, outsider denial passed.');
 const clearPref=(db,owner)=>doc(db,'users',owner,'settings','callHistory');
 await assertFails(setDoc(clearPref(alice,'alice'),{clearedThrough:historyStamp}));
 await assertFails(setDoc(clearPref(bob,'alice'),{clearedThrough:serverTimestamp()}));
 await assertFails(setDoc(clearPref(unverified,'unverified'),{clearedThrough:serverTimestamp()}));
 await assertFails(setDoc(clearPref(alice,'alice'),{clearedThrough:serverTimestamp(),other:'extra'}));
 await assertSucceeds(runTransaction(alice,async tx=>{
  const ref=clearPref(alice,'alice');await tx.get(ref);tx.set(ref,{clearedThrough:serverTimestamp()});
 }));
 const cutoff=(await assertSucceeds(getDoc(clearPref(alice,'alice')))).data().clearedThrough;
 await assertFails(getDoc(clearPref(bob,'alice')));
 await assertFails(getDoc(clearPref(guest,'alice')));
 await assertFails(deleteDoc(clearPref(bob,'alice')));
 const filteredHistory=(db,field,user,cursor=null)=>query(collection(db,'calls'),where(field,'==',user),where('createdAt','>',cutoff),orderBy('createdAt','desc'),orderBy(documentId(),'desc'),...(cursor?[startAfter(cursor.data().createdAt,cursor.id)]:[]),limit(41));
 for(const field of ['callerId','calleeId']){
  if(!(await assertSucceeds(getDocs(filteredHistory(alice,field,'alice')))).empty)throw Error('Cleared history still visible');
 }
 if(!(await assertSucceeds(getDoc(call(bob,'call-one')))).exists())throw Error('Clearing history altered peer call record');
 await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore(), batch=writeBatch(db);
  batch.set(call(db,'clear-boundary-equal'),{callerId:'alice',calleeId:'bob',conversationId:id,kind:'voice',state:'ended',createdAt:cutoff});
  const after=Timestamp.fromMillis(cutoff.toMillis()+1000);
  for(let i=0;i<44;i++)batch.set(call(db,'after-clear-'+String(i).padStart(3,'0')),{callerId:i%2?'alice':'bob',calleeId:i%2?'bob':'alice',conversationId:id,kind:'voice',state:'ended',createdAt:after});
  await batch.commit();
 });
 const newRows=(await Promise.all(['callerId','calleeId'].map(field=>assertSucceeds(getDocs(filteredHistory(alice,field,'alice')))))).flatMap(q=>q.docs).sort((a,b)=>a.id>b.id?-1:1);
 if(newRows.length!==44||newRows.some(r=>!r.id.startsWith('after-clear-')))throw Error('Strict clear boundary broken');
 const afterPage=(await Promise.all(['callerId','calleeId'].map(field=>assertSucceeds(getDocs(filteredHistory(alice,field,'alice',newRows[39])))))).flatMap(q=>q.docs);
 if(afterPage.length!==4||afterPage.some(r=>newRows.slice(0,40).some(old=>old.id===r.id)))throw Error('Filtered history paging failed');
 await assertFails(getDocs(filteredHistory(cathy,'callerId','alice')));
 await assertSucceeds(deleteDoc(clearPref(alice,'alice')));
 console.log('Private call-history cutoff: verified owner-only server time, unchanged peer records, exact boundary, new calls and cursor pages passed.');

 console.log('Call signaling regression: established participant, rate, receiver-only answer, expiry, terminal cleanup passed.');
 // Account availability: only established unblocked peers, owner-only server time,
 // fresh client heartbeat, explicit privacy, and bounded recipient queries.
 const avail=(db,uid,session)=>doc(db,'users',uid,'availability',session);
 const share=(db,uid,enabled)=>setDoc(doc(db,'users',uid,'settings','availability'),{sharePresence:enabled,updatedAt:serverTimestamp()});
 const signal=online=>({online,lastSeenAt:serverTimestamp(),clientAt:Date.now()});
 await assertSucceeds(setDoc(avail(alice,'alice','qa-phone'),signal(true)));
 await assertSucceeds(setDoc(avail(alice,'alice','qa-laptop'),signal(true)));
 await assertSucceeds(getDoc(avail(bob,'alice','qa-phone')));
 await assertSucceeds(getDocs(query(collection(bob,'users','alice','availability'),orderBy('lastSeenAt','desc'),limit(12))));
 await assertFails(getDocs(collection(bob,'users','alice','availability')));
 await assertFails(getDoc(avail(cathy,'alice','qa-phone')));
 await assertFails(getDoc(avail(guest,'alice','qa-phone')));
 await assertFails(setDoc(avail(bob,'alice','forged'),signal(true)));
 await assertFails(setDoc(avail(unverified,'unverified','qa-phone'),signal(true)));
 await assertFails(setDoc(avail(alice,'alice','stale'),{...signal(true),clientAt:Date.now()-120000}));
 await assertFails(setDoc(avail(alice,'alice','future'),{...signal(true),lastSeenAt:new Date(Date.now()+1000)}));
 await assertFails(setDoc(avail(alice,'alice','qa-phone'),signal(true)));
 await assertSucceeds(setDoc(avail(alice,'alice','qa-phone'),signal(false)));
 await assertSucceeds(share(alice,'alice',false));
 await assertFails(getDoc(avail(bob,'alice','qa-phone')));
 await assertFails(setDoc(avail(alice,'alice','private'),signal(true)));
 await assertSucceeds(setDoc(avail(alice,'alice','qa-laptop'),signal(false)));
 await assertFails(share(bob,'alice',true));
 await assertSucceeds(share(alice,'alice',true));
 await assertSucceeds(getDoc(avail(bob,'alice','qa-phone')));
 const blockAvailability=doc(bob,'users','bob','blocked','alice');
 await assertSucceeds(setDoc(blockAvailability,{uid:'alice',createdAt:serverTimestamp()}));
 await assertFails(getDoc(avail(bob,'alice','qa-phone')));
 await assertSucceeds(deleteDoc(blockAvailability));
 await assertSucceeds(deleteDoc(avail(alice,'alice','qa-phone')));
 console.log('Account availability regression: participant queries, privacy, blocking, clock freshness, multiple sessions and owner cleanup passed.');
 // Account closure preserves both participants' committed shared history.
 // Neither participant (nor an unverified/foreign account) gets physical deletes.
 const former=env.authenticatedContext('former',{email_verified:true,auth_time:Math.floor(Date.now()/1000)}).firestore();
 const continuing=env.authenticatedContext('continuing',{email_verified:true}).firestore();
 const accountThread=db=>doc(db,'conversations','continuing__former');
 const accountMessage=(db,key)=>doc(db,'conversations','continuing__former','messages',key);
 await env.withSecurityRulesDisabled(async ctx=>{
  for(const uid of ['former','continuing'])await setDoc(doc(ctx.firestore(),'users',uid),{uid,displayName:uid});
 });
 const accountSend=(db,sender,recipient,key,text)=>runTransaction(db,async tx=>{
  const snap=await tx.get(accountThread(db));
  const preview=summary(sender,text,key);
  if(snap.exists())tx.update(accountThread(db),preview);
  else tx.set(accountThread(db),{participants:['continuing','former'],createdAt:serverTimestamp(),...preview});
  tx.set(accountMessage(db,key),{senderId:sender,recipientId:recipient,text,createdAt:serverTimestamp()});
 });
 await assertSucceeds(accountSend(former,'former','continuing','owned','Original message'));
 await assertSucceeds(accountSend(continuing,'continuing','former','reply','Peer reply'));
 for(const db of [former,continuing,cathy,unverified]){
  await assertFails(deleteDoc(accountThread(db)));
  await assertFails(deleteDoc(accountMessage(db,'owned')));
  await assertFails(deleteDoc(accountMessage(db,'reply')));
 }
 // Reproduce R88's ordering in a disposable fixture: private settings can
 // disappear before its later shared-delete loop fails against R89+ rules.
 const formerPrivacy=doc(former,'users','former','settings','privacy');
 await assertSucceeds(setDoc(formerPrivacy,{readReceipts:false,updatedAt:serverTimestamp()}));
 await assertSucceeds(deleteDoc(formerPrivacy));
 await assertFails(deleteDoc(accountMessage(former,'reply')));
 if((await getDoc(formerPrivacy)).exists()||!(await getDoc(doc(former,'users','former'))).exists())throw Error('Unexpected stale-client closure state');
 if((await getDoc(accountMessage(continuing,'reply'))).data()?.text!=='Peer reply')throw Error('Stale client removed shared history');
 const closure=db=>doc(db,'accountClosures','former');
 const closureData=()=>({profileRemovedAt:serverTimestamp()});
 await env.withSecurityRulesDisabled(async ctx=>await setDoc(invitationRate(ctx.firestore(),'former'),{lastAt:Timestamp.fromMillis(Date.now()),inviteId:'old__continuing'}));
 await assertFails(deleteDoc(invitationRate(former,'former')));
 await assertFails(deleteDoc(invitationRate(continuing,'former')));
 await assertFails(setDoc(closure(continuing),closureData()));
 await assertFails(setDoc(closure(former),closureData())); // profile still exists
 const staleFormer=env.authenticatedContext('former',{email_verified:true,auth_time:Math.floor(Date.now()/1000)-901}).firestore();
 await assertFails(runTransaction(staleFormer,async tx=>{tx.set(closure(staleFormer),closureData());tx.delete(doc(staleFormer,'users','former'));}));
 await assertSucceeds(runTransaction(former,async tx=>{
  tx.set(closure(former),closureData());tx.delete(doc(former,'users','former'));tx.delete(invitationRate(former,'former'));
 }));
 if((await getDoc(invitationRate(former,'former'))).exists())throw Error('Account closure left private invitation pacing record');
 await assertSucceeds(getDoc(closure(former)));
 await assertFails(getDoc(closure(continuing)));
 await assertFails(getDocs(collection(former,'accountClosures')));
 await assertFails(deleteDoc(closure(former)));
 await assertFails(setDoc(doc(former,'users','former'),{uid:'former',displayName:'Accidental resurrection'}));
 await assertFails(setDoc(doc(former,'usernames','former'),{uid:'former',username:'former',createdAt:serverTimestamp()}));
 // R88 clients attempting physical deletion fail while shared records survive.
 await assertFails(deleteDoc(accountMessage(former,'owned')));
 await assertFails(deleteDoc(accountThread(former)));
 const retainedMessage=await assertSucceeds(getDoc(accountMessage(continuing,'reply')));
 const retainedOriginal=await assertSucceeds(getDoc(accountMessage(continuing,'owned')));
 if(retainedMessage.data()?.text!=='Peer reply'||retainedOriginal.data()?.text!=='Original message')throw Error('Account closure erased shared history');
 await assertFails(accountSend(continuing,'continuing','former','no-peer','Should not send'));
 await assertFails(accountSend(former,'former','continuing','no-sender','Should not send'));
 await assertFails(getDoc(accountMessage(cathy,'reply')));
 console.log('Account closure: no physical participant deletion, retained shared records, blocked new sends to or from missing profiles.');
 // R102: exact stable IDs and sequential atomic group summary updates;
 // source membership and source row are read within the same transaction.
 const multiSource=db=>doc(db,'groups','r102-source');
 const multiDest=db=>doc(db,'groups','r102-dest');
 const multiRow=(db,scope,key)=>doc(db,'groups',scope,'messages',key);
 await assertSucceeds(setDoc(multiSource(alice),{...groupFields,name:'Source'}));
 await assertSucceeds(setDoc(multiDest(alice),{...groupFields,name:'Destination'}));
 for(const [key,text] of [['a','First'],['b','Second']]){
  await assertSucceeds(writeBatch(alice).set(multiRow(alice,'r102-source',key),{senderId:'alice',text,recipientIds:[],createdAt:serverTimestamp()}).update(multiSource(alice),{lastMessageText:text,lastMessageId:key,lastMessageAt:serverTimestamp(),lastMessageOrigin:{id:key,senderId:'alice'},updatedAt:serverTimestamp()}).commit());
 }
 const multiForward=(db,uid,sourceId,destId,text)=>runTransaction(db,async tx=>{
  const target=await tx.get(multiDest(db)),prior=await tx.get(multiRow(db,'r102-dest',destId));
  if(prior.exists()){if(prior.data().senderId!==uid||prior.data().text!==text||prior.data().forwarded!==true)throw Error('Unexpected existing ID');return}
  const source=await tx.get(multiSource(db)),row=await tx.get(multiRow(db,'r102-source',sourceId));
  if(!source.data()?.memberIds.includes(uid)||row.data()?.text!==text)throw Error('Source unavailable');
  tx.set(multiRow(db,'r102-dest',destId),{senderId:uid,text,forwarded:true,recipientIds:target.data().memberIds.filter(i=>i!==uid),createdAt:serverTimestamp()});
  tx.update(multiDest(db),{lastMessageText:text,lastMessageId:destId,lastMessageAt:serverTimestamp(),lastMessageOrigin:{id:destId,senderId:uid},updatedAt:serverTimestamp()});
 });
 await assertSucceeds(multiForward(alice,'alice','a','stable-a','First'));
 await assertSucceeds(multiForward(alice,'alice','b','stable-b','Second'));
 await assertSucceeds(multiForward(alice,'alice','a','stable-a','First'));
 const multiResult=await getDocs(collection(alice,'groups','r102-dest','messages'));
 if(multiResult.size!==2||(await getDoc(multiDest(alice))).data().lastMessageOrigin.id!=='stable-b')throw Error('Duplicate forwarded row or stale preview');
 await assertFails(multiForward(cathy,'cathy','a','outsider','First'));
 console.log('Multi-text forwarding: sequential exact IDs, replay without duplicate, correct preview origin and outsider denial passed.');
 // R106: owner-only individual view markers; independent of the actual messages.
 const hidden=(db,owner,scope,thread)=>doc(db,'users',owner,'hiddenMessageStates',scope+'_'+thread);
 const marker=(scope,thread,ids,last)=>({scope,threadId:thread,ids,lastHiddenId:last,updatedAt:serverTimestamp()});
 const h=hidden(alice,'alice','group','r102-source');
 await assertFails(setDoc(hidden(bob,'alice','group','r102-source'),marker('group','r102-source',['a'],'a')));
 await assertFails(setDoc(h,marker('group','r102-source',['missing'],'missing')));
 await assertFails(setDoc(h,marker('group','r102-source',['a','b'],'b')));
 await assertSucceeds(setDoc(h,marker('group','r102-source',['a'],'a')));
 await assertFails(setDoc(h,marker('group','r102-source',['a','a'],'a')));
 await assertFails(setDoc(h,marker('group','r102-source',['b'],'b')));
 await assertSucceeds(setDoc(h,marker('group','r102-source',['a','b'],'b')));
 await assertFails(getDoc(hidden(bob,'alice','group','r102-source')));
 await assertFails(getDocs(collection(bob,'users','alice','hiddenMessageStates')));
 await assertFails(setDoc(hidden(cathy,'cathy','group','r102-source'),marker('group','r102-source',['a'],'a')));
 const shared=(await getDoc(multiRow(alice,'r102-source','a'))).data();
 if(shared.text!=='First'||(await getDoc(h)).data().ids.join(',')!=='a,b')throw Error('Hidden state changed shared history or lost an ID');
 // The existing direct test conversation is owned by Alice and Bob;
 // seed one synthetic row in a fresh established thread for this test.
 await env.withSecurityRulesDisabled(async ctx=>{
  const d=ctx.firestore();
  await setDoc(doc(d,'conversations','alice__bob-hidden'),{participants:['alice','bob']});
  await setDoc(doc(d,'conversations','alice__bob-hidden','messages','x'),{senderId:'alice',recipientId:'bob',text:'Retained'});
 });
 const directHidden=hidden(alice,'alice','direct','alice__bob-hidden');
 await assertSucceeds(setDoc(directHidden,marker('direct','alice__bob-hidden',['x'],'x')));
 await assertFails(getDoc(hidden(bob,'alice','direct','alice__bob-hidden')));
 await assertSucceeds(setDoc(hidden(bob,'bob','direct','alice__bob-hidden'),marker('direct','alice__bob-hidden',['x'],'x')));
 await assertSucceeds(deleteDoc(directHidden));
 if((await getDoc(doc(bob,'conversations','alice__bob-hidden','messages','x'))).data().text!=='Retained')throw Error('Private hide altered peer copy');
 console.log('Individual hidden messages: exact append, owner scope, member checks, no shared deletion and cleanup passed.');
 // R107: all-dates query uses the existing participant/member rules and
 // exact timestamp+ID cursor; equal timestamps cannot skip a row.
 const r107Stamp=new Timestamp(1600000000,123456000);
 await env.withSecurityRulesDisabled(async ctx=>{
  const d=ctx.firestore(),batch=writeBatch(d);
  batch.set(doc(d,'conversations','r107-direct'),{participants:['alice','bob']});
  batch.set(doc(d,'groups','r107-group'),{ownerId:'alice',adminIds:['alice'],memberIds:['alice','bob']});
  for(const [scope,thread] of [['conversations','r107-direct'],['groups','r107-group']]){
   for(let n=0;n<65;n++)batch.set(doc(d,scope,thread,'messages','row-'+String(n).padStart(3,'0')),{senderId:'alice',text:'Fixture '+n,createdAt:r107Stamp});
  }
  await batch.commit();
 });
 const allDates=(db,scope,thread,cursor=null)=>query(collection(db,scope,thread,'messages'),orderBy('createdAt','desc'),orderBy(documentId(),'desc'),...(cursor?[startAfter(cursor.data().createdAt,cursor.id)]:[]),limit(60));
 for(const [scope,thread] of [['conversations','r107-direct'],['groups','r107-group']]){
  const first=await assertSucceeds(getDocs(allDates(bob,scope,thread)));
  const next=await assertSucceeds(getDocs(allDates(bob,scope,thread,first.docs.at(-1))));
  if(first.size!==60||next.size!==5||new Set([...first.docs,...next.docs].map(d=>d.id)).size!==65||next.docs.at(-1).id!=='row-000')throw Error('All-dates exact paging lost or repeated rows');
  await assertFails(getDocs(allDates(cathy,scope,thread)));
  await assertFails(getDocs(allDates(unverified,scope,thread)));
 }
 await env.withSecurityRulesDisabled(async ctx=>updateDoc(doc(ctx.firestore(),'groups','r107-group'),{memberIds:['alice']}));
 await assertFails(getDocs(allDates(bob,'groups','r107-group')));
 console.log('All-dates history: exact 60+5 equal-timestamp cursors and outsider, unverified, removed-member denial passed.');
 // R108: chosen mentions are server-bound to the current claim and current
 // recipient UID. A later username transfer cannot change old messages.
 const bindingGroup=db=>doc(db,'groups','r108-mentions');
 const bindingRow=(db,key)=>doc(db,'groups','r108-mentions','messages',key);
 await env.withSecurityRulesDisabled(async ctx=>{
  const d=ctx.firestore(),batch=writeBatch(d);
  batch.set(bindingGroup(d),{...groupFields,memberIds:['alice','bob','cathy',qOwner]});
  batch.set(doc(d,'usernames','r108bob'),{uid:'bob',username:'r108bob'});
  batch.set(doc(d,'usernames','r108cathy'),{uid:'cathy',username:'r108cathy'});
  batch.set(doc(d,'usernames','r108owner'),{uid:qOwner,username:'r108owner'});
  batch.set(doc(d,'usernames','r108outsider'),{uid:qJoin,username:'r108outsider'});
  await batch.commit();
 });
 const mb=[{handle:'r108bob',uid:'bob'},{handle:'r108cathy',uid:'cathy'},{handle:'r108owner',uid:qOwner}];
 const bindingSend=(key,text,mentionBindings,extra={})=>writeBatch(alice).set(bindingRow(alice,key),{senderId:'alice',text,recipientIds:['bob','cathy',qOwner],createdAt:serverTimestamp(),mentionBindings,...extra}).update(bindingGroup(alice),{lastMessageText:text,lastMessageId:key,lastMessageAt:serverTimestamp(),lastMessageOrigin:{id:key,senderId:'alice'},updatedAt:serverTimestamp()}).commit();
 const mentionText='Hi (@r108bob), @R108CATHY!\n@r108owner';
 await assertSucceeds(bindingSend('good',mentionText,mb));
 await assertFails(bindingSend('wrong','@r108bob',[{handle:'r108bob',uid:'cathy'}]));
 await assertFails(bindingSend('outsider','@r108outsider',[{handle:'r108outsider',uid:qJoin}]));
 await assertFails(bindingSend('duplicate',mentionText,[mb[0],mb[0]]));
 await assertFails(bindingSend('too-many',mentionText,[...mb,mb[0]]));
 await assertFails(bindingSend('not-in-text','hello',mb.slice(0,1)));
 await assertFails(bindingSend('email','mail@r108bob',mb.slice(0,1)));
 await assertFails(bindingSend('url','https://example.com/@r108bob',mb.slice(0,1)));
 await assertFails(bindingSend('prefix','@r108bobby',mb.slice(0,1)));
 await assertFails(bindingSend('forward','@r108bob',mb.slice(0,1),{forwarded:true}));
 await env.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),'usernames','r108bob'),{uid:'cathy',username:'r108bob'}));
 await assertFails(bindingSend('stale','@r108bob',mb.slice(0,1)));
 if((await getDoc(bindingRow(bob,'good'))).data().mentionBindings[0].uid!=='bob')throw Error('Historic mention was redirected');
 await assertFails(writeBatch(alice).update(bindingRow(alice,'good'),{text:'@r108bob',editedAt:serverTimestamp(),mentionBindings:[{handle:'r108bob',uid:'cathy'}]}).update(bindingGroup(alice),{lastMessageText:'Message edited',updatedAt:serverTimestamp()}).commit());
 await assertSucceeds(writeBatch(alice).update(bindingRow(alice,'good'),{text:'Edited @r108bob',editedAt:serverTimestamp(),mentionBindings:deleteField()}).update(bindingGroup(alice),{lastMessageText:'Message edited',updatedAt:serverTimestamp()}).commit());
 if('mentionBindings' in (await getDoc(bindingRow(bob,'good'))).data())throw Error('Edited mention metadata remained');
 console.log('Stable group mentions: current exact claims, three recipient UIDs, stale/reused handle, outsider, malformed token, forwarded and edited identity checks passed.');
 // Exact historical group schema, with no modern adminOnly or lastMessageId.
 // Existing legacy metadata must be preserved, not exposed to client changes.
 const legacyRef=(db,key)=>doc(db,'groups',key);
 const legacyMsg=(db,key,id)=>doc(db,'groups',key,'messages',id);
 const legacyFields=(locked,memberIds=['alice','bob'])=>{
  const {adminOnly,lastMessageId,...base}=groupFields;
  return {...base,memberIds,onlyAdminsCanSend:locked,lastMessageText:'Older preview',lastMessageSenderId:'alice',photoURL:'https://example.invalid/legacy-photo.jpg',photoUpdatedAt:Timestamp.fromMillis(1234)};
 };
 await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore(),batch=writeBatch(db);
  batch.set(legacyRef(db,'r113-open'),legacyFields(false));
  batch.set(legacyRef(db,'r113-locked'),legacyFields(true));
  batch.set(legacyRef(db,'r113-closed'),legacyFields(false,['alice']));
  batch.set(legacyMsg(db,'r113-open','old-history'),{senderId:'alice',text:'Old history',createdAt:Timestamp.fromMillis(1234)});
  await batch.commit();
 });
 const legacySend=(db,key,id,sender,recipients=['alice'],extra={})=>writeBatch(db)
  .set(legacyMsg(db,key,id),{senderId:sender,text:'Group send fixture',recipientIds:recipients,createdAt:serverTimestamp()})
  .update(legacyRef(db,key),{lastMessageText:'Group send fixture',lastMessageId:id,lastMessageAt:serverTimestamp(),lastMessageOrigin:{id,senderId:sender},updatedAt:serverTimestamp(),...extra}).commit();
 await assertSucceeds(legacySend(bob,'r113-open','member-send','bob'));
 await assertSucceeds(getDoc(legacyMsg(alice,'r113-open','member-send')));
 const migrated=(await getDoc(legacyRef(alice,'r113-open'))).data();
 if(migrated.lastMessageId!=='member-send'||migrated.lastMessageOrigin.senderId!=='bob'||migrated.onlyAdminsCanSend!==false||migrated.lastMessageSenderId!=='alice'||migrated.photoURL!=='https://example.invalid/legacy-photo.jpg'||migrated.photoUpdatedAt.toMillis()!==1234)throw Error('Legacy metadata was changed or preview was not committed');
 await assertSucceeds(getDoc(legacyMsg(bob,'r113-open','old-history')));
 await assertFails(legacySend(cathy,'r113-open','outsider-send','cathy',['alice','bob']));
 await assertFails(legacySend(bob,'r113-open','wrong-recipients','bob',['cathy']));
 await assertFails(legacySend(bob,'r113-open','forged-legacy','bob',['alice'],{onlyAdminsCanSend:true}));
 await assertFails(updateDoc(legacyRef(alice,'r113-open'),{photoURL:'https://example.invalid/forged.jpg',updatedAt:serverTimestamp()}));
 await assertFails(updateDoc(legacyRef(alice,'r113-open'),{lastMessageSenderId:'bob',updatedAt:serverTimestamp()}));
 await assertFails(updateDoc(legacyRef(bob,'r113-locked'),{adminOnly:false,updatedAt:serverTimestamp()}));
 await assertFails(legacySend(bob,'r113-locked','locked-member','bob'));
 await assertSucceeds(legacySend(alice,'r113-locked','locked-admin','alice',['bob']));
 await assertSucceeds(updateDoc(legacyRef(alice,'r113-locked'),{adminOnly:false,updatedAt:serverTimestamp()}));
 await assertSucceeds(legacySend(bob,'r113-locked','unlocked-by-admin','bob'));
 await assertSucceeds(updateDoc(legacyRef(alice,'r113-locked'),{adminOnly:true,updatedAt:serverTimestamp()}));
 await assertFails(legacySend(bob,'r113-locked','locked-again','bob'));
 const legacyTicket=(db,key,groupId)=>writeBatch(db).set(rate(db,'bob'),{lastAt:serverTimestamp(),ticketId:key}).set(ticket(db,'bob',key),ticketData('group',groupId,groupId)).commit();
 await new Promise(resolve=>setTimeout(resolve,3300));
 await assertFails(legacyTicket(bob,'r113-locked-media','r113-locked'));
 await assertSucceeds(legacyTicket(bob,'r113-open-media','r113-open'));
 await assertSucceeds(writeBatch(bob).set(legacyMsg(bob,'r113-open','att_r113-open-media'),{senderId:'bob',text:'',recipientIds:['alice'],attachment:{ticketId:'r113-open-media',name:'qa.txt',mime:'text/plain',size:4},createdAt:serverTimestamp()}).update(legacyRef(bob,'r113-open'),{lastMessageText:'Attachment: qa.txt',lastMessageId:'att_r113-open-media',lastMessageAt:serverTimestamp(),lastMessageOrigin:{id:'att_r113-open-media',senderId:'bob'},updatedAt:serverTimestamp()}).commit());
 await assertFails(setDoc(legacyRef(alice,'r113-forged-new'),legacyFields(false,['alice'])));
 await assertFails(setDoc(legacyRef(alice,'r113-forged-new2'),{...groupFields,onlyAdminsCanSend:false}));
 await assertFails(deleteDoc(legacyRef(alice,'r113-closed')));
 await assertSucceeds(updateDoc(legacyRef(alice,'r113-closed'),{memberIds:[],adminIds:[],updatedAt:serverTimestamp()}));
 console.log('Legacy group regression: old schema sends with exact current recipients, legacy metadata intact, admin policy and outsider denial, no new legacy docs or accidental history deletion.');
 console.log('Firestore regression: owner access, real initial message, reply, unrelated-account denial, scoped Moments query, verified email and two-way block passed.');
} finally { await env.cleanup(); }
