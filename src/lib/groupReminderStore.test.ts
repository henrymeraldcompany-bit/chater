import {describe,expect,it} from 'vitest'
import {normalizeReminders,prepareReminder,REMINDER_LIMIT,isReminderDue,sameReminder} from './groupReminderStore'
const now=1_800_000_000_000
describe('personal reminder shape',()=>{
 it('chooses the longest attainable advance time; rejects expired, too near and malformed IDs',()=>{
  expect(prepareReminder('g','e',now+3600000,now)?.remindAt).toBe(now+45*60000)
  expect(prepareReminder('g','e',now+10*60000,now)?.remindAt).toBe(now+5*60000)
  expect(prepareReminder('g','e',now+2*60000,now)?.remindAt).toBe(now+60000)
  expect(prepareReminder('g','e',now+60000,now)).toBeNull()
  expect(prepareReminder('g/evil','e',now+3600000,now)).toBeNull()
  expect(prepareReminder('g','e',now+400*86400000,now)).toBeNull()
 })
 it('bounds, deduplicates, strips event content, expires old entries and validates timing',()=>{
  const row=prepareReminder('g','e',now+3600000,now)!
  const rows=normalizeReminders([{...row,title:'Private'},row,{...row,eventId:'bad',remindAt:now},{...row,eventId:'past',startAt:now},...Array.from({length:40},(_,i)=>({...row,eventId:'e'+i}))],now)
  expect(rows.length).toBeLessThanOrEqual(REMINDER_LIMIT)
  expect(rows[0]).toEqual(row)
  expect(rows.some(r=>r.eventId==='bad'||r.eventId==='past')).toBe(false)
 })
 it('is due only before the event and compares exact schedule',()=>{
  const row=prepareReminder('g','e',now+3600000,now)!
  expect(isReminderDue(row,row.remindAt-1)).toBe(false)
  expect(isReminderDue(row,row.remindAt)).toBe(true)
  expect(isReminderDue(row,row.startAt)).toBe(false)
  expect(sameReminder(row,{...row,remindAt:row.remindAt+60000})).toBe(false)
 })
})
