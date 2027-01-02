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
      "access-control-allow-headers": "Authorization, Content-Type, X-Chater-File-Sha256",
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

async function verifyFirebaseToken(token, requireRecent = true) {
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

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const firestoreBase = "https://firestore.googleapis.com/v1/projects/" + FIREBASE_PROJECT_ID + "/databases/(default)/documents/";
const safeSegment = value => typeof value === "string" && /^[A-Za-z0-9_-]{1,160}$/.test(value);
const approvedExtensions = new Set(["txt","pdf","doc","docx","odt","rtf","xls","xlsx","ods","csv","ppt","pptx","jpg","jpeg","png","gif","webp","mp3","wav","ogg","m4a","mp4","webm"]);
function attachmentExt(name) {
  const extension=typeof name==="string"?name.split(".").pop().toLowerCase():"";
  return approvedExtensions.has(extension)?extension:null;
}
const r2AttachmentKey=(uid,ticket,name)=>"users/"+uid+"/attachments/"+ticket+"."+attachmentExt(name);

async function readMemberDoc(token, parts) {
  if (parts.some(part => !safeSegment(part))) return null;
  const response = await fetch(firestoreBase + parts.map(encodeURIComponent).join("/"), {
    headers: {authorization: "Bearer " + token}, cache: "no-store"
  });
  if (!response.ok) return null;
  const value = await response.json();
  return value.fields || {};
}
function readString(fields, key) { return fields?.[key]?.stringValue; }
function readNumber(fields, key) { return Number(fields?.[key]?.integerValue); }
function readAttachment(fields) {
  const data = fields?.attachment?.mapValue?.fields;
  if (!data) return null;
  return {ticketId: readString(data,"ticketId"), name: readString(data,"name"), mime:readString(data,"mime"), size:readNumber(data,"size")};
}
function validAttachment(meta) {
  return meta && safeSegment(meta.ticketId)
    && typeof meta.name === "string" && meta.name.length > 0 && meta.name.length <= 160 && !!attachmentExt(meta.name)
    && typeof meta.mime === "string" && /^[a-zA-Z0-9.+-]+\/[a-zA-Z0-9.+-]+$/.test(meta.mime) && meta.mime.length <= 100
    && Number.isInteger(meta.size) && meta.size > 0 && meta.size <= MAX_ATTACHMENT_BYTES;
}
async function readBounded(request, max) {
  if (Number(request.headers.get("content-length") || 0) > max || !request.body) throw new Error("File is too large or missing.");
  const reader = request.body.getReader(), chunks = [];
  let total = 0;
  for (;;) {
    const result = await reader.read();
    if (result.done) break;
    total += result.value.byteLength;
    if (total > max) {await reader.cancel(); throw new Error("File is too large.");}
    chunks.push(result.value);
  }
  return new Blob(chunks, {type:"application/octet-stream"});
}
async function authenticateAttachment(request) {
  const token=(request.headers.get("authorization")||"").match(/^Bearer\s+(.+)$/i)?.[1];
  if(!token)return null;
  try { const claims=await verifyFirebaseToken(token,false);return safeSegment(claims.sub)?{token,uid:claims.sub}:null; }
  catch {return null;}
}
async function uploadAttachment(request, env, url) {
  const actor=await authenticateAttachment(request);
  if(!actor)return json({error:"Sign in to upload an attachment."},401);
  const ticket=url.searchParams.get("ticket");
  if(!safeSegment(ticket))return json({error:"Invalid attachment ticket."},400);
  const fields=await readMemberDoc(actor.token,["users",actor.uid,"attachmentTickets",ticket]);
  const meta={ticketId:ticket,name:readString(fields,"name"),mime:readString(fields,"mime"),size:readNumber(fields,"size")};
  const created=Date.parse(fields?.createdAt?.timestampValue||"");
  if(!fields||!validAttachment(meta)||!Number.isFinite(created)||Date.now()-created>15*60000||created>Date.now()+60000)
    return json({error:"Attachment ticket is missing or expired."},403);
  if(readString(fields,'scope')==='group'){
    const groupId=readString(fields,'conversationId');
    if(!safeSegment(groupId)||groupId!==readString(fields,'targetUid'))return json({error:'Invalid group attachment ticket.'},403);
    const group=await readMemberDoc(actor.token,['groups',groupId]);
    const members=group?.memberIds?.arrayValue?.values?.map(v=>v.stringValue)||[];
    const admins=group?.adminIds?.arrayValue?.values?.map(v=>v.stringValue)||[];
    const adminsOnly=group&&Object.hasOwn(group,'adminOnly')?group.adminOnly?.booleanValue!==false:group?.onlyAdminsCanSend?.booleanValue!==false;
    if(!group||!members.includes(actor.uid)||(adminsOnly&&!admins.includes(actor.uid)))return json({error:'Group access or posting permission has ended.'},403);
  }
  let file;
  try {file=await readBounded(request,MAX_ATTACHMENT_BYTES);}
  catch {return json({error:"Attachments are limited to 10 MB."},413);}
  if(file.size!==meta.size)return json({error:"File size does not match the approved ticket."},400);
  try {
    if(!env.MEDIA)return json({error:"Private storage is not configured."},503);
    const key=r2AttachmentKey(actor.uid,ticket,meta.name);
    const created=await env.MEDIA.put(key,file,{httpMetadata:{contentType:"application/octet-stream"},customMetadata:{owner:actor.uid,category:"attachment",size:String(meta.size)},onlyIf:{etagDoesNotMatch:"*"}});
    if(!created){const existing=await env.MEDIA.head(key);if(!existing||existing.size!==meta.size)return json({error:"Attachment already exists with different bytes."},409);}
    return json({ok:true,attachment:meta});
  }catch{return json({error:"Private attachment storage is temporarily unavailable."},502);}
}
// Two-part resumable transfer for an existing 5–10 MiB ticket. The
// first confirmed 5 MiB is staged privately under a dedicated 24h lifecycle
// prefix; the last part is joined only after full content SHA verification.
// Final objects are immutable and retain the existing download contract.
const RESUME_PART=5*1024*1024,RESUME_PREFIX="chater-resume-v1/";
const stageKey=(uid,ticket)=>RESUME_PREFIX+uid+"/"+ticket+"/first";
const validHash=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
async function sha256(blob){
 return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await blob.arrayBuffer())),b=>b.toString(16).padStart(2,"0")).join("");
}
async function resumeTicket(actor,ticket){
 const fields=await readMemberDoc(actor.token,["users",actor.uid,"attachmentTickets",ticket]);
 const meta={ticketId:ticket,name:readString(fields,"name"),mime:readString(fields,"mime"),size:readNumber(fields,"size")};
 const created=Date.parse(fields?.createdAt?.timestampValue||"");
 const scope=readString(fields,"scope");
 if(!fields||!validAttachment(meta)||meta.size<=RESUME_PART||!Number.isFinite(created)||Date.now()-created>15*60000||created>Date.now()+60000||!["notes","direct","group"].includes(scope))return null;
 const profile=await readMemberDoc(actor.token,["users",actor.uid]);
 if(!profile||readString(profile,"uid")!==actor.uid)return null;
 if(scope==="notes"&&(readString(fields,"targetUid")!==actor.uid||readString(fields,"conversationId")!==""))return null;
 if(scope==="group"){
  const groupId=readString(fields,"conversationId");
  if(!safeSegment(groupId)||groupId!==readString(fields,"targetUid"))return null;
  const group=await readMemberDoc(actor.token,["groups",groupId]);
  const members=group?.memberIds?.arrayValue?.values?.map(v=>v.stringValue)||[];
  const admins=group?.adminIds?.arrayValue?.values?.map(v=>v.stringValue)||[];
  const adminsOnly=group&&Object.hasOwn(group,"adminOnly")?group.adminOnly?.booleanValue!==false:group?.onlyAdminsCanSend?.booleanValue!==false;
  if(!group||!members.includes(actor.uid)||(adminsOnly&&!admins.includes(actor.uid)))return null;
 }
 return meta;
}
async function resumableAttachment(request,env,url,action){
 const actor=await authenticateAttachment(request);
 if(!actor)return json({error:"Sign in to upload an attachment."},401);
 const ticket=url.searchParams.get("ticket"),hash=request.headers.get("x-chater-file-sha256");
 if(!safeSegment(ticket)||!validHash(hash))return json({error:"Invalid resumable attachment."},400);
 if(!env.MEDIA)return json({error:"Private storage is not configured."},503);
 try{
  const meta=await resumeTicket(actor,ticket);
  if(!meta)return json({error:"Attachment ticket expired or access ended. Remove and select the file again."},403);
  const key=r2AttachmentKey(actor.uid,ticket,meta.name),stage=stageKey(actor.uid,ticket);
  const finalMatches=obj=>obj?.size===meta.size&&obj.customMetadata?.owner===actor.uid&&obj.customMetadata?.category==="attachment"&&obj.customMetadata?.sha256===hash;
  const firstMatches=obj=>obj?.size===RESUME_PART&&obj.customMetadata?.owner===actor.uid&&obj.customMetadata?.ticket===ticket&&obj.customMetadata?.sha256===hash&&validHash(obj.customMetadata?.partSha256);
  const final=await env.MEDIA.head(key);
  if(final){
   if(!finalMatches(final))return json({error:"An existing attachment has different or unverified bytes."},409);
   try{await env.MEDIA.delete(stage)}catch{/* dedicated lifecycle expires abandoned staging objects */}
   return json({ok:true,stage:"complete",attachment:meta});
  }
  const first=await env.MEDIA.head(stage);
  if(first&&!firstMatches(first))return json({error:"This upload belongs to different file bytes. Remove and select the file again."},409);
  if(action==="status")return json({ok:true,stage:first?"half":"empty"});
  const expected=action==="first"?RESUME_PART:meta.size-RESUME_PART;
  let body;
  try{body=await readBounded(request,expected)}catch{return json({error:"Invalid attachment part length."},413)}
  if(body.size!==expected)return json({error:"Attachment part length does not match ticket."},400);
  if(action==="first"){
   const partSha256=await sha256(body);
   if(first)return first.customMetadata.partSha256===partSha256?json({ok:true,stage:"half"}):json({error:"First part does not match saved bytes."},409);
   const saved=await env.MEDIA.put(stage,body,{httpMetadata:{contentType:"application/octet-stream"},customMetadata:{owner:actor.uid,ticket,sha256:hash,partSha256},onlyIf:{etagDoesNotMatch:"*"}});
   if(!saved){const existing=await env.MEDIA.head(stage);if(!firstMatches(existing)||existing.customMetadata.partSha256!==partSha256)return json({error:"First part does not match saved bytes."},409)}
   return json({ok:true,stage:"half"});
  }
  if(!first)return json({error:"The first part is not stored. Retry from the beginning."},409);
  const stored=await env.MEDIA.get(stage);
  if(!firstMatches(stored)||!stored.body)return json({error:"The first part has expired. Check the upload again."},409);
  const firstBytes=await new Response(stored.body).blob();
  if(firstBytes.size!==RESUME_PART||await sha256(firstBytes)!==stored.customMetadata.partSha256)return json({error:"Stored part could not be verified."},409);
  const file=new Blob([firstBytes,body],{type:"application/octet-stream"});
  if(file.size!==meta.size||await sha256(file)!==hash)return json({error:"The assembled file did not match the selected file."},409);
  // Revalidate current access after the inbound transfer and hashing before
  // exposing a final immutable object. The message rules still check ticket.
  const current=await resumeTicket(actor,ticket);
  if(!current||current.name!==meta.name||current.mime!==meta.mime||current.size!==meta.size)return json({error:"Upload access ended before completion."},403);
  const saved=await env.MEDIA.put(key,file,{httpMetadata:{contentType:"application/octet-stream"},customMetadata:{owner:actor.uid,category:"attachment",size:String(meta.size),sha256:hash},onlyIf:{etagDoesNotMatch:"*"}});
  if(!saved&&!finalMatches(await env.MEDIA.head(key)))return json({error:"An existing attachment has different or unverified bytes."},409);
  try{await env.MEDIA.delete(stage)}catch{/* dedicated lifecycle expiry */}
  return json({ok:true,stage:"complete",attachment:meta});
 }catch{return json({error:"Resumable attachment storage is temporarily unavailable. Retry the selected file."},502)}
}
async function lookupAttachment(actor,url) {
  const scope=url.searchParams.get("scope"),id=url.searchParams.get("id"),message=url.searchParams.get("message");
  if(scope==="notes"&&safeSegment(id)){
    const fields=await readMemberDoc(actor.token,["users",actor.uid,"notes",id]);
    if(!fields)return null;
    return {scope,uid:actor.uid,attachment:readAttachment(fields)};
  }
  if((scope==="direct"||scope==="group")&&safeSegment(id)&&safeSegment(message)){
    const fields=await readMemberDoc(actor.token,[scope==="group"?"groups":"conversations",id,"messages",message]);
    if(!fields||fields.deletedAt)return null;
    const sender=readString(fields,"senderId");
    if(!safeSegment(sender))return null;
    return {scope,uid:sender,attachment:readAttachment(fields)};
  }
  return null;
}
async function downloadAttachment(request,env,url) {
  const actor=await authenticateAttachment(request);
  if(!actor)return json({error:"Sign in to download an attachment."},401);
  const reference=await lookupAttachment(actor,url);
  if(!reference||!validAttachment(reference.attachment))return json({error:"Attachment unavailable or access denied."},404);
  try {
    if(!env.MEDIA)return json({error:"Private storage is not configured."},503);
    const key=r2AttachmentKey(reference.uid,reference.attachment.ticketId,reference.attachment.name);
    const media=await env.MEDIA.get(key);
    if(!media?.body||media.size!==reference.attachment.size)return json({error:"Private media storage could not retrieve this file."},502);
    // Never serve untrusted uploads as active HTML on the application origin.
    // The client may safely opt into a limited set of blob previews.
    return new Response(media.body,{headers:{
      "content-type":"application/octet-stream",
      "content-disposition":"attachment; filename*=UTF-8''"+encodeURIComponent(reference.attachment.name).replace(/['()*]/g,c=>"%"+c.charCodeAt(0).toString(16)),
      "cache-control":"private, no-store",
      "x-content-type-options":"nosniff",
      "access-control-allow-origin":ALLOWED_ORIGIN,
      "access-control-expose-headers":"Content-Disposition",
      "vary":"Origin"
    }});
  }catch{return json({error:"Private media storage is temporarily unavailable."},502);}
}
// One explicit metadata-only lookup, using the same caller-token document
// authorization as download. Never accept a storage path or expose object keys.
async function checkAttachmentStorage(request,env,url) {
  const actor=await authenticateAttachment(request);
  if(!actor)return json({error:"Sign in to check an attachment."},401);
  const scope=url.searchParams.get("scope"),id=url.searchParams.get("id"),message=url.searchParams.get("message"),ticket=url.searchParams.get("ticket");
  const keys=[...url.searchParams.keys()];
  const expected=scope==="notes"?["scope","id","ticket"]:["scope","id","message","ticket"];
  if(!["notes","direct","group"].includes(scope)||!safeSegment(id)||!safeSegment(ticket)||scope==="notes"&&id!==ticket||scope!=="notes"&&!safeSegment(message)||keys.length!==expected.length||new Set(keys).size!==keys.length||keys.some(k=>!expected.includes(k)))return json({error:"Invalid attachment check."},400);
  const denied=()=>json({error:"Attachment unavailable or access denied."},404);
  try {
    if(!env.MEDIA)return json({error:"Private storage is not configured."},503);
    const reference=await lookupAttachment(actor,url);
    if(!reference||!validAttachment(reference.attachment)||reference.attachment.ticketId!==ticket)return denied();
    const media=await env.MEDIA.head(r2AttachmentKey(reference.uid,ticket,reference.attachment.name));
    if(request.signal.aborted)return json({error:"Attachment check cancelled."},400);
    // A removed/retracted message or changed sender/metadata cannot authorize a result.
    const latest=await lookupAttachment(actor,url);
    if(!latest||!validAttachment(latest.attachment)||latest.uid!==reference.uid||
      ["ticketId","name","mime","size"].some(k=>latest.attachment[k]!==reference.attachment[k]))return denied();
    if(media!==null&&(!Number.isSafeInteger(media.size)||media.size<0))return json({error:"Private storage could not confirm metadata."},502);
    return json({ok:true,status:media===null?"missing":media.size===reference.attachment.size?"matching":"size-mismatch"});
  }catch{return json({error:"Private media storage is temporarily unavailable."},502);}
}
async function deleteNoteAttachment(request,env,url) {
  const actor=await authenticateAttachment(request);
  if(!actor)return json({error:"Sign in to remove a saved attachment."},401);
  const reference=await lookupAttachment(actor,url);
  if(!reference||reference.scope!=="notes"||reference.uid!==actor.uid||!validAttachment(reference.attachment))
    return json({error:"Private note attachment unavailable."},404);
  try{
    const key=r2AttachmentKey(actor.uid,reference.attachment.ticketId,reference.attachment.name);
    await env.MEDIA.delete(key);
    return json({ok:true});
  }catch{return json({error:"The private file could not be removed."},502);}
}
// Explicit, bounded metadata-only R2 listing. Never expose keys,
// filenames, credentials, storage locations, or other accounts' totals.
const STORAGE_USAGE_LIMIT=1000;
const STORAGE_USAGE_EXTENDED_PAGES=5;
const STORAGE_CATEGORIES=["attachments","moments","profile","wallpapers","groupAvatars","other"];
async function accountStorageUsage(request,env,url) {
  const actor=await authenticateAttachment(request);
  if(!actor)return json({error:"Sign in to check account storage."},401);
  const scan=url.searchParams.get("scan");
  if(url.search&&(scan!=="extended"||[...url.searchParams].length!==1))return json({error:"This check does not accept account or object parameters."},400);
  const maxPages=scan==="extended"?STORAGE_USAGE_EXTENDED_PAGES:1;
  try {
    if(!env.MEDIA)return json({error:"Storage is not configured."},503);
    const profile=await readMemberDoc(actor.token,["users",actor.uid]);
    if(readString(profile,"uid")!==actor.uid)return json({error:"Account access could not be confirmed."},403);
    const prefix="users/"+actor.uid+"/";
    const startedAt=Date.now();
    const categories=Object.fromEntries(STORAGE_CATEGORIES.map(category=>[category,{count:0,bytes:0}]));
    let bytes=0,pages=0,partial=true,cursor;
    const keys=new Set(),cursors=new Set();
    while(partial&&pages<maxPages){
      if(request.signal.aborted)throw Error("Storage check cancelled.");
      const page=await env.MEDIA.list({prefix,limit:STORAGE_USAGE_LIMIT,include:[],...(cursor?{cursor}:{})});
      if(!Array.isArray(page.objects)||page.objects.length>STORAGE_USAGE_LIMIT||typeof page.truncated!=="boolean")throw Error("Invalid storage response.");
      pages++;
      for(const object of page.objects){
        if(typeof object.key!=="string"||!object.key.startsWith(prefix)||object.key===prefix||keys.has(object.key)||
          !Number.isSafeInteger(object.size)||object.size<0||!Number.isSafeInteger(bytes+object.size))throw Error("Invalid storage metadata.");
        keys.add(object.key);
        const namespace=object.key.slice(prefix.length).split("/")[0];
        const category=namespace==="attachments"?"attachments":namespace==="moments"||namespace==="private-moments"?"moments":
          namespace==="profile"?"profile":namespace==="wallpapers"?"wallpapers":namespace==="groups"?"groupAvatars":"other";
        categories[category].count++;categories[category].bytes+=object.size;bytes+=object.size;
      }
      partial=page.truncated;
      if(partial&&pages<maxPages){
        if(typeof page.cursor!=="string"||!page.cursor||cursors.has(page.cursor))throw Error("Invalid storage continuation.");
        cursor=page.cursor;cursors.add(cursor);
      }
    }
    // Confirm the account still exists before returning any totals.
    const current=await readMemberDoc(actor.token,["users",actor.uid]);
    if(readString(current,"uid")!==actor.uid)return json({error:"Account access could not be confirmed."},403);
    return json({ok:true,scope:"account-r2-prefix",count:keys.size,bytes,categories,partial,pages,maxPages,startedAt,checkedAt:Date.now()});
  }catch{return json({error:"Account storage could not be confirmed."},502);}
}
async function handleMediaDeletion(request, env) {
  const authorization = request.headers.get("authorization") || "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) return json({ error: "Sign-in is required." }, 401);

  let claims;
  try {
    claims = await verifyFirebaseToken(match[1]);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Sign-in verification failed." }, 401);
  }

  const uid = claims.sub;
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(uid)) return json({ error: "Invalid account identifier." }, 400);

  try {
    if(!env.MEDIA)throw Error("R2 storage unavailable.");
    let deleted=0;
    for(const prefix of ["users/"+uid+"/",RESUME_PREFIX+uid+"/"]){
    let cursor;
    do{
      const page=await env.MEDIA.list({prefix,cursor,limit:1000});
      const keys=page.objects.map(object=>object.key);
      if(keys.some(key=>typeof key!=="string"||!key.startsWith(prefix)))throw Error("Unexpected media outside this account. Cleanup stopped.");
      if(keys.length){await env.MEDIA.delete(keys);deleted+=keys.length;}
      cursor=page.truncated?page.cursor:undefined;
      if(page.truncated&&!cursor)throw Error("R2 did not return a continuation cursor.");
    }while(cursor);
    }
    return json({ success: true, deleted });
  } catch (error) {
    return json({
      error: error instanceof Error ? error.message : "R2 media cleanup failed.",
      accountDeletionSafeToRetry: true,
    }, 502);
  }
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("origin");
    if (origin && origin !== ALLOWED_ORIGIN) return new Response("Forbidden", { status: 403 });
    if (request.method === "OPTIONS") return json({ ok: true });
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/health") {
      return json({ ok: true, service: "chater-account-deletion", privateAttachments: Boolean(env.MEDIA), groupAttachments: Boolean(env.MEDIA), accountStorageUsage: Boolean(env.MEDIA), extendedStorageUsage: Boolean(env.MEDIA), resumableAttachments: Boolean(env.MEDIA), attachmentMetadataCheck: Boolean(env.MEDIA), storage:"cloudflare-r2" });
    }
    if(request.method==="GET"&&url.pathname==="/attachment-resume-status")return resumableAttachment(request,env,url,"status");
    if(request.method==="POST"&&url.pathname==="/attachment-resume-first")return resumableAttachment(request,env,url,"first");
    if(request.method==="POST"&&url.pathname==="/attachment-resume-finish")return resumableAttachment(request,env,url,"finish");
    if(request.method==="GET"&&url.pathname==="/storage-usage")return accountStorageUsage(request,env,url);
    if(request.method==="POST"&&url.pathname==="/attachment-upload")return uploadAttachment(request,env,url);
    if(request.method==="GET"&&url.pathname==="/attachment-check")return checkAttachmentStorage(request,env,url);
    if(request.method==="GET"&&url.pathname==="/attachment-download")return downloadAttachment(request,env,url);
    if(request.method==="POST"&&url.pathname==="/attachment-delete-note")return deleteNoteAttachment(request,env,url);
    if (request.method !== "POST" || url.pathname !== "/delete-media") {
      return json({ error: "Not found." }, 404);
    }
    return handleMediaDeletion(request, env);
  },
};

export { validAttachment, readBounded };
