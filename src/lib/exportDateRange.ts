import {localDayBounds,type DateBounds} from './dateHistory'
import {Timestamp} from 'firebase/firestore'

export type ExportDateRange={from:string;through:string}
export type ExportCursor={stamp:Timestamp;id:string}
export type ExportPage={number:number;after?:ExportCursor}
export type ExportPageResult={next?:ExportCursor;count:number}
export type DateExportRequest={range?:ExportDateRange;signal:AbortSignal;page?:ExportPage;onPage?:(result:ExportPageResult)=>void}
// Cursors are taken from the last scanned server row, not the last visible
// message. A page of hidden/deleted rows must not trap the user.
export function exportCursor(row:{id:string;data:()=>Record<string,unknown>}):ExportCursor{
 const stamp=row.data().createdAt
 if(!(stamp instanceof Timestamp)||typeof row.id!=='string'||!row.id||row.id.includes('/'))throw Error('Invalid history cursor.')
 return {stamp,id:row.id}
}
export function requireExportCursor(cursor:ExportCursor|undefined,bounds:DateBounds|null){
 if(cursor&&(!withinExportBounds(cursor.stamp,bounds)||typeof cursor.id!=='string'||!cursor.id||cursor.id.includes('/')))throw Error('Invalid history cursor.')
 return cursor
}
// Compare calendar-day labels, not elapsed local hours (DST may alter a day).
export function exportDateBounds(range:ExportDateRange):DateBounds|null{
 const from=localDayBounds(range.from),through=localDayBounds(range.through)
 if(!from||!through||range.from>range.through)return null
 const days=(Date.parse(range.through+'T00:00:00Z')-Date.parse(range.from+'T00:00:00Z'))/86400000
 if(!Number.isInteger(days)||days>30)return null
 return {start:from.start,end:through.end}
}
export function requireExportDateBounds(range:ExportDateRange|undefined){
 if(!range)return null
 const bounds=exportDateBounds(range)
 if(!bounds)throw Error('Choose a valid date range of up to 31 days.')
 return bounds
}
export function withinExportBounds(stamp:unknown,bounds:DateBounds|null){
 return stamp instanceof Timestamp&&(!bounds||(stamp.seconds>=bounds.start.seconds&&stamp.seconds<bounds.end.seconds))
}
export function exportScopeText(recent:{limit:number;truncated:boolean;range?:ExportDateRange;page?:number}){
 const limit=recent.limit
 if(recent.page)return 'History part '+recent.page+' (newest parts first). '+(recent.range?'Selected local calendar dates '+recent.range.from+' through '+recent.range.through+' (inclusive). ':'All dates. ')+'Up to '+limit+' confirmed rows scanned; '+(recent.truncated?'earlier rows remain available in another part.':'no earlier rows returned at this check.')
 return recent.range
  ?(recent.truncated?'Partial range: older messages within the selected dates beyond the newest '+limit+' rows are not included. ':'')+'Selected local calendar dates '+recent.range.from+' through '+recent.range.through+' (inclusive), up to '+limit+' server-confirmed message rows.'
  :(recent.truncated?'Partial history: older messages beyond the newest '+limit+' rows are not included. ':'')+'Recent server-confirmed history (up to '+limit+' message rows).'
}
