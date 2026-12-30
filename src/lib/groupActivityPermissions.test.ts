import {describe,it,expect} from 'vitest'
import {GROUP_ACTIVITY_FIELDS,groupActivityAllowed,canCreateGroupActivity} from './groupActivityPermissions'
describe('group activity creation permissions',()=>{
 it('preserves absent legacy fields, treats malformed values as restricted and is independent per activity',()=>{
  for(const field of GROUP_ACTIVITY_FIELDS){
   expect(groupActivityAllowed({},field)).toBe(true)
   expect(groupActivityAllowed({[field]:true},field)).toBe(true)
   for(const value of [false,null,'yes',1])expect(groupActivityAllowed({[field]:value},field)).toBe(false)
  }
  expect(groupActivityAllowed({memberCreatePolls:false},'memberCreateEvents')).toBe(true)
 })
 it('requires confirmed membership and respects both posting and independent creation rights',()=>{
  const members=['a','b'],admins=['a']
  expect(canCreateGroupActivity('b',members,admins,false,true,true)).toBe(true)
  expect(canCreateGroupActivity('b',members,admins,false,false,true)).toBe(false)
  expect(canCreateGroupActivity('b',members,admins,true,true,true)).toBe(false)
  expect(canCreateGroupActivity('a',members,admins,true,false,true)).toBe(true)
  expect(canCreateGroupActivity('a',members,admins,true,false,false)).toBe(false)
  expect(canCreateGroupActivity('c',members,['c'],false,true,true)).toBe(false)
 })
})
