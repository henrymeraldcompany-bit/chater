import {useEffect,useLayoutEffect,useRef,useState} from 'react'
import {Wifi} from 'lucide-react'
import {useInterfaceLanguage} from '../lib/interfaceLanguage'
import {audioLimitMatches,captureAudioLimit,configureAudioLimit,confirmedOutgoingOpus,type AudioLimit} from '../lib/callAudioData'

export default function CallAudioDataSaver({sender,enabled}:{sender:RTCRtpSender;enabled:boolean}){
 const {language,t,systemNotice}=useInterfaceLanguage()
 const baseline=useRef<AudioLimit|null>(null)
 const mounted=useRef(false),pending=useRef(false),isEnabled=useRef(enabled),revision=useRef(0)
 isEnabled.current=enabled
 const [mode,setMode]=useState<'normal'|'low'|'uncertain'>('normal')
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[verified,setVerified]=useState(false)
 useLayoutEffect(()=>{mounted.current=true;return()=>{mounted.current=false;revision.current++}},[])
 useLayoutEffect(()=>{if(!enabled)setVerified(false)},[enabled])
 // When a connected call recovers, check the existing sender before asserting
 // that the cap survived. Never renegotiate, re-enable or poll automatically.
 useEffect(()=>{
  if(!enabled||mode!=='low'||pending.current||!baseline.current)return
  const original=baseline.current,token=++revision.current
  let cancelled=false
  void (async()=>{
   let confirmed=false
   try{confirmed=await confirmedOutgoingOpus(sender)&&audioLimitMatches(sender.getParameters(),original,true)}catch{/* uncertain */}
   if(!cancelled&&mounted.current&&isEnabled.current&&token===revision.current){
    setVerified(confirmed)
    if(!confirmed){setMode('uncertain');setNotice('Audio data limit could not be confirmed. Restore normal audio.')}
   }
  })()
  return()=>{cancelled=true}
 },[enabled,mode,sender])
 const change=async()=>{
  if(!enabled||pending.current)return
  if(typeof sender.getParameters!=='function'||typeof sender.setParameters!=='function'){setNotice('This browser cannot change audio data usage.');return}
  pending.current=true;revision.current++;setBusy(true);setNotice('')
  const low=mode==='normal'
  try{
   if(low){
    if(!await confirmedOutgoingOpus(sender)){
     if(mounted.current)setNotice('Outgoing Opus audio is not confirmed. Try again once the call is active.')
     return
    }
    if(!mounted.current||!isEnabled.current)return
   }
   const params=sender.getParameters()
   if(low)baseline.current=captureAudioLimit(params)
   if(!baseline.current)throw Error('Original audio limit unavailable.')
   await sender.setParameters(configureAudioLimit(params,baseline.current,low))
   if(!mounted.current)return
   if(!audioLimitMatches(sender.getParameters(),baseline.current,low)){
    setMode('uncertain');setNotice('Audio data limit could not be confirmed. Restore normal audio.');return
   }
   setVerified(low&&isEnabled.current);setMode(low?'low':'normal')
   if(!low)baseline.current=null
  }catch{
   if(!mounted.current)return
   setVerified(false)
   // A rejected browser operation is not proof that the parameter stayed put.
   try{
    if(baseline.current&&audioLimitMatches(sender.getParameters(),baseline.current,false)){setMode('normal');baseline.current=null}
    else if(baseline.current&&audioLimitMatches(sender.getParameters(),baseline.current,true))setMode('low')
    else if(baseline.current)setMode('uncertain')
   }catch{if(baseline.current)setMode('uncertain')}
   setNotice('Could not change audio data usage. Try again or restore normal audio.')
  }finally{pending.current=false;if(mounted.current)setBusy(false)}
 }
 return <div className="chater-video-data" lang={language}>
  <button className="text-button chater-audio-output-toggle" type="button" aria-pressed={mode==='low'&&enabled&&verified} disabled={!enabled||busy} onClick={()=>void change()}><Wifi size={17}/>{busy?t("Changing audio quality…"):mode==='uncertain'||mode==='low'&&!verified&&enabled?t("Restore normal audio"):mode==='low'?t("Low-data audio: On"):t("Low-data audio: Off")}</button>
  {mode==='low'&&!notice&&<p role="status">{enabled&&verified?t("Outgoing Opus audio limit set to 32 kbps or less. Incoming audio and video are unchanged. Voice quality may decrease. Actual data use varies."):enabled?t("Checking audio data limit…"):t("Audio data limit will be checked after reconnection.")}</p>}
  {notice&&<p role="status">{systemNotice(notice)}</p>}
 </div>
}
