import { describe,expect,it } from 'vitest'
import {activeGroupTypers,groupReceipt,groupRecipientStatus} from './groupPresence'
const msg={id:'one',senderId:'alice',recipientIds:['bob','cathy'],createdAt:1000}
describe('Group presence',()=>{
 it('shows one check until every original recipient confirms',()=>{
  expect(groupReceipt(msg,{bob:{deliveredAt:1000,deliveredMessageId:'one'}},true)).toBe('sent')
  expect(groupReceipt(msg,{bob:{deliveredAt:1000,deliveredMessageId:'one'},cathy:{deliveredAt:1100,deliveredMessageId:'two'}},true)).toBe('delivered')
 })
 it('uses accent read only if everyone read and privacy permits it',()=>{
  const p={bob:{readAt:1000,readMessageId:'one'},cathy:{readAt:1000,readMessageId:'one'}}
  expect(groupReceipt(msg,p,true)).toBe('read')
  expect(groupReceipt(msg,p,false)).toBe('delivered')
  expect(groupRecipientStatus(msg,'new-member',p,true)).toBe('sent')
  expect(groupReceipt({...msg,recipientIds:[]},p,true)).toBe('sent')
  expect(groupReceipt({...msg,pending:true},p,true)).toBe('pending')
  expect(groupReceipt({...msg,recipientIds:undefined},p,true)).toBe('sent')
 })
 it('does not trust missing receipt IDs or stale typing',()=>{
  expect(groupReceipt(msg,{bob:{readAt:1000},cathy:{readAt:1000}},true)).toBe('sent')
  expect(activeGroupTypers({bob:{typing:true,typingAt:9500},cathy:{typing:true,typingAt:1000},alice:{typing:true,typingAt:9500}},['alice','bob','cathy'],'alice',10000)).toEqual(['bob'])
 })
})
