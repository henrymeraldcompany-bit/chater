import {collection,documentId,limit,orderBy,query,startAfter,Timestamp,where,type Firestore,type QuerySnapshot,type DocumentData} from 'firebase/firestore'
import {confirmedHistoryPage,DIRECT_HISTORY_PAGE_SIZE,type HistoryCursor,type HistoryScope} from './directHistoryPaging.ts'

export type DateBounds={start:Timestamp;end:Timestamp}
export type DateRow={id:string;senderId:string;text:string;fileName:string;stamp:Timestamp;retracted:boolean}
export function localDateInput(now=new Date()){
 return `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`
}
/** Use calendar midnights in the device timezone; days can be 23 or 25 hours. */
export function localDayBounds(value:string):DateBounds|null{
 const match=/^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
 if(!match)return null
 const y=Number(match[1]),m=Number(match[2]),d=Number(match[3])
 if(y<1970||y>2100||m<1||m>12||d<1||d>31)return null
 const start=new Date(y,m-1,d),end=new Date(y,m-1,d+1)
 if(start.getFullYear()!==y||start.getMonth()!==m-1||start.getDate()!==d||end<=start)return null
 return {start:Timestamp.fromDate(start),end:Timestamp.fromDate(end)}
}
/** One page in one active conversation/group only, no collection-group scan. */
export function dateHistoryQuery(db:Firestore,scope:HistoryScope,id:string,bounds:DateBounds|null,after:HistoryCursor|null){
 return query(collection(db,scope,id,'messages'),...(bounds?[where('createdAt','>=',bounds.start),where('createdAt','<',bounds.end)]:[]),
  orderBy('createdAt','desc'),orderBy(documentId(),'desc'),...(after?[startAfter(after.createdAt,after.id)]:[]),limit(DIRECT_HISTORY_PAGE_SIZE))
}
export function confirmedDatePage(snapshot:Pick<QuerySnapshot<DocumentData>,'docs'|'metadata'>,bounds:DateBounds|null){
 const page=confirmedHistoryPage(snapshot)
 if(!page)return null
 const rows:DateRow[]=[]
 for(const row of page.docs){
  const d=row.data(),stamp=d.createdAt as Timestamp
  // Both bounds are calendar midnights (integer seconds); avoid rounding
  // a timestamp one nanosecond before midnight into the next day.
  if(bounds&&(stamp.seconds<bounds.start.seconds||stamp.seconds>=bounds.end.seconds))return null
  if(typeof d.senderId!=='string'||!d.senderId)continue
  const retracted=!!d.deletedAt
  rows.push({id:row.id,senderId:d.senderId,text:!retracted&&typeof d.text==='string'?d.text:'',fileName:!retracted&&typeof d.attachment?.name==='string'?d.attachment.name:'',stamp,retracted})
 }
 return {rows,cursor:page.cursor,mayHaveOlder:page.mayHaveOlder}
}
export function visibleDateRows(rows:DateRow[],hidden:ReadonlySet<string>,clearBefore:number,term:string){
 const search=term.trim().toLocaleLowerCase()
 return rows.filter(row=>!row.retracted&&!hidden.has(row.id)&&row.stamp.toMillis()>clearBefore&&(!search||(row.text+' '+row.fileName).toLocaleLowerCase().includes(search)))
}
