import {afterEach,it,expect,vi} from 'vitest'
import {clearAccountDirectDrafts,clearAccountDirectCaptions,readDirectCaption,clearDirectCaption,saveDirectCaption,clearDirectRecovery,readDirectRecovery,saveDirectRecovery} from './directDraftRecovery'
const id='Aa1234567890Bb123456',uid='alice',peer='bob'
const row=()=>({messageId:id,text:'hello',at:Date.now(),parentSeen:false})
afterEach(()=>{vi.restoreAllMocks();sessionStorage.clear();localStorage.clear()})
it('stores only exact owner/peer scoped same-tab recovery and protects unresolved identity',()=>{
 const r=row();expect(saveDirectRecovery(uid,peer,r)).toBe(true)
 expect(readDirectRecovery(uid,peer)).toEqual(r)
 expect(readDirectRecovery(peer,uid)).toBeNull();expect(readDirectRecovery(uid,'eve')).toBeNull()
 expect(localStorage.length).toBe(0)
 expect(saveDirectRecovery(uid,peer,{...r,messageId:'Bb1234567890Aa123456'})).toBe(false)
 expect(saveDirectRecovery(uid,peer,{...r,text:'different'})).toBe(false)
 expect(saveDirectRecovery(uid,peer,{...r,parentSeen:true})).toBe(true)
 expect(saveDirectRecovery(uid,peer,r)).toBe(false)
 expect(clearDirectRecovery(uid,peer,'Bb1234567890Aa123456')).toBe(false)
 expect(readDirectRecovery(uid,peer)?.parentSeen).toBe(true)
 expect(clearDirectRecovery(uid,peer,id)).toBe(true)
 expect(readDirectRecovery(uid,peer)).toBeNull()
})
it('rejects unsafe references, unnormalized or oversize text, and expired entries',()=>{
 for(const bad of [{...row(),messageId:'../bad'},{...row(),text:' hi '},{...row(),text:'x'.repeat(4001)},{...row(),at:Date.now()-8*86400000}])expect(saveDirectRecovery(uid,peer,bad)).toBe(false)
 const k='chater:direct-recovery-v1:alice:bob'
 sessionStorage.setItem(k,'broken')
 expect(readDirectRecovery(uid,peer)).toBeNull();expect(sessionStorage.getItem(k)).toBeNull()
 sessionStorage.setItem(k,JSON.stringify({...row(),at:Date.now()-8*86400000}))
 expect(readDirectRecovery(uid,peer)).toBeNull()
})
it('clears only the deleted account’s recovery and old draft keys',()=>{
 saveDirectRecovery(uid,peer,row());saveDirectRecovery(peer,uid,row())
 localStorage.setItem('chater:draft:alice:alice__bob','old')
 localStorage.setItem('chater:draft:bob:alice__bob','other')
 clearAccountDirectDrafts(uid)
 expect(readDirectRecovery(uid,peer)).toBeNull();expect(readDirectRecovery(peer,uid)).not.toBeNull()
 expect(localStorage.getItem('chater:draft:alice:alice__bob')).toBeNull()
 expect(localStorage.getItem('chater:draft:bob:alice__bob')).toBe('other')
})
it('bounds recovery entries and fails safely on unavailable storage',()=>{
 for(let i=0;i<40;i++)expect(saveDirectRecovery(uid,'peer'+i,row())).toBe(true)
 expect(saveDirectRecovery(uid,'extra',row())).toBe(false)
 vi.spyOn(Storage.prototype,'setItem').mockImplementation(()=>{throw Error('disabled')})
 expect(saveDirectRecovery(uid,'peer0',{...row(),parentSeen:true})).toBe(false)
})

it('preserves exact reply reference without storing original message content or permitting a changed target',()=>{
 const r={...row(),parentSeen:true,replyToId:'att_original-file'}
 expect(saveDirectRecovery(uid,peer,r)).toBe(true)
 expect(readDirectRecovery(uid,peer)).toEqual(r)
 expect(saveDirectRecovery(uid,peer,{...r,replyToId:'different'})).toBe(false)
 expect(saveDirectRecovery(uid,peer,{...r,replyToId:undefined})).toBe(false)
 expect(saveDirectRecovery(uid,'new',{...r,parentSeen:false})).toBe(false)
 for(const replyToId of ['../outside',id,'x'.repeat(201)])expect(saveDirectRecovery(uid,'new',{...r,replyToId})).toBe(false)
})

it('keeps exact unsent captions in a separate bounded same-tab owner/peer slot',()=>{
 expect(saveDirectCaption(uid,peer,'  file caption\nwith spaces ')).toBe(true)
 expect(readDirectCaption(uid,peer)?.text).toBe('  file caption\nwith spaces ')
 expect(readDirectCaption(peer,uid)).toBeNull()
 expect(readDirectRecovery(uid,peer)).toBeNull()
 expect(localStorage.length).toBe(0)
 expect(saveDirectCaption(uid,peer,'x'.repeat(4001))).toBe(false)
 expect(readDirectCaption(uid,peer)?.text).toContain('file caption')
 saveDirectCaption(peer,uid,'other owner')
 clearAccountDirectCaptions(uid)
 expect(readDirectCaption(uid,peer)).toBeNull()
 expect(readDirectCaption(peer,uid)?.text).toBe('other owner')
 expect(clearDirectCaption(peer,uid)).toBe(true)
})
it('prunes expired or malformed caption records and limits forty active drafts',()=>{
 const k='chater:direct-caption-v1:alice:bob'
 sessionStorage.setItem(k,'broken');expect(readDirectCaption(uid,peer)).toBeNull();expect(sessionStorage.getItem(k)).toBeNull()
 sessionStorage.setItem(k,JSON.stringify({text:'expired',at:Date.now()-8*86400000}))
 expect(readDirectCaption(uid,peer)).toBeNull()
 for(let i=0;i<40;i++)expect(saveDirectCaption(uid,'p'+i,'draft')).toBe(true)
 expect(saveDirectCaption(uid,'extra','draft')).toBe(false)
 expect(saveDirectCaption(uid,'p0','')).toBe(true)
 expect(saveDirectCaption(uid,'extra','draft')).toBe(true)
 clearAccountDirectDrafts(uid);expect(readDirectCaption(uid,'extra')).toBeNull()
})
