const FIREBASE_PROJECT_ID = "chater-8f834";
const ALLOWED_ORIGIN = "https://henrymeraldcompany-bit.github.io";
const FIREBASE_JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

function json(data, status = 200, origin = ALLOWED_ORIGIN) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "access-control-allow-origin": origin,
      "access-control-allow-methods": "POST, OPTIONS, GET",
      "access-control-allow-headers": "Authorization, Content-Type",
      "access-control-max-age": "86400",
      "vary": "Origin",
      "cache-control": "no-store",
    },
  });
}

function decodeBase64Url(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function decodeJsonPart(value) {
  return JSON.parse(new TextDecoder().decode(decodeBase64Url(value)));
}

let cachedJwks;
let cachedJwksAt = 0;

async function getFirebaseJwks() {
  if (cachedJwks && Date.now() - cachedJwksAt < 60 * 60 * 1000) return cachedJwks;
  const response = await fetch(FIREBASE_JWKS_URL);
  if (!response.ok) throw new Error("Firebase signing keys are temporarily unavailable.");
  cachedJwks = await response.json();
  cachedJwksAt = Date.now();
  return cachedJwks;
}

async function verifyFirebaseToken(token, requireRecent = false) {
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("Invalid sign-in token.");
  const header = decodeJsonPart(parts[0]);
  const claims = decodeJsonPart(parts[1]);
  if (header.alg !== "RS256" || typeof header.kid !== "string") throw new Error("Unsupported sign-in token.");
  const now = Math.floor(Date.now() / 1000);
  if (
    claims.aud !== FIREBASE_PROJECT_ID ||
    claims.iss !== "https://securetoken.google.com/" + FIREBASE_PROJECT_ID ||
    typeof claims.sub !== "string" ||
    !claims.sub ||
    claims.sub.length > 128 ||
    !Number.isFinite(claims.exp) ||
    claims.exp <= now ||
    !Number.isFinite(claims.iat) ||
    claims.iat > now + 60 ||
    !Number.isFinite(claims.auth_time) ||
    claims.auth_time > now + 60 ||
    (requireRecent && now - claims.auth_time > 10 * 60) ||
    claims.email_verified !== true
  ) {
    throw new Error("Your sign-in session is not recent or verified. Sign in again and retry.");
  }

  const jwks = await getFirebaseJwks();
  const jwk = jwks.keys?.find((key) => key.kid === header.kid && key.kty === "RSA");
  if (!jwk) {
    cachedJwks = undefined;
    const refreshed = await getFirebaseJwks();
    const refreshedKey = refreshed.keys?.find((key) => key.kid === header.kid && key.kty === "RSA");
    if (!refreshedKey) throw new Error("The sign-in token could not be verified.");
    return verifySignature(parts, refreshedKey, claims);
  }
  return verifySignature(parts, jwk, claims);
}

async function verifySignature(parts, jwk, claims) {
  const key = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const valid = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    key,
    decodeBase64Url(parts[2]),
    new TextEncoder().encode(parts[0] + "." + parts[1]),
  );
  if (!valid) throw new Error("The sign-in token could not be verified.");
  return claims;
}


const encoder=new TextEncoder();
const MAX_BODY=32768, MESSAGE_FRESH_MS=120000, MESSAGE_TTL=900, GROUP_BATCH=4, DEVICE_TTL=90*24*60*60*1000, RING_MS=90000;
const ALLOWED_PUSH_HOSTS=new Set(["fcm.googleapis.com","android.googleapis.com","updates.push.services.mozilla.com","web.push.apple.com"]);
const safeId=value=>typeof value==="string"&&/^[A-Za-z0-9_-]{1,160}$/.test(value);
const b64=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
const bytes=(...parts)=>{const length=parts.reduce((n,p)=>n+p.length,0),out=new Uint8Array(length);let pos=0;for(const p of parts){out.set(p,pos);pos+=p.length}return out};
const digest=async value=>b64(await crypto.subtle.digest("SHA-256",encoder.encode(value)));
function pushEndpoint(value){
 if(typeof value!=="string"||value.length<30||value.length>2048)return null;
 try{const u=new URL(value);if(u.protocol!=="https:"||u.username||u.password||u.port||u.hash||!ALLOWED_PUSH_HOSTS.has(u.hostname))return null;
  if(u.hostname==="fcm.googleapis.com"&&!u.pathname.startsWith("/fcm/send/"))return null;
  if(u.hostname==="android.googleapis.com"&&!u.pathname.startsWith("/gcm/send/"))return null;
  if(u.hostname==="updates.push.services.mozilla.com"&&!u.pathname.startsWith("/wpush/"))return null;
  return u.href
 }catch{return null}
}
function validKey(raw,length){try{return typeof raw==="string"&&raw.length<140&&/^[A-Za-z0-9_-]+$/.test(raw)&&decodeBase64Url(raw).length===length}catch{return false}}
export function validateSubscription(input){
 const endpoint=pushEndpoint(input?.endpoint),p256dh=input?.keys?.p256dh,auth=input?.keys?.auth;
 if(!endpoint||!validKey(p256dh,65)||decodeBase64Url(p256dh)[0]!==4||!validKey(auth,16))return null
 return {endpoint,p256dh,auth}
}
async function readJson(request){
 if(!request.body||Number(request.headers.get("content-length")||0)>MAX_BODY)throw Error("Invalid request body.");
 const reader=request.body.getReader(),chunks=[];let n=0;
 try{while(true){const {value,done}=await reader.read();if(done)break;n+=value.byteLength;if(n>MAX_BODY){await reader.cancel();throw Error("Invalid request body.")}chunks.push(value)}}finally{reader.releaseLock()}
 return JSON.parse(new TextDecoder().decode(bytes(...chunks)))
}
function publicKey(jwk){return b64(bytes(new Uint8Array([4]),decodeBase64Url(jwk.x),decodeBase64Url(jwk.y)))}
export async function vapidAuthorization(endpoint,jwk,now=Date.now()){
 const key=await crypto.subtle.importKey("jwk",jwk,{name:"ECDSA",namedCurve:"P-256"},false,["sign"]);
 const header=b64(encoder.encode(JSON.stringify({typ:"JWT",alg:"ES256"})));
 const payload=b64(encoder.encode(JSON.stringify({aud:new URL(endpoint).origin,exp:Math.floor(now/1000)+3600,sub:"https://henrymeraldcompany-bit.github.io/chater/"})));
 const signature=await crypto.subtle.sign({name:"ECDSA",hash:"SHA-256"},key,encoder.encode(header+"."+payload));
 return "vapid t="+header+"."+payload+"."+b64(signature)+", k="+publicKey(jwk)
}
const hkdf=async(ikm,salt,info,length)=>{
 const key=await crypto.subtle.importKey("raw",ikm,"HKDF",false,["deriveBits"]);
 return new Uint8Array(await crypto.subtle.deriveBits({name:"HKDF",hash:"SHA-256",salt,info},key,length*8))
};
// RFC 8291 Web Push content encryption; uses platform ECDH, HKDF and AES-GCM.
export async function encryptPayload(subscription,payload){
 const ua=decodeBase64Url(subscription.p256dh),auth=decodeBase64Url(subscription.auth_secret||subscription.auth);
 const receiver=await crypto.subtle.importKey("raw",ua,{name:"ECDH",namedCurve:"P-256"},false,[]);
 const ephemeral=await crypto.subtle.generateKey({name:"ECDH",namedCurve:"P-256"},true,["deriveBits"]);
 const sender=new Uint8Array(await crypto.subtle.exportKey("raw",ephemeral.publicKey));
 const shared=new Uint8Array(await crypto.subtle.deriveBits({name:"ECDH",public:receiver},ephemeral.privateKey,256));
 const ikm=await hkdf(shared,auth,bytes(encoder.encode("WebPush: info\0"),ua,sender),32);
 const salt=crypto.getRandomValues(new Uint8Array(16));
 const cek=await hkdf(ikm,salt,encoder.encode("Content-Encoding: aes128gcm\0"),16);
 const nonce=await hkdf(ikm,salt,encoder.encode("Content-Encoding: nonce\0"),12);
 const key=await crypto.subtle.importKey("raw",cek,"AES-GCM",false,["encrypt"]);
 const plain=bytes(encoder.encode(JSON.stringify(payload)),new Uint8Array([2]));
 const ciphertext=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv:nonce,tagLength:128},key,plain));
 const rs=new Uint8Array(4);new DataView(rs.buffer).setUint32(0,4096);
 return bytes(salt,rs,new Uint8Array([sender.length]),sender,ciphertext)
}
export async function readCall(token,id){
 const response=await fetch("https://firestore.googleapis.com/v1/projects/"+FIREBASE_PROJECT_ID+"/databases/(default)/documents/calls/"+encodeURIComponent(id),{headers:{authorization:"Bearer "+token},cache:"no-store"});
 if(!response.ok)return null;const fields=(await response.json()).fields||{};
 return {callerId:fields.callerId?.stringValue,calleeId:fields.calleeId?.stringValue,kind:fields.kind?.stringValue,state:fields.state?.stringValue,createdAt:Date.parse(fields.createdAt?.timestampValue||""),conversationId:fields.conversationId?.stringValue,endedAt:Date.parse(fields.endedAt?.timestampValue||""),endReason:fields.endReason?.stringValue,neverAnswered:!["answeredAt","callerConnectedAt","calleeConnectedAt","offer","answer"].some(key=>key in fields)}
}
// A presence query is authorized only for current, unblocked participants.
 // Select names only, discard the result; no presence or private block records
 // are read or disclosed by the caller-facing endpoint.
export async function readMissedAccess(token,call){
 if(!safeId(call.callerId)||!safeId(call.calleeId)||call.conversationId!==[call.callerId,call.calleeId].sort().join("__"))return false;
 const url="https://firestore.googleapis.com/v1/projects/"+FIREBASE_PROJECT_ID+"/databases/(default)/documents/conversations/"+encodeURIComponent(call.conversationId)+":runQuery";
 const response=await fetch(url,{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},cache:"no-store",body:JSON.stringify({structuredQuery:{select:{fields:[{fieldPath:"__name__"}]},from:[{collectionId:"presence"}],limit:1}})});
 if(!response.ok)return false;
 const rows=await response.json();
 return Array.isArray(rows)&&rows.length>0&&rows.length<=2&&rows.every(row=>!row.error);
}
export function validMissedCall(call,uid,now){
 return !!call&&call.callerId===uid&&safeId(call.calleeId)&&call.calleeId!==uid&&call.conversationId===[uid,call.calleeId].sort().join("__")&&["voice","video"].includes(call.kind)&&call.state==="ended"&&call.endReason==="timeout"&&call.neverAnswered===true&&Number.isFinite(call.createdAt)&&Number.isFinite(call.endedAt)&&call.createdAt>0&&call.endedAt-call.createdAt>=RING_MS&&call.endedAt-call.createdAt<=RING_MS+60000&&call.endedAt<=now+5000&&now-call.endedAt<=30000;
}
// The sender cannot supply mention targets to the notification endpoint.
// Resolve only explicitly selected bindings in the authenticated committed
// record. Edits/forwards and malformed legacy metadata get ordinary alerts.
export function committedMentionRecipients(fields){
 if(fields.editedAt||fields.deletedAt||fields.forwarded?.booleanValue===true)return [];
 const text=fields.text?.stringValue,values=fields.mentionBindings?.arrayValue?.values;
 if(typeof text!=="string"||text.length>4000||!Array.isArray(values)||values.length>3)return [];
 const handles=new Set(),uids=new Set();
 for(const value of values){
  const b=value?.mapValue?.fields,handle=b?.handle?.stringValue,uid=b?.uid?.stringValue;
  if(!b||Object.keys(b).length!==2||typeof handle!=="string"||!/^[a-z0-9_]{3,20}$/.test(handle)||!safeId(uid)||uid.length>128||handles.has(handle)||uids.has(uid)||uid===fields.senderId?.stringValue)return [];
  if(!new RegExp('(^|[\\s([{"\'“‘])@'+handle+'(?![a-z0-9_@/])','i').test(text))return [];
  handles.add(handle);uids.add(uid);
 }
 return [...uids]
}
export async function readMessage(token,scope,id,messageId){
 const collection=scope==="group"?"groups":"conversations";
 const base="https://firestore.googleapis.com/v1/projects/"+FIREBASE_PROJECT_ID+"/databases/(default)/documents/"+collection+"/"+encodeURIComponent(id);
 const get=async url=>{const response=await fetch(url,{headers:{authorization:"Bearer "+token},cache:"no-store"});return response.ok?(await response.json()).fields||{}:null};
 const m=await get(base+"/messages/"+encodeURIComponent(messageId));
 if(!m)return null;
 const fields={senderId:m.senderId?.stringValue,recipientId:m.recipientId?.stringValue,createdAt:Date.parse(m.createdAt?.timestampValue||""),deleted:!!m.deletedAt};
 if(scope==="group"){
  const group=await get(base);
  if(!group)return null;
  fields.recipients=(m.recipientIds?.arrayValue?.values||[]).map(v=>v.stringValue);
  fields.members=(group.memberIds?.arrayValue?.values||[]).map(v=>v.stringValue);
  fields.mentioned=committedMentionRecipients(m);
 }
 return fields
}
const validIdList=list=>Array.isArray(list)&&list.length<=256&&list.every(safeId)&&new Set(list).size===list.length;
const parseList=encoded=>{try{const value=JSON.parse(encoded);return validIdList(value)?value:null}catch{return null}};
async function sendPush(device,jwk,payload,ttl){
 const endpoint=pushEndpoint(device.endpoint);
 if(!endpoint)return 410
 const body=await encryptPayload(device,payload);
 const authorization=await vapidAuthorization(endpoint,jwk);
 const response=await fetch(endpoint,{method:"POST",headers:{authorization,"content-encoding":"aes128gcm","content-type":"application/octet-stream","TTL":String(ttl),"Urgency":"high","Topic":(payload.callId||payload.messageKey).slice(0,32)},body,redirect:"error"});
 return response.status
}
export function createHandler(deps={verify:verifyFirebaseToken,readCall,readMessage,sendPush,now:()=>Date.now()}){
 return async function handle(request,env){
  const url=new URL(request.url),origin=request.headers.get("origin");
  if(origin&&origin!==ALLOWED_ORIGIN)return json({error:"Origin not allowed."},403);
  if(request.method==="OPTIONS")return json({ok:true});
  if(request.method==="GET"&&(url.pathname==="/health"||url.pathname==="/public-key")){
   if(!env.VAPID_JWK||!env.PUSH_DB)return json({ok:false,error:"Call notifications not configured."},503);
   try{const jwk=JSON.parse(env.VAPID_JWK);return json(url.pathname==="/public-key"?{publicKey:publicKey(jwk)}:{ok:true,service:"chater-call-push",messagePush:true,mentionPush:true,missedCallPush:true})}catch{return json({ok:false},503)}
  }
  if(request.method!=="POST"||!["/register","/unregister","/notify","/notify-missed","/message-prefs","/notify-message"].includes(url.pathname))return json({error:"Not found."},404);
  if(!env.PUSH_DB||!env.VAPID_JWK)return json({error:"Call notifications not configured."},503);
  const authorization=request.headers.get("authorization")||"";
  if(!authorization.startsWith("Bearer ")||authorization.length>12000)return json({error:"Sign in first."},401);
  const token=authorization.slice(7);let claims;
  try{claims=await deps.verify(token,false)}catch{return json({error:"Invalid or unverified session."},401)}
  let body;try{body=await readJson(request)}catch{return json({error:"Invalid request."},400)}
  const db=env.PUSH_DB,now=deps.now(),uid=claims.sub;
  try{
   if(url.pathname==="/message-prefs"){
    if(!validIdList(body.mutedDirect)||!validIdList(body.mutedGroups)||!validIdList(body.blocked)||!Number.isSafeInteger(body.version)||Math.abs(Math.floor(body.version/1000)-now)>300000)return json({error:"Invalid notification preferences."},400);
    const write=await db.prepare("INSERT INTO message_prefs(uid,muted_direct,muted_groups,blocked,updated_at,version) VALUES(?,?,?,?,?,?) ON CONFLICT(uid) DO UPDATE SET muted_direct=excluded.muted_direct,muted_groups=excluded.muted_groups,blocked=excluded.blocked,updated_at=excluded.updated_at,version=excluded.version WHERE excluded.version>=message_prefs.version").bind(uid,JSON.stringify(body.mutedDirect),JSON.stringify(body.mutedGroups),JSON.stringify(body.blocked),now,body.version).run();
    return json({ok:true,stale:!write.meta?.changes})
   }
   if(url.pathname==="/notify-message"){
    const {scope,id,messageId,batch=0}=body;
    if(!["direct","group"].includes(scope)||!safeId(id)||!safeId(messageId)||!Number.isSafeInteger(batch)||batch<0||batch>63||(scope==="direct"&&batch!==0))return json({error:"Invalid message."},400)
    const minute=Math.floor(now/60000);
    await db.prepare("DELETE FROM message_rate WHERE bucket<?").bind(minute-2).run();
    const rate=await db.prepare("INSERT INTO message_rate(uid,bucket,attempts) VALUES(?,?,1) ON CONFLICT(uid,bucket) DO UPDATE SET attempts=message_rate.attempts+1 WHERE message_rate.attempts<90").bind(uid,minute).run();
    if(!rate.meta?.changes)return json({error:"Notification rate limited."},429);
    const m=await (deps.readMessage||readMessage)(token,scope,id,messageId);
    if(!m||m.senderId!==uid||m.deleted||!Number.isFinite(m.createdAt)||m.createdAt>now+5000||now-m.createdAt>MESSAGE_FRESH_MS)return json({error:"A fresh, committed message is required."},403);
    let recipients=[];
    if(scope==="direct"){
     if(!safeId(m.recipientId)||m.recipientId===uid||id!==[uid,m.recipientId].sort().join("__"))return json({error:"Invalid message participants."},403);
     recipients=[m.recipientId]
    }else{
     if(!validIdList(m.recipients)||!validIdList(m.members)||!m.members.includes(uid)||m.recipients.includes(uid))return json({error:"Group membership is unavailable."},403);
     const members=new Set(m.members);
     recipients=m.recipients.slice().sort().slice(batch*GROUP_BATCH,(batch+1)*GROUP_BATCH).filter(x=>members.has(x))
    }
    await db.prepare("DELETE FROM sent_messages WHERE expires_at<?").bind(now).run();
    const jwk=JSON.parse(env.VAPID_JWK);
    for(const recipient of recipients){
     const prefs=await db.prepare("SELECT muted_direct,muted_groups,blocked FROM message_prefs WHERE uid=?").bind(recipient).first();
     const mutedDirect=parseList(prefs?.muted_direct),mutedGroups=parseList(prefs?.muted_groups),blocked=parseList(prefs?.blocked);
     // Fail closed when the recipient has not opted in and synchronized privacy.
     if(!mutedDirect||!mutedGroups||!blocked||blocked.includes(uid)||(scope==="direct"?mutedDirect.includes(uid):mutedGroups.includes(id)))continue;
     const messageKey=await digest([scope,id,messageId,recipient].join(":"));
     const devices=(await db.prepare("SELECT device_hash,endpoint_hash,uid,endpoint,p256dh,auth_secret,updated_at FROM devices WHERE uid=? AND expires_at>? AND message_enabled=1 ORDER BY updated_at DESC LIMIT 8").bind(recipient,now).all()).results||[];
     if(!devices.length)continue;
     const inserted=await db.prepare("INSERT OR IGNORE INTO sent_messages(message_key,expires_at) VALUES(?,?)").bind(messageKey,now+MESSAGE_TTL*1000).run();
     if(!inserted.meta?.changes)continue;
     const payload={type:"incoming-message",scope,id,sender:uid,recipient,messageKey,expiresAt:now+MESSAGE_TTL*1000,...(scope==="group"&&Array.isArray(m.mentioned)&&m.mentioned.includes(recipient)?{mentioned:true}:{})};
     await Promise.all(devices.map(async device=>{
      try{const status=await deps.sendPush(device,jwk,payload,MESSAGE_TTL);
       if(status===404||status===410)await db.prepare("DELETE FROM devices WHERE endpoint_hash=? AND uid=? AND updated_at=?").bind(device.endpoint_hash,device.uid,device.updated_at).run()
      }catch{/* Notification is best-effort; chat delivery is independent. */}
     }));
    }
    // Do not reveal subscriptions, blocks, mutes, or recipient response to sender.
    return json({ok:true})
   }
   if(url.pathname==="/register"||url.pathname==="/unregister"){
    if(!validKey(body.deviceKey,32)||!Number.isSafeInteger(body.sequence)||body.sequence<=0)return json({error:"Invalid device registration."},400);
    const deviceHash=await digest(body.deviceKey),sequence=body.sequence;
    const versionWrite=db.prepare("INSERT INTO device_versions(device_hash,sequence,updated_at) VALUES(?,?,?) ON CONFLICT(device_hash) DO UPDATE SET sequence=excluded.sequence,updated_at=excluded.updated_at WHERE excluded.sequence>device_versions.sequence").bind(deviceHash,sequence,now);
    if(url.pathname==="/unregister"){
     // Possession of this installation's random secret permits detaching
     // the installation on account switch, not reading or changing other devices.
     const result=await db.batch([versionWrite,db.prepare("DELETE FROM devices WHERE device_hash=? AND EXISTS (SELECT 1 FROM device_versions WHERE device_hash=? AND sequence=?)").bind(deviceHash,deviceHash,sequence)]);
     return json({ok:true,stale:!result[0].meta?.changes})
    }
    const callEnabled=body.callEnabled===undefined?true:body.callEnabled,messageEnabled=body.messageEnabled===undefined?false:body.messageEnabled,missedEnabled=body.missedEnabled===undefined?false:body.missedEnabled;
    if(typeof callEnabled!=="boolean"||typeof messageEnabled!=="boolean"||typeof missedEnabled!=="boolean"||(missedEnabled&&!callEnabled)||(!callEnabled&&!messageEnabled))return json({error:"Invalid notification settings."},400);
    const subscription=validateSubscription(body.subscription);
    if(!subscription)return json({error:"Unsupported or invalid push subscription."},400)
    try{await crypto.subtle.importKey("raw",decodeBase64Url(subscription.p256dh),{name:"ECDH",namedCurve:"P-256"},false,[])}catch{return json({error:"Invalid push key."},400)}
    await db.prepare("DELETE FROM devices WHERE expires_at<?").bind(now).run();
    const endpointHash=await digest(subscription.endpoint);
    const existing=await db.prepare("SELECT device_hash FROM devices WHERE endpoint_hash=?").bind(endpointHash).first();
    if(existing&&existing.device_hash!==deviceHash)return json({error:"This browser subscription belongs to another installation. Reset it and enable notifications again."},409)
    const writes=await db.batch([versionWrite,db.prepare("INSERT INTO devices(device_hash,endpoint_hash,uid,endpoint,p256dh,auth_secret,updated_at,expires_at,call_enabled,message_enabled,missed_enabled) SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM device_versions WHERE device_hash=? AND sequence=?) ON CONFLICT(device_hash) DO UPDATE SET endpoint_hash=excluded.endpoint_hash,uid=excluded.uid,endpoint=excluded.endpoint,p256dh=excluded.p256dh,auth_secret=excluded.auth_secret,updated_at=excluded.updated_at,expires_at=excluded.expires_at,call_enabled=excluded.call_enabled,message_enabled=excluded.message_enabled,missed_enabled=excluded.missed_enabled")
     .bind(deviceHash,endpointHash,uid,subscription.endpoint,subscription.p256dh,subscription.auth,now,now+DEVICE_TTL,callEnabled?1:0,messageEnabled?1:0,missedEnabled?1:0,deviceHash,sequence)]);
    if(!writes[0].meta?.changes)return json({ok:true,stale:true})
    await db.prepare("DELETE FROM devices WHERE uid=? AND device_hash NOT IN (SELECT device_hash FROM devices WHERE uid=? ORDER BY updated_at DESC LIMIT 8)").bind(uid,uid).run();
    return json({ok:true})
   }
   if(url.pathname==="/notify-missed"){
    const callId=body.callId;
    if(!safeId(callId))return json({error:"Invalid call."},400);
    const minute=Math.floor(now/60000);
    await db.prepare("DELETE FROM message_rate WHERE bucket<?").bind(minute-2).run();
    const rate=await db.prepare("INSERT INTO message_rate(uid,bucket,attempts) VALUES(?,?,1) ON CONFLICT(uid,bucket) DO UPDATE SET attempts=message_rate.attempts+1 WHERE message_rate.attempts<12").bind("missed:"+uid,minute).run();
    if(!rate.meta?.changes)return json({error:"Notification rate limited."},429);
    const call=await deps.readCall(token,callId);
    if(!validMissedCall(call,uid,now)||!await (deps.readMissedAccess||readMissedAccess)(token,call))return json({error:"A fresh confirmed unanswered call is required."},403);
    await db.prepare("DELETE FROM sent_calls WHERE expires_at<?").bind(now).run();
    const devices=(await db.prepare("SELECT device_hash,endpoint_hash,uid,endpoint,p256dh,auth_secret,updated_at FROM devices WHERE uid=? AND expires_at>? AND call_enabled=1 AND missed_enabled=1 ORDER BY updated_at DESC LIMIT 8").bind(call.calleeId,now).all()).results||[];
    if(!devices.length)return json({ok:true});
    const inserted=await db.prepare("INSERT OR IGNORE INTO sent_calls(call_id,expires_at) VALUES(?,?)").bind("missed:"+callId,now+300000).run();
    if(!inserted.meta?.changes)return json({ok:true});
    const payload={type:"missed-call",callId,recipient:call.calleeId,sender:uid,kind:call.kind,expiresAt:now+300000};
    const jwk=JSON.parse(env.VAPID_JWK);
    await Promise.all(devices.map(async device=>{
     try{const status=await deps.sendPush(device,jwk,payload,300);
      if(status===404||status===410)await db.prepare("DELETE FROM devices WHERE endpoint_hash=? AND uid=? AND updated_at=?").bind(device.endpoint_hash,device.uid,device.updated_at).run()
     }catch{/* Best effort, independent of confirmed call history. */}
    }));
    return json({ok:true});
   }
   const callId=body.callId;
   if(!safeId(callId))return json({error:"Invalid call."},400)
   const call=await deps.readCall(token,callId);
   if(!call||call.callerId!==uid||call.calleeId===uid||!call.calleeId||call.state!=="ringing"||!["voice","video"].includes(call.kind)||!Number.isFinite(call.createdAt)||call.createdAt>now+5000||now-call.createdAt>=RING_MS)return json({error:"A fresh call to an established Chater contact is required."},403)
   // Firestore rules authorize the real caller, enforce rate/both-direction
   // block, and validate the established conversation before this call exists.
   await db.prepare("DELETE FROM sent_calls WHERE expires_at<?").bind(now).run();
   const inserted=await db.prepare("INSERT OR IGNORE INTO sent_calls(call_id,expires_at) VALUES(?,?)").bind(callId,now+RING_MS).run();
   if(!inserted.meta?.changes)return json({ok:true,duplicate:true,accepted:0})
   const devices=(await db.prepare("SELECT device_hash,endpoint_hash,uid,endpoint,p256dh,auth_secret,updated_at FROM devices WHERE uid=? AND expires_at>? AND call_enabled=1 ORDER BY updated_at DESC LIMIT 8").bind(call.calleeId,now).all()).results||[];
   const payload={type:"incoming-call",callId,recipient:call.calleeId,kind:call.kind,expiresAt:call.createdAt+RING_MS};
   const ttl=Math.max(1,Math.min(60,Math.floor((payload.expiresAt-now)/1000)));
   const jwk=JSON.parse(env.VAPID_JWK);
   let accepted=0;
   await Promise.all(devices.map(async device=>{
    try{const status=await deps.sendPush(device,jwk,payload,ttl);
     if(status>=200&&status<300)accepted++;
     else if(status===404||status===410)await db.prepare("DELETE FROM devices WHERE endpoint_hash=? AND uid=? AND updated_at=?").bind(device.endpoint_hash,device.uid,device.updated_at).run()
    }catch{/* Provider unavailable; never claim delivery or reveal endpoint. */}
   }));
   return json({ok:true,accepted})
  }catch{return json({error:"Call notification service temporarily unavailable."},503)}
 }
}
export default {fetch:createHandler()};
