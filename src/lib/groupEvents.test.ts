import {describe,expect,it} from 'vitest'
import {eventAttendees,prepareGroupEvent,readGroupEvent} from './groupEvents'
describe('group events',()=>{
 it('converts local date to an actual instant, rejects past or invalid dates',()=>{
  const date='2030-03-20T10:00'
  const now=new Date('2030-03-19T10:00').getTime()
  expect(prepareGroupEvent(' Picnic ',' Details ',' Hall ',date,now)).toEqual({title:'Picnic',description:'Details',location:'Hall',startAt:new Date(date).getTime()})
  expect(prepareGroupEvent('Picnic','','','2030-03-18T10:00',now)).toBeNull()
  expect(prepareGroupEvent('Picnic','','','2032-01-01T12:00',now)).toBeNull()
  expect(prepareGroupEvent('Picnic','','','',now)).toBeNull()
 })
 it('lists only current members with legitimate RSVP states',()=>{
  const event=readGroupEvent('e',{title:'Picnic',description:'',location:'',startAt:123,createdBy:'a',cancelled:false,rsvps:{a:'going',b:'going',c:'fake'}})!
  expect(eventAttendees(event,['a','a','c'],'going')).toEqual(['a'])
  expect(event.rsvps.c).toBeUndefined()
 })
})
