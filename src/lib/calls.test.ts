import {describe,expect,it,vi} from 'vitest'
import {callIsFresh,gatheredDescription,readCall} from './calls'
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
