import {afterEach,describe,expect,it,vi} from 'vitest'
import {webcrypto} from 'node:crypto'
import {readCallPlans,prepareCallPlanCalendar,callPlanTime,type ScheduledCall} from './callPlans'
import {calendarCallPlanUid,calendarEventUid} from './groupEventCalendar'
const plan=():ScheduledCall=>({id:'plan-1',target:{uid:'SECRET_PEER',displayName:'SECRET_CONTACT',username:'SECRET_HANDLE',photoURL:'https://SECRET_PHOTO'},kind:'voice',at:new Date(Date.now()+3600000).toISOString()})
afterEach(()=>{localStorage.clear();vi.unstubAllGlobals()})
describe('personal call plans',()=>{
 it('restores only valid account-specific local plans, retains private legacy phone reminders separately',()=>{
  const p=plan()
  localStorage.setItem('chater:scheduled-chater-calls:alice',JSON.stringify([p,p,{...p,id:'bad',at:'invalid'},{...p,id:'self',target:{...p.target,uid:'alice'}}]))
  localStorage.setItem('chater:scheduled-calls:alice',JSON.stringify([{phone:'12345'}]))
  expect(readCallPlans('alice')).toEqual([p])
  expect(readCallPlans('bob')).toEqual([])
  expect(readCallPlans(null)).toEqual([])
  expect(localStorage.getItem('chater:scheduled-calls:alice')).toBe('[{"phone":"12345"}]')
  expect(callPlanTime('2026-02-30T00:00:00.000Z')).toBeNaN()
 })
 it('exports only a generic title and exact UTC time, optionally a display alarm, no contact or URL',async()=>{
  vi.stubGlobal('crypto',webcrypto)
  const p=plan(),owner='SECRET_OWNER'
  const result=await prepareCallPlanCalendar(owner,p,15,'en',()=>true)
  expect(result).toContain('SUMMARY:Chater call\r\n')
  expect(result).toContain('CLASS:PRIVATE\r\n')
  expect(result).toContain('DTSTART:'+p.at.replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z'))
  expect(result).toContain('TRIGGER:-PT15M\r\n')
  expect(result).toContain('ACTION:DISPLAY')
  expect(result).not.toMatch(/SECRET|ATTENDEE:|ORGANIZER:|URL:|DTEND:|plan-1/)
  const fr=await prepareCallPlanCalendar(owner,p,0,'fr',()=>true)
  expect(fr).toContain('SUMMARY:Appel Chater')
  expect(fr).not.toContain('VALARM')
  expect(fr.match(/^UID:(.*)$/m)?.[1]).toEqual(result.match(/^UID:(.*)$/m)?.[1])
  expect(await calendarCallPlanUid(owner,p.id)).not.toEqual(await calendarCallPlanUid('other',p.id))
  expect(await calendarCallPlanUid(owner,p.id)).not.toEqual(await calendarEventUid(owner,p.id))
 })
 it('rejects an expired alarm, invalid identifiers, too-distant dates and cancellation after hashing',async()=>{
  vi.stubGlobal('crypto',webcrypto)
  const p=plan(),run=(at:string,active=()=>true,id=p.id)=>prepareCallPlanCalendar('alice',{id,at},15,'en',active)
  await expect(run(new Date(Date.now()+60000).toISOString())).rejects.toThrow()
  await expect(run(new Date(Date.now()+400*86400000).toISOString())).rejects.toThrow()
  await expect(run(p.at,()=>true,'../invalid')).rejects.toThrow()
  let checks=0
  await expect(run(p.at,()=>++checks===1)).rejects.toThrow()
 })
})
