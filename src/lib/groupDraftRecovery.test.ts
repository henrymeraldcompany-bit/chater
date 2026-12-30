import {afterEach,it,expect,vi} from 'vitest'
import {readGroupDraft,saveGroupDraft,clearGroupDraft,retainGroupDrafts,clearAccountGroupDrafts,validRecoveredMessageId} from './groupDraftRecovery'
const uid='alice',grp='study',id='Aa1234567890Bb123456'
afterEach(()=>{vi.restoreAllMocks();sessionStorage.clear();localStorage.clear()})
it('restores only the same tab/account/group and does not write localStorage',()=>{
 const row={kind:'draft' as const,text:'unfinished',at:Date.now()}
 expect(saveGroupDraft(uid,grp,row)).toBe(true)
 expect(readGroupDraft(uid,grp)).toEqual(row)
 expect(readGroupDraft('bob',grp)).toBeNull()
 expect(readGroupDraft(uid,'other')).toBeNull()
 expect(localStorage.length).toBe(0)
 expect(clearGroupDraft(uid,grp)).toBe(true);expect(readGroupDraft(uid,grp)).toBeNull()
})
it('accepts only validated exact plain-text recovery IDs and original unique member sets',()=>{
 expect(validRecoveredMessageId(id)).toBe(true)
 const row={kind:'pending' as const,text:'one message',at:Date.now(),messageId:id,members:[uid,'bob']}
 expect(saveGroupDraft(uid,grp,row)).toBe(true);expect(readGroupDraft(uid,grp)).toEqual(row)
 for(const bad of [{...row,messageId:'../unsafe'},{...row,members:['bob']},{...row,members:[uid,uid]},{...row,text:'x'.repeat(4001)},{...row,at:Date.now()-8*86400000}])expect(saveGroupDraft(uid,grp,bad)).toBe(false)
 expect(readGroupDraft(uid,grp)).toEqual(row)
})
it('removes expired or malformed records and retains only server-confirmed member groups',()=>{
 const row={kind:'draft' as const,text:'hello',at:Date.now()}
 saveGroupDraft(uid,'one',row);saveGroupDraft(uid,'two',row);saveGroupDraft('bob','two',row)
 retainGroupDrafts(uid,new Set(['one']))
 expect(readGroupDraft(uid,'two')).toBeNull();expect(readGroupDraft(uid,'one')).toEqual(row);expect(readGroupDraft('bob','two')).toEqual(row)
 clearAccountGroupDrafts(uid);expect(readGroupDraft(uid,'one')).toBeNull();expect(readGroupDraft('bob','two')).toEqual(row)
 const k='chater:group-draft-v1:alice:study';sessionStorage.setItem(k,'{broken')
 expect(readGroupDraft(uid,grp)).toBeNull();expect(sessionStorage.getItem(k)).toBeNull()
 sessionStorage.setItem(k,JSON.stringify({...row,at:Date.now()-8*86400000}))
 expect(readGroupDraft(uid,grp)).toBeNull()
})
it('bounds records and fails safely when storage is unavailable',()=>{
 const row={kind:'draft' as const,text:'hello',at:Date.now()}
 for(let i=0;i<40;i++)expect(saveGroupDraft(uid,'g'+i,row)).toBe(true)
 expect(saveGroupDraft(uid,'extra',row)).toBe(false)
 expect(saveGroupDraft(uid,'g0',{...row,text:'updated'})).toBe(true)
 vi.spyOn(Storage.prototype,'getItem').mockImplementation(()=>{throw Error('denied')})
 expect(readGroupDraft(uid,'g0')).toBeNull();expect(saveGroupDraft(uid,'g0',row)).toBe(false)
})

it('preserves a pending reply and refuses changed identity, target or recipients',()=>{
 const row={kind:'pending' as const,text:'reply',at:Date.now(),messageId:id,members:[uid,'bob'],replyToId:'att_older'}
 expect(saveGroupDraft(uid,grp,row)).toBe(true)
 expect(readGroupDraft(uid,grp)).toEqual(row)
 for(const changed of [{...row,replyToId:'other'},{...row,replyToId:undefined},{...row,members:[uid,'eve']},{kind:'draft' as const,text:'new',at:Date.now()}])expect(saveGroupDraft(uid,grp,changed)).toBe(false)
 expect(saveGroupDraft(uid,'g2',{...row,replyToId:'../outside'})).toBe(false)
 expect(saveGroupDraft(uid,'g2',{...row,replyToId:id})).toBe(false)
})

it('retains only explicitly bound mention identities and rejects forged or altered recovery metadata',()=>{
 const mentions=[{handle:'bobby',uid:'bob'}],row={kind:'pending' as const,text:'Hi @bobby',messageId:id,members:[uid,'bob','eve'],at:Date.now(),mentions}
 expect(saveGroupDraft(uid,grp,row)).toBe(true)
 expect(readGroupDraft(uid,grp)).toEqual(row)
 for(const replacement of [undefined,[],[{handle:'bobby',uid:'eve'}]])expect(saveGroupDraft(uid,grp,{...row,mentions:replacement})).toBe(false)
 for(const bad of [[{handle:'bobby',uid:'alice'}],[{handle:'bobby',uid:'outsider'}],[{handle:'somebody',uid:'bob'}],[...mentions,...mentions],{bad:true}])expect(saveGroupDraft(uid,'other',{...row,mentions:bad as never})).toBe(false)
 expect(readGroupDraft(uid,grp)).toEqual(row)
 const draft={kind:'draft' as const,text:'Hi @bobby',at:Date.now(),mentions}
 expect(saveGroupDraft(uid,'draft',draft)).toBe(true)
 expect(readGroupDraft(uid,'draft')).toEqual(draft)
 expect(saveGroupDraft(uid,'draft',{...draft,text:'Hi',mentions:[]})).toBe(true)
})
