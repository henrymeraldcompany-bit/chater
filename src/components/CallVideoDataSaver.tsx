import {useInterfaceLanguage} from '../lib/interfaceLanguage'
import {useLayoutEffect,useRef,useState} from 'react'
import {Wifi} from 'lucide-react'
import {captureVideoLimits,configureVideoLimits,videoLimitsMatch} from '../lib/callVideoData'

export default function CallVideoDataSaver({sender,enabled}:{sender:RTCRtpSender;enabled:boolean}){
 const {language,t,systemNotice}=useInterfaceLanguage()
 const baseline=useRef<ReturnType<typeof captureVideoLimits>|null>(null)
 const mounted=useRef(false)
 const pending=useRef(false)
 const [busy,setBusy]=useState(false)
 const [mode,setMode]=useState<'normal'|'low'|'uncertain'>('normal')
 const [notice,setNotice]=useState('')
 useLayoutEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[])
 const change=async()=>{
  if(!enabled||pending.current)return
  if(typeof sender.getParameters!=='function'||typeof sender.setParameters!=='function'){setNotice('This browser cannot change video data usage. Turn off your camera to save more data.');return}
  pending.current=true;setBusy(true);setNotice('')
  const low=mode==='normal'
  try{
   const params=sender.getParameters()
   if(low)baseline.current=captureVideoLimits(params)
   if(!baseline.current)throw Error('Original video settings unavailable.')
   await sender.setParameters(configureVideoLimits(params,baseline.current,low))
   if(!mounted.current)return
   if(!videoLimitsMatch(sender.getParameters(),baseline.current,low)){
    setMode('uncertain');setNotice('Video data limit could not be confirmed. Restore normal video or turn off your camera.');return
   }
   setMode(low?'low':'normal')
   if(!low)baseline.current=null
  }catch{
   if(!mounted.current)return
   // Read back after a rejected operation: do not claim a changed setting.
   try{
    if(baseline.current&&videoLimitsMatch(sender.getParameters(),baseline.current,false)){setMode('normal');baseline.current=null}
    else if(baseline.current&&videoLimitsMatch(sender.getParameters(),baseline.current,true))setMode('low')
    else if(baseline.current)setMode('uncertain')
   }catch{if(baseline.current)setMode('uncertain')}
   setNotice('Could not change video data usage. Try again or turn off your camera.')
  }finally{pending.current=false;if(mounted.current)setBusy(false)}
 }
 return <div className="chater-video-data" lang={language}>
  <button className="text-button chater-audio-output-toggle" type="button" aria-pressed={mode==='low'} disabled={!enabled||busy} onClick={()=>void change()}><Wifi size={17}/>{busy?t("Changing video quality…"):mode==='uncertain'?t("Restore normal video"):mode==='low'?t("Low-data video: On"):t("Low-data video: Off")}</button>
  {mode==='low'&&!notice&&<p role="status">{t("Your outgoing video uses a lower bitrate. Audio and incoming video are unchanged.")}</p>}
  {notice&&<p role="status">{systemNotice(notice)}</p>}
 </div>
}
