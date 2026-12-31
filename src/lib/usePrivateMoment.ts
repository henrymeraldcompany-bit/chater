import {useEffect,useState} from 'react'
import {loadPrivateMoment,privateMomentParts} from './media'
import {readMomentTextMetadata} from './momentTextMetadata'

type Viewer={uid:string;getIdToken(forceRefresh?:boolean):Promise<string>}|null
type Entry={id:string;uid:string;mediaUrl:string;expiresAt:number}
type State={key:string;url:string;error:boolean;text:string}
// Private asset bytes never enter a persistent cache or an unauthenticated
// img/video request. Only a mounted, requested Moment gets an object URL.
export function usePrivateMoment(viewer:Viewer,viewerUid:string,entry:Entry|undefined,requested:boolean){
 const isPrivate=!!privateMomentParts(entry?.mediaUrl)
 const key=entry&&isPrivate&&requested?JSON.stringify([viewerUid,entry.uid,entry.id,entry.mediaUrl,entry.expiresAt]):''
 const [state,setState]=useState<State|null>(null)
 useEffect(()=>{
  if(!key||!entry){setState(null);return}
  let active=true,url=''
  const controller=new AbortController()
  setState({key,url:'',error:false,text:''})
  const fail=()=>{if(active){if(url){URL.revokeObjectURL(url);url=''};setState({key,url:'',error:true,text:''})}}
  const remaining=entry.expiresAt-Date.now()
  if(!viewer||viewer.uid!==viewerUid||remaining<=0){fail();return}
  const expiry=window.setTimeout(()=>{controller.abort();fail()},Math.min(remaining,86400000))
  const timeout=window.setTimeout(()=>{controller.abort();fail()},120000)
  void loadPrivateMoment(viewer,entry.mediaUrl,entry.uid,entry.id,controller.signal).then(async blob=>{
   if(!active||controller.signal.aborted)return
   const text=privateMomentParts(entry.mediaUrl)?.file.endsWith('.png')?await readMomentTextMetadata(blob):''
   if(!active||controller.signal.aborted||entry.expiresAt<=Date.now())return
   url=URL.createObjectURL(blob)
   if(active)setState({key,url,error:false,text})
  }).catch(()=>{if(active&&!controller.signal.aborted)fail()}).finally(()=>clearTimeout(timeout))
  return()=>{active=false;controller.abort();clearTimeout(expiry);clearTimeout(timeout);if(url)URL.revokeObjectURL(url)}
 // The stable key includes every entry field used in this operation.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[key,viewer])
 const current=!!key&&state?.key===key&&viewer?.uid===viewerUid&&!!entry&&entry.expiresAt>Date.now()
 return {isPrivate,url:current?state.url:'',text:current?state.text:'',error:!!key&&state?.key===key&&state.error}
}
