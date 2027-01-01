// Read only the bounded container headers, not media samples. This prevents
// silently discarding audio, subtitle, alternate video or other tracks that
// the local browser may not be able to decode.
type Counts={videoTracks:number;audioTracks:number}
const invalid=()=>Error('Could not verify a single video track and optional single audio track.')
type Box={id:string;start:number;end:number}
function mp4Boxes(bytes:Uint8Array,start:number,end:number):Box[]{
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),result:Box[]=[]
 for(let at=start;at<end;){
  if(at+8>end||result.length>=10000)throw invalid()
  let size=view.getUint32(at),header=8
  if(size===1){if(at+16>end)throw invalid();const n=view.getBigUint64(at+8);if(n>BigInt(end-at))throw invalid();size=Number(n);header=16}
  else if(size===0)size=end-at
  if(size<header||at+size>end)throw invalid()
  result.push({id:String.fromCharCode(...bytes.subarray(at+4,at+8)),start:at+header,end:at+size});at+=size
 }
 return result
}
const one=(boxes:Box[],id:string)=>{const found=boxes.filter(box=>box.id===id);if(found.length!==1)throw invalid();return found[0]}
function mp4Tracks(bytes:Uint8Array):Counts{
 const moov=one(mp4Boxes(bytes,0,bytes.length),'moov')
 const tracks=mp4Boxes(bytes,moov.start,moov.end).filter(box=>box.id==='trak')
 let videoTracks=0,audioTracks=0
 for(const trak of tracks){
  const media=one(mp4Boxes(bytes,trak.start,trak.end),'mdia')
  const hdlr=one(mp4Boxes(bytes,media.start,media.end),'hdlr')
  if(hdlr.end-hdlr.start<12)throw invalid()
  const type=String.fromCharCode(...bytes.subarray(hdlr.start+8,hdlr.start+12))
  if(type==='vide')videoTracks++
  else if(type==='soun')audioTracks++
  else throw invalid()
 }
 return {videoTracks,audioTracks}
}
type Ebml={id:number;start:number;end:number;unknown:boolean}
function element(bytes:Uint8Array,at:number,end:number):Ebml{
 const vint=(offset:number,isId:boolean)=>{
  if(offset>=end||bytes[offset]===0)throw invalid()
  let length=1,mask=128;while(!(bytes[offset]&mask)){mask>>=1;length++}
  if(offset+length>end||isId&&length>4)throw invalid()
  let value=BigInt(isId?bytes[offset]:bytes[offset]&~mask)
  for(let j=1;j<length;j++)value=value*256n+BigInt(bytes[offset+j])
  const unknown=!isId&&value===(1n<<BigInt(7*length))-1n
  return {length,value,unknown}
 }
 const id=vint(at,true),size=vint(at+id.length,false),start=at+id.length+size.length
 if(!size.unknown&&size.value>BigInt(end-start))throw invalid()
 return {id:Number(id.value),start,end:size.unknown?end:start+Number(size.value),unknown:size.unknown}
}
function children(bytes:Uint8Array,start:number,end:number):Ebml[]{
 const result:Ebml[]=[]
 for(let at=start;at<end;){
  if(result.length>=10000)throw invalid()
  const child=element(bytes,at,end)
  if(child.unknown)throw invalid()
  result.push(child);at=child.end
 }
 return result
}
function webmTracks(bytes:Uint8Array):Counts{
 const header=element(bytes,0,bytes.length);if(header.id!==0x1a45dfa3||header.unknown)throw invalid()
 const segment=element(bytes,header.end,bytes.length);if(segment.id!==0x18538067||segment.end!==bytes.length)throw invalid()
 let tracks:Ebml|undefined
 for(let at=segment.start,n=0;at<segment.end&&n<10000;n++){
  const child=element(bytes,at,segment.end)
  if(child.id===0x1654ae6b){if(child.unknown)throw invalid();tracks=child;break}
  if(child.unknown||child.id===0x1f43b675)throw invalid()
  at=child.end
 }
 if(!tracks)throw invalid()
 let videoTracks=0,audioTracks=0
 for(const track of children(bytes,tracks.start,tracks.end).filter(row=>row.id===0xae)){
  const types=children(bytes,track.start,track.end).filter(row=>row.id===0x83)
  if(types.length!==1||types[0].end-types[0].start!==1)throw invalid()
  const type=bytes[types[0].start]
  if(type===1)videoTracks++
  else if(type===2)audioTracks++
  else throw invalid()
 }
 return {videoTracks,audioTracks}
}
export function inspectVideoTracks(buffer:ArrayBuffer,format:'mp4'|'webm',maxBytes=10*1024*1024):Counts{
 const bytes=new Uint8Array(buffer)
 if(bytes.length<24||bytes.length>maxBytes)throw invalid()
 const count=format==='mp4'?mp4Tracks(bytes):webmTracks(bytes)
 if(count.videoTracks!==1||count.audioTracks>1)throw invalid()
 return count
}
