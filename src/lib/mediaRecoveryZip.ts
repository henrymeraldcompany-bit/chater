import {validateMediaArchiveSelection,type ArchivedFile} from './mediaArchive'

// Stored ZIP32: bounded to the existing five-file/20 MiB authenticated
// archive format. No executable metadata, directory entries or compression.
const UTF8=0x0800,DATE=0x0021
const table=new Uint32Array(256)
for(let i=0;i<256;i++){let v=i;for(let bit=0;bit<8;bit++)v=(v>>>1)^((v&1)?0xedb88320:0);table[i]=v>>>0}
function crc32(bytes:Uint8Array){
 let crc=0xffffffff
 for(const b of bytes)crc=(crc>>>8)^table[(crc^b)&255]
 return (crc^0xffffffff)>>>0
}
/** The numbered prefix avoids collisions (including case-insensitive filesystems),
 * reserved device names, hidden files and traversal. The original bytes and
 * extension are retained. Windows-invalid punctuation is replaced. */
export function recoveryZipName(name:string,index:number){
 const cleaned=name.normalize('NFC').replace(/[<>:"|?*]/g,'_').replace(/^[ .]+|[ .]+$/g,'')
 return String(index+1).padStart(2,'0')+'-'+cleaned
}
export function createMediaRecoveryZip(files:readonly ArchivedFile[]):Blob{
 if(!files.every(f=>f.bytes instanceof Uint8Array))throw Error('Invalid archived file bytes.')
 validateMediaArchiveSelection(files.map(f=>({name:f.name,size:f.bytes.length})))
 const parts:BlobPart[]=[],directory:BlobPart[]=[]
 let offset=0,centralSize=0
 for(const [i,file] of files.entries()){
  const name=new TextEncoder().encode(recoveryZipName(file.name,i))
  const size=file.bytes.length,crc=crc32(file.bytes)
  const local=new Uint8Array(30+name.length),l=new DataView(local.buffer)
  l.setUint32(0,0x04034b50,true);l.setUint16(4,20,true);l.setUint16(6,UTF8,true)
  l.setUint16(12,DATE,true);l.setUint32(14,crc,true);l.setUint32(18,size,true);l.setUint32(22,size,true);l.setUint16(26,name.length,true)
  local.set(name,30)
  parts.push(local,file.bytes)
  const entry=new Uint8Array(46+name.length),c=new DataView(entry.buffer)
  c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,UTF8,true)
  c.setUint16(14,DATE,true);c.setUint32(16,crc,true);c.setUint32(20,size,true);c.setUint32(24,size,true);c.setUint16(28,name.length,true)
  c.setUint32(42,offset,true);entry.set(name,46)
  directory.push(entry)
  offset+=local.length+size;centralSize+=entry.length
 }
 const end=new Uint8Array(22),e=new DataView(end.buffer)
 e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,centralSize,true);e.setUint32(16,offset,true)
 return new Blob([...parts,...directory,end],{type:'application/zip'})
}
export function downloadMediaRecoveryZip(files:readonly ArchivedFile[]){
 const zip=createMediaRecoveryZip(files)
 const url=URL.createObjectURL(zip),link=document.createElement('a')
 try{link.href=url;link.download='chater-recovered-files.zip';document.body.appendChild(link);link.click()}
 finally{link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),30000)}
}
