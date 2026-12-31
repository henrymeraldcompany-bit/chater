import {archiveKey,archivePassphraseValid} from './chatArchive'
import {ATTACHMENT_LIMIT,supportedAttachmentName} from './attachments'

export const MAX_MEDIA_ARCHIVE_FILES=5
export const MAX_MEDIA_ARCHIVE_PAYLOAD=20*1024*1024
const MAGIC=new TextEncoder().encode('CHATMD01'),HEADER=36,TAG=16,MAX_MANIFEST=8192
export const MAX_MEDIA_ARCHIVE_BYTES=MAX_MEDIA_ARCHIVE_PAYLOAD+MAX_MANIFEST+4+HEADER+TAG
type Meta={name:string;size:number}
export type ArchivedFile={name:string;bytes:Uint8Array}
const validName=(name:unknown):name is string=>typeof name==='string'&&name.length>0&&name.length<=160&&name!=='.'&&name!=='..'&&!/[\\/]/.test(name)&&![...name].some(c=>{const n=c.codePointAt(0)!;return n<32||n===127||n>=0x202a&&n<=0x202e||n>=0x2066&&n<=0x2069})&&supportedAttachmentName(name)
export function validMediaArchiveMeta(row:unknown):row is Meta{
 if(!row||typeof row!=='object')return false
 const m=row as Partial<Meta>
 return validName(m.name)&&typeof m.size==='number'&&Number.isSafeInteger(m.size)&&m.size>0&&m.size<=ATTACHMENT_LIMIT
}
function manifestValid(rows:unknown):rows is Meta[]{
 return Array.isArray(rows)&&rows.length>0&&rows.length<=MAX_MEDIA_ARCHIVE_FILES&&rows.every(validMediaArchiveMeta)&&rows.reduce((n,m)=>n+m.size,0)<=MAX_MEDIA_ARCHIVE_PAYLOAD
}
export function validateMediaArchiveSelection(rows:readonly Meta[]){
 if(!manifestValid(rows))throw Error('Choose up to five supported files, no more than 20 MB total.')
}
export async function encryptMediaArchive(files:readonly ArchivedFile[],secret:string,signal?:AbortSignal){
 signal?.throwIfAborted()
 const manifest=files.map(f=>({name:f.name,size:f.bytes.length}))
 validateMediaArchiveSelection(manifest)
 if(!archivePassphraseValid(secret))throw Error('Use a separate passphrase of at least 16 characters.')
 const meta=new TextEncoder().encode(JSON.stringify(manifest))
 if(meta.length>MAX_MANIFEST)throw Error('Archive metadata is too large.')
 const plain=new Uint8Array(4+meta.length+manifest.reduce((n,f)=>n+f.size,0))
 try{
  new DataView(plain.buffer).setUint32(0,meta.length);plain.set(meta,4)
  let at=4+meta.length
  for(const file of files){plain.set(file.bytes,at);at+=file.bytes.length}
  const header=new Uint8Array(HEADER);header.set(MAGIC);crypto.getRandomValues(header.subarray(8,24));crypto.getRandomValues(header.subarray(24,36))
  const key=await archiveKey(secret,header.slice(8,24),'encrypt');signal?.throwIfAborted()
  const cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv:header.slice(24),additionalData:header,tagLength:128},key,plain))
  signal?.throwIfAborted()
  const bytes=new Uint8Array(HEADER+cipher.length);bytes.set(header);bytes.set(cipher,HEADER);return bytes
 }finally{plain.fill(0);meta.fill(0)}
}
export async function decryptMediaArchive(bytes:Uint8Array,secret:string,signal?:AbortSignal):Promise<ArchivedFile[]>{
 signal?.throwIfAborted()
 if(bytes.length<=HEADER+TAG+4||bytes.length>MAX_MEDIA_ARCHIVE_BYTES||!MAGIC.every((x,i)=>x===bytes[i]))throw Error('Unsupported or damaged media archive.')
 const header=bytes.slice(0,HEADER),key=await archiveKey(secret,header.slice(8,24),'decrypt')
 signal?.throwIfAborted()
 let plain:Uint8Array|undefined
 try{
  plain=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:header.slice(24),additionalData:header,tagLength:128},key,bytes.slice(HEADER)));signal?.throwIfAborted()
  if(plain.length<5)throw Error('Invalid media archive.')
  const length=new DataView(plain.buffer).getUint32(0)
  if(length===0||length>MAX_MANIFEST||4+length>=plain.length)throw Error('Invalid media archive manifest.')
  const manifest:unknown=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(plain.subarray(4,4+length)))
  if(!manifestValid(manifest)||manifest.some(row=>Object.keys(row).sort().join(',')!=='name,size')||4+length+manifest.reduce((n,f)=>n+f.size,0)!==plain.length)throw Error('Invalid media archive contents.')
  let at=4+length
  return manifest.map(f=>{const file={name:f.name,bytes:plain!.slice(at,at+f.size)};at+=f.size;return file})
 }finally{plain?.fill(0)}
}
export function wipeArchivedFiles(files:readonly ArchivedFile[]){for(const file of files)file.bytes.fill(0)}
function download(bytes:Uint8Array,name:string){
 const copy=new Uint8Array(bytes)
 const url=URL.createObjectURL(new Blob([copy],{type:'application/octet-stream'}));copy.fill(0)
 const link=document.createElement('a')
 try{link.href=url;link.download=name;document.body.appendChild(link);link.click()}
 finally{link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),30000)}
}
export const downloadMediaArchive=(bytes:Uint8Array)=>download(bytes,'chater-files.chatermedia')
export function downloadArchivedFile(file:ArchivedFile){if(!validMediaArchiveMeta({name:file.name,size:file.bytes.length}))throw Error('Invalid archived file.');download(file.bytes,file.name)}
