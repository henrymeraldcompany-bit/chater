// Version 1: ASCII CHATBK01, random 16-byte salt, random 12-byte IV,
// AES-256-GCM ciphertext + 128-bit tag. Header is authenticated as AAD.
// Fixed PBKDF2-HMAC-SHA256 600,000 rounds (no attacker-supplied work factor).
// Local text archive only; this is NOT messaging E2EE or full chat restoration.
const MAGIC=new TextEncoder().encode('CHATBK01')
const HEADER=36
const TAG=16
const MAX_TEXT=5*1024*1024
export const MAX_ARCHIVE_BYTES=MAX_TEXT+HEADER+TAG
export const ARCHIVE_ROUNDS=600_000
export const archivePassphraseValid=(secret:string)=>secret.length>=16&&secret.length<=256&&secret.trim().length>=16
export const archiveCryptoAvailable=()=>!!globalThis.crypto?.subtle&&typeof globalThis.crypto.getRandomValues==='function'
export async function archiveKey(secret:string,salt:Uint8Array,usage:'encrypt'|'decrypt'){
 if(!archiveCryptoAvailable()||!archivePassphraseValid(secret))throw Error('Use a separate passphrase of at least 16 characters.')
 const password=new TextEncoder().encode(secret)
 try{
  const material=await crypto.subtle.importKey('raw',password,'PBKDF2',false,['deriveKey'])
  return await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:ARCHIVE_ROUNDS},material,{name:'AES-GCM',length:256},false,[usage])
 }finally{password.fill(0)}
}
export async function encryptChatArchive(text:string,secret:string,signal?:AbortSignal){
 signal?.throwIfAborted()
 const plain=new TextEncoder().encode(text)
 try{
  if(!text.startsWith('Chater — ')||plain.length===0||plain.length>MAX_TEXT)throw Error('Archive exceeds the local text limit or is invalid.')
  const header=new Uint8Array(HEADER);header.set(MAGIC)
  crypto.getRandomValues(header.subarray(8,24));crypto.getRandomValues(header.subarray(24,36))
  const key=await archiveKey(secret,header.slice(8,24),'encrypt')
  signal?.throwIfAborted()
  const sealed=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv:header.slice(24),additionalData:header,tagLength:128},key,plain))
  signal?.throwIfAborted()
  const bytes=new Uint8Array(header.length+sealed.length);bytes.set(header);bytes.set(sealed,header.length)
  return bytes
 }finally{plain.fill(0)}
}
export async function decryptChatArchive(bytes:Uint8Array,secret:string,signal?:AbortSignal){
 signal?.throwIfAborted()
 if(bytes.length<=HEADER+TAG||bytes.length>MAX_ARCHIVE_BYTES||!MAGIC.every((n,i)=>bytes[i]===n))throw Error('Unsupported or damaged Chater archive.')
 const header=bytes.slice(0,HEADER)
 const key=await archiveKey(secret,header.slice(8,24),'decrypt')
 signal?.throwIfAborted()
 let plain:Uint8Array|undefined
 try{
  plain=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:header.slice(24),additionalData:header,tagLength:128},key,bytes.slice(HEADER)))
  signal?.throwIfAborted()
  const text=new TextDecoder('utf-8',{fatal:true}).decode(plain)
  if(!text.startsWith('Chater — '))throw Error('Invalid archive text.')
  return text
 }finally{plain?.fill(0)}
}
export function downloadEncryptedChatArchive(bytes:Uint8Array,filename="chater-history.chaterbackup"){
 const url=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}))
 const link=document.createElement('a')
 try{link.href=url;link.download=filename;document.body.appendChild(link);link.click()}
 finally{link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),30000)}
}
