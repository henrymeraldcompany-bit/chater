import {afterEach,describe,expect,it} from 'vitest'
import {applyInboxPresentation,loadInbox,markInboxPresented,saveInbox} from './inboxPreferences'
describe('device-local inbox presentation',()=>{
 afterEach(()=>localStorage.clear())
 it('persists the owner-scoped marker when no inbox is mounted and preserves organization flags',()=>{
  saveInbox('alice',{bob:{favorite:true,pinned:true,archived:true,readAt:10,forceUnread:true}})
  saveInbox('other',{bob:{readAt:2,forceUnread:true}})
  markInboxPresented({uid:'alice',peerUid:'bob',at:20})
  expect(loadInbox('alice').bob).toEqual({favorite:true,pinned:true,archived:true,readAt:20,forceUnread:false})
  expect(loadInbox('other').bob).toEqual({readAt:2,forceUnread:true})
 })
 it('treats invalid/other-account evidence and older presentation as no change',()=>{
  const prefs={bob:{readAt:20,forceUnread:true,pinned:true}}
  for(const event of [{uid:'other',peerUid:'bob',at:50},{uid:'alice',peerUid:'bob',at:19},{uid:'alice',peerUid:'bob',at:NaN},{uid:'alice',peerUid:'alice',at:50},null]){
   expect(applyInboxPresentation(prefs,'alice',event)).toBe(prefs)
  }
  expect(applyInboxPresentation(prefs,'alice',{uid:'alice',peerUid:'bob',at:20})).toEqual({bob:{readAt:20,forceUnread:false,pinned:true}})
 })
})
