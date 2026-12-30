// @vitest-environment node
import {webcrypto} from 'node:crypto'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {getDocFromServer} from 'firebase/firestore'
import {buildEventCalendar,calendarEventUid,calendarLeadAvailable,prepareVerifiedEventCalendar,prepareVerifiedTaskCalendar,calendarTaskUid} from './groupEventCalendar'
import type {GroupEvent} from './groupEvents'
vi.mock('firebase/firestore',()=>({doc:(...path:unknown[])=>path,getDocFromServer:vi.fn()}))
const metadata={fromCache:false,hasPendingWrites:false}
const snap=(data:unknown,meta=metadata)=>({exists:()=>!!data,data:()=>data,metadata:meta}) as never
const event=():GroupEvent=>({id:'event1',title:'Picnic',startAt:Date.now()+3600000,description:'SECRET DESCRIPTION',location:'SECRET LOCATION',createdBy:'SECRET_UID',cancelled:false,rsvps:{SECRET_UID:'going'}})
const db={} as never
const uid='a'.repeat(64)+'@chater'
beforeEach(()=>{vi.stubGlobal('crypto',webcrypto);vi.resetAllMocks()})
afterEach(()=>vi.unstubAllGlobals())
it('generates a standards-shaped UTC calendar event, only title and time, with a display alarm or no alarm',()=>{
 const now=Date.UTC(2026,11,30,8,0),startAt=now+2*3600000
 const result=buildEventCalendar({...event(),startAt},uid,30,now)
 expect(result).toContain('DTSTART:20261230T100000Z\r\n')
 expect(result).toContain('DTSTAMP:20261230T080000Z\r\n')
 expect(result).toContain('TRIGGER:-PT30M\r\n')
 expect(result).toContain('ACTION:DISPLAY\r\n')
 expect(result).toContain('CLASS:PRIVATE\r\n')
 expect(result).not.toMatch(/SECRET|ATTENDEE:|ORGANIZER:|DTEND:|URL:/)
 expect(buildEventCalendar({...event(),startAt},uid,0,now)).not.toContain('VALARM')
})
it('escapes injection and folds multibyte labels by UTF-8 octets without splitting characters',()=>{
 const title='A; B, C\\D\r\nATTENDEE:fake@example.test '+ '🌍'.repeat(35)
 const ics=buildEventCalendar({...event(),title},uid,15)
 for(const line of ics.split('\r\n'))expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75)
 const unfolded=ics.replace(/\r\n /g,'')
 expect(unfolded).toContain('SUMMARY:A\\; B\\, C\\\\D\\nATTENDEE:fake@example.test '+'🌍'.repeat(35))
 expect(unfolded).not.toContain('\r\nATTENDEE:')
 expect(unfolded.match(/BEGIN:VEVENT/g)).toHaveLength(1)
})
it('uses an opaque stable event identifier; rejects invalid dates, ids, past alarms and cancelled events',async()=>{
 const first=await calendarEventUid('group1','event1')
 expect(first).toMatch(/^[a-f0-9]{64}@chater$/)
 expect(await calendarEventUid('group1','event1')).toBe(first)
 expect(await calendarEventUid('group2','event1')).not.toBe(first)
 await expect(calendarEventUid('group/1','event1')).rejects.toThrow()
 const now=Date.now(),startAt=now+300000
 expect(calendarLeadAvailable(5,startAt,now)).toBe(false)
 expect(calendarLeadAvailable(1,startAt,now)).toBe(true)
 expect(()=>buildEventCalendar({...event(),startAt},uid,15,now)).toThrow()
 expect(()=>buildEventCalendar({...event(),cancelled:true},uid,0)).toThrow()
 expect(()=>buildEventCalendar({...event(),startAt:Infinity},uid,0)).toThrow()
})
it('rechecks exactly the selected group and event, rejects stale membership, changed dates, cache and cancellation',async()=>{
 const shown=event(),get=vi.mocked(getDocFromServer)
 const run=(active=()=>true)=>prepareVerifiedEventCalendar(db,'bob','group1',shown,15,active)
 get.mockResolvedValueOnce(snap({memberIds:['bob']})).mockResolvedValueOnce(snap(shown))
 expect(await run()).toContain('SUMMARY:Picnic\r\n')
 expect(get.mock.calls.map(c=>c[0])).toEqual([[db,'groups','group1'],[db,'groups','group1','events','event1']])
 get.mockResolvedValueOnce(snap({memberIds:['alice']})).mockResolvedValueOnce(snap(shown))
 await expect(run()).rejects.toThrow(/membership/)
 get.mockResolvedValueOnce(snap({memberIds:['bob']})).mockResolvedValueOnce(snap({...shown,startAt:shown.startAt+60000}))
 await expect(run()).rejects.toThrow(/membership/)
 get.mockResolvedValueOnce(snap({memberIds:['bob']})).mockResolvedValueOnce(snap(shown,{...metadata,fromCache:true}))
 await expect(run()).rejects.toThrow(/membership/)
 get.mockResolvedValueOnce(snap({memberIds:['bob']})).mockResolvedValueOnce(snap({...shown,cancelled:true}))
 await expect(run()).rejects.toThrow(/membership/)
 let active=true
 get.mockImplementationOnce(async()=>{active=false;return snap({memberIds:['bob']})}).mockResolvedValueOnce(snap(shown))
 await expect(run(()=>active)).rejects.toThrow(/cancelled/)
})

it('exports only an assigned open task with unchanged deadline and current membership',async()=>{
 const dueAt=Date.now()+3600000,shown={id:'t',title:'Notes',description:'SECRET_DESCRIPTION',createdBy:'alice',assigneeId:'bob',status:'open' as const,dueAt}
 const get=vi.mocked(getDocFromServer),run=()=>prepareVerifiedTaskCalendar(db,'bob','g',shown,15,()=>true)
 get.mockResolvedValueOnce(snap({memberIds:['bob']})).mockResolvedValueOnce(snap(shown))
 const file=await run()
 expect(file).toContain('DESCRIPTION:Chater group task reminder')
 expect(file).not.toMatch(/SECRET_DESCRIPTION|alice|bob/)
 expect(await calendarTaskUid('g','t')).not.toBe(await calendarEventUid('g','t'))
 for(const data of [{...shown,status:'completed'},{...shown,assigneeId:'alice'},{...shown,dueAt:dueAt+60000},null]){
  get.mockResolvedValueOnce(snap({memberIds:['bob']})).mockResolvedValueOnce(snap(data))
  await expect(run()).rejects.toThrow(/confirm/)
 }
 get.mockResolvedValueOnce(snap({memberIds:['alice']})).mockResolvedValueOnce(snap(shown))
 await expect(run()).rejects.toThrow(/confirm/)
})
