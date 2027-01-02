import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createECDH,createDecipheriv,hkdfSync,createPublicKey,verify} from 'node:crypto';
import vm from 'node:vm';
import {createHandler,committedMentionRecipients,readMessage,readMissedAccess,validMissedCall,encryptPayload,vapidAuthorization,validateSubscription} from '../cloudflare/call-push/worker.js';
const now=Date.now();
const receiver=createECDH('prime256v1');const pub=receiver.generateKeys();const auth=crypto.getRandomValues(new Uint8Array(16));
const b64=x=>Buffer.from(x).toString('base64url');
const subscription={endpoint:'https://fcm.googleapis.com/fcm/send/synthetic-test-endpoint',keys:{p256dh:b64(pub),auth:b64(auth)}};
assert(validateSubscription(subscription));
assert.equal(validateSubscription({...subscription,endpoint:'https://evil.test/bypass'}),null);
assert.equal(validateSubscription({...subscription,endpoint:'https://fcm.googleapis.com.evil.test/fcm/send/evil'}),null);
assert.equal(validateSubscription({...subscription,endpoint:'https://fcm.googleapis.com:8080/fcm/send/evil'}),null);
const payload={type:'incoming-call',recipient:'bob',callId:'qa-call',kind:'video',expiresAt:now+90000};
const encrypted=Buffer.from(await encryptPayload({p256dh:subscription.keys.p256dh,auth:subscription.keys.auth},payload));
const salt=encrypted.subarray(0,16),rs=encrypted.readUInt32BE(16),senderLen=encrypted[20],sender=encrypted.subarray(21,21+senderLen),cipher=encrypted.subarray(21+senderLen);
assert.equal(rs,4096);assert.equal(senderLen,65);
const shared=receiver.computeSecret(sender);
const ikm=hkdfSync('sha256',shared,Buffer.from(auth),Buffer.concat([Buffer.from('WebPush: info\0'),pub,sender]),32);
const key=hkdfSync('sha256',ikm,salt,'Content-Encoding: aes128gcm\0',16);
const nonce=hkdfSync('sha256',ikm,salt,'Content-Encoding: nonce\0',12);
const decipher=createDecipheriv('aes-128-gcm',new Uint8Array(key),new Uint8Array(nonce));decipher.setAuthTag(cipher.subarray(-16));
const decoded=Buffer.concat([decipher.update(cipher.subarray(0,-16)),decipher.final()]);
assert.equal(decoded.at(-1),2);assert.deepEqual(JSON.parse(decoded.subarray(0,-1).toString()),payload);
const signing=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
const jwk=await crypto.subtle.exportKey('jwk',signing.privateKey),publicJwk=await crypto.subtle.exportKey('jwk',signing.publicKey);
const authorization=await vapidAuthorization(subscription.endpoint,jwk,now);
const parts=authorization.match(/^vapid t=([^,]+), k=(.+)$/);assert(parts);
const [header,claims,sig]=parts[1].split('.');
assert.equal(JSON.parse(Buffer.from(claims,'base64url')).aud,'https://fcm.googleapis.com');
assert(verify('sha256',Buffer.from(header+'.'+claims),{key:createPublicKey({key:publicJwk,format:'jwk'}),dsaEncoding:'ieee-p1363'},Buffer.from(sig,'base64url')));
const sqlite=new DatabaseSync(':memory:');sqlite.exec(readFileSync(new URL('../cloudflare/call-push/schema.sql',import.meta.url),'utf8'));
// Production migration is additive: old opt-ins and credentials are preserved,
 // and every pre-existing installation is opted out of missed alerts.
const migrationDb=new DatabaseSync(':memory:')
migrationDb.exec(readFileSync(new URL('../cloudflare/call-push/schema.sql',import.meta.url),'utf8').replace(',\n missed_enabled INTEGER NOT NULL DEFAULT 0 CHECK(missed_enabled IN (0,1))',''))
migrationDb.prepare('INSERT INTO devices(device_hash,endpoint_hash,uid,endpoint,p256dh,auth_secret,updated_at,expires_at,call_enabled,message_enabled) VALUES(?,?,?,?,?,?,?,?,?,?)').run('fixture','endpoint','bob','synthetic','key','secret',1,2,1,1)
migrationDb.exec(readFileSync(new URL('../cloudflare/call-push/migrate-missed-push.sql',import.meta.url),'utf8'))
assert.deepEqual({...migrationDb.prepare('SELECT call_enabled,message_enabled,missed_enabled FROM devices').get()},{call_enabled:1,message_enabled:1,missed_enabled:0})
migrationDb.close()
const db={prepare(sql){let params=[];return {bind(...values){params=values;return this},async run(){return {meta:{changes:Number(sqlite.prepare(sql).run(...params).changes)}}},async first(){return sqlite.prepare(sql).get(...params)||null},async all(){return {results:sqlite.prepare(sql).all(...params)}}}},async batch(statements){sqlite.exec('BEGIN');try{const result=[];for(const s of statements)result.push(await s.run());sqlite.exec('COMMIT');return result}catch(error){sqlite.exec('ROLLBACK');throw error}}};
const delivered=[],calls=new Map([['qa-call',{callerId:'alice',calleeId:'bob',kind:'video',state:'ringing',createdAt:now-1000}],['expired',{callerId:'alice',calleeId:'bob',kind:'voice',state:'ringing',createdAt:now-100000}],['second',{callerId:'alice',calleeId:'bob',kind:'voice',state:'ringing',createdAt:now-1000}],['ended',{callerId:'alice',calleeId:'bob',kind:'voice',state:'ended',createdAt:now-1000}]]);
const mention=(handle,uid)=>({mapValue:{fields:{handle:{stringValue:handle},uid:{stringValue:uid}}}});
const storedMention={senderId:{stringValue:'alice'},text:{stringValue:'Hello @bob_old and (@removed) as well.'},mentionBindings:{arrayValue:{values:[mention('bob_old','bob'),mention('removed','removed')]}}};
assert.deepEqual(committedMentionRecipients(storedMention),['bob','removed']); // UID survives rename
for(const fields of [
 {...storedMention,editedAt:{timestampValue:new Date(now).toISOString()}},
 {...storedMention,deletedAt:{timestampValue:new Date(now).toISOString()}},
 {...storedMention,forwarded:{booleanValue:true}},
 {...storedMention,text:{stringValue:'https://site/@bob_old @removed'}},
 {...storedMention,text:{stringValue:'@bob_older @removed'}},
 {...storedMention,mentionBindings:{arrayValue:{values:[mention('bob_old','bob'),mention('removed','bob')]}}},
 {...storedMention,mentionBindings:{arrayValue:{values:[mention('bob_old','alice')]}}},
 {...storedMention,mentionBindings:{arrayValue:{values:[mention('bob_old','bob'),mention('removed','removed'),mention('third','third'),mention('fourth','fourth')]}}},
])assert.deepEqual(committedMentionRecipients(fields),[]);
assert.deepEqual(committedMentionRecipients({text:{stringValue:'@bob_old'}}),[]);
// Actual Firestore REST decoder consumes only the committed snapshot and
// derives membership from a second authenticated group read, not caller input.
const originalFetch=globalThis.fetch,values=ids=>({arrayValue:{values:ids.map(stringValue=>({stringValue}))}});
try{
 const reads=[];
 globalThis.fetch=async(url,options)=>{
  assert.equal(options.headers.authorization,'Bearer synthetic-token');
  assert.equal(options.cache,'no-store');reads.push(url);
  return Response.json({fields:url.endsWith('/messages/mention')?{...storedMention,createdAt:{timestampValue:new Date(now-1000).toISOString()},recipientIds:values(['bob','removed','cathy'])}:{memberIds:values(['alice','bob','cathy'])}});
 };
 const actual=await readMessage('synthetic-token','group','group1','mention');
 assert.deepEqual(actual.mentioned,['bob','removed']);
 assert.deepEqual(actual.members,['alice','bob','cathy']);
 assert.deepEqual(actual.recipients,['bob','removed','cathy']);
 assert.equal(reads.length,2);
 globalThis.fetch=async()=>new Response(null,{status:403});
 assert.equal(await readMessage('synthetic-token','group','group1','mention'),null);
}finally{globalThis.fetch=originalFetch}
const directMessage={senderId:'alice',recipientId:'bob',createdAt:now-1000};
const messageRows=new Map([
 ['direct:alice__bob:one',directMessage],
 ['direct:alice__bob:muted',directMessage],
 ['direct:alice__bob:blocked',directMessage],
 ['direct:alice__bob:later',directMessage],
 ['direct:alice__bob:expired',{...directMessage,createdAt:now-130000}],
 ['direct:alice__bob:deleted',{...directMessage,deleted:true}],
 ['group:group1:g1',{senderId:'alice',recipients:['bob','cathy','removed'],members:['alice','bob','cathy'],createdAt:now-1000}],
 ['group:group1:mention',{senderId:'alice',recipients:['bob','cathy','removed'],members:['alice','bob','cathy'],createdAt:now-1000,mentioned:committedMentionRecipients(storedMention)}],
 ['group:group1:muted-mention',{senderId:'alice',recipients:['bob','cathy'],members:['alice','bob','cathy'],createdAt:now-1000,mentioned:['bob']}],
 ['group:group1:blocked-mention',{senderId:'alice',recipients:['bob','cathy'],members:['alice','bob','cathy'],createdAt:now-1000,mentioned:['bob']}],
 ['group:group1:edited-mention',{senderId:'alice',recipients:['bob','cathy'],members:['alice','bob','cathy'],createdAt:now-1000,mentioned:committedMentionRecipients({...storedMention,editedAt:{timestampValue:new Date(now).toISOString()}})}]
]);
const handler=createHandler({now:()=>now,verify:async token=>{if(!['alice','bob','cathy','removed'].includes(token))throw Error('invalid');return {sub:token}},readCall:async(_token,id)=>calls.get(id),readMissedAccess:async(_token,row)=>row?.access!==false,readMessage:async(_token,scope,id,messageId)=>messageRows.get(scope+':'+id+':'+messageId),sendPush:async(device,key,message,ttl)=>{delivered.push({uid:device.uid,message,ttl});return 201}});
const env={PUSH_DB:db,VAPID_JWK:JSON.stringify(jwk)};
const deviceKey=b64(crypto.getRandomValues(new Uint8Array(32)));
const call=async(path,token,body,origin='https://henrymeraldcompany-bit.github.io')=>{
 const response=await handler(new Request('https://worker.test'+path,{method:'POST',headers:{authorization:'Bearer '+token,origin,'content-type':'application/json'},body:JSON.stringify(body)}),env);
 return {status:response.status,body:await response.json()}
};
assert.equal((await call('/register','bad',{deviceKey,sequence:1,subscription})).status,401);
assert.equal((await call('/register','bob',{deviceKey,sequence:1,subscription},'https://evil.test')).status,403);
assert.equal((await call('/register','bob',{deviceKey,sequence:1,subscription})).status,200);
assert.equal((await call('/register','cathy',{deviceKey:b64(crypto.getRandomValues(new Uint8Array(32))),sequence:2,subscription})).status,409);
assert.equal((await call('/notify','cathy',{callId:'qa-call'})).status,403);
assert.equal((await call('/notify','bob',{callId:'qa-call'})).status,403);
assert.equal((await call('/notify','alice',{callId:'expired'})).status,403);
assert.equal((await call('/notify','alice',{callId:'ended'})).status,403);
assert.equal((await call('/notify','alice',{callId:'qa-call'})).body.accepted,1);
assert.equal(delivered.length,1);assert.equal(delivered[0].uid,'bob');assert.equal(delivered[0].message.recipient,'bob');
assert.equal((await call('/notify','alice',{callId:'qa-call'})).body.duplicate,true);
assert.equal(delivered.length,1);
assert.equal((await call('/register','cathy',{deviceKey,sequence:3,subscription})).status,200);
assert.equal((await call('/unregister','bob',{deviceKey,sequence:2})).body.stale,true);
assert.equal((await call('/notify','alice',{callId:'second'})).body.accepted,0);
assert.equal(sqlite.prepare('SELECT uid FROM devices').get().uid,'cathy');
assert.equal((await call('/unregister','cathy',{deviceKey,sequence:4})).status,200);
assert.equal(sqlite.prepare('SELECT count(*) n FROM devices').get().n,0);
assert.equal((await call('/register','bob',{deviceKey,sequence:2,subscription})).body.stale,true);
assert.equal(sqlite.prepare('SELECT count(*) n FROM devices').get().n,0);
// Explicit independent purpose flags, current account privacy, exact committed message auth.
const version=now*1000;
const prefs=async(uid,mutedDirect=[],mutedGroups=[],blocked=[],n=1)=>call('/message-prefs',uid,{mutedDirect,mutedGroups,blocked,version:version+n});
const notify=(token,messageId,scope='direct',id='alice__bob',batch=0)=>call('/notify-message',token,{scope,id,messageId,batch,recipient:'cathy',text:'never trust caller content'});
assert.equal((await call('/register','bob',{deviceKey,sequence:5,subscription,callEnabled:false,messageEnabled:true})).status,200);
const beforeMessages=delivered.length;
assert.equal((await notify('alice','one')).status,200);assert.equal(delivered.length,beforeMessages); // no confirmed prefs yet
assert.equal((await prefs('bob')).status,200);
assert.equal((await notify('cathy','one')).status,403);
assert.equal((await notify('alice','expired')).status,403);
assert.equal((await notify('alice','deleted')).status,403);
assert.equal((await notify('alice','missing')).status,403);
assert.deepEqual((await notify('alice','one')).body,{ok:true});
assert.equal(delivered.length,beforeMessages+1);
assert.equal(delivered.at(-1).message.type,'incoming-message');
assert.equal(delivered.at(-1).message.recipient,'bob');
assert.equal(delivered.at(-1).message.sender,'alice');
assert.equal(delivered.at(-1).message.text,undefined);
assert.equal(delivered.at(-1).message.messageKey.length,43);
await notify('alice','one');assert.equal(delivered.length,beforeMessages+1);
await prefs('bob',['alice'],[],[],2);await notify('alice','muted');assert.equal(delivered.length,beforeMessages+1);
assert.equal((await prefs('bob',[],[],[],1)).body.stale,true);
await prefs('bob',[],[],['alice'],3);await notify('alice','blocked');assert.equal(delivered.length,beforeMessages+1);
await prefs('bob',[],[],[],4);await notify('alice','later');assert.equal(delivered.length,beforeMessages+2);
const otherSubscription={...subscription,endpoint:subscription.endpoint+'-second'};
assert.equal((await call('/register','cathy',{deviceKey:b64(crypto.getRandomValues(new Uint8Array(32))),sequence:1,subscription:otherSubscription,callEnabled:true,messageEnabled:true})).status,200);
await prefs('cathy',[],['group1'],[],5);
await notify('alice','g1','group','group1');assert.equal(delivered.length,beforeMessages+3);
assert.equal(delivered.at(-1).message.scope,'group');assert.equal(delivered.at(-1).message.recipient,'bob');
await notify('alice','g1','group','group1');assert.equal(delivered.length,beforeMessages+3);
assert.equal((await notify('alice','g1','group','group1',64)).status,400);
assert.equal((await call('/register','bob',{deviceKey,sequence:6,subscription,callEnabled:false,messageEnabled:false})).status,400);
// One mention alert for the actual current selected member; ordinary alert for
// everyone else. Caller fields cannot create an alert or defeat mute/block.
await prefs('cathy',[],[],[],6);
assert.equal((await call('/register','removed',{deviceKey:b64(crypto.getRandomValues(new Uint8Array(32))),sequence:1,subscription:{...subscription,endpoint:subscription.endpoint+'-removed'},callEnabled:false,messageEnabled:true})).status,200);
await prefs('removed');
let start=delivered.length;
await call('/notify-message','alice',{scope:'group',id:'group1',messageId:'mention',mentioned:true,recipient:'cathy',text:'forged'});
assert.equal(delivered.length,start+2);
assert.equal(delivered.find((x,i)=>i>=start&&x.uid==='bob').message.mentioned,true);
assert.equal(delivered.find((x,i)=>i>=start&&x.uid==='cathy').message.mentioned,undefined);
assert(!delivered.slice(start).some(x=>JSON.stringify(x.message).includes('bob_old')));
await notify('alice','mention','group','group1');assert.equal(delivered.length,start+2);
await prefs('bob',[],['group1'],[],7);start=delivered.length;
await notify('alice','muted-mention','group','group1');assert.equal(delivered.length,start+1);assert.equal(delivered.at(-1).uid,'cathy');
await prefs('bob',[],[],['alice'],8);start=delivered.length;
await notify('alice','blocked-mention','group','group1');assert.equal(delivered.length,start+1);assert.equal(delivered.at(-1).uid,'cathy');
await prefs('bob',[],[],[],9);start=delivered.length;
await notify('alice','edited-mention','group','group1');assert.equal(delivered.length,start+2);assert(delivered.slice(start).every(x=>x.message.mentioned===undefined));
// Closed-app missed alerts are opt-in, verified timeouts, fresh and deduplicated.
const missedFixture={callerId:'alice',calleeId:'bob',conversationId:'alice__bob',kind:'voice',state:'ended',endReason:'timeout',createdAt:now-91000,endedAt:now-1000,neverAnswered:true}
calls.set('missed-one',missedFixture);calls.set('missed-no-opt',missedFixture)
const missedStart=delivered.length;
assert.equal((await call('/notify-missed','alice',{callId:'missed-no-opt'})).status,200);assert.equal(delivered.length,missedStart);
const missedKey=b64(crypto.getRandomValues(new Uint8Array(32)));
assert.equal((await call('/register','bob',{deviceKey:missedKey,sequence:1,subscription:{...subscription,endpoint:subscription.endpoint+'-missed'},callEnabled:true,messageEnabled:false,missedEnabled:true})).status,200);
assert.equal((await call('/register','cathy',{deviceKey:b64(crypto.getRandomValues(new Uint8Array(32))),sequence:1,subscription:{...subscription,endpoint:subscription.endpoint+'-bad-missed'},callEnabled:false,messageEnabled:true,missedEnabled:true})).status,400);
assert.equal((await call('/notify-missed','alice',{callId:'missed-one',recipient:'cathy',text:'injected'})).status,200)
assert.equal(delivered.length,missedStart+1);assert.equal(delivered.at(-1).uid,'bob');assert.deepEqual(delivered.at(-1).message,{type:'missed-call',callId:'missed-one',recipient:'bob',sender:'alice',kind:'voice',expiresAt:now+300000});
await call('/notify-missed','alice',{callId:'missed-one'});assert.equal(delivered.length,missedStart+1);
for(const [id,patch] of [['declined',{state:'declined'}],['answered',{neverAnswered:false}],['stale',{endedAt:now-31000,createdAt:now-130000}],['delayed',{createdAt:now-900000}],['blocked',{access:false}],['wrong-thread',{conversationId:'alice__cathy'}],['ringing',{state:'ringing'}]]){
 calls.set('missed-'+id,{...missedFixture,...patch});assert.equal((await call('/notify-missed','alice',{callId:'missed-'+id})).status,403)
}
assert.equal((await call('/notify-missed','bob',{callId:'missed-one'})).status,403);assert.equal(delivered.length,missedStart+1);
assert.equal((await call('/register','bob',{deviceKey:missedKey,sequence:2,subscription:{...subscription,endpoint:subscription.endpoint+'-missed'},callEnabled:true,messageEnabled:false,missedEnabled:false})).status,200);
calls.set('missed-off',missedFixture);await call('/notify-missed','alice',{callId:'missed-off'});assert.equal(delivered.length,missedStart+1);
assert(validMissedCall(missedFixture,'alice',now));assert(!validMissedCall({...missedFixture,neverAnswered:false},'alice',now));
try{
 globalThis.fetch=async(url,options)=>{assert(url.endsWith('/conversations/alice__bob:runQuery'));assert.equal(options.headers.authorization,'Bearer token');assert.deepEqual(JSON.parse(options.body).structuredQuery.from,[{collectionId:'presence'}]);return Response.json([{readTime:'now'}])};
 assert.equal(await readMissedAccess('token',missedFixture),true);
 globalThis.fetch=async()=>new Response(null,{status:403});assert.equal(await readMissedAccess('token',missedFixture),false);
}finally{globalThis.fetch=originalFetch}
sqlite.close();
// Service worker test exercises the visible notification, expiry, inactive
// account filtering, and click-to-open without sending a real contact a call.
const handlers={},shown=[],opened=[];
let state={uid:'bob',enabled:true},quietEntry=null,scheduleEntry=null,quietReadFails=false,switchOnQuiet=false,focused=0,styleEntry=null,styleReadFails=false,switchOnStyle=false;
let workerClock=null;class WorkerDate extends Date{constructor(...args){super(...(args.length?args:[WorkerDate.now()]))}static now(){return workerClock??Date.now()}}
const sw={registration:{scope:'https://henrymeraldcompany-bit.github.io/chater/',showNotification:async(title,options)=>shown.push({title,options})},addEventListener:(name,fn)=>{handlers[name]=fn},clients:{matchAll:async()=>[],openWindow:async url=>opened.push(url)}};
vm.runInNewContext(readFileSync(new URL('../public/call-push.js',import.meta.url),'utf8'),{self:sw,URL,Date:WorkerDate,caches:{open:async()=>({match:async key=>{if(key.includes('__message_background_style__')){assert(key.endsWith('account=bob'));if(styleReadFails)throw Error('unavailable');if(switchOnStyle)state={...state,uid:'alice'};return styleEntry?{json:async()=>styleEntry}:null}if(key.includes('__message_quiet_schedule__')){if(quietReadFails)throw Error('cache unavailable');return scheduleEntry?{json:async()=>scheduleEntry}:null}if(key.includes('__message_quiet__')){if(switchOnQuiet)state={...state,uid:'alice'};if(quietReadFails)throw Error('cache unavailable');return quietEntry?{json:async()=>quietEntry}:null}return {json:async()=>state}}})}});
const fire=async(type,event)=>{let promise;handlers[type]({...event,waitUntil:p=>{promise=p}});await promise};
await fire('push',{data:{json:()=>payload}});
assert.equal(shown.length,1);assert.equal(shown[0].title,'Incoming Chater video call');
state=null;await fire('push',{data:{json:()=>payload}});assert.equal(shown.length,1);
state={uid:'bob',enabled:'true'};await fire('push',{data:{json:()=>payload}});assert.equal(shown.length,1);
state={uid:'alice',enabled:true};await fire('push',{data:{json:()=>payload}});assert.equal(shown.length,1);
state={uid:'bob',enabled:false};await fire('push',{data:{json:()=>payload}});assert.equal(shown.length,1);
state={uid:'bob',enabled:true};await fire('push',{data:{json:()=>({...payload,expiresAt:1})}});assert.equal(shown.length,1);
await fire('notificationclick',{notification:{tag:'chater-call-qa-call',data:{recipient:'bob',expiresAt:now+90000},close:()=>{}}});assert(opened[0].includes('/chater/?incoming=1'));
state={uid:'alice',enabled:true};await fire('notificationclick',{notification:{tag:'chater-call-qa-call',data:{recipient:'bob',expiresAt:now+90000},close:()=>{}}});assert(!opened[1].includes('incoming'));
state={uid:'bob',enabled:true};await fire('notificationclick',{notification:{tag:'chater-call-qa-call',data:{recipient:'bob',expiresAt:1},close:()=>{}}});assert(!opened[2].includes('incoming'));
sw.clients.matchAll=async()=>[{url:'https://henrymeraldcompany-bit.github.io/chater/',focus:async()=>{focused++}}];
await fire('notificationclick',{notification:{tag:'chater-call-qa-call',close:()=>{}}});assert.equal(focused,1);
const mp={type:'incoming-message',scope:'direct',sender:'alice',recipient:'bob',id:'alice__bob',messageKey:'A'.repeat(43),expiresAt:Date.now()+10000};
sw.clients.matchAll=async()=>[];
state={uid:'bob',enabled:false,messageEnabled:true,messageReady:true,messagePrefs:{mutedDirect:[],mutedGroups:[],blocked:[]}};
await fire('push',{data:{json:()=>mp}});
assert.equal(shown.length,2);assert.equal(shown.at(-1).title,'New Chater message');
assert(!JSON.stringify(shown.at(-1)).includes('alice__bob'));
state.messagePrefs.mutedDirect=['alice'];await fire('push',{data:{json:()=>mp}});assert.equal(shown.length,2);
state.messagePrefs.mutedDirect=[];state.messagePrefs.blocked=['alice'];await fire('push',{data:{json:()=>mp}});assert.equal(shown.length,2);
state.messagePrefs.blocked=[];state.messageReady=false;await fire('push',{data:{json:()=>mp}});assert.equal(shown.length,2);
state.messageReady=true;state.uid='cathy';await fire('push',{data:{json:()=>mp}});assert.equal(shown.length,2);
state.uid='bob';sw.clients.matchAll=async()=>[{url:sw.registration.scope,visibilityState:'visible'}];await fire('push',{data:{json:()=>mp}});assert.equal(shown.length,2);
sw.clients.matchAll=async()=>[];await fire('notificationclick',{notification:{tag:'chater-message-'+mp.messageKey,data:{recipient:'bob',expiresAt:1},close:()=>{}}});assert(!opened.at(-1).includes('incoming'));
const mentionPayload={...mp,scope:'group',id:'group1',mentioned:true};
await fire('push',{data:{json:()=>mentionPayload}});assert.equal(shown.at(-1).title,'Chater group mention');assert(!JSON.stringify(shown.at(-1)).includes('group1'));
const shownBefore=shown.length;
state.messagePrefs.mutedGroups=['group1'];await fire('push',{data:{json:()=>mentionPayload}});assert.equal(shown.length,shownBefore);
state.messagePrefs.mutedGroups=[];await fire('push',{data:{json:()=>({...mp,mentioned:true})}});assert.equal(shown.at(-1).title,'New Chater message');
// Quiet is per recipient and only changes message sound; expiry and mute/owner
// checks still apply. Never supply vibration with silent:true.
assert.equal(shown.at(-1).options.silent,false);
assert.deepEqual(Array.from(shown.at(-1).options.vibrate),[150,70,150]);
quietEntry={uid:'bob',until:Date.now()+3600000};
await fire('push',{data:{json:()=>mp}});assert.equal(shown.at(-1).options.silent,true);assert(!('vibrate' in shown.at(-1).options));
await fire('push',{data:{json:()=>mentionPayload}});assert.equal(shown.at(-1).title,'Chater group mention');assert.equal(shown.at(-1).options.silent,true);
state.enabled=true;await fire('push',{data:{json:()=>({...payload,expiresAt:Date.now()+10000})}});assert.equal(shown.at(-1).options.silent,false);assert(shown.at(-1).options.vibrate.length>0);
quietEntry={uid:'alice',until:Date.now()+3600000};await fire('push',{data:{json:()=>mp}});assert.equal(shown.at(-1).options.silent,false);
quietEntry={uid:'bob',until:Date.now()-1};await fire('push',{data:{json:()=>mp}});assert.equal(shown.at(-1).options.silent,false);
quietEntry={uid:'bob',until:Date.now()+9*3600000};await fire('push',{data:{json:()=>mp}});assert.equal(shown.at(-1).options.silent,false);
quietReadFails=true;await fire('push',{data:{json:()=>mp}});assert.equal(shown.at(-1).options.silent,true);quietReadFails=false;
quietEntry={uid:'bob',until:Date.now()+3600000};switchOnQuiet=true;const beforeSwitch=shown.length;await fire('push',{data:{json:()=>mp}});assert.equal(shown.length,beforeSwitch);switchOnQuiet=false;
// The exact background script checks the daily device-local clock for both
// direct and group mentions, independently from temporary quiet and calls.
state={uid:'bob',enabled:true,messageEnabled:true,messageReady:true,messagePrefs:{mutedDirect:[],mutedGroups:[],blocked:[]}};
quietEntry=null;
const wall=new Date(),m=wall.getHours()*60+wall.getMinutes();
scheduleEntry={uid:'bob',start:m,end:(m+2)%1440};
await fire('push',{data:{json:()=>({...mp,expiresAt:Date.now()+10000})}});assert.equal(shown.at(-1).options.silent,true);assert(!('vibrate' in shown.at(-1).options));
await fire('push',{data:{json:()=>({...mentionPayload,expiresAt:Date.now()+10000})}});assert.equal(shown.at(-1).options.silent,true);
await fire('push',{data:{json:()=>({...payload,expiresAt:Date.now()+10000})}});assert.equal(shown.at(-1).options.silent,false);
scheduleEntry={uid:'alice',start:m,end:(m+2)%1440};await fire('push',{data:{json:()=>({...mp,expiresAt:Date.now()+10000})}});assert.equal(shown.at(-1).options.silent,false);
scheduleEntry={uid:'bob',start:(m+2)%1440,end:(m+4)%1440};await fire('push',{data:{json:()=>({...mp,expiresAt:Date.now()+10000})}});assert.equal(shown.at(-1).options.silent,false);
scheduleEntry={uid:'bob',start:0,end:0};await fire('push',{data:{json:()=>({...mp,expiresAt:Date.now()+10000})}});assert.equal(shown.at(-1).options.silent,false);
// Deterministic wall-clock boundaries in the actual service worker.
scheduleEntry={uid:'bob',start:1320,end:420};
for(const [hour,minute,expected] of [[21,59,false],[22,0,true],[0,0,true],[6,59,true],[7,0,false]]){
 workerClock=new Date(2027,0,1,hour,minute).getTime();
 await fire('push',{data:{json:()=>({...mp,expiresAt:workerClock+10000})}});
 assert.equal(shown.at(-1).options.silent,expected);
}
workerClock=null;
scheduleEntry=null;
// Style is read by the real service worker only for authorized background
// messages. Mention category privacy and always-silent mode are independent.
styleEntry={uid:'bob',mentionDetail:false,silent:false};
await fire('push',{data:{json:()=>({...mentionPayload,expiresAt:Date.now()+10000})}});
assert.equal(shown.at(-1).title,'New Chater message');assert.equal(shown.at(-1).options.body,'Open Chater to read your message.');assert.equal(shown.at(-1).options.silent,false);
styleEntry={uid:'bob',mentionDetail:true,silent:true};
await fire('push',{data:{json:()=>({...mentionPayload,expiresAt:Date.now()+10000})}});
assert.equal(shown.at(-1).title,'Chater group mention');assert.equal(shown.at(-1).options.silent,true);assert(!('vibrate' in shown.at(-1).options));
await fire('push',{data:{json:()=>({...mp,expiresAt:Date.now()+10000})}});assert.equal(shown.at(-1).options.silent,true);
await fire('push',{data:{json:()=>({...payload,expiresAt:Date.now()+10000})}});assert.equal(shown.at(-1).title,'Incoming Chater video call');assert.equal(shown.at(-1).options.silent,false);
styleEntry={uid:'bob',mentionDetail:false,silent:false};quietEntry={uid:'bob',until:Date.now()+3600000};
await fire('push',{data:{json:()=>({...mentionPayload,expiresAt:Date.now()+10000})}});assert.equal(shown.at(-1).title,'New Chater message');assert.equal(shown.at(-1).options.silent,true);
quietEntry=null;
for(const invalid of [{uid:'alice',mentionDetail:true,silent:false},{uid:'bob',mentionDetail:'true',silent:false},{uid:'bob',mentionDetail:true}]){
 styleEntry=invalid;await fire('push',{data:{json:()=>({...mentionPayload,expiresAt:Date.now()+10000})}});assert.equal(shown.at(-1).title,'New Chater message');assert.equal(shown.at(-1).options.silent,true);
}
styleReadFails=true;await fire('push',{data:{json:()=>({...mentionPayload,expiresAt:Date.now()+10000})}});assert.equal(shown.at(-1).title,'New Chater message');assert.equal(shown.at(-1).options.silent,true);styleReadFails=false;
styleEntry={uid:'bob',mentionDetail:true,silent:false};switchOnStyle=true;const beforeStyleSwitch=shown.length;
await fire('push',{data:{json:()=>({...mentionPayload,expiresAt:Date.now()+10000})}});assert.equal(shown.length,beforeStyleSwitch);
switchOnStyle=false;state.uid='bob';styleEntry=null;
await fire('push',{data:{json:()=>({...mentionPayload,expiresAt:Date.now()+10000})}});assert.equal(shown.at(-1).title,'Chater group mention');assert.equal(shown.at(-1).options.silent,false);
// Missed cards cannot show for an inactive/disabled/visible device or open a stale ring.
const missedPayload={type:'missed-call',callId:'qa-missed',recipient:'bob',sender:'alice',kind:'voice',expiresAt:Date.now()+50000};
let beforeMissed=shown.length;state={uid:'bob',enabled:true,missedEnabled:true};sw.clients.matchAll=async()=>[];
await fire('push',{data:{json:()=>missedPayload}});assert.equal(shown.length,beforeMissed+1);assert.equal(shown.at(-1).title,'Missed Chater voice call');
assert(!JSON.stringify(shown.at(-1)).includes('alice'));
await fire('notificationclick',{notification:{tag:'chater-missed-qa-missed',data:{recipient:'bob',expiresAt:Date.now()+50000},close:()=>{}}});assert(!opened.at(-1).includes('incoming'));
beforeMissed=shown.length;state.missedEnabled=false;await fire('push',{data:{json:()=>missedPayload}});state.missedEnabled=true;state.uid='other';await fire('push',{data:{json:()=>missedPayload}});
state.uid='bob';sw.clients.matchAll=async()=>[{url:sw.registration.scope,visibilityState:'visible'}];await fire('push',{data:{json:()=>missedPayload}});assert.equal(shown.length,beforeMissed);
console.log('Call and message push Worker tests passed: independent Web Push decryption/VAPID signature, approved endpoints, verified caller/recipient isolation, stale/duplicate/revoked device registration, service-worker alert/click.');
