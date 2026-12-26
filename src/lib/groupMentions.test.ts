import {describe,expect,it} from 'vitest'
import {activeMention,insertMention,mentionParts,mentionSuggestions,explicitMentionHandles} from './groupMentions'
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
