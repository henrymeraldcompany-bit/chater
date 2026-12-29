import {describe,expect,it} from 'vitest'
import {activeMention,insertMention,mentionParts,mentionSuggestions,explicitMentionHandles,selectMentionBinding,remainingMentionBindings,readMentionBindings,boundMentionParts} from './groupMentions'
const members=[{id:'alice',name:'Alice',username:'alice_123'},{id:'bob',name:'Bobby',username:'bobby'},{id:'carol',name:'Carol',username:'carol'},{id:'bad',name:'Bad',username:'Bad!!'}]
describe('group mention handles',()=>{
 it('recognizes standalone mentions and preserves text around the caret',()=>{
  const text='Hi @bo here'
  expect(activeMention(text,6)).toEqual({start:3,end:6,query:'bo'})
  expect(insertMention(text,activeMention(text,6)!,'bobby')).toEqual({text:'Hi @bobby here',caret:9})
  expect(insertMention('Hi @bob old',activeMention('Hi @bob old',5)!,'bobby').text).toBe('Hi @bobby old')
  expect(insertMention('@',activeMention('@',1)!,'bobby')).toEqual({text:'@bobby ',caret:7})
  expect(activeMention('mail@bob',8)).toBeNull()
  expect(activeMention('https://a/@bo',13)).toBeNull()
 })
 it('only offers legitimate current-user handles matching the typed search',()=>{
  expect(mentionSuggestions(members,'alice','bo').map(m=>m.id)).toEqual(['bob'])
  expect(mentionSuggestions(members,'alice','').map(m=>m.id)).toEqual(['bob','carol'])
  expect(mentionSuggestions(members,'alice','unknown')).toEqual([])
 })
 it('extracts only valid exact standalone claims for lazy resolution',()=>{
  expect(explicitMentionHandles('@ALICE_123 mail@bobby https://a/@carol @ab @abcdefghijklmnopqrstu (@carol) @bobby/path @bobby!')).toEqual(['alice_123','carol','bobby'])
 })
 it('does not highlight unknown, partial or embedded addresses',()=>{
  const text='@bobby hi mail@bobby @bobby123 @carol! @missing'
  expect(mentionParts(text,members)).toEqual([{text:'@bobby',memberId:'bob'},{text:' hi mail@bobby @bobby123 '},{text:'@carol',memberId:'carol'},{text:'! @missing'}])
 })
})

describe('stable group mention bindings',()=>{
 it('binds an explicit selection and prunes removed token, without remapping to a new username owner',()=>{
  const chosen=selectMentionBinding('Hi @bo',activeMention('Hi @bo',6)!,members[1],[])!
  expect(chosen.bindings).toEqual([{handle:'bobby',uid:'bob'}])
  expect(chosen.text).toBe('Hi @bobby ')
  expect(boundMentionParts(chosen.text,chosen.bindings,['bob','carol'])).toEqual([{text:'Hi '},{text:'@bobby',memberId:'bob'},{text:' '}])
  expect(boundMentionParts(chosen.text,chosen.bindings,['carol'])).toEqual([{text:chosen.text}])
  expect(remainingMentionBindings('Hi @bobby123',chosen.bindings)).toEqual([])
  expect(remainingMentionBindings('Hi @bobby!',chosen.bindings)).toEqual(chosen.bindings)
 })
 it('rejects malformed, duplicate, oversized or reassigned metadata and does not infer legacy or edited links',()=>{
  const binding={handle:'bobby',uid:'bob'}
  expect(readMentionBindings([binding,binding])).toEqual([])
  expect(readMentionBindings([{...binding,uid:'bad/uid'}])).toEqual([])
  expect(readMentionBindings([binding,{handle:'other',uid:'bob'}])).toEqual([])
  expect(readMentionBindings([binding,{handle:'bobby',uid:'carol'}])).toEqual([])
  expect(boundMentionParts('@bobby',undefined,['bob'])).toEqual([{text:'@bobby'}])
  expect(boundMentionParts('@bobby',[binding],['bob'],true)).toEqual([{text:'@bobby'}])
  expect(boundMentionParts('@bobby',[binding],['bob'],false,true)).toEqual([{text:'@bobby'}])
  expect(boundMentionParts('mail@bobby @bobby/path @bobby123',[binding],['bob'])).toEqual([{text:'mail@bobby @bobby/path @bobby123'}])
 })
 it('limits selected distinct members to three but permits reselecting a handle',()=>{
  const text='@alice_123 @bobby @carol @da'
  const selected=[{handle:'alice_123',uid:'alice'},{handle:'bobby',uid:'bob'},{handle:'carol',uid:'carol'}]
  expect(selectMentionBinding(text,activeMention(text,text.length)!,{id:'dave',username:'dave',name:'Dave'},selected)).toBeNull()
  expect(selectMentionBinding('@bobby',activeMention('@bobby',6)!,{id:'newbob',username:'bobby',name:'New Bob'},selected)?.bindings).toEqual([{handle:'bobby',uid:'newbob'}])
 })
})
