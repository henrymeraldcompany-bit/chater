import {useEffect,useRef,useState,type RefObject} from 'react'
import {Play,Square} from 'lucide-react'
import {startMomentRangePreview,type RangePreviewResult} from '../lib/momentRangePreview'
import {validVideoTrim} from '../lib/momentVideoTrim'
import {useInterfaceLanguage} from '../lib/interfaceLanguage'

export default function MomentRangePreview({media,start,end,duration,disabled,source,silent=false}:{media:RefObject<HTMLMediaElement|null>;start:number;end:number;duration:number;disabled:boolean;source:string;silent?:boolean}){
 const {t}=useInterfaceLanguage()
 const operation=useRef<(()=>void)|null>(null)
 const live=useRef(true)
 const [playing,setPlaying]=useState(false),[notice,setNotice]=useState<{result:RangePreviewResult;key:string}|null>(null)
 const key=JSON.stringify([source,start,end,duration,silent,disabled])
 useEffect(()=>{
  live.current=true
  return ()=>{live.current=false;operation.current?.();operation.current=null}
 },[])
 useEffect(()=>{
  // Changing any selection or entering preparation/sharing stops local preview.
  return ()=>{operation.current?.();operation.current=null}
 },[start,end,duration,disabled,source,silent])
 const toggle=()=>{
  if(operation.current){operation.current();return}
  if(disabled||!source||!media.current||!validVideoTrim(duration,start,end))return
  setNotice(null);setPlaying(true)
  let completed=false
  const done=(result:RangePreviewResult)=>{completed=true;operation.current=null;if(live.current){setPlaying(false);setNotice({result,key})}}
  try{const stop=startMomentRangePreview(media.current,start,end,silent,done);if(!completed)operation.current=stop}
  catch{done('unavailable')}
 }
 return <div className="moment-range-preview">
  <button type="button" className="secondary-button" disabled={disabled||!source||!validVideoTrim(duration,start,end)} onClick={toggle}>{playing?<Square size={16} aria-hidden="true"/>:<Play size={16} aria-hidden="true"/>}{t(playing?'Stop selected preview':'Play selected range')}</button>
  <small>{t('Preview only the selected range before preparing the final file.')}</small>
  {notice?.key===key&&notice.result==='unavailable'&&<small role="status">{t('Selected preview unavailable. Try playing the original or adjust the range.')}</small>}
  {notice?.key===key&&notice.result==='finished'&&<small role="status">{t('Selected preview finished.')}</small>}
 </div>
}
