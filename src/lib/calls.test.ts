import {describe,expect,it,vi} from 'vitest'
import {callHistoryStatus,mergeCallHistory,callIsFresh,gatheredDescription,readCall} from './calls'
describe('Chater call signaling',()=>{
 it('rejects stale or invalid incoming invitations',()=>{
  const call=readCall('qa',{callerId:'alice',calleeId:'bob',conversationId:'alice__bob',kind:'video',state:'ringing',createdAt:10000,offer:'fixture'})
  expect(call).not.toBeNull()
  expect(callIsFresh(call!,11000)).toBe(true)
  expect(callIsFresh(call!,101000)).toBe(false)
  expect(callIsFresh({...call!,state:'ended'},11000)).toBe(false)
  expect(readCall('invalid',{callerId:'alice'})).toBeNull()
 })
 it('returns gathered SDP, not a fabricated call connection',async()=>{
  const peer={createOffer:vi.fn(async()=>({type:'offer',sdp:'initial'})),setLocalDescription:vi.fn(async()=>undefined),iceGatheringState:'complete',signalingState:'have-local-offer',localDescription:{sdp:'gathered fixture'}} as unknown as RTCPeerConnection
  expect(await gatheredDescription(peer,'offer')).toBe('gathered fixture')
  expect(peer.setLocalDescription).toHaveBeenCalled()
 })
 it('cannot return a closed connection or missing SDP',async()=>{
  const peer={createAnswer:vi.fn(async()=>({type:'answer',sdp:'initial'})),setLocalDescription:vi.fn(async()=>undefined),iceGatheringState:'complete',signalingState:'closed',localDescription:null} as unknown as RTCPeerConnection
  await expect(gatheredDescription(peer,'answer')).rejects.toThrow('Unable to prepare')
 })
})

it('does not confuse acceptance with an actual media connection',()=>{
 const base=readCall('qa',{callerId:'alice',calleeId:'bob',conversationId:'alice__bob',kind:'voice',state:'accepted',createdAt:1000,answeredAt:2000})!
 expect(callHistoryStatus(base,'alice',3000)).toBe('Answered · connection unconfirmed')
 expect(callHistoryStatus({...base,callerConnectedAt:2001},'alice',3000)).toBe('Answered · connection unconfirmed')
 expect(callHistoryStatus({...base,state:'ended',callerConnectedAt:2001,calleeConnectedAt:2100},'bob',3000)).toBe('Connected call')
 expect(callHistoryStatus({...base,state:'ringing',answeredAt:undefined},'bob',100000)).toBe('Not answered')
})
it('merges only the active account records, newest first and deduplicates',()=>{
 const base=readCall('old',{callerId:'alice',calleeId:'bob',conversationId:'alice__bob',kind:'voice',state:'ended',createdAt:1000})!
 const recent={...base,id:'recent',callerId:'bob',calleeId:'alice',createdAt:2000}
 const stranger={...recent,id:'private',callerId:'bob',calleeId:'charlie'}
 expect(mergeCallHistory([[base,recent],[recent,stranger]],'alice').map(c=>c.id)).toEqual(['recent','old'])
 expect(mergeCallHistory([[base,recent]],'alice',1).map(c=>c.id)).toEqual(['recent'])
})
