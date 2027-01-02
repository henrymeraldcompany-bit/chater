import assert from 'node:assert/strict';
import Worker,{validAttachment,readBounded} from '../cloudflare/account-deletion/worker.js';
import {REPORT_FORMAT,reportAttachmentStorage} from '../tools/attachment-storage-report.mjs';
const objects=new Map();
let headCalls=[],getCalls=[],headOverride=null,revokeAfterHead=false;
let listCalls=[],listOverride=null,profileExists=true,profileReads=0,closeAfterList=false;
const env={MEDIA:{
 async put(key,body,options){if(objects.has(key)&&options?.onlyIf)return null;const blob=body instanceof Blob?body:await new Response(body).blob();const object={size:blob.size,blob,customMetadata:options?.customMetadata};objects.set(key,object);return object;},
 async head(key){headCalls.push(key);if(revokeAfterHead)groupMember=false;if(headOverride)return headOverride(key);return objects.get(key)||null;},
 async get(key){getCalls.push(key);const object=objects.get(key);return object?{...object,body:object.blob.stream()}:null;},
 async delete(key){for(const k of Array.isArray(key)?key:[key])objects.delete(k);},
 async list(options){listCalls.push(options);if(closeAfterList)profileExists=false;if(listOverride)return typeof listOverride==="function"?listOverride(options):listOverride;return {objects:[...objects.entries()].filter(([key])=>key.startsWith(options.prefix)).map(([key,object])=>({key,size:object.size})),truncated:false}}
}};

assert.equal(validAttachment({ticketId:'id',name:'test.txt',mime:'text/plain',size:4}),true);
assert.ok(!validAttachment({ticketId:'../other',name:'bad',mime:'text/html',size:1}));
await assert.rejects(()=>readBounded(new Request('https://example.test/',{method:'POST',body:'large'}),2));

const key=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const jwk=await crypto.subtle.exportKey('jwk',key.publicKey);
jwk.kid='qa-only';
const b64=value=>Buffer.from(value).toString('base64url');
const now=Math.floor(Date.now()/1000);
async function testToken(uid) {
 const prefix=b64(JSON.stringify({alg:'RS256',kid:'qa-only'}))+'.'+b64(JSON.stringify({aud:'chater-8f834',iss:'https://securetoken.google.com/chater-8f834',sub:uid,exp:now+60,iat:now,auth_time:now,email_verified:true}));
 const signature=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key.privateKey,new TextEncoder().encode(prefix));
 return prefix+'.'+b64(new Uint8Array(signature));
}
const alice=await testToken('alice'), stranger=await testToken('stranger'), bob=await testToken('bob');
const str=stringValue=>({stringValue}),int=value=>({integerValue:String(value)});
let groupMember=true,groupDeleted=false,groupAdminOnly=false,legacyGroup=false,malformedPolicy=false,resumeExpired=false;
const LARGE=5*1024*1024+17;
const ticketFields={scope:str('notes'),targetUid:str('alice'),name:str('test.txt'),mime:str('text/plain'),size:int(4),createdAt:{timestampValue:new Date().toISOString()}};
const attachmentFields={ticketId:str('test-ticket'),name:str('test.txt'),mime:str('text/plain'),size:int(4)};
globalThis.fetch=async(input,init={})=>{
 const url=String(input);
 if(url.includes('googleapis.com/service_accounts/v1/jwk'))return Response.json({keys:[jwk]});
 if(url.includes('firestore.googleapis.com')){
  if(url.endsWith('/conversations/alice__bob/messages/direct-msg')){
   if(!["Bearer "+alice,"Bearer "+bob].includes(init.headers.authorization))return new Response('',{status:403});
   return Response.json({fields:{senderId:str('alice'),attachment:{mapValue:{fields:attachmentFields}}}});
  }
  if(url.endsWith('/groups/test-group/messages/group-msg')){
   if(!groupMember||init.headers.authorization!=='Bearer '+bob||groupDeleted)return new Response('',{status:403});
   return Response.json({fields:{senderId:str('alice'),attachment:{mapValue:{fields:{...attachmentFields,ticketId:str('group-ticket')}}}}});
  }
  if(url.endsWith('/documents/users/alice')&&init.headers.authorization==='Bearer '+alice){profileReads++;return profileExists?Response.json({fields:{uid:str('alice')}}):new Response('',{status:404});}
  if(url.endsWith('/documents/users/bob')&&init.headers.authorization==='Bearer '+bob)return Response.json({fields:{uid:str('bob')}});
  if(init.headers.authorization!=='Bearer '+alice)return new Response('',{status:403});
  if(url.endsWith('/groups/test-group'))return groupMember?Response.json({fields:{memberIds:{arrayValue:{values:[str('alice'),str('bob')]}},adminIds:{arrayValue:{values:[str('bob')]}},...(malformedPolicy?{adminOnly:{stringValue:'false'}}:legacyGroup?{onlyAdminsCanSend:{booleanValue:groupAdminOnly}}:{adminOnly:{booleanValue:groupAdminOnly}})}}):new Response('',{status:403});
  if(/\/users\/alice\/attachmentTickets\/(resume-notes|resume-group|resume-conflict|resume-orphan)$/.test(url)){
   const group=url.endsWith('resume-group');
   return Response.json({fields:{scope:str(group?'group':'notes'),targetUid:str(group?'test-group':'alice'),conversationId:str(group?'test-group':''),name:str('large.txt'),mime:str('text/plain'),size:int(LARGE),createdAt:{timestampValue:new Date(Date.now()-(resumeExpired?16*60000:0)).toISOString()}}});
  }
  if(url.endsWith('/users/alice/attachmentTickets/group-ticket'))return Response.json({fields:{...ticketFields,scope:str('group'),targetUid:str('test-group'),conversationId:str('test-group')}});
  if(url.endsWith('/users/alice/attachmentTickets/test-ticket'))return Response.json({fields:ticketFields});
  if(url.endsWith('/users/alice/notes/test-ticket'))return objects.has('users/alice/attachments/test-ticket.txt')?Response.json({fields:{text:str('note'),attachment:{mapValue:{fields:attachmentFields}}}}):new Response('',{status:404});
  return new Response('',{status:404});
 }
 throw Error('Unexpected request '+url);
};
const request=(path,token,method='GET',body)=>new Request('https://app.example'+path,{method,headers:token?{authorization:'Bearer '+token}:{},...(body?{body}:{})});
assert.equal((await Worker.fetch(request('/attachment-upload?ticket=test-ticket',null,'POST','test'),env)).status,401);
assert.equal((await Worker.fetch(request('/attachment-upload?ticket=test-ticket',alice,'POST','wrong'),env)).status,400);
const upload=await Worker.fetch(request('/attachment-upload?ticket=test-ticket',alice,'POST','test'),env);
assert.equal(upload.status,200);assert.deepEqual(await upload.json(),{ok:true,attachment:{ticketId:'test-ticket',name:'test.txt',mime:'text/plain',size:4}});
// An actual generated upload through the current Worker has no authoritative
// versioned destination provenance. It must remain unknown even if a report
// caller guesses an absent record. The diagnostic never mutates its object.
const existing=objects.get('users/alice/attachments/test-ticket.txt');
const snapshotTime=Date.now();
const report=reportAttachmentStorage({format:REPORT_FORMAT,asOf:snapshotTime,hasMore:false,rows:[{
 object:{key:'users/alice/attachments/test-ticket.txt',size:existing.size,uploadedAt:snapshotTime,customMetadata:existing.customMetadata},
 exactLookup:{source:'authoritative-server',observedAt:snapshotTime,path:'users/alice/notes/test-ticket',status:'absent'},
 referenceCoverage:{source:'authoritative-server',observedAt:snapshotTime,status:'complete',references:[]}
}]});
assert.deepEqual(report.counts.unknown,{count:1,bytes:4});assert.equal(report.counts.possibleAbandoned.count,0);
assert.equal(await objects.get('users/alice/attachments/test-ticket.txt').blob.text(),'test');

// Read-only status checks never read/return object bodies or arbitrary keys.
const check=(scope,id,ticket,token,message)=>Worker.fetch(request('/attachment-check?'+new URLSearchParams({scope,id,ticket,...(message?{message}:{})}),token),env);
headCalls=[];getCalls=[];
assert.equal((await check('notes','test-ticket','test-ticket',null)).status,401);
assert.equal((await check('notes','test-ticket','test-ticket',stranger)).status,404);
assert.equal((await check('notes','test-ticket','other',alice)).status,400);
assert.equal((await check('direct','alice__bob','other',bob,'direct-msg')).status,404);
assert.equal(headCalls.length,0);
let checked=await check('notes','test-ticket','test-ticket',alice);
assert.equal(checked.headers.get('cache-control'),'no-store');
assert.deepEqual(await checked.json(),{ok:true,status:'matching'});
checked=await check('direct','alice__bob','test-ticket',bob,'direct-msg');
assert.deepEqual(await checked.json(),{ok:true,status:'matching'});
assert.equal((await check('direct','alice__bob','test-ticket',stranger,'direct-msg')).status,404);
assert.equal((await Worker.fetch(request('/attachment-check?scope=direct&id=alice__bob&ticket=test-ticket&message=direct-msg&key=other',bob),env)).status,400);
assert.equal((await Worker.fetch(request('/attachment-check?scope=direct&id=alice__bob&ticket=test-ticket&message=direct-msg&ticket=test-ticket',bob),env)).status,400);
headOverride=()=>({size:3});assert.deepEqual(await (await check('direct','alice__bob','test-ticket',bob,'direct-msg')).json(),{ok:true,status:'size-mismatch'});
headOverride=()=>null;assert.deepEqual(await (await check('direct','alice__bob','test-ticket',bob,'direct-msg')).json(),{ok:true,status:'missing'});
headOverride=()=>({size:NaN});assert.equal((await check('direct','alice__bob','test-ticket',bob,'direct-msg')).status,502);
headOverride=()=>{throw Error('fixture storage failure')};assert.equal((await check('direct','alice__bob','test-ticket',bob,'direct-msg')).status,502);
headOverride=null;
assert.equal(getCalls.length,0);
assert.ok(headCalls.every(k=>k==='users/alice/attachments/test-ticket.txt'));
const blocked=await Worker.fetch(request('/attachment-download?scope=notes&id=test-ticket',stranger),env);
assert.equal(blocked.status,404);
const file=await Worker.fetch(request('/attachment-download?scope=notes&id=test-ticket',alice),env);
assert.equal(file.status,200);assert.equal(file.headers.get('content-type'),'application/octet-stream');assert.equal(await file.text(),'test');
assert.equal((await Worker.fetch(request('/attachment-delete-note?scope=notes&id=test-ticket',stranger,'POST'),env)).status,404);
assert.equal((await Worker.fetch(request('/attachment-delete-note?scope=notes&id=test-ticket',alice,'POST'),env)).status,200);assert.ok(!objects.has('users/alice/attachments/test-ticket.txt'));
groupAdminOnly=true;
assert.equal((await Worker.fetch(request('/attachment-upload?ticket=group-ticket',alice,'POST','test'),env)).status,403);
groupAdminOnly=false;
assert.equal((await Worker.fetch(request('/attachment-upload?ticket=group-ticket',alice,'POST','test'),env)).status,200);
legacyGroup=true;groupAdminOnly=true;
assert.equal((await Worker.fetch(request('/attachment-upload?ticket=group-ticket',alice,'POST','test'),env)).status,403);
groupAdminOnly=false;
assert.equal((await Worker.fetch(request('/attachment-upload?ticket=group-ticket',alice,'POST','test'),env)).status,200);
malformedPolicy=true;
assert.equal((await Worker.fetch(request('/attachment-upload?ticket=group-ticket',alice,'POST','test'),env)).status,403);
legacyGroup=false;malformedPolicy=false;
assert.equal((await Worker.fetch(request('/attachment-download?scope=group&id=test-group&message=group-msg',stranger),env)).status,404);
const groupFile=await Worker.fetch(request('/attachment-download?scope=group&id=test-group&message=group-msg',bob),env);
assert.equal(groupFile.status,200);assert.equal(await groupFile.text(),'test');
headCalls=[];getCalls=[];
assert.deepEqual(await (await check('group','test-group','group-ticket',bob,'group-msg')).json(),{ok:true,status:'matching'});
assert.equal((await check('group','test-group','group-ticket',stranger,'group-msg')).status,404);
revokeAfterHead=true;
assert.equal((await check('group','test-group','group-ticket',bob,'group-msg')).status,404);
revokeAfterHead=false;groupMember=true;
assert.equal(getCalls.length,0);assert.ok(headCalls.every(k=>k==='users/alice/attachments/group-ticket.txt'));
groupMember=false;
assert.equal((await Worker.fetch(request('/attachment-download?scope=group&id=test-group&message=group-msg',bob),env)).status,404);
assert.equal((await Worker.fetch(request('/attachment-upload?ticket=group-ticket',alice,'POST','test'),env)).status,403);
groupMember=true;groupDeleted=true;
assert.equal((await Worker.fetch(request('/attachment-download?scope=group&id=test-group&message=group-msg',bob),env)).status,404);
await env.MEDIA.put('users/alice/profile/photo.png',new Blob(['photo']),{});
await env.MEDIA.put('users/bob/profile/photo.png',new Blob(['other']),{});
// Real signed synthetic tokens and metadata-only prefix listing; no filenames or raw keys returned.
await env.MEDIA.put('users/alice/private-moments/fixture/clip.mp4',new Blob(['123456']),{});
await env.MEDIA.put('users/alice/wallpapers/general/fixture.jpg',new Blob(['12']),{});
await env.MEDIA.put('users/alice/unknown/fixture.bin',new Blob(['x']),{});
await env.MEDIA.put('users/alice-other/attachments/private.txt',new Blob(['not mine']),{});
const beforeUsage=[...objects.keys()];
let response=await Worker.fetch(request('/storage-usage',null),env);assert.equal(response.status,401);
assert.equal(listCalls.length,0);
response=await Worker.fetch(request('/storage-usage?uid=bob',alice),env);assert.equal(response.status,400);assert.equal(listCalls.length,0);
response=await Worker.fetch(request('/storage-usage',alice),env);assert.equal(response.status,200);
assert.equal(response.headers.get('cache-control'),'no-store');
const usage=await response.json();
assert.deepEqual(listCalls,[{prefix:'users/alice/',limit:1000,include:[]}]);
assert.equal(profileReads,2);assert.equal(usage.scope,'account-r2-prefix');assert.equal(usage.partial,false);
assert.equal(usage.count,5);assert.equal(usage.bytes,18);
assert.deepEqual(usage.categories,{attachments:{count:1,bytes:4},moments:{count:1,bytes:6},profile:{count:1,bytes:5},wallpapers:{count:1,bytes:2},groupAvatars:{count:0,bytes:0},other:{count:1,bytes:1}});
assert.ok(!JSON.stringify(usage).includes('fixture')&&!JSON.stringify(usage).includes('alice'));
assert.deepEqual([...objects.keys()],beforeUsage);
response=await Worker.fetch(request('/storage-usage',bob),env);assert.equal(response.status,200);assert.equal((await response.json()).bytes,5);
response=await Worker.fetch(request('/storage-usage',stranger),env);assert.equal(response.status,403);
listOverride={objects:[{key:'users/alice/attachments/one',size:10}],truncated:true,cursor:'PRIVATE_CURSOR'};
response=await Worker.fetch(request('/storage-usage',alice),env);assert.equal(response.status,200);const partial=await response.json();assert.equal(partial.partial,true);assert.equal(partial.count,1);assert.ok(!JSON.stringify(partial).includes('PRIVATE_CURSOR'));
listOverride={objects:[{key:'users/bob/attachments/one',size:10}],truncated:false};
assert.equal((await Worker.fetch(request('/storage-usage',alice),env)).status,502);
listOverride={objects:[{key:'users/alice/attachments/one',size:10},{key:'users/alice/attachments/one',size:10}],truncated:false};
assert.equal((await Worker.fetch(request('/storage-usage',alice),env)).status,502);
// Extended metadata scan is explicit and never accepts a caller cursor or owner.
const listCount=listCalls.length;
for(const query of ['?scan=extended&uid=bob','?scan=extended&scan=extended','?scan=6','?cursor=PRIVATE_CURSOR'])assert.equal((await Worker.fetch(request('/storage-usage'+query,alice),env)).status,400);
assert.equal(listCalls.length,listCount);
listOverride=options=>options.cursor?{objects:[{key:'users/alice/moments/b',size:20}],truncated:false}:{objects:[{key:'users/alice/attachments/a',size:10}],truncated:true,cursor:'PRIVATE_CURSOR'};
response=await Worker.fetch(request('/storage-usage?scan=extended',alice),env);
assert.equal(response.status,200);
const extended=await response.json();
assert.equal(extended.pages,2);assert.equal(extended.maxPages,5);assert.equal(extended.partial,false);assert.equal(extended.count,2);assert.equal(extended.bytes,30);
assert.equal(extended.categories.attachments.bytes,10);assert.equal(extended.categories.moments.bytes,20);
assert.deepEqual(listCalls.slice(-2),[{prefix:'users/alice/',limit:1000,include:[]},{prefix:'users/alice/',limit:1000,include:[],cursor:'PRIVATE_CURSOR'}]);
assert.ok(!JSON.stringify(extended).includes('PRIVATE_CURSOR')&&!JSON.stringify(extended).includes('users/alice'));
let pageNumber=0;
listOverride=()=>({objects:Array.from({length:1000},(_,i)=>({key:'users/alice/attachments/'+pageNumber+'-'+i,size:1})),truncated:true,cursor:'PAGE_'+(++pageNumber)});
response=await Worker.fetch(request('/storage-usage?scan=extended',alice),env);
assert.equal(response.status,200);const capped=await response.json();assert.equal(capped.partial,true);assert.equal(capped.pages,5);assert.equal(capped.count,5000);assert.equal(capped.bytes,5000);assert.equal(pageNumber,5);
for(const invalid of [
 options=>({objects:[{key:'users/alice/attachments/repeat',size:1}],truncated:true,cursor:options.cursor?'different':'first'}),
 options=>({objects:[{key:options.cursor?'users/bob/attachments/private':'users/alice/attachments/a',size:1}],truncated:!options.cursor,cursor:'first'}),
 ()=>({objects:[],truncated:true,cursor:'same'}),
 ()=>({objects:[],truncated:true})
]){listOverride=invalid;assert.equal((await Worker.fetch(request('/storage-usage?scan=extended',alice),env)).status,502);}
listOverride=null;closeAfterList=true;
assert.equal((await Worker.fetch(request('/storage-usage',alice),env)).status,403);
assert.equal((await Worker.fetch(request('/storage-usage?scan=extended',alice),env)).status,403);
closeAfterList=false;profileExists=true;
assert.deepEqual([...objects.keys()],beforeUsage);
// Resume an actual 5 MiB first part and 17-byte final part with exact SHA.
const bytes=new Uint8Array(LARGE);bytes.fill(97,0,5*1024*1024);bytes.fill(122,5*1024*1024);
const hash=Buffer.from(await crypto.subtle.digest('SHA-256',bytes)).toString('hex');
const resumeReq=(op,ticket,token=alice,body,digest=hash)=>new Request('https://app.example/attachment-resume-'+op+'?ticket='+ticket,{method:op==='status'?'GET':'POST',headers:{...(token?{authorization:'Bearer '+token}:{}),'X-Chater-File-Sha256':digest},...(body?{body}:{})});
const run=(op,ticket,token=alice,body,digest=hash)=>Worker.fetch(resumeReq(op,ticket,token,body,digest),env);
const first=bytes.slice(0,5*1024*1024),last=bytes.slice(5*1024*1024);
const stage='chater-resume-v1/alice/resume-notes/first',final='users/alice/attachments/resume-notes.txt';
assert.equal((await run('status','resume-notes',null)).status,401);
assert.equal((await run('status','resume-notes',stranger)).status,403);
assert.equal((await run('status','resume-notes',alice,undefined,'bad')).status,400);
assert.equal((await (await run('status','resume-notes')).json()).stage,'empty');
assert.equal((await run('finish','resume-notes',alice,last)).status,409);
assert.equal((await run('first','resume-notes',alice,last)).status,400);
assert.equal((await (await run('first','resume-notes',alice,first)).json()).stage,'half');
assert.equal(objects.get(stage).size,5*1024*1024);
assert.equal(objects.has(final),false);
assert.equal((await (await run('status','resume-notes')).json()).stage,'half');
assert.equal((await run('status','resume-notes',alice,undefined,'0'.repeat(64))).status,409);
const wrongFirst=first.slice();wrongFirst[0]=0;
assert.equal((await run('first','resume-notes',alice,wrongFirst)).status,409);
const wrongLast=last.slice();wrongLast[0]=0;
assert.equal((await run('finish','resume-notes',alice,wrongLast)).status,409);
assert.equal(objects.has(final),false);
const complete=await run('finish','resume-notes',alice,last);
assert.equal(complete.status,200);assert.equal((await complete.json()).stage,'complete');
assert.equal(objects.has(stage),false);
assert.deepEqual(new Uint8Array(await objects.get(final).blob.arrayBuffer()),bytes);
assert.equal((await (await run('status','resume-notes')).json()).stage,'complete');
assert.equal((await run('status','resume-notes',alice,undefined,'0'.repeat(64))).status,409);
// No overwrite of a pre-existing legacy object, even if size matches.
await env.MEDIA.put('users/alice/attachments/resume-conflict.txt',new Blob([bytes]),{customMetadata:{owner:'alice',category:'attachment'}});
assert.equal((await run('status','resume-conflict')).status,409);
assert.equal((await run('first','resume-group',alice,first)).status,200);
groupAdminOnly=true;assert.equal((await run('finish','resume-group',alice,last)).status,403);groupAdminOnly=false;
groupMember=false;assert.equal((await run('status','resume-group')).status,403);groupMember=true;
profileExists=false;assert.equal((await run('finish','resume-group',alice,last)).status,403);profileExists=true;
resumeExpired=true;assert.equal((await run('status','resume-group')).status,403);resumeExpired=false;
assert.equal((await run('finish','resume-group',alice,last)).status,200);
assert.equal((await run('first','resume-orphan',alice,first)).status,200);
await env.MEDIA.put('chater-resume-v1/bob/other/first',new Blob(['other']),{});

assert.equal((await Worker.fetch(request('/delete-media',null,'POST'),env)).status,401);
const cleaned=await Worker.fetch(request('/delete-media',alice,'POST'),env);
assert.equal(cleaned.status,200);
assert.ok([...objects.keys()].every(key=>!key.startsWith('users/alice/')));
assert.ok(objects.has('users/bob/profile/photo.png'));
assert.ok([...objects.keys()].every(key=>!key.startsWith('chater-resume-v1/alice/')));
assert.ok(objects.has('chater-resume-v1/bob/other/first'));
console.log('Attachment worker tests passed: R2 upload, verified token, bounded body, authenticated upload, owner-only proxy and cleanup.');
