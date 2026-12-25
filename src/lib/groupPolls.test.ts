import {describe,expect,it} from 'vitest'
import {pollResults,preparePoll,readPoll} from './groupPolls'
describe('group poll data',()=>{
 it('validates question, distinct choices, and bounds',()=>{
  expect(preparePoll(' Which day? ',[' Monday ','Tuesday'])).toEqual({question:'Which day?',options:['Monday','Tuesday']})
  expect(preparePoll('Which?',['Yes','yes'])).toBeNull()
  expect(preparePoll('Which?',['Yes',' '])).toBeNull()
  expect(preparePoll('Which?',Array(6).fill('x'))).toBeNull()
 })
 it('counts each current eligible member once; ignores former members and malformed choices',()=>{
  const poll=readPoll('p',{question:'Which?',options:['A','B'],createdBy:'alice',createdAt:1,closed:false,votes:{alice:0,bob:1,former:1,bad:9}})!
  expect(pollResults(poll,['alice','bob','bad'])).toEqual({counts:[1,1],total:2})
  expect(poll.votes.bad).toBeUndefined()
 })
})
