import {describe,expect,it,vi} from 'vitest'
import {CAMERA_OFF,CAMERA_ON,SCREEN_ON,cameraSelection,decodeCameraState,openCallCamera,oppositeCamera,publishCameraState} from './callCamera'
const fake=(id:string,facing?:string)=>{
 const track={kind:'video',getSettings:()=>({deviceId:id,facingMode:facing}),stop:vi.fn()}
 return {track,stream:{getVideoTracks:()=>[track],getTracks:()=>[track]}}
}
describe('camera track selection and peer state',()=>{
 it('requests a video-only opposite camera and rejects accidental reuse',async()=>{
  const same=fake('front','user'),back=fake('rear','environment')
  const getUserMedia=vi.fn().mockResolvedValueOnce(same.stream).mockResolvedValueOnce(back.stream)
  const devices={getUserMedia,enumerateDevices:vi.fn(async()=>[{kind:'videoinput',deviceId:'front',label:'Front'},{kind:'videoinput',deviceId:'rear',label:'Rear'}])} as unknown as MediaDevices
  const result=await openCallCamera(devices,{facing:'environment'},{facing:'user',deviceId:'front'})
  expect(same.track.stop).toHaveBeenCalled()
  expect(result.track).toBe(back.track)
  expect(getUserMedia).toHaveBeenCalledWith({audio:false,video:expect.objectContaining({facingMode:{exact:'environment'}})})
  expect(getUserMedia).toHaveBeenLastCalledWith({audio:false,video:expect.objectContaining({deviceId:{exact:'rear'}})})
 })
 it('does not retry a denied camera permission with another device',async()=>{
  const failure=Object.assign(new Error('Denied'),{name:'NotAllowedError'})
  const devices={getUserMedia:vi.fn(async()=>{throw failure}),enumerateDevices:vi.fn()} as unknown as MediaDevices
  await expect(openCallCamera(devices,{facing:'environment'},{facing:'user',deviceId:'front'})).rejects.toThrow('Denied')
  expect(devices.enumerateDevices).not.toHaveBeenCalled()
 })
 it('reports only valid camera states on an open data channel',()=>{
  const channel={readyState:'open',send:vi.fn()} as unknown as RTCDataChannel
  expect(publishCameraState(channel,true)).toBe(true)
  expect(channel.send).toHaveBeenCalledWith(CAMERA_OFF)
  expect(publishCameraState(channel,false)).toBe(true)
  expect(channel.send).toHaveBeenCalledWith(CAMERA_ON)
  expect(publishCameraState(channel,false,true)).toBe(true)
  expect(vi.mocked(channel.send).mock.calls.slice(-2)).toEqual([[CAMERA_ON],[SCREEN_ON]])
  expect(decodeCameraState(SCREEN_ON)).toBeNull()
  expect(publishCameraState(null,true)).toBe(false)
  expect(decodeCameraState('camera:off')).toBe(true)
  expect(decodeCameraState('camera:on')).toBe(false)
  expect(decodeCameraState({camera:'off'})).toBeNull()
  expect(oppositeCamera('user')).toBe('environment')
  expect(cameraSelection(fake('rear','environment').track as unknown as MediaStreamTrack,'user').facing).toBe('environment')
 })
})
