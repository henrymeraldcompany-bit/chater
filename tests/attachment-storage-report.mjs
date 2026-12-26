import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'
import {reportAttachmentStorage,REPORT_FORMAT,PROVENANCE_VERSION,MAX_ROWS,MAX_INPUT_BYTES,MAX_REFERENCES,TICKET_WINDOW_MS,GRACE_MS} from '../tools/attachment-storage-report.mjs'

const asOf=Date.UTC(2026,0,10,12)
const owner='synthetic-owner',peer='synthetic-peer',group='synthetic-group'
const expectedPath=(scope,ticket)=>scope==='notes'?'users/'+owner+'/notes/'+ticket:
 scope==='direct'?'conversations/'+owner+'__'+peer+'/messages/att_'+ticket:
 'groups/'+group+'/messages/att_'+ticket
const observation=(extra)=>({source:'authoritative-server',observedAt:asOf,...extra})
function transfer(ticket,scope='direct',size=64,createdAt=asOf-3*GRACE_MS){
 // The fixture generates representative bytes rather than looking at user files.
 const payload=Buffer.alloc(size,0x61),name='synthetic-private-'+ticket+'.txt'
 const attachment={ticketId:ticket,name,mime:'text/plain',size:payload.byteLength}
 const path=expectedPath(scope,ticket)
 return {object:{key:'users/'+owner+'/attachments/'+ticket+'.txt',size:payload.byteLength,uploadedAt:createdAt+1000,customMetadata:{owner,category:'attachment',size:String(payload.byteLength)}},
  provenance:{version:PROVENANCE_VERSION,source:'verified-upload-record',owner,ticketId:ticket,scope,
   targetUid:scope==='notes'?owner:scope==='direct'?peer:group,
   conversationId:scope==='notes'?'':scope==='direct'?owner+'__'+peer:group,ticketCreatedAt:createdAt},
  exactLookup:observation({path,status:'absent'}),
  referenceCoverage:observation({status:'complete',references:[]}),
  fixtureRecord:{path,senderId:owner,recipientId:peer,attachment}}
}
const envelope=(rows,hasMore=false)=>({format:REPORT_FORMAT,asOf,rows,hasMore})
const report=(...rows)=>reportAttachmentStorage(envelope(rows))
const expectCategory=(row,category)=>assert.deepEqual(report(row).counts[category],{count:1,bytes:row.object.size})
function commit(row){
 row.exactLookup.status='found'
 row.exactLookup.record=row.fixtureRecord
 return row
}

test('saved direct, group and note references win even if commit acknowledgement is lost',()=>{
 const rows=[commit(transfer('saved-direct','direct',32)),commit(transfer('saved-group','group',83)),commit(transfer('saved-note','notes',127))]
 // Loss of local acknowledgment is intentionally not an authority on the
 // object. Durable Firestore observations still protect these three.
 for(const row of rows)row.clientAcknowledgement='lost'
 const result=report(...rows)
 assert.deepEqual(result.counts.referenced,{count:3,bytes:242})
 assert.equal(result.counts.possibleAbandoned.count,0)
})

test('stop after upload before commit is only a possible abandoned object with complete authoritative absence and grace',()=>{
 const rows=[transfer('stopped-direct','direct',20),transfer('stopped-group','group',30),transfer('stopped-note','notes',40)]
 const result=report(...rows)
 assert.deepEqual(result.counts.possibleAbandoned,{count:3,bytes:90})
 assert.equal(result.reportOnly,true)
 assert.equal(result.sampleOnly,true)
})

test('retry window, full grace period, and exact cutoff are not candidates',()=>{
 for(const age of [1000,TICKET_WINDOW_MS,TICKET_WINDOW_MS+GRACE_MS,TICKET_WINDOW_MS+GRACE_MS-1]){
  const row=transfer('active-'+age,'direct',12,asOf-age)
  expectCategory(row,'retryOrGrace')
 }
 expectCategory(transfer('past','direct',12,asOf-(TICKET_WINDOW_MS+GRACE_MS+1)),'possibleAbandoned')
 const late=transfer('slow-upload','notes',22,asOf-(TICKET_WINDOW_MS+GRACE_MS+500))
 late.object.uploadedAt=asOf-GRACE_MS+500
 expectCategory(late,'retryOrGrace')
})

test('exact missing document alone cannot establish absence while old writers may use arbitrary message IDs',()=>{
 const row=transfer('noncanonical','direct')
 row.referenceCoverage=observation({status:'partial',references:[]})
 expectCategory(row,'unknown')
 // A noncanonical old direct message can still point at the same object.
 const record={...row.fixtureRecord,path:'conversations/'+owner+'__'+peer+'/messages/random-legacy-id'}
 row.referenceCoverage.references=[record]
 expectCategory(row,'referenced')
})

test('blocked/group-removed/unavailable or stale observations are unknown, never missing',()=>{
 for(const status of ['denied','unavailable','timeout','unknown','found']){
  const row=transfer('lookup-'+status,'group');row.exactLookup.status=status
  expectCategory(row,'unknown')
 }
 const stale=transfer('stale');stale.exactLookup.observedAt=asOf-1;expectCategory(stale,'unknown')
 const cached=transfer('cached');cached.referenceCoverage.source='local-cache';expectCategory(cached,'unknown')
 const wrong=transfer('wrong');wrong.exactLookup.path='groups/other/messages/att_wrong';expectCategory(wrong,'unknown')
 const partial=transfer('partial');partial.referenceCoverage.status='unavailable';expectCategory(partial,'unknown')
})

test('already present but inconsistent references are unknown; confirmed positive protects even if exact path fails',()=>{
 const row=commit(transfer('mismatch','direct'))
 row.exactLookup.record.attachment={...row.fixtureRecord.attachment,size:999}
 expectCategory(row,'unknown')
 const other=transfer('elsewhere','group')
 other.exactLookup.status='denied'
 other.referenceCoverage=observation({status:'partial',references:[other.fixtureRecord]})
 expectCategory(other,'referenced')
 const ambiguous=transfer('ambiguous')
 ambiguous.referenceCoverage.references=[{...ambiguous.fixtureRecord,senderId:'someone-else'}]
 expectCategory(ambiguous,'unknown')
})

test('legacy objects without provenance, unrelated categories, migration/backup objects and invalid version stay unknown',()=>{
 const legacy=transfer('legacy')
 delete legacy.provenance
 expectCategory(legacy,'unknown')
 for(const key of ['internal/backup.txt','users/'+owner+'/attachments/legacy-import.txt','users/'+owner+'/moments/a.txt']){
  const row=transfer('migration')
  row.object.key=key
  expectCategory(row,'unknown')
 }
 const invalid=transfer('wrong-format');invalid.provenance.version='future-unknown'
 expectCategory(invalid,'unknown')
 const unverified=transfer('unverified');unverified.provenance.source='client-guessed'
 expectCategory(unverified,'unknown')
 const profile=transfer('profile');profile.object.customMetadata.category='profile'
 expectCategory(profile,'unknown')
})

test('inconsistent owner, scope, target, bytes, extension or time never selects a candidate',()=>{
 const cases=[
  row=>{row.object.customMetadata.owner='different'},
  row=>{row.provenance.targetUid='different'},
  row=>{row.provenance.scope='anything'},
  row=>{row.object.customMetadata.size='1'},
  row=>{row.object.key=row.object.key.replace('.txt','.exe')},
  row=>{row.object.uploadedAt=asOf+1},
  row=>{row.provenance.ticketCreatedAt=asOf+1},
 ]
 for(const change of cases){const row=transfer('bad');change(row);expectCategory(row,'unknown')}
})

test('bounded input, over-limit references, duplicates and invalid sizes fail closed',()=>{
 const row=transfer('repeat')
 assert.throws(()=>report(row,row),/Duplicate/)
 assert.throws(()=>reportAttachmentStorage(envelope(Array.from({length:MAX_ROWS+1},(_,i)=>transfer('too-'+i)))),/oversized/)
 const many=transfer('too-many-refs')
 many.referenceCoverage.references=Array.from({length:MAX_REFERENCES+1},()=>many.fixtureRecord)
 expectCategory(many,'unknown')
 const missing=transfer('no-size')
 missing.object.size=NaN
 const result=report(missing)
 assert.deepEqual(result.counts.unknown,{count:1,bytes:0})
 assert.equal(result.unmeasuredObjects,1)
 assert.throws(()=>reportAttachmentStorage({...envelope([]),hasMore:undefined}),/Invalid/)
 const partial=reportAttachmentStorage(envelope([row],true))
 assert.equal(partial.sampleOnly,true);assert.equal(partial.hasMore,true)
})

test('actual CLI aggregates generated evidence without identifiers, paths, timestamps or private input filenames',()=>{
 const dir=mkdtempSync(join(tmpdir(),'chater-report-fixture-'))
 try{
  const input=join(dir,'synthetic-private-input.json')
  const rows=[commit(transfer('done','notes',100)),transfer('stopped','direct',200),transfer('pending','group',300,asOf-1000),transfer('legacy','notes',400)]
  delete rows[3].provenance
  // Do not pass synthetic raw payloads to the diagnostic either.
  for(const row of rows)delete row.fixtureRecord
  writeFileSync(input,JSON.stringify(envelope(rows,true)))
  const cli=fileURLToPath(new URL('../tools/attachment-storage-report.mjs',import.meta.url))
  const run=spawnSync(process.execPath,[cli,input],{encoding:'utf8'})
  assert.equal(run.status,0,run.stderr)
  const out=JSON.parse(run.stdout)
  assert.equal(out.objects,4);assert.equal(out.totalMeasuredBytes,1000);assert.equal(out.hasMore,true)
  assert.deepEqual(out.counts,{referenced:{count:1,bytes:100},retryOrGrace:{count:1,bytes:300},possibleAbandoned:{count:1,bytes:200},unknown:{count:1,bytes:400}})
  for(const sensitive of [owner,peer,group,'synthetic-private','users/','conversations/','att_','stopped',String(asOf)])assert(!run.stdout.includes(sensitive),sensitive)
  writeFileSync(input,Buffer.alloc(MAX_INPUT_BYTES+1,65))
  const oversized=spawnSync(process.execPath,[cli,input],{encoding:'utf8'})
  assert.equal(oversized.status,1);assert.equal(oversized.stdout,'');assert(!oversized.stderr.includes('synthetic-private-input'))
  writeFileSync(input,'{invalid synthetic-secret')
  const malformed=spawnSync(process.execPath,[cli,input],{encoding:'utf8'})
  assert.equal(malformed.status,1);assert.equal(malformed.stdout,'');assert(!malformed.stderr.includes('synthetic-secret'))
 }finally{rmSync(dir,{recursive:true,force:true})}
})
