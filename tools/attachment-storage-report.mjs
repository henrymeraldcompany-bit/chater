// Offline report only. No API credentials, network, writes, or delete actions.
// The future provenance format is deliberately not emitted by current uploads.
import {readFileSync,statSync} from 'node:fs'
import {pathToFileURL} from 'node:url'

export const REPORT_FORMAT='chater-attachment-storage-evidence-v1'
export const PROVENANCE_VERSION='chater-destination-v1'
export const MAX_ROWS=200
export const MAX_REFERENCES=20
export const MAX_INPUT_BYTES=1024*1024
export const TICKET_WINDOW_MS=15*60*1000
export const GRACE_MS=24*60*60*1000
const LIMIT=10*1024*1024
const EXTENSIONS=new Set('txt,pdf,doc,docx,odt,rtf,xls,xlsx,ods,csv,ppt,pptx,jpg,jpeg,png,gif,webp,mp3,wav,ogg,m4a,mp4,webm'.split(','))
const segment=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(value)
const millis=value=>Number.isSafeInteger(value)&&value>0&&value<=8640000000000000
const byteCount=value=>Number.isSafeInteger(value)&&value>=0&&value<=Math.floor(Number.MAX_SAFE_INTEGER/MAX_ROWS)
const ext=name=>typeof name==='string'&&name.includes('.')?name.split('.').at(-1).toLowerCase():''
const isRecord=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)

function identity(row,asOf){
 const obj=row?.object,meta=obj?.customMetadata,p=row?.provenance
 if(!isRecord(obj)||!isRecord(meta)||!isRecord(p)||p.version!==PROVENANCE_VERSION||
    p.source!=='verified-upload-record'||meta.category!=='attachment'||
    !segment(p.owner)||!segment(p.ticketId)||meta.owner!==p.owner||
    !Number.isInteger(obj.size)||obj.size<=0||obj.size>LIMIT||meta.size!==String(obj.size)||
    !millis(p.ticketCreatedAt)||!millis(obj.uploadedAt)||obj.uploadedAt>asOf||
    p.ticketCreatedAt>asOf||obj.uploadedAt<p.ticketCreatedAt-60_000)return null
 // Canonical key. Legacy names, migration copies, backups and all other
 // categories are excluded even when the suffix happens to look valid.
 if(typeof obj.key!=='string')return null
 const extension=ext(obj.key)
 if(!EXTENSIONS.has(extension)||obj.key!=='users/'+p.owner+'/attachments/'+p.ticketId+'.'+extension)return null
 let path
 if(p.scope==='notes'&&p.targetUid===p.owner&&p.conversationId===''){
  path='users/'+p.owner+'/notes/'+p.ticketId
 }else if(p.scope==='direct'&&segment(p.targetUid)&&p.targetUid!==p.owner&&segment(p.conversationId)&&
   [p.owner+'__'+p.targetUid,p.targetUid+'__'+p.owner].includes(p.conversationId)){
  path='conversations/'+p.conversationId+'/messages/att_'+p.ticketId
 }else if(p.scope==='group'&&segment(p.conversationId)&&p.targetUid===p.conversationId){
  path='groups/'+p.conversationId+'/messages/att_'+p.ticketId
 }else return null
 return {owner:p.owner,ticketId:p.ticketId,path,extension,size:obj.size,
  earliestCandidateAt:Math.max(p.ticketCreatedAt+TICKET_WINDOW_MS,obj.uploadedAt)+GRACE_MS}
}

// References are normalized observations from a separately authorized,
// authoritative read. A match anywhere in the supported namespaces protects
// the bytes, even when the current application's deterministic ID is absent.
function matchingReference(record,id){
 if(!isRecord(record)||typeof record.path!=='string'||!isRecord(record.attachment))return false
 const parts=record.path.split('/')
 if(parts.length!==4||!parts.every(segment))return false
 const notes=parts[0]==='users'&&parts[1]===id.owner&&parts[2]==='notes'&&parts[3]===id.ticketId
 const message=(parts[0]==='groups'||parts[0]==='conversations')&&parts[2]==='messages'&&record.senderId===id.owner
 if(!notes&&!message)return false
 if(parts[0]==='conversations'&&(!segment(record.recipientId)||record.recipientId===id.owner||
    ![id.owner+'__'+record.recipientId,record.recipientId+'__'+id.owner].includes(parts[1])))return false
 const a=record.attachment
 return a.ticketId===id.ticketId&&a.size===id.size&&typeof a.name==='string'&&a.name.length<=160&&ext(a.name)===id.extension&&
    typeof a.mime==='string'&&a.mime.length<=100&&/^[A-Za-z0-9.+-]+\/[A-Za-z0-9.+-]+$/.test(a.mime)
}
const authoritative=(check,asOf)=>isRecord(check)&&check.source==='authoritative-server'&&check.observedAt===asOf
function classify(row,asOf){
 const id=identity(row,asOf)
 if(!id)return 'unknown'
 const exact=row.exactLookup,coverage=row.referenceCoverage
 const exactCurrent=authoritative(exact,asOf)&&exact.path===id.path
 const coverageCurrent=authoritative(coverage,asOf)&&Array.isArray(coverage.references)&&coverage.references.length<=MAX_REFERENCES
 // Durable record acknowledgement wins over age, upload abort, or the
 // client having lost its response. Even incomplete coverage can prove a
 // positive reference, but can never prove absence.
 if(exactCurrent&&exact.status==='found'&&exact.record?.path===id.path&&matchingReference(exact.record,id))return 'referenced'
 if(coverageCurrent&&coverage.references.some(record=>matchingReference(record,id)))return 'referenced'
 // Unknown and failed/denied reads never become negative evidence. Do not
 // presume an arbitrary legacy message ID is impossible: current Firestore
 // rules do not enforce att_<ticket> for all direct/group writers.
 if(!exactCurrent||exact.status!=='absent'||exact.record!==undefined)return 'unknown'
 if(!coverageCurrent||coverage.status!=='complete'||coverage.references.length!==0)return 'unknown'
 // The exact path and an authoritative complete reference check BOTH need
 // to be absent. The ticket window plus a full day of grace protect retries.
 return asOf<=id.earliestCandidateAt?'retryOrGrace':'possibleAbandoned'
}

export function reportAttachmentStorage(evidence){
 if(!isRecord(evidence)||evidence.format!==REPORT_FORMAT||!millis(evidence.asOf)||
    !Array.isArray(evidence.rows)||evidence.rows.length>MAX_ROWS||
    typeof evidence.hasMore!=='boolean')throw Error('Invalid or oversized evidence batch.')
 const counts=Object.fromEntries(['referenced','retryOrGrace','possibleAbandoned','unknown'].map(category=>[category,{count:0,bytes:0}]))
 let unmeasured=0,totalBytes=0
 const seen=new Set()
 for(const row of evidence.rows){
  const key=row?.object?.key
  if(typeof key==='string'){
   if(seen.has(key))throw Error('Duplicate object in evidence batch.')
   seen.add(key)
  }
  const category=classify(row,evidence.asOf)
  counts[category].count++
  if(byteCount(row?.object?.size)){counts[category].bytes+=row.object.size;totalBytes+=row.object.size}
  else unmeasured++
 }
 return {format:'chater-attachment-storage-report-v1',reportOnly:true,
  sampleOnly:true,hasMore:evidence.hasMore,objects:evidence.rows.length,totalMeasuredBytes:totalBytes,unmeasuredObjects:unmeasured,counts}
}

function main(args){
 if(args.length!==1)throw Error('Provide exactly one evidence JSON file.')
 const stats=statSync(args[0])
 if(!stats.isFile()||stats.size>MAX_INPUT_BYTES)throw Error('Invalid or oversized evidence file.')
 const contents=readFileSync(args[0])
 if(contents.byteLength>MAX_INPUT_BYTES)throw Error('Invalid or oversized evidence file.')
 const result=reportAttachmentStorage(JSON.parse(contents.toString('utf8')))
 // Do not print IDs, paths, dates, filenames, object names, or input contents.
 console.log(JSON.stringify(result,null,2))
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{main(process.argv.slice(2))}
 catch{console.error('Attachment report not generated. Check the private evidence file format, size and duplicate keys.');process.exitCode=1}
}
