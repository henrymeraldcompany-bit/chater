const FIREBASE_PROJECT_ID = "chater-8f834";
const ALLOWED_ORIGINS = [
  "https://henrymeraldcompany-bit.github.io",
  "https://chater-r2-preview.pages.dev",
];
const DEFAULT_PUBLIC_MEDIA_BASE = "https://chater-media.henrymeraldcompany.workers.dev";
const FIREBASE_JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

const MIME_EXTENSIONS = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/aac": "aac",
  "audio/ogg": "ogg",
  "audio/wav": "wav",
  "audio/webm": "weba",
};

const MAX_PROFILE_BYTES = 5 * 1024 * 1024;
const MAX_WALLPAPER_BYTES = 8 * 1024 * 1024;
const MAX_MOMENT_BYTES = 50 * 1024 * 1024;
const MOMENT_LIFETIME_MS = 24 * 60 * 60 * 1000;

function isAllowedOrigin(origin) {
  if (!origin) return true;
  if (ALLOWED_ORIGINS.includes(origin) ||
      origin === "http://localhost:5173" ||
      origin === "http://127.0.0.1:5173") return true;
  // Cloudflare Pages preview deployments use a unique hash subdomain.
  // Permit only HTTPS deployments inside this dedicated preview project.
  try {
    const parsed = new URL(origin);
    return parsed.protocol === "https:" &&
      /^[a-z0-9-]+\.chater-r2-preview\.pages\.dev$/.test(parsed.hostname) &&
      parsed.origin === origin;
  } catch {
    return false;
  }
}

function corsHeaders(origin, publicMedia = false) {
  const headers = new Headers({
    "access-control-allow-methods": "GET, HEAD, POST, DELETE, OPTIONS",
    "access-control-allow-headers": "Authorization, Content-Type, X-Chater-Media-Category, X-Chater-Media-Scope, X-Chater-Conversation-Id, X-Chater-Group-Id, X-Chater-Moment-Expires-At, X-Chater-Moment-Id",
    "access-control-max-age": "86400",
    "vary": "Origin",
  });
  if (publicMedia) {
    headers.set("access-control-allow-origin", "*");
  } else if (origin && isAllowedOrigin(origin)) {
    headers.set("access-control-allow-origin", origin);
  } else if (!origin) {
    headers.set("access-control-allow-origin", ALLOWED_ORIGINS[0]);
  }
  return headers;
}

function json(data, status = 200, origin = null) {
  const headers = corsHeaders(origin);
  headers.set("content-type", "application/json; charset=utf-8");
  headers.set("cache-control", "no-store");
  return new Response(JSON.stringify(data), { status, headers });
}

function decodeBase64Url(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, character => character.charCodeAt(0));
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

async function verifyFirebaseToken(token, requireRecentAuth = false) {
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("Invalid sign-in token.");
  const header = decodeJsonPart(parts[0]);
  const claims = decodeJsonPart(parts[1]);
  if (header.alg !== "RS256" || typeof header.kid !== "string") {
    throw new Error("Unsupported sign-in token.");
  }

  const now = Math.floor(Date.now() / 1000);
  if (
    claims.aud !== FIREBASE_PROJECT_ID ||
    claims.iss !== "https://securetoken.google.com/" + FIREBASE_PROJECT_ID ||
    typeof claims.sub !== "string" ||
    !/^[A-Za-z0-9_-]{1,128}$/.test(claims.sub) ||
    !Number.isFinite(claims.exp) ||
    claims.exp <= now ||
    !Number.isFinite(claims.iat) ||
    claims.iat > now + 60 ||
    !Number.isFinite(claims.auth_time) ||
    claims.auth_time > now + 60 ||
    claims.email_verified !== true
  ) {
    throw new Error("Your Chater sign-in session is invalid or expired. Sign in again.");
  }
  if (requireRecentAuth && (
    claims.email_verified !== true ||
    now - claims.auth_time > 15 * 60
  )) {
    throw new Error("Please verify your email and sign in again before deleting your media.");
  }

  let jwks = await getFirebaseJwks();
  let jwk = jwks.keys?.find(key => key.kid === header.kid && key.kty === "RSA");
  if (!jwk) {
    cachedJwks = undefined;
    jwks = await getFirebaseJwks();
    jwk = jwks.keys?.find(key => key.kid === header.kid && key.kty === "RSA");
  }
  if (!jwk) throw new Error("The sign-in token could not be verified.");

  const publicKey = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const valid = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    publicKey,
    decodeBase64Url(parts[2]),
    new TextEncoder().encode(parts[0] + "." + parts[1]),
  );
  if (!valid) throw new Error("The sign-in token could not be verified.");
  return claims;
}

async function requireUser(request, origin, requireRecentAuth = false) {
  const match = (request.headers.get("authorization") || "").match(/^Bearer\s+(.+)$/i);
  if (!match) return { response: json({ error: "Sign in to continue." }, 401, origin) };
  try {
    const claims = await verifyFirebaseToken(match[1], requireRecentAuth);
    return { uid: claims.sub };
  } catch (error) {
    return {
      response: json(
        { error: error instanceof Error ? error.message : "Sign-in verification failed." },
        401,
        origin,
      ),
    };
  }
}

function safeConversationId(value) {
  return typeof value === "string" &&
    value.length > 0 &&
    value.length <= 512 &&
    /^[A-Za-z0-9_%-]+$/.test(value);
}

function safeGroupId(value) {
  return typeof value === "string" &&
    value.length > 0 &&
    value.length <= 128 &&
    /^[A-Za-z0-9_-]+$/.test(value);
}

function mediaObjectKey(uid, category, scope, conversationId, groupId, extension) {
  const filename = crypto.randomUUID() + "." + extension;
  if (category === "profile") return "users/" + uid + "/profile/" + filename;
  if (category === "group" && safeGroupId(groupId)) {
    return "users/" + uid + "/groups/" + groupId + "/avatar/" + filename;
  }
  if (category === "wallpaper" && scope === "general") {
    return "users/" + uid + "/wallpapers/general/" + filename;
  }
  if (category === "wallpaper" && scope === "chat" && safeConversationId(conversationId)) {
    return "users/" + uid + "/wallpapers/chats/" + conversationId + "/" + filename;
  }
  if (category === "wallpaper" && scope === "group" && safeGroupId(groupId)) {
    return "users/" + uid + "/wallpapers/groups/" + groupId + "/" + filename;
  }
  throw new Error("Choose a valid Chater media category.");
}

function publicMediaUrl(key, env) {
  const base = env.CHATER_MEDIA_PUBLIC_BASE_URL || DEFAULT_PUBLIC_MEDIA_BASE;
  return base.replace(/\/$/, "") + "/media/" + key.split("/").map(encodeURIComponent).join("/");
}

// Private group-owned profile pictures. The Firebase token is verified
// independently and the live group document is read using that same token,
// enforcing Firestore's current-member permission before any R2 operation.
const GROUP_AVATAR_LIMIT = 400 * 1024;
const AVATAR_FILENAME = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.(?:jpg|png|webp)$/;
async function groupAccess(request, uid, groupId) {
  const response = await fetch("https://firestore.googleapis.com/v1/projects/" + FIREBASE_PROJECT_ID +
    "/databases/(default)/documents/groups/" + encodeURIComponent(groupId), {
      headers: { authorization: request.headers.get("authorization") || "" },
      cache: "no-store",
    });
  if (!response.ok) return null;
  const fields = (await response.json()).fields || {};
  const ids = field => (fields[field]?.arrayValue?.values || []).map(item => item.stringValue);
  if (!ids("memberIds").includes(uid)) return null;
  return { admin: ids("adminIds").includes(uid), current: fields.avatarKey?.stringValue || "" };
}
async function readBoundedImage(request, max) {
  if (!request.body) return null;
  const reader = request.body.getReader();
  const bytes = new Uint8Array(max);
  let offset = 0;
  try {
    for (;;) {
      const {done,value} = await reader.read();
      if (done) break;
      if (offset + value.length > max) { await reader.cancel(); return null; }
      bytes.set(value,offset); offset += value.length;
    }
    return offset ? bytes.slice(0,offset) : null;
  } finally { reader.releaseLock(); }
}
function matchesImage(bytes, mime) {
  if (mime === "image/jpeg") return bytes.length > 3 && bytes[0]===255 && bytes[1]===216 && bytes[2]===255;
  if (mime === "image/png") return [137,80,78,71,13,10,26,10].every((n,i)=>bytes[i]===n);
  if (mime === "image/webp") return bytes.length>=12 && String.fromCharCode(...bytes.slice(0,4))==="RIFF" && String.fromCharCode(...bytes.slice(8,12))==="WEBP";
  return false;
}
async function groupAvatar(request, env, url, origin) {
  const [,route,groupId,filename,extra] = url.pathname.split("/");
  if (route !== "group-avatar" || !safeGroupId(groupId) || extra !== undefined ||
      (filename !== undefined && !AVATAR_FILENAME.test(filename))) return json({error:"Not found."},404,origin);
  if (!env.MEDIA) return json({error:"Media unavailable."},503,origin);
  const actor=await requireUser(request,origin);
  if (actor.response) return actor.response;
  try {
    const access=await groupAccess(request,actor.uid,groupId);
    if (!access) return json({error:"Group photo unavailable."},404,origin);
    const prefix="group-avatars/"+groupId+"/";
    if(request.method==="POST" && filename===undefined){
      if(!access.admin)return json({error:"Only group admins can change its photo."},403,origin);
      const mime=(request.headers.get("content-type")||"").split(";")[0];
      const ext={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"}[mime];
      if(!ext)return json({error:"Choose a JPG, PNG or WebP image."},415,origin);
      const bytes=await readBoundedImage(request,GROUP_AVATAR_LIMIT);
      if(!bytes||!matchesImage(bytes,mime))return json({error:"Choose a valid image up to 400 KB."},400,origin);
      const key=crypto.randomUUID()+"."+ext;
      await env.MEDIA.put(prefix+key,bytes,{httpMetadata:{contentType:mime,cacheControl:"private, no-store"},customMetadata:{category:"group-avatar",groupId,uploadedAt:new Date().toISOString()}});
      return json({success:true,avatarKey:key},201,origin);
    }
    if((request.method==="GET"||request.method==="HEAD") && filename){
      if(access.current!==filename)return json({error:"Group photo unavailable."},404,origin);
      const object=await env.MEDIA.get(prefix+filename);
      if(!object)return json({error:"Group photo unavailable."},404,origin);
      const headers=corsHeaders(origin);
      object.writeHttpMetadata(headers);
      headers.set("cache-control","private, no-store");
      headers.set("x-content-type-options","nosniff");
      headers.set("content-disposition","inline");
      return new Response(request.method==="HEAD"?null:object.body,{headers});
    }
    // Cleanup is permitted only for an admin and only after the photo is
    // no longer referenced by the live group document.
    if(request.method==="DELETE"&&filename){
      if(!access.admin||access.current===filename)return json({error:"Cannot delete the active group photo."},403,origin);
      await env.MEDIA.delete(prefix+filename);
      return json({success:true},200,origin);
    }
    return json({error:"Not found."},404,origin);
  } catch {
    return json({error:"Group photo service temporarily unavailable."},502,origin);
  }
}

// New Moment media never uses the public /media route. A live Firestore
// read made with the viewer token applies the same audience/block rules
// as the Moment feed. The exact document pointer binds the R2 object.
const MOMENT_FILENAME=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.(?:jpg|png|webp|gif|mp4|webm|mov|mp3|m4a|aac|ogg|wav|weba)$/;
function privateMomentUrl(owner,id,file,env){
  return (env.CHATER_MEDIA_PUBLIC_BASE_URL || DEFAULT_PUBLIC_MEDIA_BASE).replace(/\/$/,"")+"/moment-media/"+owner+"/"+id+"/"+file;
}
async function privateMoment(request,env,url,origin){
  const [,route,owner,id,filename,extra]=url.pathname.split("/");
  const unavailable=()=>json({error:"Moment media unavailable."},404,origin);
  if(route!=="moment-media"||!safeGroupId(owner)||!safeGroupId(id)||!MOMENT_FILENAME.test(filename||"")||extra!==undefined||url.search)return unavailable();
  if(request.method!=="GET"&&request.method!=="HEAD")return unavailable();
  if(!env.MEDIA)return json({error:"Media unavailable."},503,origin);
  const actor=await requireUser(request,origin);
  if(actor.response)return actor.response;
  try{
    const response=await fetch("https://firestore.googleapis.com/v1/projects/"+FIREBASE_PROJECT_ID+"/databases/(default)/documents/moments/"+encodeURIComponent(id),{
      headers:{authorization:request.headers.get("authorization")||""},cache:"no-store"
    });
    if(!response.ok)return unavailable();
    const fields=(await response.json()).fields||{};
    const expiry=Number(fields.expiresAt?.integerValue);
    if(fields.uid?.stringValue!==owner||fields.mediaUrl?.stringValue!==privateMomentUrl(owner,id,filename,env)||
      !Number.isSafeInteger(expiry)||expiry<=Date.now())return unavailable();
    const object=await env.MEDIA.get("users/"+owner+"/private-moments/"+id+"/"+filename);
    if(!object)return unavailable();
    const metadata=object.customMetadata||{};
    const objectExpiry=Number(metadata.expiresAt);
    const mime=object.httpMetadata?.contentType||"";
    if(metadata.owner!==owner||metadata.momentId!==id||metadata.category!=="private-moment"||
      !Number.isSafeInteger(objectExpiry)||objectExpiry<=Date.now()||objectExpiry!==expiry||
      !Object.hasOwn(MIME_EXTENSIONS,mime)||mime.split("/")[0]!==fields.mediaType?.stringValue)return unavailable();
    const headers=corsHeaders(origin);
    object.writeHttpMetadata(headers);
    headers.set("cache-control","private, no-store");headers.set("content-type",mime);
    headers.set("x-content-type-options","nosniff");headers.set("content-disposition","inline");
    return new Response(request.method==="HEAD"?null:object.body,{headers});
  }catch{return json({error:"Moment media temporarily unavailable."},502,origin);}
}

async function uploadMedia(request, env, origin) {
  if (!env.MEDIA) return json({ error: 'Chater media storage is not configured yet.' }, 503, origin);
  const authenticated = await requireUser(request, origin);
  if (authenticated.response) return authenticated.response;

  const category = request.headers.get('x-chater-media-category') || '';
  const scope = request.headers.get('x-chater-media-scope') || '';
  const conversationId = request.headers.get('x-chater-conversation-id') || '';
  const groupId = request.headers.get('x-chater-group-id') || '';
  const momentId = request.headers.get('x-chater-moment-id') || '';
  const momentExpiresAt = request.headers.has('x-chater-moment-expires-at')?Number(request.headers.get('x-chater-moment-expires-at')):Date.now()+MOMENT_LIFETIME_MS;
  const mimeType = (request.headers.get('content-type') || '').split(';', 1)[0].trim().toLowerCase();
  const extension = Object.hasOwn(MIME_EXTENSIONS, mimeType) ? MIME_EXTENSIONS[mimeType] : undefined;
  const contentLength = Number(request.headers.get('content-length'));

  if (!['profile', 'moment', 'wallpaper', 'group'].includes(category)) {
    return json({ error: 'Choose a valid Chater media category.' }, 400, origin);
  }
  if (!extension) {
    return json({ error: 'This image, video or audio format is not supported.' }, 415, origin);
  }
  if (!request.body || !Number.isSafeInteger(contentLength) || contentLength < 1) {
    return json({ error: 'The upload must include a readable file and a valid content length.' }, 411, origin);
  }

  const isImage = mimeType.startsWith('image/');
  if (category === 'profile' && (!isImage || contentLength > MAX_PROFILE_BYTES)) {
    return json({ error: 'Profile pictures must be JPG, PNG, WebP or GIF and no larger than 5 MB.' }, 413, origin);
  }
  if (category === 'wallpaper' && (!isImage || contentLength > MAX_WALLPAPER_BYTES)) {
    return json({ error: 'Chat wallpapers must be JPG, PNG, WebP or GIF and no larger than 8 MB.' }, 413, origin);
  }
  if (category === 'group' && (!isImage || contentLength > MAX_PROFILE_BYTES)) {
    return json({ error: 'Group pictures must be JPG, PNG, WebP or GIF and no larger than 5 MB.' }, 413, origin);
  }
  if (category === 'moment' && !safeGroupId(momentId)) return json({error:'Update Chater before sharing a Moment.'},400,origin);
  if (category === 'moment' && contentLength > MAX_MOMENT_BYTES) {
    return json({ error: 'Moments must be 50 MB or smaller.' }, 413, origin);
  }
  if (category === 'moment' && (
    !Number.isSafeInteger(momentExpiresAt) ||
    momentExpiresAt <= Date.now() ||
    momentExpiresAt > Date.now() + MOMENT_LIFETIME_MS + 5 * 60 * 1000
  )) {
    return json({ error: 'A Moment must have a valid expiry time within 24 hours.' }, 400, origin);
  }

  let key;
  try {
    key = category === 'moment' ? 'users/'+authenticated.uid+'/private-moments/'+momentId+'/'+crypto.randomUUID()+'.'+extension : mediaObjectKey(authenticated.uid, category, scope, conversationId, groupId, extension);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Invalid upload details.' }, 400, origin);
  }

  try {
    await env.MEDIA.put(key, request.body, {
      httpMetadata: {
        contentType: mimeType,
        cacheControl: category === 'moment' ? 'private, no-store' : 'public, max-age=31536000, immutable',
      },
      customMetadata: {
        owner: authenticated.uid,
        category: category === 'moment' ? 'private-moment' : category,
        uploadedAt: new Date().toISOString(),
        ...(category === 'moment' ? { expiresAt: String(momentExpiresAt), momentId } : {}),
      },
    });
    return json({ success: true, url: category === 'moment' ? privateMomentUrl(authenticated.uid,momentId,key.split('/').at(-1),env) : publicMediaUrl(key, env), objectKey: key }, 201, origin);
  } catch {
    return json({ error: 'Cloudflare R2 could not save this file. Check your connection and retry.' }, 502, origin);
  }
}

function decodeMediaKey(pathname) {
  const raw = pathname.slice("/media/".length);
  if (!raw || raw.length > 1200) return null;
  try {
    const key = raw.split("/").map(decodeURIComponent).join("/");
    const allowed = new RegExp(
      "^users/[A-Za-z0-9_-]{1,128}/(?:profile/[A-Za-z0-9_.-]+|moments/[A-Za-z0-9_.-]+|groups/[A-Za-z0-9_-]{1,128}/avatar/[A-Za-z0-9_.-]+|wallpapers/(?:general/[A-Za-z0-9_.-]+|chats/[A-Za-z0-9_%-]{1,512}/[A-Za-z0-9_.-]+|groups/[A-Za-z0-9_-]{1,128}/[A-Za-z0-9_.-]+))$",
    );
    if (!allowed.test(key) || key.includes("..") || key.includes("//")) return null;
    return key;
  } catch {
    return null;
  }
}

async function serveMedia(request, env, url) {
  if (!env.MEDIA) return new Response("Media storage is unavailable.", { status: 503 });
  const key = decodeMediaKey(url.pathname);
  if (!key) return new Response("Not found.", { status: 404 });
  const object = await env.MEDIA.get(key);
  if (!object) return new Response("Not found.", { status: 404 });

  const isMoment=/^users\/[^/]+\/moments\//.test(key);
  if(isMoment){const uploaded=Date.parse(object.customMetadata?.uploadedAt||object.uploaded);const expiry=Number(object.customMetadata?.expiresAt)||uploaded+MOMENT_LIFETIME_MS;if(!Number.isFinite(expiry)||expiry<=Date.now())return new Response("Not found.",{status:404});}
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("etag", object.httpEtag);
  headers.set("cache-control", isMoment?"private, no-store":"public, max-age=86400");
  headers.set("access-control-allow-origin", "*");
  headers.set("cross-origin-resource-policy", "cross-origin");
  headers.set("x-content-type-options", "nosniff");
  headers.set("content-disposition", "inline");
  if (!headers.has("content-type")) headers.set("content-type", "application/octet-stream");

  if (request.method === "HEAD") return new Response(null, { headers });
  return new Response(object.body, { headers });
}

// Only new, explicitly private Moment objects may be purged by this job.
// Never apply an upload-time fallback to migrated or malformed objects.
const MOMENT_CLEANUP_STATE = "internal/private-moment-cleanup-v1.json";
const MOMENT_CLEANUP_PAGE = 250;
const MOMENT_CLEANUP_MAX_PAGES = 2;
const PRIVATE_MOMENT_KEY = /^users\/([A-Za-z0-9_-]{1,128})\/private-moments\/([A-Za-z0-9_-]{1,128})\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.([a-z0-9]+)$/;

function expiredPrivateMoment(object, now) {
  const match = PRIVATE_MOMENT_KEY.exec(object.key);
  const meta = object.customMetadata;
  if (!match || !meta || meta.category !== "private-moment" ||
      meta.owner !== match[1] || meta.momentId !== match[2] ||
      !Object.values(MIME_EXTENSIONS).includes(match[3]) ||
      typeof meta.expiresAt !== "string" || !/^\d{13}$/.test(meta.expiresAt)) return false;
  const expiry = Number(meta.expiresAt);
  return Number.isSafeInteger(expiry) && expiry > 0 && expiry <= now;
}

async function deleteExpiredMomentMedia(env, now = Date.now()) {
  if (!env.MEDIA) throw new Error("Chater media storage is not configured.");
  const saved = await env.MEDIA.get(MOMENT_CLEANUP_STATE);
  let cursor;
  if (saved) {
    if (saved.size > 8192) throw new Error("Invalid Moment cleanup checkpoint.");
    const state = await saved.json();
    if (state.version !== 1 || !(state.cursor === null || (typeof state.cursor === "string" && state.cursor.length <= 4096))) {
      throw new Error("Invalid Moment cleanup checkpoint.");
    }
    cursor = state.cursor || undefined;
  }
  let deletedCount = 0;
  let inspected = 0;
  // Every invocation is bounded; resume the opaque R2 continuation next hour.
  // Store the cursor only after successful deletion so interrupted work retries.
  for (let i = 0; i < MOMENT_CLEANUP_MAX_PAGES; i++) {
    const page = await env.MEDIA.list({
      prefix: "users/",
      cursor,
      limit: MOMENT_CLEANUP_PAGE,
      include: ["customMetadata"],
    });
    if (page.truncated && (!page.cursor || page.cursor === cursor || page.cursor.length > 4096)) {
      throw new Error("R2 did not return a valid continuation cursor.");
    }
    inspected += page.objects.length;
    const expiredKeys = page.objects.filter(object => expiredPrivateMoment(object, now)).map(object => object.key);
    if (expiredKeys.length > 0) {
      await env.MEDIA.delete(expiredKeys);
      deletedCount += expiredKeys.length;
    }
    cursor = page.truncated ? page.cursor : undefined;
    await env.MEDIA.put(MOMENT_CLEANUP_STATE, JSON.stringify({
      version: 1, cursor: cursor || null, checkedAt: now, inspected, deleted: deletedCount,
    }), { httpMetadata: { contentType: "application/json", cacheControl: "private, no-store" } });
    if (!cursor) break;
  }
  return deletedCount;
}

async function deleteAccountMedia(request, env, origin) {
  if (!env.MEDIA) return json({ error: "Chater media storage is not configured yet." }, 503, origin);
  const authenticated = await requireUser(request, origin, true);
  if (authenticated.response) return authenticated.response;

  const prefix = "users/" + authenticated.uid + "/";
  let cursor;
  let deletedCount = 0;
  try {
    do {
      const page = await env.MEDIA.list({ prefix, cursor, limit: 1000 });
      if (page.objects.length > 0) {
        const keys = page.objects.map(object => object.key);
        await env.MEDIA.delete(keys);
        deletedCount += keys.length;
      }
      cursor = page.truncated ? page.cursor : undefined;
      if (page.truncated && !cursor) throw new Error("R2 did not return a continuation cursor.");
    } while (cursor);
    return json({ success: true, deleted: deletedCount }, 200, origin);
  } catch {
    return json({
      error: "Cloudflare R2 could not confirm deletion of all your media. Your Chater account has not been deleted; please retry.",
      accountDeletionSafeToRetry: true,
    }, 502, origin);
  }
}

async function deleteOneMediaObject(request, env, origin) {
  if (!env.MEDIA) return json({ error: "Chater media storage is not configured yet." }, 503, origin);
  const authenticated = await requireUser(request, origin);
  if (authenticated.response) return authenticated.response;
  let body;
  try { body = await request.json(); } catch {
    return json({ error: "Send a valid object key." }, 400, origin);
  }
  const key = body?.objectKey;
  if (
    typeof key !== "string" ||
    !key.startsWith("users/" + authenticated.uid + "/") ||
    key.includes("..") ||
    key.length > 1200
  ) {
    return json({ error: "You can only delete your own Chater media." }, 403, origin);
  }
  try {
    await env.MEDIA.delete(key);
    return json({ success: true }, 200, origin);
  } catch {
    return json({ error: "R2 could not delete this file. Please retry." }, 502, origin);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("origin");
    if (!isAllowedOrigin(origin)) return new Response("Forbidden", { status: 403 });
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }
    if (request.method === "GET" && url.pathname === "/health") {
      return json({ ok: true, storage: "cloudflare-r2", bucketConfigured: Boolean(env.MEDIA) }, 200, origin);
    }
    if (url.pathname.startsWith("/moment-media/")) return privateMoment(request,env,url,origin);
    if (url.pathname.startsWith("/group-avatar/")) return groupAvatar(request,env,url,origin);
    if ((request.method === "GET" || request.method === "HEAD") && url.pathname.startsWith("/media/")) {
      return serveMedia(request, env, url);
    }
    if (request.method === "POST" && url.pathname === "/upload") {
      return uploadMedia(request, env, origin);
    }
    if (request.method === "POST" && url.pathname === "/delete-account-media") {
      return deleteAccountMedia(request, env, origin);
    }
    if (request.method === "DELETE" && url.pathname === "/object") {
      return deleteOneMediaObject(request, env, origin);
    }
    return json({ error: "Not found." }, 404, origin);
  },
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(
      deleteExpiredMomentMedia(env)
        .then(deleted => {
          if (deleted > 0) console.info("Expired Chater Moments removed from R2:", deleted);
        })
        .catch(() => { throw new Error("Private Moment expiry cleanup failed."); })
    );
  },
};
