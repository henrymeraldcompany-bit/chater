export type CameraFacing='user'|'environment'
export type CameraSelection={facing:CameraFacing;deviceId?:string}
export const CAMERA_CHANNEL='chater-camera-v1'
export const CAMERA_ON='camera:on'
export const CAMERA_OFF='camera:off'
export const SCREEN_ON='screen:on'
export const oppositeCamera=(facing:CameraFacing):CameraFacing=>facing==='user'?'environment':'user'
export const cameraSelection=(track:MediaStreamTrack,fallback:CameraFacing):CameraSelection=>{
 const settings=track.getSettings?.()??{}
 return {facing:settings.facingMode==='user'||settings.facingMode==='environment'?settings.facingMode:fallback,deviceId:settings.deviceId}
}
export function decodeCameraState(message:unknown):boolean|null{
 return message===CAMERA_OFF?true:message===CAMERA_ON?false:null
}
export function publishCameraState(channel:RTCDataChannel|null,off:boolean,screen=false){
 if(channel?.readyState!=='open')return false
 try{channel.send(off?CAMERA_OFF:CAMERA_ON);if(!off&&screen)channel.send(SCREEN_ON);return true}catch{return false}
}
const size={width:{ideal:640},height:{ideal:480},frameRate:{ideal:24,max:30}}
function isDenied(error:unknown){return error instanceof Error&&['NotAllowedError','SecurityError'].includes(error.name)}
/** A replacement always requests video alone, preserving the original microphone.
 * Reject accidentally selecting the same device when changing cameras. */
export async function openCallCamera(devices:MediaDevices,selection:CameraSelection,previous?:CameraSelection){
 async function request(video:MediaTrackConstraints){
  const stream=await devices.getUserMedia({audio:false,video:{...size,...video}})
  const track=stream.getVideoTracks()[0]
  if(!track){stream.getTracks().forEach(t=>t.stop());throw Error('No video camera was available.')}
  const actual=cameraSelection(track,selection.facing)
  const same=previous?.deviceId&&actual.deviceId===previous.deviceId
  if(same||(previous&&actual.facing!==selection.facing)){
   stream.getTracks().forEach(t=>t.stop());throw Error('The requested camera was not available.')
  }
  stream.getTracks().filter(t=>t!==track).forEach(t=>t.stop())
  return {track,selection:actual}
 }
 try{return await request(selection.deviceId?{deviceId:{exact:selection.deviceId}}:{facingMode:{exact:selection.facing}})}
 catch(error){
  if(isDenied(error))throw error
  if(!previous){
   if(selection.deviceId)return request({facingMode:{exact:selection.facing}})
   throw error
  }
  if(!previous.deviceId||typeof devices.enumerateDevices!=='function')throw error
  const alternatives=(await devices.enumerateDevices()).filter(d=>d.kind==='videoinput'&&d.deviceId&&d.deviceId!==previous.deviceId)
  const matching=alternatives.find(d=>selection.facing==='environment'?/back|rear|environment/i.test(d.label):/front|user|face/i.test(d.label))
  const next=matching||alternatives[0]
  if(!next)throw Error('A second camera is not available on this device.')
  return request({deviceId:{exact:next.deviceId}})
 }
}
