import {localDayBounds,type DateBounds} from './dateHistory'
import {Timestamp} from 'firebase/firestore'

export type ExportDateRange={from:string;through:string}
export type DateExportRequest={range:ExportDateRange;signal:AbortSignal}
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
export function exportScopeText(recent:{limit:number;truncated:boolean;range?:ExportDateRange}){
 const limit=recent.limit
 return recent.range
  ?(recent.truncated?'Partial range: older messages within the selected dates beyond the newest '+limit+' rows are not included. ':'')+'Selected local calendar dates '+recent.range.from+' through '+recent.range.through+' (inclusive), up to '+limit+' server-confirmed message rows.'
  :(recent.truncated?'Partial history: older messages beyond the newest '+limit+' rows are not included. ':'')+'Recent server-confirmed history (up to '+limit+' message rows).'
}
