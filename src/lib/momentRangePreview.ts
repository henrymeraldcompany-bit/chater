// A temporary local playback range, not a rendered trim or a media upload.
export type RangePreviewResult='finished'|'stopped'|'unavailable'
export function startMomentRangePreview(media:HTMLMediaElement,start:number,end:number,silent:boolean,onStop:(result:RangePreviewResult)=>void){
 if(!Number.isFinite(media.duration)||!Number.isFinite(start)||!Number.isFinite(end)||start<0||end>media.duration+.01||end-start<.99||end-start>30.01||document.hidden)throw Error('Range unavailable')
 let active=true,frame=0,watchdog:ReturnType<typeof setTimeout>|undefined
 const originalMuted=media.muted
 const stop=(result:RangePreviewResult='stopped')=>{
  if(!active)return
  active=false;cancelAnimationFrame(frame);clearTimeout(watchdog)
  media.removeEventListener('timeupdate',check);media.removeEventListener('seeking',check);media.removeEventListener('seeked',check)
  media.removeEventListener('pause',paused);media.removeEventListener('ended',finished)
  media.removeEventListener('error',failed);media.removeEventListener('emptied',failed)
  document.removeEventListener('visibilitychange',visibility)
  media.pause();media.muted=originalMuted;onStop(result)
 }
 function check(){
  if(!active||media.seeking)return
  if(!Number.isFinite(media.currentTime)||media.currentTime<start-.15){stop();return}
  if(media.currentTime>=end){stop('finished');try{media.currentTime=end}catch{/* seek is best effort */}}
 }
 function tick(){check();if(active)frame=requestAnimationFrame(tick)}
 function paused(){// A queued pause from the preceding unrestricted playback is not a new pause.
  if(media.paused)stop()
 }
 function finished(){stop('finished')}
 function failed(){stop('unavailable')}
 function visibility(){if(document.hidden)stop()}
 try{
  media.pause();media.muted=silent||originalMuted;media.currentTime=start
  media.addEventListener('timeupdate',check);media.addEventListener('seeking',check);media.addEventListener('seeked',check)
  media.addEventListener('pause',paused);media.addEventListener('ended',finished)
  media.addEventListener('error',failed);media.addEventListener('emptied',failed)
  document.addEventListener('visibilitychange',visibility)
  const playing=media.play()
  Promise.resolve(playing).catch(()=>{if(active)stop('unavailable')})
  if(active){frame=requestAnimationFrame(tick);watchdog=setTimeout(()=>stop('unavailable'),90000)}
 }catch{stop('unavailable')}
 return ()=>stop()
}
