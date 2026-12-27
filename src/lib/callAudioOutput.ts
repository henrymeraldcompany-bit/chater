// Only the receiving media element is routed. No microphone/camera
// capture, stored device IDs, or signaling is needed for output selection.
export type AudioSinkElement=HTMLMediaElement&{setSinkId?:(id:string)=>Promise<void>;readonly sinkId?:string}
export type AudioOutputDevices=MediaDevices&{selectAudioOutput?:()=>Promise<MediaDeviceInfo>}
export type AudioOutputChoice={id:string;label:string}
export function audioOutputChoices(devices:readonly MediaDeviceInfo[]):AudioOutputChoice[]{
 const choices:AudioOutputChoice[]=[{id:'',label:'System default'}]
 const seen=new Set(['','default'])
 for(const device of devices){
  if(device.kind!=='audiooutput'||!device.deviceId||seen.has(device.deviceId))continue
  seen.add(device.deviceId)
  choices.push({id:device.deviceId,label:device.label.trim()||'Audio output '+choices.length})
 }
 return choices
}
export function audioOutputError(error:unknown){
 const name=error&&typeof error==='object'&&'name'in error?String(error.name):''
 if(name==='NotAllowedError'||name==='SecurityError')return 'Audio output was not changed. The browser cancelled or denied access.'
 if(name==='NotFoundError')return 'That audio output is unavailable. Reconnect it or choose system default.'
 return 'Could not change audio output. Your previous selection has not been confirmed changed.'
}
