import {useEffect,useRef,useState} from 'react'
import {Languages,X} from 'lucide-react'
import {browserTranslator,checkTranslationPair,TRANSLATION_LANGUAGES,translateOnDevice,type TranslationAvailability} from '../lib/localTranslation'
import {useModalKeyboardFocus} from '../lib/modalKeyboardFocus'

export default function LocalTranslationDialog({text,onClose,returnFocus}:{text:string;onClose:()=>void;returnFocus?:HTMLElement|null}){
 const api=browserTranslator()
 const [sourceLanguage,setSource]=useState('en')
 const [targetLanguage,setTarget]=useState('fr')
 const pair={sourceLanguage,targetLanguage}
 const [availability,setAvailability]=useState<TranslationAvailability|null>(null)
 const [busy,setBusy]=useState<'checking'|'translating'|null>(null)
 const [progress,setProgress]=useState<number|null>(null)
 const [result,setResult]=useState('')
 const [notice,setNotice]=useState('')
 const operation=useRef<AbortController|null>(null)
 const timer=useRef<ReturnType<typeof setTimeout>|null>(null)
 const clearTimer=()=>{if(timer.current!==null){clearTimeout(timer.current);timer.current=null}}
 useEffect(()=>()=>{operation.current?.abort();operation.current=null;if(timer.current!==null)clearTimeout(timer.current)},[])
 const modal=useModalKeyboardFocus(true,'[aria-label="Close translation"]',onClose,returnFocus)
 const stop=()=>{operation.current?.abort();operation.current=null;clearTimer();setBusy(null);setProgress(null);setNotice('Cancelled. No translation saved.')}
 const reset=()=>{stop();setAvailability(null);setResult('');setNotice('')}
 const start=(kind:'checking'|'translating',timeout:number)=>{
  if(operation.current)return null
  const controller=new AbortController();operation.current=controller;setBusy(kind);setResult('');setNotice('');setProgress(null)
  timer.current=setTimeout(()=>{if(operation.current===controller){controller.abort();operation.current=null;timer.current=null;setBusy(null);setProgress(null);setNotice('The browser did not finish. Try again when your connection and device are ready.')}},timeout)
  return controller
 }
 const finish=(controller:AbortController)=>{if(operation.current===controller){operation.current=null;clearTimer();setBusy(null);setProgress(null)}}
 const current=(controller:AbortController)=>operation.current===controller&&!controller.signal.aborted
 const check=async()=>{
  if(!api||sourceLanguage===targetLanguage)return
  const controller=start('checking',10000);if(!controller)return
  setAvailability(null)
  try{const status=await checkTranslationPair(api,pair);if(current(controller))setAvailability(status)}catch{if(current(controller))setNotice('Could not check this language pair on your device.')}
  finally{finish(controller)}
 }
 const translate=async()=>{
  if(!api||!availability||availability==='unavailable'||sourceLanguage===targetLanguage)return
  const controller=start('translating',120000);if(!controller)return
  try{const output=await translateOnDevice(api,pair,text,controller.signal,value=>{if(current(controller))setProgress(value)});if(current(controller)){setResult(output);setAvailability('available')}}
  catch{if(current(controller))setNotice('Translation could not be completed on this device. Your message is unchanged.')}
  finally{finish(controller)}
 }
 return <div className="chat-action-overlay" onClick={event=>{if(event.currentTarget===event.target)onClose()}}>
  <section ref={modal} tabIndex={-1} className="chat-action-sheet translation-sheet" role="dialog" aria-modal="true" aria-label="Translate message">
   <div className="groups-heading"><h3><Languages size={19}/> Translate message</h3><button type="button" className="icon-button" aria-label="Close translation" onClick={onClose}><X size={20}/></button></div>
   <p className="accent-help">Uses your browser’s built-in on-device translation when supported. Chater does not send the text to a translation server. Machine translations may be inaccurate.</p>
   {!api?<p role="status">On-device translation is not available in this browser. Your original message is unchanged.</p>:<>
    <div className="translation-languages">
     <label>From<select value={sourceLanguage} disabled={!!busy} onChange={event=>{reset();setSource(event.target.value)}}>{TRANSLATION_LANGUAGES.map(([code,name])=><option key={code} value={code}>{name}</option>)}</select></label>
     <label>To<select value={targetLanguage} disabled={!!busy} onChange={event=>{reset();setTarget(event.target.value)}}>{TRANSLATION_LANGUAGES.map(([code,name])=><option key={code} value={code}>{name}</option>)}</select></label>
    </div>
    {sourceLanguage===targetLanguage?<p role="status">Choose two different languages.</p>:null}
    <button type="button" className="secondary-button" disabled={!!busy||sourceLanguage===targetLanguage} onClick={()=>void check()}>{busy==='checking'?'Checking languages…':'Check languages'}</button>
    {availability==='unavailable'&&<p role="status">This language pair or device is not supported by your browser.</p>}
    {availability&&availability!=='unavailable'&&<><p className="accent-help">{availability==='available'?'Language pair ready.':'Your browser may download language packs, using data and device storage. Continue only if you want this.'}</p><button type="button" className="primary-button" disabled={!!busy} onClick={()=>void translate()}>{busy==='translating'?'Translating…':availability==='available'?'Translate on device':'Download language packs and translate'}</button></>}
    {busy==='translating'&&progress!==null&&<label className="translation-progress">Language pack preparation {progress}%<progress value={progress} max={100}/></label>}
    {busy&&<button type="button" className="secondary-button" onClick={stop}>Cancel translation</button>}
    {result&&<div className="translation-result"><strong>Translation (machine-generated)</strong><p lang={targetLanguage} dir="auto">{result}</p><small>Only visible here; the original message was not edited or sent.</small></div>}
    {notice&&<p role="status">{notice}</p>}
   </>}
  </section>
 </div>
}
