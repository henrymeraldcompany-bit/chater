import {collection,doc,documentId,getDocFromServer,getDocsFromServer,limit,orderBy,query,startAfter,where,type Firestore,type QueryDocumentSnapshot} from 'firebase/firestore'

export const PEOPLE_PREFIX_LIMIT=20
export const PEOPLE_SCAN_LIMIT=40
export const PEOPLE_SCAN_PAGES=5
const MAX_RESULTS=100
const handle=/^[a-z0-9_]{3,20}$/
export type DirectoryProfile={uid:string;username:string;displayName:string;photoURL:string}
export type DirectorySearch={owner:string;term:string;results:DirectoryProfile[];cursor:string|null;pages:number;exhausted:boolean;prefixLimited:boolean}
export const normalizePeopleSearch=(raw:string)=>raw.normalize('NFKC').trim().replace(/^@/,'').toLowerCase().replace(/\s+/g,' ')
function upperBound(prefix:string){
 const points=Array.from(prefix)
 for(let i=points.length-1;i>=0;i--){
  const n=points[i].codePointAt(0)!
  if(n<0x10ffff){const next=n===0xd7ff?0xe000:n+1;return points.slice(0,i).join('')+String.fromCodePoint(next)}
 }
 return null
}
const confirm=(snap:{metadata?:{fromCache:boolean;hasPendingWrites:boolean}})=>snap.metadata?.fromCache===false&&snap.metadata.hasPendingWrites===false
const requireCurrent=(current:()=>boolean)=>{if(!current())throw new DOMException('Search cancelled','AbortError')}
function validTerm(term:string){
 return !!term&&term.length<=50&&Array.from(term).every(c=>{const cp=c.codePointAt(0)!;return cp>=32&&cp!==127&&!(cp>=0xd800&&cp<=0xdfff)})
}
// Reject lone surrogate code points without rejecting valid supplementary characters.
export function peopleSearchTerm(raw:string){const term=normalizePeopleSearch(raw);return validTerm(term)?term:''}
export function directoryProfile(id:string,data:Record<string,unknown>|undefined,owner:string):DirectoryProfile|null{
 if(!id||id===owner||!data||data.uid!==undefined&&data.uid!==id||typeof data.username!=='string')return null
 const username=data.username.trim().toLowerCase();if(!handle.test(username))return null
 const displayName=(typeof data.displayName==='string'?data.displayName.trim().slice(0,100):'')||username
 return {uid:id,username,displayName,photoURL:typeof data.photoURL==='string'&&/^https:\/\//i.test(data.photoURL)&&data.photoURL.length<=2048?data.photoURL:''}
}
function matches(row:DirectoryProfile,term:string){return row.username.includes(term)||normalizePeopleSearch(row.displayName).includes(term)}
function rank(row:DirectoryProfile,term:string){const name=normalizePeopleSearch(row.displayName);return row.username===term?0:name===term?1:row.username.startsWith(term)?2:name.startsWith(term)?3:4}
export function mergePeopleResults(old:readonly DirectoryProfile[],next:readonly DirectoryProfile[],term:string){
 return [...new Map([...old,...next].filter(row=>matches(row,term)).map(row=>[row.uid,row])).values()].sort((a,b)=>rank(a,term)-rank(b,term)||a.displayName.localeCompare(b.displayName)||a.uid.localeCompare(b.uid)).slice(0,MAX_RESULTS)
}
export function canScanMorePeople(state:DirectorySearch){return !state.exhausted&&state.pages<PEOPLE_SCAN_PAGES&&state.results.length<MAX_RESULTS}
function readRows(docs:readonly QueryDocumentSnapshot[],owner:string){return docs.flatMap(d=>{if(!confirm(d))throw Error('Unconfirmed directory result.');const row=directoryProfile(d.id,d.data(),owner);return row?[row]:[]})}
async function prefixRows(db:Firestore,field:'usernameLower'|'displayNameLower',term:string,current:()=>boolean){
 requireCurrent(current)
 const upper=upperBound(term),result=await getDocsFromServer(query(collection(db,'users'),where(field,'>=',term),...(upper?[where(field,'<',upper)]:[]),orderBy(field),limit(PEOPLE_PREFIX_LIMIT+1)))
 requireCurrent(current)
 if(!confirm(result)||result.docs.length>PEOPLE_PREFIX_LIMIT+1)throw Error('Unconfirmed directory result.')
 return result
}
export async function scanMorePeople(db:Firestore,owner:string,state:DirectorySearch,current:()=>boolean):Promise<DirectorySearch>{
 if(state.owner!==owner||!canScanMorePeople(state)||!validTerm(state.term)||state.pages>0&&!state.cursor)throw Error('No further search pages.')
 requireCurrent(current)
 const result=await getDocsFromServer(query(collection(db,'users'),orderBy(documentId()),...(state.cursor?[startAfter(state.cursor)]:[]),limit(PEOPLE_SCAN_LIMIT+1)))
 requireCurrent(current)
 if(!confirm(result)||result.docs.length>PEOPLE_SCAN_LIMIT+1)throw Error('Unconfirmed directory result.')
 const rows=result.docs.slice(0,PEOPLE_SCAN_LIMIT)
 const cursor=rows.at(-1)?.id??state.cursor
 if(result.docs.length>PEOPLE_SCAN_LIMIT&&(!cursor||cursor===state.cursor))throw Error('Directory cursor did not advance.')
 const people=readRows(rows,owner)
 return {...state,results:mergePeopleResults(state.results,people,state.term),cursor,pages:state.pages+1,exhausted:result.docs.length<=PEOPLE_SCAN_LIMIT}
}
/** Prefix queries use existing single-field indexes. One fallback page preserves
 * substring/legacy discovery without ever loading an entire public directory.
 * Subsequent pages require an explicit user action, including empty pages. */
export async function searchPeople(db:Firestore,owner:string,term:string,current:()=>boolean):Promise<DirectorySearch>{
 if(!owner||!validTerm(term))throw Error('Enter a valid search term.')
 requireCurrent(current)
 const searches=[prefixRows(db,'displayNameLower',term,current)]
 if(/^[a-z0-9_]{1,20}$/.test(term))searches.push(prefixRows(db,'usernameLower',term,current))
 const pages=await Promise.all(searches);requireCurrent(current)
 let results=mergePeopleResults([],pages.flatMap(s=>readRows(s.docs.slice(0,PEOPLE_PREFIX_LIMIT),owner)),term)
 // Exact handle lookup covers old profiles without the search index field.
 if(handle.test(term)&&!results.some(row=>row.username===term)){
  const claim=await getDocFromServer(doc(db,'usernames',term));requireCurrent(current)
  if(!confirm(claim))throw Error('Unconfirmed username.')
  const uid=claim.data()?.uid
  if(claim.exists()&&typeof uid==='string'&&uid&&uid!==owner&&!uid.includes('/')){
   const profile=await getDocFromServer(doc(db,'users',uid));requireCurrent(current)
   if(!confirm(profile))throw Error('Unconfirmed profile.')
   const row=profile.exists()?directoryProfile(profile.id,profile.data(),owner):null
   if(row?.username===term)results=mergePeopleResults(results,[row],term)
  }
 }
 const state:DirectorySearch={owner,term,results,cursor:null,pages:0,exhausted:false,prefixLimited:pages.some(s=>s.docs.length>PEOPLE_PREFIX_LIMIT)}
 return results.length?state:scanMorePeople(db,owner,state,current)
}
