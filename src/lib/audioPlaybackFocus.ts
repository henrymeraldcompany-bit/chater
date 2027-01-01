// One explicit private media playback intent per Chater document. An older private
// download can finish after a more recent play request; it must not steal
// playback. This is not a cross-tab/device media-session lock.
let generation=0
let active:HTMLMediaElement|null=null
export function beginAudioPlaybackIntent(){
 const previous=active
 active=null
 generation++
 if(previous)previous.pause()
 return generation
}
// Native gallery/preview controls initiate their own playback; adopt the
// actual play event and invalidate outstanding waveform download intents.
export function adoptNativePlayback(element:HTMLMediaElement){
 if(element.paused||active===element)return
 beginAudioPlaybackIntent()
 active=element
}
export function ownsAudioPlayback(element:HTMLMediaElement){return active===element}
export function pauseAudioPlayback(element:HTMLMediaElement){
 const owned=active===element
 if(owned)active=null
 if(owned||!element.paused)element.pause()
}
export function releasePausedAudio(element:HTMLMediaElement){
 if(element.paused&&active===element)active=null
}
export async function playFocusedAudio(element:HTMLMediaElement,intent=beginAudioPlaybackIntent()){
 if(intent!==generation)return false
 if(active&&active!==element)pauseAudioPlayback(active)
 active=element
 try{
  await element.play()
  if(active!==element){if(!element.paused)element.pause();return false}
  return intent===generation
 }catch(error){
  if(active!==element||intent!==generation)return false
  active=null
  throw error
 }
}
