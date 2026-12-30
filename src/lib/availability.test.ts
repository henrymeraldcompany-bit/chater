import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest'
import {availabilityStatus,formatAvailability,HEARTBEAT_MS,ONLINE_TTL_MS,startAvailabilityPublisher} from './availability'
describe('verified availability presentation and foreground publisher',()=>{
 beforeEach(()=>vi.useFakeTimers())
 afterEach(()=>vi.useRealTimers())
 it('uses the freshest real session, expires stale online status and ignores future stamps',()=>{
  const now=1000000
  expect(availabilityStatus([{online:true,lastSeenAt:now-3000},{online:false,lastSeenAt:now-1000}],now)).toEqual({online:true,lastSeen:now-1000})
  expect(availabilityStatus([{online:true,lastSeenAt:now-ONLINE_TTL_MS-1}],now)).toEqual({online:false,lastSeen:now-ONLINE_TTL_MS-1})
  expect(availabilityStatus([{online:true,lastSeenAt:now+60000}],now)).toBeNull()
  expect(formatAvailability({online:true,lastSeen:now},now)).toBe('online')
  expect(formatAvailability({online:false,lastSeen:now-1000},now)).toMatch(/^last seen today at/)
 })
 it('sends one foreground heartbeat every two minutes and records hiding, reopening and cleanup',async()=>{
  let visible=true,now=1000000
  const docs=new EventTarget(),win=new EventTarget(),write=vi.fn(async()=>undefined)
  const stop=startAvailabilityPublisher({visible:()=>visible,write,documentTarget:docs,windowTarget:win,now:()=>now})
  expect(write).toHaveBeenCalledWith(true,now)
  now+=HEARTBEAT_MS-1;vi.advanceTimersByTime(HEARTBEAT_MS-1)
  expect(write).toHaveBeenCalledTimes(1)
  now++;vi.advanceTimersByTime(1)
  expect(write).toHaveBeenLastCalledWith(true,now)
  visible=false;now+=10;docs.dispatchEvent(new Event('visibilitychange'))
  expect(write).toHaveBeenLastCalledWith(false,now)
  now+=HEARTBEAT_MS;vi.advanceTimersByTime(HEARTBEAT_MS)
  expect(write).toHaveBeenCalledTimes(3)
  visible=true;docs.dispatchEvent(new Event('visibilitychange'))
  expect(write).toHaveBeenLastCalledWith(true,now)
  stop();expect(write).toHaveBeenLastCalledWith(false,now)
  now+=HEARTBEAT_MS;vi.advanceTimersByTime(HEARTBEAT_MS)
  expect(write).toHaveBeenCalledTimes(5)
 })
 it('never announces an initially hidden tab as online',()=>{
  const write=vi.fn(async()=>undefined)
  const stop=startAvailabilityPublisher({visible:()=>false,write,documentTarget:new EventTarget(),windowTarget:new EventTarget(),now:Date.now})
  vi.advanceTimersByTime(HEARTBEAT_MS*2);stop();expect(write).not.toHaveBeenCalled()
 })
})

it('formats French presence without changing online status or timestamps',()=>{
 const now=new Date(2026,11,30,12).getTime(),lastSeen=new Date(2026,11,29,10).getTime()
 expect(formatAvailability({online:true,lastSeen},now,'fr')).toBe('en ligne')
 expect(formatAvailability({online:false,lastSeen},now,'fr')).toMatch(/^vu hier à /)
 expect(formatAvailability(null,now,'fr')).toBe('')
})
