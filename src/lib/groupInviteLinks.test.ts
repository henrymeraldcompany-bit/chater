import {describe,expect,it} from 'vitest'
import {newInviteCode,isInviteCode,inviteCodeFromHash,inviteCodeFromScannedUrl,readGroupLink} from './groupInviteLinks'
describe('group invite links',()=>{
 it('generates independent high entropy 192-bit hex codes and safely parses hash links',()=>{
  const code=newInviteCode()
  expect(code).toMatch(/^[a-f0-9]{48}$/)
  expect(newInviteCode()).not.toBe(code)
  expect(inviteCodeFromHash('#invite='+code)).toBe(code)
  expect(inviteCodeFromHash('#invite=javascript:alert(1)')).toBe('')
  expect(isInviteCode('../group')).toBe(false)
 })
 it('recognizes only Chater invite URLs, not lookalike hosts or paths',()=>{
  const code='a'.repeat(48),base='https://henrymeraldcompany-bit.github.io/chater/'
  expect(inviteCodeFromScannedUrl(base+'#invite='+code,base)).toBe(code)
  expect(inviteCodeFromScannedUrl('https://another.example/chater/#invite='+code,base)).toBe('')
  expect(inviteCodeFromScannedUrl('https://henrymeraldcompany-bit.github.io/chater-fake/#invite='+code,base)).toBe('')
  expect(inviteCodeFromScannedUrl('https://henrymeraldcompany-bit.github.io@another.example/chater/#invite='+code,base)).toBe('')
  expect(inviteCodeFromScannedUrl(base+'?invite='+code,base)).toBe('')
  expect(inviteCodeFromScannedUrl(base+'#invite=bad',base)).toBe('')
 })
 it('validates only expected preview metadata',()=>{
  expect(readGroupLink({groupId:'group1',groupName:'Test',createdBy:'alice',expiresAt:1})).toEqual({groupId:'group1',groupName:'Test',createdBy:'alice',expiresAt:1})
  expect(readGroupLink({groupId:'../invalid',groupName:'Test',createdBy:'alice',expiresAt:1})).toBeNull()
 })
})
