import {afterEach,expect,it,vi} from 'vitest'
import {reviewUnfinishedChats,type DraftTarget} from './unfinishedChats'
import {saveDirectRecovery,saveDirectCaption} from './directDraftRecovery'
import {saveDirectAttachmentRecovery} from './directAttachmentRecovery'
import {saveGroupDraft} from './groupDraftRecovery'
import {saveGroupAttachmentRecovery} from './groupAttachmentRecovery'
import {storeSavedNoteRecovery} from './savedNoteRecovery'
const id='Abcdefghijklmnopqrst'
const attachment={ticketId:'file_id',name:'secret.pdf',mime:'application/pdf',size:42}
const direct=(id:string,name=id):DraftTarget=>({scope:'direct',id,name})
const group=(id:string,name=id):DraftTarget=>({scope:'group',id,name})
const saved=(id:string):DraftTarget=>({scope:'saved',id,name:'Saved messages'})
afterEach(()=>{vi.restoreAllMocks();sessionStorage.clear();localStorage.clear()})
it('lists exact known targets only, precedence of interrupted file over text/caption, with no content or writes',()=>{
 const now=Date.now()
 localStorage.setItem('chater:draft:alice:alice__bob','private legacy draft')
 saveDirectCaption('alice','bob','private caption')
 saveDirectRecovery('alice','bob',{messageId:id,text:'private interrupted send',at:now-1000,parentSeen:true})
 saveDirectAttachmentRecovery('alice','bob',{attachment,text:'private file caption',at:now})
 saveDirectCaption('alice','carol','caption only')
 saveGroupDraft('alice','group1',{kind:'draft',text:'Group draft',at:now-2000})
 saveGroupDraft('alice','group2',{kind:'pending',text:'Group send',at:now-3000,messageId:id,members:['alice','bob']})
 saveGroupAttachmentRecovery('alice','group2',{attachment,text:'Group file',at:now-1000,members:['alice','bob']})
 storeSavedNoteRecovery('alice',{kind:'pending',id:'file_id',text:'Saved caption',at:now-500,attachment})
 saveDirectCaption('bob','alice','Other account')
 saveGroupDraft('alice','no-longer-member',{kind:'draft',text:'Former group',at:now})
 const get=vi.spyOn(Storage.prototype,'getItem'),set=vi.spyOn(Storage.prototype,'setItem'),remove=vi.spyOn(Storage.prototype,'removeItem')
 const result=reviewUnfinishedChats('alice',[direct('bob','Bob'),direct('carol','Carol'),group('group1'),group('group2'),saved('alice'),direct('bob'),saved('bob')])
 expect(Object.fromEntries(result.entries.map(e=>[e.id,e.status]))).toEqual({bob:'file-check',carol:'caption',alice:'saved-check',group2:'file-check',group1:'draft'})
 expect(JSON.stringify(result)).not.toMatch(/private|secret\.pdf|ticketId|members|Group file|Saved caption/)
 expect(get.mock.calls.every(([key])=>!key.includes('chater:direct-caption-v1:bob:')&&!key.includes('no-longer-member'))).toBe(true)
 expect(set).not.toHaveBeenCalled();expect(remove).not.toHaveBeenCalled()
})
it('includes an existing local plain draft but leaves malformed and expired records untouched',()=>{
 const now=Date.now()
 localStorage.setItem('chater:draft:alice:alice__bob','A draft')
 sessionStorage.setItem('chater:direct-caption-v1:alice:carol','{bad')
 sessionStorage.setItem('chater:group-draft-v1:alice:group1',JSON.stringify({kind:'draft',text:'old',at:now-8*86400000}))
 const remove=vi.spyOn(Storage.prototype,'removeItem')
 expect(reviewUnfinishedChats('alice',[group('group1'),direct('bob'),direct('carol')]).entries).toEqual([{scope:'direct',id:'bob',name:'bob',status:'draft',at:0}])
 expect(remove).not.toHaveBeenCalled()
 expect(sessionStorage.getItem('chater:direct-caption-v1:alice:carol')).toBe('{bad')
})
it('caps the visible result and reports inaccessible local storage instead of confirmed absence',()=>{
 const targets=Array.from({length:102},(_,i)=>direct('peer'+i))
 for(const target of targets)localStorage.setItem('chater:draft:alice:alice__'+target.id,'draft')
 const result=reviewUnfinishedChats('alice',targets)
 expect(result.entries).toHaveLength(100);expect(result.limited).toBe(true)
 vi.spyOn(Storage.prototype,'getItem').mockImplementation(()=>{throw Error('storage unavailable')})
 expect(reviewUnfinishedChats('alice',targets).unavailable).toBe(true)
})
