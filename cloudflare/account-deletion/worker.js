const FIREBASE_PROJECT_ID = "chater-8f834";
const ALLOWED_ORIGIN = "https://henrymeraldcompany-bit.github.io";
const CLOUDINARY_CLOUD_NAME = "amzak6nf";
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

function cloudinaryAuth(env) {
  if (!env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET) {
    throw new Error("Cloudinary server credentials have not been configured.");
  }
  return "Basic " + btoa(env.CLOUDINARY_API_KEY + ":" + env.CLOUDINARY_API_SECRET);
}

async function cloudinaryRequest(env, path, options = {}) {
  const response = await fetch("https://api.cloudinary.com/v1_1/" + CLOUDINARY_CLOUD_NAME + path, {
    method: options.method || "GET",
    headers: {
      authorization: cloudinaryAuth(env),
      ...(options.body ? { "content-type": "application/x-www-form-urlencoded" } : {}),
    },
    body: options.body,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = data.error?.message || "Cloudinary media cleanup failed.";
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }
  return data;
}

async function listFolderAssets(env, folder) {
  const assets = [];
  let cursor;
  do {
    const query = new URLSearchParams({ asset_folder: folder, max_results: "500" });
    if (cursor) query.set("next_cursor", cursor);
    const data = await cloudinaryRequest(env, "/resources/by_asset_folder?" + query.toString());
    const page = Array.isArray(data.resources) ? data.resources : [];
    for (const asset of page) {
      if (asset.asset_folder !== folder) {
        throw new Error("Cloudinary returned an asset outside the requested account folder. Cleanup was stopped.");
      }
      if (
        (asset.resource_type === "image" || asset.resource_type === "video") &&
        typeof asset.public_id === "string" &&
        asset.public_id.length > 0
      ) {
        assets.push({
          public_id: asset.public_id,
          resource_type: asset.resource_type,
          type: ["upload", "private", "authenticated", "fetch"].includes(asset.type) ? asset.type : "upload",
        });
      }
    }
    cursor = data.next_cursor;
    if (assets.length > 10000) throw new Error("This account has too many media files for one safe deletion request.");
  } while (cursor);
  return assets;
}

async function listLegacyPrefixAssets(env, folder) {
  const assets = [];
  for (const resourceType of ["image", "video"]) {
    let cursor;
    do {
      const query = new URLSearchParams({ prefix: folder + "/", max_results: "500" });
      if (cursor) query.set("next_cursor", cursor);
      const data = await cloudinaryRequest(env, "/resources/" + resourceType + "/upload?" + query.toString());
      for (const asset of Array.isArray(data.resources) ? data.resources : []) {
        if (
          typeof asset.public_id === "string" &&
          asset.public_id.startsWith(folder + "/")
        ) {
          assets.push({ public_id: asset.public_id, resource_type: resourceType, type: "upload" });
        }
      }
      cursor = data.next_cursor;
      if (assets.length > 10000) throw new Error("This account has too many media files for one safe deletion request.");
    } while (cursor);
  }
  return assets;
}

async function deleteCloudinaryAssets(env, assets) {
  const groups = new Map();
  for (const asset of assets) {
    const key = asset.resource_type + "/" + asset.type;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(asset.public_id);
  }

  let deletedCount = 0;
  for (const [key, publicIds] of groups) {
    const [resourceType, deliveryType] = key.split("/");
    for (let index = 0; index < publicIds.length; index += 100) {
      const batch = publicIds.slice(index, index + 100);
      const body = new URLSearchParams();
      for (const publicId of batch) body.append("public_ids[]", publicId);
      const result = await cloudinaryRequest(
        env,
        "/resources/" + resourceType + "/" + deliveryType,
        { method: "DELETE", body: body.toString() },
      );
      const outcomes = Object.values(result.deleted || {});
      if (outcomes.some((outcome) => outcome !== "deleted" && outcome !== "not_found")) {
        throw new Error("Cloudinary did not confirm deletion of every media file. Account deletion was stopped.");
      }
      deletedCount += outcomes.filter((outcome) => outcome === "deleted").length;
    }
  }
  return deletedCount;
}

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const firestoreBase = "https://firestore.googleapis.com/v1/projects/" + FIREBASE_PROJECT_ID + "/databases/(default)/documents/";
const safeSegment = value => typeof value === "string" && /^[A-Za-z0-9_-]{1,160}$/.test(value);
const approvedExtensions = new Set(["txt","pdf","doc","docx","odt","rtf","xls","xlsx","ods","csv","ppt","pptx","jpg","jpeg","png","gif","webp","mp3","wav","ogg","m4a","mp4","webm"]);
function attachmentExt(name) {
  const extension=typeof name==="string"?name.split(".").pop().toLowerCase():"";
  return approvedExtensions.has(extension)?extension:null;
}
const mediaId = (uid, ticket, name) => "chater/chat-media/" + uid + "/" + ticket + "." + attachmentExt(name);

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
async function signatureForParams(params, secret) {
  const toSign=Object.keys(params).sort().map(key=>key+"="+params[key]).join("&")+secret;
  const digest=await crypto.subtle.digest("SHA-1",new TextEncoder().encode(toSign));
  return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
}
async function signedDownload(env, uid, ticket, name, now = Math.floor(Date.now()/1000)) {
  if (!env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET) throw new Error("Media storage is unavailable.");
  const params = {timestamp: String(now), public_id:mediaId(uid,ticket,name), type:"authenticated", expires_at:String(now+60)};
  const signature=await signatureForParams(params,env.CLOUDINARY_API_SECRET);
  return "https://api.cloudinary.com/v1_1/"+CLOUDINARY_CLOUD_NAME+"/raw/download?"+new URLSearchParams({...params,signature,api_key:env.CLOUDINARY_API_KEY});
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
    if(!group||!members.includes(actor.uid)||(group.adminOnly?.booleanValue===true&&!admins.includes(actor.uid)))return json({error:'Group access or posting permission has ended.'},403);
  }
  let file;
  try {file=await readBounded(request,MAX_ATTACHMENT_BYTES);}
  catch {return json({error:"Attachments are limited to 10 MB."},413);}
  if(file.size!==meta.size)return json({error:"File size does not match the approved ticket."},400);
  try {
    const form=new FormData();
    form.append("file",file,"attachment."+attachmentExt(meta.name));
    const params={public_id:mediaId(actor.uid,ticket,meta.name),type:"authenticated",overwrite:"false",timestamp:String(Math.floor(Date.now()/1000))};
    for(const [key,value] of Object.entries(params))form.append(key,value);
    form.append("api_key",env.CLOUDINARY_API_KEY);
    form.append("signature",await signatureForParams(params,env.CLOUDINARY_API_SECRET));
    const response=await fetch("https://api.cloudinary.com/v1_1/"+CLOUDINARY_CLOUD_NAME+"/raw/upload",{method:"POST",body:form});
    const uploaded=await response.json().catch(()=>({}));
    if(!response.ok){
      const reason=String(uploaded.error?.message||"");
      const category=/credential|api.?key|signature|authentication/i.test(reason)?"authentication":/quota|limit|size|rate/i.test(reason)?"quota or size":/authenticated|delivery type|restricted/i.test(reason)?"delivery permissions":/public.?id|folder/i.test(reason)?"asset identifier":/invalid|parameter|unsupported|extension|not allowed/i.test(reason)?"invalid upload parameter":"storage provider";
      // Never expose the provider's raw error, which may include credentials or signing material.
      return json({error:"Private storage rejected the upload ("+category+"; HTTP "+response.status+")."},502);
    }
    if(uploaded.type!=="authenticated"||uploaded.resource_type!=="raw"||uploaded.public_id!==mediaId(actor.uid,ticket,meta.name)||Number(uploaded.bytes)!==meta.size){
      const expectedPrefix=mediaId(actor.uid,ticket,meta.name);
      if(typeof uploaded.public_id==="string"&&uploaded.public_id.startsWith(expectedPrefix)&&
         ["raw","image","video"].includes(uploaded.resource_type)&&["upload","authenticated","private"].includes(uploaded.type)){
        await deleteCloudinaryAssets(env,[{public_id:uploaded.public_id,type:uploaded.type,resource_type:uploaded.resource_type}]).catch(()=>undefined);
      }
      return json({error:"Storage returned an unexpected file identifier or delivery type. No message was created."},502);
    }
    return json({ok:true,attachment:meta});
  }catch{return json({error:"Private attachment storage is temporarily unavailable."},502);}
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
    const media=await fetch(await signedDownload(env,reference.uid,reference.attachment.ticketId,reference.attachment.name),{cache:"no-store"});
    if(!media.ok||!media.body)return json({error:"Private media storage could not retrieve this file."},502);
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
async function deleteNoteAttachment(request,env,url) {
  const actor=await authenticateAttachment(request);
  if(!actor)return json({error:"Sign in to remove a saved attachment."},401);
  const reference=await lookupAttachment(actor,url);
  if(!reference||reference.scope!=="notes"||reference.uid!==actor.uid||!validAttachment(reference.attachment))
    return json({error:"Private note attachment unavailable."},404);
  try{
    await deleteCloudinaryAssets(env,[{resource_type:"raw",type:"authenticated",public_id:mediaId(actor.uid,reference.attachment.ticketId,reference.attachment.name)}]);
    return json({ok:true});
  }catch{return json({error:"The private file could not be removed."},502);}
}
async function listPrivateChatAssets(env,uid) {
  const assets=[],prefix="chater/chat-media/"+uid+"/";
  let cursor;
  do{
    const query=new URLSearchParams({prefix,max_results:"500"});
    if(cursor)query.set("next_cursor",cursor);
    const result=await cloudinaryRequest(env,"/resources/raw/authenticated?"+query);
    for(const asset of result.resources||[]){
      if(typeof asset.public_id!=="string"||!asset.public_id.startsWith(prefix))throw new Error("Unexpected private asset outside this account.");
      assets.push({public_id:asset.public_id,resource_type:"raw",type:"authenticated"});
    }
    cursor=result.next_cursor;
    if(assets.length>10000)throw new Error("Too many private attachments for one deletion request.");
  }while(cursor);
  return assets;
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
    const folders = ["chater/profiles/" + uid, "chater/moments/" + uid];
    const allAssets = [];
    for (const folder of folders) {
      try {
        allAssets.push(...await listFolderAssets(env, folder));
      } catch (error) {
        if (error && error.status === 404) {
          allAssets.push(...await listLegacyPrefixAssets(env, folder));
        } else {
          throw error;
        }
      }
    }
    // Wallpaper uploads use the verified account UID as their public-ID prefix,
    // covering the general theme and every nested personal-chat wallpaper folder.
    allAssets.push(...await listLegacyPrefixAssets(env, "chater/wallpapers/" + uid));
    allAssets.push(...await listPrivateChatAssets(env, uid));
    const unique = new Map();
    for (const asset of allAssets) {
      unique.set(asset.resource_type + "/" + asset.type + "/" + asset.public_id, asset);
    }
    const deleted = await deleteCloudinaryAssets(env, [...unique.values()]);
    return json({ success: true, deleted });
  } catch (error) {
    return json({
      error: error instanceof Error ? error.message : "Cloudinary media cleanup failed.",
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
      return json({ ok: true, service: "chater-account-deletion", privateAttachments: true, groupAttachments: true });
    }
    if(request.method==="POST"&&url.pathname==="/attachment-upload")return uploadAttachment(request,env,url);
    if(request.method==="GET"&&url.pathname==="/attachment-download")return downloadAttachment(request,env,url);
    if(request.method==="POST"&&url.pathname==="/attachment-delete-note")return deleteNoteAttachment(request,env,url);
    if (request.method !== "POST" || url.pathname !== "/delete-media") {
      return json({ error: "Not found." }, 404);
    }
    return handleMediaDeletion(request, env);
  },
};

export { signedDownload, signatureForParams, validAttachment, readBounded };
