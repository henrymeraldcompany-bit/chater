import {isValidChatMessage} from './chat'
export const TRANSLATION_LANGUAGES=[['en','English'],['fr','French'],['es','Spanish'],['pt','Portuguese'],['de','German'],['ar','Arabic'],['hi','Hindi'],['zh','Chinese'],['ja','Japanese'],['ko','Korean'],['sw','Swahili'],['ig','Igbo'],['yo','Yoruba'],['ha','Hausa']] as const
type Pair={sourceLanguage:string;targetLanguage:string}
export type TranslationAvailability='available'|'downloadable'|'downloading'|'unavailable'
export type TranslationMessage={id:string;text:string;pending?:boolean;deletedAt?:unknown}
export type TranslationTarget={id:string;text:string}
type TranslatorInstance={
 translate:(text:string,options:{signal:AbortSignal})=>Promise<string>
 measureInputUsage?:(text:string,options:{signal:AbortSignal})=>Promise<number>
 inputQuota?:number
 destroy:()=>void
}
type TranslatorAPI={
 availability:(pair:Pair)=>Promise<TranslationAvailability>
 create:(options:Pair&{signal:AbortSignal;monitor:(monitor:EventTarget)=>void})=>Promise<TranslatorInstance>
}
export function browserTranslator():TranslatorAPI|null{
 const api=(globalThis as unknown as {Translator?:TranslatorAPI}).Translator
 return api&&typeof api.availability==='function'&&typeof api.create==='function'?api:null
}
export function translationTarget(row:TranslationMessage|null|undefined):TranslationTarget|null{
 return row&&!row.pending&&!row.deletedAt&&isValidChatMessage(row.text)?{id:row.id,text:row.text}:null
}
export function translationStillVisible(target:TranslationTarget|null,rows:readonly TranslationMessage[],allowed:boolean){
 if(!target||!allowed)return false
 const row=translationTarget(rows.find(message=>message.id===target.id))
 return !!row&&row.text===target.text
}
function validPair(pair:Pair){return pair.sourceLanguage!==pair.targetLanguage&&TRANSLATION_LANGUAGES.some(l=>l[0]===pair.sourceLanguage)&&TRANSLATION_LANGUAGES.some(l=>l[0]===pair.targetLanguage)}
export async function checkTranslationPair(api:TranslatorAPI,pair:Pair):Promise<TranslationAvailability>{
 if(!validPair(pair))return 'unavailable'
 const state=await api.availability(pair)
 return ['available','downloadable','downloading'].includes(state)?state:'unavailable'
}
/** Only the built-in browser API; never fetch, persist or send the source to a remote service. */
export async function translateOnDevice(api:TranslatorAPI,pair:Pair,text:string,signal:AbortSignal,onProgress:(percent:number)=>void){
 if(!validPair(pair)||!isValidChatMessage(text))throw Error('Invalid translation request.')
 signal.throwIfAborted()
 let translator:TranslatorInstance|undefined
 try{
  translator=await api.create({...pair,signal,monitor:monitor=>monitor.addEventListener('downloadprogress',event=>{
   const loaded=(event as ProgressEvent).loaded
   if(!signal.aborted&&Number.isFinite(loaded)&&loaded>=0&&loaded<=1)onProgress(Math.floor(loaded*100))
  })})
  signal.throwIfAborted()
  if(typeof translator.measureInputUsage==='function'&&typeof translator.inputQuota==='number'){
   const usage=await translator.measureInputUsage(text,{signal})
   signal.throwIfAborted()
   if(!Number.isFinite(usage)||usage<0||usage>translator.inputQuota)throw Error('Message exceeds the local translation limit.')
  }
  const output=await translator.translate(text,{signal})
  signal.throwIfAborted()
  if(typeof output!=='string'||!output.trim()||output.length>16000)throw Error('No usable translation.')
  return output
 }finally{if(translator)try{translator.destroy()}catch{/* already aborted */}}
}
