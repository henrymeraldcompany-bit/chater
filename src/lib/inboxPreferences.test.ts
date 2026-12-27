import {afterEach,describe,expect,it,vi} from 'vitest'
import {applyInboxPresentation,loadInbox,markInboxPresented,saveInbox,commitInboxReadState,mergeOrganization} from './inboxPreferences'
import {runTransaction} from 'firebase/firestore'
vi.mock('firebase/firestore',()=>({doc:(_db:unknown,...parts:string[])=>parts.join('/'),serverTimestamp:()=> 'server-time',runTransaction:vi.fn()}))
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


describe('private cross-device read state',()=>{
 it('serializes same-device actions and preserves other flags and newer state',async()=>{
  const db={} as never,records=new Map<string,Record<string,unknown>>(),writes=vi.fn()
  vi.mocked(runTransaction).mockImplementation(async(_db,cb)=>cb({get:async(ref:string)=>({exists:()=>records.has(ref),data:()=>records.get(ref)}),set:(ref:string,data:Record<string,unknown>)=>{writes(ref,data);records.set(ref,{...records.get(ref),...data})}} as never))
  records.set('users/alice/inboxPreferences/bob',{pinned:true,readAt:20,forceUnread:true})
  expect(await commitInboxReadState(db,'alice','bob',{readAt:19,forceUnread:false})).toBe(false)
  expect(writes).not.toHaveBeenCalled()
  await Promise.all([commitInboxReadState(db,'alice','bob',{readAt:21,forceUnread:false}),commitInboxReadState(db,'alice','bob',{readAt:21,forceUnread:true}),commitInboxReadState(db,'alice','bob',{readAt:21,forceUnread:false})])
  expect(records.get('users/alice/inboxPreferences/bob')).toEqual({pinned:true,readAt:21,forceUnread:false,updatedAt:'server-time'})
  expect(await commitInboxReadState(db,'alice','bob',{readAt:21,forceUnread:false})).toBe(false)
  expect(await commitInboxReadState(db,'alice','alice',{readAt:21,forceUnread:true})).toBe(false)
  await commitInboxReadState(db,'other','bob',{readAt:1,forceUnread:true})
  expect(records.get('users/other/inboxPreferences/bob')?.forceUnread).toBe(true)
 })
 it('accepts same-position confirmed remote toggles, never replaces a newer local marker',()=>{
  expect(mergeOrganization({readAt:10,forceUnread:false},{readAt:9,forceUnread:true,favorite:true})).toEqual({readAt:10,forceUnread:false,favorite:true})
  expect(mergeOrganization({readAt:10,forceUnread:false},{readAt:10,forceUnread:true,favorite:true})).toEqual({readAt:10,forceUnread:true,favorite:true})
 })
})
