import {collection,documentId,getDocsFromServer,limit,orderBy,query,where,type Firestore} from 'firebase/firestore'
import {getAuth} from 'firebase/auth'
import {firebaseApp} from './firebase'
import {requireExportDateBounds,withinExportBounds,type ExportDateRange} from './exportDateRange'
import {timestampToMillis} from './chat'
import {encryptChatArchive} from './chatArchive'

export const SAVED_TEXT_LIMIT=300
/** Only current owner-confirmed records. A second bounded server query detects
 * deletion, replacement or a changed selection during local encryption. */
export async function prepareSavedTextArchive(db:Firestore,uid:string,secret:string,signal:AbortSignal,visible:()=>boolean,range?:ExportDateRange){
 const active=()=>!signal.aborted&&visible()&&!!firebaseApp&&getAuth(firebaseApp).currentUser?.uid===uid&&getAuth(firebaseApp).currentUser?.emailVerified===true&&navigator.onLine!==false
 const check=()=>{if(!active())throw Error('Saved archive cancelled or account changed.')}
 if(!/^[A-Za-z0-9_-]{1,160}$/.test(uid))throw Error('Invalid account.')
 const bounds=requireExportDateBounds(range)
 const read=async()=>{
  check()
  const result=await getDocsFromServer(query(collection(db,'users',uid,'notes'),...(bounds?[where('createdAt','>=',bounds.start),where('createdAt','<',bounds.end)]:[]),orderBy('createdAt','desc'),orderBy(documentId(),'desc'),limit(SAVED_TEXT_LIMIT+1)))
  check()
  if(result.metadata?.fromCache!==false||result.metadata?.hasPendingWrites!==false||result.docs.length>SAVED_TEXT_LIMIT+1||new Set(result.docs.map(row=>row.id)).size!==result.docs.length)throw Error('Saved notes are not confirmed.')
  return result.docs.map(row=>{
   const data=row.data(),stamp=data.createdAt,ms=timestampToMillis(stamp)
   if(row.metadata?.fromCache!==false||row.metadata?.hasPendingWrites!==false||!row.id||row.id.includes('/')||data.deletedAt||typeof data.text!=='string'||data.text.length>4000||!withinExportBounds(stamp,bounds)||!Number.isFinite(ms)||ms<=0||!Number.isFinite(new Date(ms).getTime())||('attachment' in data&&(!data.attachment||data.attachment.ticketId!==row.id)))throw Error('A saved note could not be confirmed.')
   return {id:row.id,seconds:stamp.seconds,nanoseconds:stamp.nanoseconds,ms,text:data.text,caption:'attachment' in data}
  })
 }
 const first=await read()
 const rows=first.slice(0,SAVED_TEXT_LIMIT).reverse().filter(row=>row.text.trim())
 if(!rows.length)throw Error('No confirmed saved text in this selection.')
 const text=[
  'Chater — Saved Messages text archive',
  rows.length+' confirmed text notes or captions · Timestamps in UTC (ISO 8601)',
  (range?'Selected local dates '+range.from+' through '+range.through+' (inclusive). ':'Recent notes. ')+(first.length>SAVED_TEXT_LIMIT?'Partial: older notes beyond the newest 300 records are not included. ':'Up to 300 confirmed records checked. '),
  'Text and captions only. Files, file names, blank file entries, drafts and unsaved notes are excluded.',
  '',
  ...rows.map(row=>'['+new Date(row.ms).toISOString()+'] '+(row.caption?'File caption: ':'Note: ')+row.text.replace(/\r\n?|\u2028|\u2029/g,'\n').replace(/\n/g,'\n    ')),
  ''
 ].join('\n')
 const sealed=await encryptChatArchive(text,secret,signal)
 check()
 if(JSON.stringify(first)!==JSON.stringify(await read()))throw Error('Saved notes changed. Choose the archive again.')
 check()
 return sealed
}
