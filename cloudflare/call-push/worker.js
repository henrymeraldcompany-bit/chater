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
const MAX_BODY=8192, DEVICE_TTL=90*24*60*60*1000, RING_MS=90000;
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
async function readCall(token,id){
 const response=await fetch("https://firestore.googleapis.com/v1/projects/"+FIREBASE_PROJECT_ID+"/databases/(default)/documents/calls/"+encodeURIComponent(id),{headers:{authorization:"Bearer "+token},cache:"no-store"});
 if(!response.ok)return null;const fields=(await response.json()).fields||{};
 return {callerId:fields.callerId?.stringValue,calleeId:fields.calleeId?.stringValue,kind:fields.kind?.stringValue,state:fields.state?.stringValue,createdAt:Date.parse(fields.createdAt?.timestampValue||"")}
}
async function sendPush(device,jwk,payload,ttl){
 const endpoint=pushEndpoint(device.endpoint);
 if(!endpoint)return 410
 const body=await encryptPayload(device,payload);
 const authorization=await vapidAuthorization(endpoint,jwk);
 const response=await fetch(endpoint,{method:"POST",headers:{authorization,"content-encoding":"aes128gcm","content-type":"application/octet-stream","TTL":String(ttl),"Urgency":"high","Topic":payload.callId.slice(0,32)},body,redirect:"error"});
 return response.status
}
export function createHandler(deps={verify:verifyFirebaseToken,readCall,sendPush,now:()=>Date.now()}){
 return async function handle(request,env){
  const url=new URL(request.url),origin=request.headers.get("origin");
  if(origin&&origin!==ALLOWED_ORIGIN)return json({error:"Origin not allowed."},403);
  if(request.method==="OPTIONS")return json({ok:true});
  if(request.method==="GET"&&(url.pathname==="/health"||url.pathname==="/public-key")){
   if(!env.VAPID_JWK||!env.PUSH_DB)return json({ok:false,error:"Call notifications not configured."},503);
   try{const jwk=JSON.parse(env.VAPID_JWK);return json(url.pathname==="/public-key"?{publicKey:publicKey(jwk)}:{ok:true,service:"chater-call-push"})}catch{return json({ok:false},503)}
  }
  if(request.method!=="POST"||!["/register","/unregister","/notify"].includes(url.pathname))return json({error:"Not found."},404);
  if(!env.PUSH_DB||!env.VAPID_JWK)return json({error:"Call notifications not configured."},503);
  const authorization=request.headers.get("authorization")||"";
  if(!authorization.startsWith("Bearer ")||authorization.length>12000)return json({error:"Sign in first."},401);
  const token=authorization.slice(7);let claims;
  try{claims=await deps.verify(token,false)}catch{return json({error:"Invalid or unverified session."},401)}
  let body;try{body=await readJson(request)}catch{return json({error:"Invalid request."},400)}
  const db=env.PUSH_DB,now=deps.now(),uid=claims.sub;
  try{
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
    const subscription=validateSubscription(body.subscription);
    if(!subscription)return json({error:"Unsupported or invalid push subscription."},400)
    try{await crypto.subtle.importKey("raw",decodeBase64Url(subscription.p256dh),{name:"ECDH",namedCurve:"P-256"},false,[])}catch{return json({error:"Invalid push key."},400)}
    await db.prepare("DELETE FROM devices WHERE expires_at<?").bind(now).run();
    const endpointHash=await digest(subscription.endpoint);
    const existing=await db.prepare("SELECT device_hash FROM devices WHERE endpoint_hash=?").bind(endpointHash).first();
    if(existing&&existing.device_hash!==deviceHash)return json({error:"This browser subscription belongs to another installation. Reset it and enable notifications again."},409)
    const writes=await db.batch([versionWrite,db.prepare("INSERT INTO devices(device_hash,endpoint_hash,uid,endpoint,p256dh,auth_secret,updated_at,expires_at) SELECT ?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM device_versions WHERE device_hash=? AND sequence=?) ON CONFLICT(device_hash) DO UPDATE SET endpoint_hash=excluded.endpoint_hash,uid=excluded.uid,endpoint=excluded.endpoint,p256dh=excluded.p256dh,auth_secret=excluded.auth_secret,updated_at=excluded.updated_at,expires_at=excluded.expires_at")
     .bind(deviceHash,endpointHash,uid,subscription.endpoint,subscription.p256dh,subscription.auth,now,now+DEVICE_TTL,deviceHash,sequence)]);
    if(!writes[0].meta?.changes)return json({ok:true,stale:true})
    await db.prepare("DELETE FROM devices WHERE uid=? AND device_hash NOT IN (SELECT device_hash FROM devices WHERE uid=? ORDER BY updated_at DESC LIMIT 8)").bind(uid,uid).run();
    return json({ok:true})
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
   const devices=(await db.prepare("SELECT device_hash,endpoint_hash,uid,endpoint,p256dh,auth_secret,updated_at FROM devices WHERE uid=? AND expires_at>? ORDER BY updated_at DESC LIMIT 8").bind(call.calleeId,now).all()).results||[];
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
