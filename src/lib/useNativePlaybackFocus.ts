import {useCallback,useRef} from 'react'
import {adoptNativePlayback,pauseAudioPlayback,releasePausedAudio} from './audioPlaybackFocus'
import type {SyntheticEvent} from 'react'
// Native audio/video controls in private chat galleries and local previews
// share the same focus with voice messages without changing native controls.
export function useNativePlaybackFocus(){
 const element=useRef<HTMLMediaElement|null>(null)
 const ref=useCallback((node:HTMLMediaElement|null)=>{
  if(element.current&&element.current!==node)pauseAudioPlayback(element.current)
  element.current=node
 },[])
 return {ref,onPlay:(e:SyntheticEvent<HTMLMediaElement>)=>adoptNativePlayback(e.currentTarget),onPause:(e:SyntheticEvent<HTMLMediaElement>)=>releasePausedAudio(e.currentTarget),onEnded:(e:SyntheticEvent<HTMLMediaElement>)=>releasePausedAudio(e.currentTarget)}
}
