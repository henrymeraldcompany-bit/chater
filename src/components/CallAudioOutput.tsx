import {useInterfaceLanguage} from '../lib/interfaceLanguage'
import {useLayoutEffect,useRef,useState,type RefObject} from 'react'
import {Volume2} from 'lucide-react'
import {audioOutputChoices,audioOutputError,type AudioSinkElement,type AudioOutputChoice,type AudioOutputDevices} from '../lib/callAudioOutput'

type Props={mediaRef:RefObject<HTMLMediaElement|null>;enabled:boolean}
export default function CallAudioOutput({mediaRef,enabled}:Props){
 const {language,t,systemNotice}=useInterfaceLanguage()
 const [open,setOpen]=useState(false)
 const [choices,setChoices]=useState<AudioOutputChoice[]>([])
 const [busy,setBusy]=useState(false)
 const [notice,setNotice]=useState('')
 const [selected,setSelected]=useState<AudioOutputChoice>({id:'',label:'System default'})
 const operation=useRef<object|null>(null)
 const mounted=useRef(false)
 const devices=navigator.mediaDevices as AudioOutputDevices|undefined
 const canRoute=typeof ((mediaRef.current??HTMLMediaElement.prototype) as AudioSinkElement).setSinkId==='function'
 const canPick=canRoute&&typeof devices?.selectAudioOutput==='function'
 const canList=canRoute&&typeof devices?.enumerateDevices==='function'
 useLayoutEffect(()=>{mounted.current=true;return()=>{mounted.current=false;operation.current=null}},[])
 const run=async(fn:(element:AudioSinkElement,current:()=>boolean)=>Promise<void>)=>{
  const element=mediaRef.current as AudioSinkElement|null
  if(!enabled||!element?.setSinkId||operation.current)return
  const token={};operation.current=token;setBusy(true);setNotice('')
  const current=()=>mounted.current&&operation.current===token&&mediaRef.current===element
  try{await fn(element,current)}catch(error){if(current())setNotice(audioOutputError(error))}
  finally{if(mounted.current&&operation.current===token){operation.current=null;setBusy(false)}}
 }
 const apply=async(element:AudioSinkElement,choice:AudioOutputChoice,current:()=>boolean)=>{
  if(!current())return
  await element.setSinkId!(choice.id)
  if(!current())return
  if(element.sinkId!==choice.id){setSelected({id:element.sinkId??'',label:'Unconfirmed route'});setNotice('The browser did not confirm the requested audio output. Check your device audio controls.');return}
  setSelected(choice);setNotice('Audio output selected: '+choice.label+'.')
 }
 const list=()=>void run(async(element,current)=>{
  const available=audioOutputChoices(await devices!.enumerateDevices())
  if(!current())return
  setChoices(available)
  if(element.sinkId&&element.sinkId!=='default'&&!available.some(c=>c.id===element.sinkId))setNotice('The selected output is no longer listed. Reconnect it or choose system default.')
  else if(available.length===1)setNotice('No other permitted audio outputs are listed. Use your device audio controls.')
 })
 const pick=()=>void run(async(element,current)=>{
  // Call the native picker directly from the user click (transient activation).
  const choice=await devices!.selectAudioOutput!()
  if(!current())return
  if(choice.kind!=='audiooutput'||!choice.deviceId){setNotice('No audio output was selected.');return}
  const id=choice.deviceId==='default'?'':choice.deviceId
  const output={id,label:id?(choice.label.trim()||'Selected audio output'):'System default'}
  await apply(element,output,current)
 })
 const choose=(choice:AudioOutputChoice)=>void run((element,current)=>apply(element,choice,current))
 if(!enabled)return null
 return <div className="chater-audio-output" lang={language}>
  <button type="button" className="text-button chater-audio-output-toggle" aria-expanded={open} onClick={()=>setOpen(v=>!v)}><Volume2 size={17}/>{t("Audio output")}</button>
  {open&&<div className="chater-audio-output-panel" role="group" aria-label={t("Call audio output")}>
   {!canRoute?<p>{t("Use your device's audio controls to choose a speaker or headset. This browser does not support in-app output selection.")}</p>:<>
    <p>{t("Browser output: ")}<strong>{selected.id=== ''&&selected.label==='System default'?t('System default'):selected.label}</strong></p>
    <div className="chater-audio-output-buttons">
     {canPick&&<button className="secondary-button" type="button" disabled={busy} onClick={pick}>{t("Choose output")}</button>}
     {canList&&<button className="secondary-button" type="button" disabled={busy} onClick={list}>{choices.length?t("Refresh outputs"):t("Show available outputs")}</button>}
     <button className="secondary-button" type="button" disabled={busy||selected.label==='System default'} onClick={()=>choose({id:'',label:'System default'})}>{t("Use system default")}</button>
    </div>
    {choices.length>1&&<div className="chater-audio-output-devices">{choices.filter(c=>c.id!=='').map(c=><button key={c.id} className="secondary-button" type="button" aria-pressed={selected.id===c.id} disabled={busy} onClick={()=>choose(c)}>{c.label}</button>)}</div>}
    <p>{t("Only the browser's permitted outputs can be selected. On some phones, use the device audio controls.")}</p>
    {busy&&<p role="status">{t("Waiting for the browser…")}</p>}
    {notice&&<p role="status">{systemNotice(notice)}</p>}
   </>}
  </div>}
 </div>
}
