import {describe,expect,it} from 'vitest'
import {availableGroupActions,GROUP_DELETE_WINDOW,GROUP_EDIT_WINDOW} from './groupMessageActions'
const now=1700000000000
const message={id:'qa',senderId:'alice',createdAt:now-5000}
describe('Group action windows',()=>{
 it('permits only the sender to edit, admin or sender to retract',()=>{
  expect(availableGroupActions(message,'alice',false,now)).toEqual({edit:true,retract:true})
  expect(availableGroupActions(message,'bob',true,now)).toEqual({edit:false,retract:true})
  expect(availableGroupActions(message,'bob',false,now)).toEqual({edit:false,retract:false})
 })
 it('enforces distinct windows and rejects pending/deleted messages',()=>{
  expect(availableGroupActions({...message,createdAt:now-GROUP_EDIT_WINDOW-1},'alice',false,now)).toEqual({edit:false,retract:true})
  expect(availableGroupActions({...message,createdAt:now-GROUP_DELETE_WINDOW-1},'alice',true,now)).toEqual({edit:false,retract:false})
  expect(availableGroupActions({...message,pending:true},'alice',true,now)).toEqual({edit:false,retract:false})
  expect(availableGroupActions({...message,deletedAt:now},'alice',true,now)).toEqual({edit:false,retract:false})
 })
})
