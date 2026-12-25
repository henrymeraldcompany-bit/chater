import assert from 'node:assert/strict';
import Worker,{signedDownload,validAttachment,readBounded} from '../cloudflare/account-deletion/worker.js';
const objects=new Map();
const env={CLOUDINARY_API_KEY:'test-key',CLOUDINARY_API_SECRET:'test-secret',MEDIA:{
 async put(key,body,options){if(objects.has(key)&&options?.onlyIf)return null;const blob=body instanceof Blob?body:await new Response(body).blob();const object={size:blob.size,blob,customMetadata:options?.customMetadata};objects.set(key,object);return object;},
 async head(key){return objects.get(key)||null;},
 async get(key){const object=objects.get(key);return object?{...object,body:object.blob.stream()}:null;},
 async delete(key){for(const k of Array.isArray(key)?key:[key])objects.delete(k);},
 async list({prefix}){return {objects:[...objects.keys()].filter(key=>key.startsWith(prefix)).map(key=>({key})),truncated:false}}
}};

assert.equal(new URL(await signedDownload(env,'uid','id','qa.txt',123456)).searchParams.get('signature'),'d0d69ce0f8247929a01cb5dc1383528d3c9e7461');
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
let downloads=0,deleted=0,groupMember=true,groupDeleted=false,groupAdminOnly=false;
const ticketFields={scope:str('notes'),targetUid:str('alice'),name:str('test.txt'),mime:str('text/plain'),size:int(4),createdAt:{timestampValue:new Date().toISOString()}};
const attachmentFields={ticketId:str('test-ticket'),name:str('test.txt'),mime:str('text/plain'),size:int(4)};
globalThis.fetch=async(input,init={})=>{
 const url=String(input);
 if(url.includes('googleapis.com/service_accounts/v1/jwk'))return Response.json({keys:[jwk]});
 if(url.includes('firestore.googleapis.com')){
  if(url.endsWith('/groups/test-group/messages/group-msg')){
   if(!groupMember||init.headers.authorization!=='Bearer '+bob||groupDeleted)return new Response('',{status:403});
   return Response.json({fields:{senderId:str('alice'),attachment:{mapValue:{fields:{...attachmentFields,ticketId:str('group-ticket')}}}}});
  }
  if(init.headers.authorization!=='Bearer '+alice)return new Response('',{status:403});
  if(url.endsWith('/groups/test-group'))return groupMember?Response.json({fields:{memberIds:{arrayValue:{values:[str('alice'),str('bob')]}},adminIds:{arrayValue:{values:[str('bob')]}},adminOnly:{booleanValue:groupAdminOnly}}}):new Response('',{status:403});
  if(url.endsWith('/users/alice/attachmentTickets/group-ticket'))return Response.json({fields:{...ticketFields,scope:str('group'),targetUid:str('test-group'),conversationId:str('test-group')}});
  if(url.endsWith('/users/alice/attachmentTickets/test-ticket'))return Response.json({fields:ticketFields});
  if(url.endsWith('/users/alice/notes/test-ticket'))return objects.has('users/alice/attachments/test-ticket.txt')?Response.json({fields:{text:str('note'),attachment:{mapValue:{fields:attachmentFields}}}}):new Response('',{status:404});
  return new Response('',{status:404});
 }
 if(url.includes('/raw/upload')){
  assert.equal(init.body.get('api_key'),'test-key');
  assert.match(init.body.get('signature'),/^[a-f0-9]{40}$/);
  assert.equal(init.body.get('type'),'authenticated');
  assert.match(init.body.get('public_id'),/^chater\/chat-media\/alice\/(test-ticket|group-ticket)\.txt$/);
  assert.equal(init.body.get('file').size,4);
  throw Error('New attachments must never upload to the old provider');return Response.json({type:'authenticated',resource_type:'raw',public_id:init.body.get('public_id'),bytes:4});
 }
 if(url.includes('/raw/download')){
  assert.equal(new URL(url).searchParams.get('type'),'authenticated');downloads++;return new Response('test');
 }
 if(url.includes('/resources/raw/authenticated')&&init.method==='DELETE'){deleted++;return Response.json({deleted:{'chater/chat-media/alice/test-ticket.txt':'deleted'}});}
 throw Error('Unexpected request '+url);
};
const request=(path,token,method='GET',body)=>new Request('https://app.example'+path,{method,headers:token?{authorization:'Bearer '+token}:{},...(body?{body}:{})});
assert.equal((await Worker.fetch(request('/attachment-upload?ticket=test-ticket',null,'POST','test'),env)).status,401);
assert.equal((await Worker.fetch(request('/attachment-upload?ticket=test-ticket',alice,'POST','wrong'),env)).status,400);
const upload=await Worker.fetch(request('/attachment-upload?ticket=test-ticket',alice,'POST','test'),env);
assert.equal(upload.status,200);assert.deepEqual(await upload.json(),{ok:true,attachment:{ticketId:'test-ticket',name:'test.txt',mime:'text/plain',size:4}});
const blocked=await Worker.fetch(request('/attachment-download?scope=notes&id=test-ticket',stranger),env);
assert.equal(blocked.status,404);assert.equal(downloads,0);
const file=await Worker.fetch(request('/attachment-download?scope=notes&id=test-ticket',alice),env);
assert.equal(file.status,200);assert.equal(file.headers.get('content-type'),'application/octet-stream');assert.equal(await file.text(),'test');assert.equal(downloads,0);
assert.equal((await Worker.fetch(request('/attachment-delete-note?scope=notes&id=test-ticket',stranger,'POST'),env)).status,404);
assert.equal((await Worker.fetch(request('/attachment-delete-note?scope=notes&id=test-ticket',alice,'POST'),env)).status,200);assert.equal(deleted,0);assert.ok(!objects.has('users/alice/attachments/test-ticket.txt'));
groupAdminOnly=true;
assert.equal((await Worker.fetch(request('/attachment-upload?ticket=group-ticket',alice,'POST','test'),env)).status,403);
groupAdminOnly=false;
assert.equal((await Worker.fetch(request('/attachment-upload?ticket=group-ticket',alice,'POST','test'),env)).status,200);
assert.equal((await Worker.fetch(request('/attachment-download?scope=group&id=test-group&message=group-msg',stranger),env)).status,404);
const groupFile=await Worker.fetch(request('/attachment-download?scope=group&id=test-group&message=group-msg',bob),env);
assert.equal(groupFile.status,200);assert.equal(await groupFile.text(),'test');
groupMember=false;
assert.equal((await Worker.fetch(request('/attachment-download?scope=group&id=test-group&message=group-msg',bob),env)).status,404);
assert.equal((await Worker.fetch(request('/attachment-upload?ticket=group-ticket',alice,'POST','test'),env)).status,403);
groupMember=true;groupDeleted=true;
assert.equal((await Worker.fetch(request('/attachment-download?scope=group&id=test-group&message=group-msg',bob),env)).status,404);
console.log('Attachment worker tests passed: R2 upload, verified token, bounded body, authenticated upload, owner-only proxy and cleanup.');
