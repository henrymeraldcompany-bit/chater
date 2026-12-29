import {useEffect,useRef,useState} from 'react'
import {Check,LayoutGrid} from 'lucide-react'
import {canUseLayoutPhoto,createMomentLayout} from '../lib/photoCompression'

export default function MomentLayoutEditor({busy,sharingLabel,onShare}:{busy:boolean;sharingLabel:string;onShare:(file:File,caption:string)=>void}){
 const [files,setFiles]=useState<File[]>([])
 const [arrangement,setArrangement]=useState<'stack'|'grid'>('stack')
 const [caption,setCaption]=useState('')
 const [prepared,setPrepared]=useState<File|null>(null)
 const [urls,setUrls]=useState<{files:File[];urls:string[]}|null>(null)
 const [preview,setPreview]=useState<{file:File;url:string}|null>(null)
 const [preparing,setPreparing]=useState(false)
 const [notice,setNotice]=useState('')
 const controller=useRef<AbortController|null>(null)
 useEffect(()=>()=>{controller.current?.abort();controller.current=null},[])
 useEffect(()=>{const entries=files.map(file=>URL.createObjectURL(file));setUrls({files,urls:entries});return()=>entries.forEach(url=>URL.revokeObjectURL(url))},[files])
 useEffect(()=>{if(!prepared){setPreview(null);return}const url=URL.createObjectURL(prepared);setPreview({file:prepared,url});return()=>URL.revokeObjectURL(url)},[prepared])
 const changeFiles=(next:File[])=>{setFiles(next);setPrepared(null);setNotice('')}
 const select=(next:File[])=>{
  if(!next.length||busy||controller.current)return
  if(next.length>4||!next.every(canUseLayoutPhoto)){setNotice('Choose up to four JPG, PNG or WebP photos, each up to 10 MB. Previous selection retained.');return}
  changeFiles(next)
 }
 const move=(index:number,offset:number)=>{if(busy||controller.current)return;const next=files.slice(),to=index+offset;if(to<0||to>=next.length)return;[next[index],next[to]]=[next[to],next[index]];changeFiles(next)}
 const prepare=async()=>{
  if(busy||controller.current||files.length<2)return
  const operation=new AbortController();controller.current=operation;setPreparing(true);setNotice('')
  try{const result=await createMomentLayout(files,arrangement,operation.signal);if(controller.current===operation&&!operation.signal.aborted)setPrepared(result)}
  catch(error){if(controller.current===operation&&!operation.signal.aborted)setNotice(error instanceof Error?error.message:'Could not prepare your layout.')}
  finally{if(controller.current===operation){controller.current=null;setPreparing(false)}}
 }
 const cancel=()=>{controller.current?.abort();controller.current=null;setPreparing(false);setNotice('Preview cancelled. Your photos are retained.')}
 const locked=busy||preparing
 return <div className="moment-layout-editor">
  <div className="moment-layout-preview"><LayoutGrid size={30}/><strong>Create a photo layout</strong><small>Choose two to four photos, arrange them and preview the still image before sharing. Photos are centered and cropped to fit.</small></div>
  <label className="moment-gallery-picker">Choose photos<input disabled={locked} type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={event=>{select(Array.from(event.target.files||[]));event.currentTarget.value=''}}/></label>
  {files.length>0&&<ol className="moment-layout-order" aria-label="Photo order">{files.map((file,index)=><li key={index}><div>{urls?.files===files&&<img src={urls.urls[index]} alt={'Photo '+(index+1)}/>}<span>{index+1}. {file.name}</span></div><div className="moment-photo-toolbar"><button type="button" disabled={locked||index===0} aria-label={'Move photo '+(index+1)+' earlier'} onClick={()=>move(index,-1)}>Earlier</button><button type="button" disabled={locked||index===files.length-1} aria-label={'Move photo '+(index+1)+' later'} onClick={()=>move(index,1)}>Later</button><button type="button" disabled={locked} aria-label={'Remove photo '+(index+1)} onClick={()=>changeFiles(files.filter((_,i)=>i!==index))}>Remove</button></div></li>)}</ol>}
  {files.length===2&&<div className="moment-photo-toolbar" aria-label="Two-photo arrangement">{(['stack','grid'] as const).map(value=><button type="button" key={value} disabled={locked} aria-pressed={arrangement===value} onClick={()=>{if(value!==arrangement){setArrangement(value);setPrepared(null);setNotice('')}}}>{value==='stack'?'Stacked':'Side by side'}</button>)}</div>}
  {prepared&&preview?.file===prepared&&<img className="moment-layout-final" src={preview.url} alt="Prepared layout preview"/>}
  <label>Caption (optional)<textarea value={caption} maxLength={180} disabled={locked} onChange={event=>setCaption(event.target.value)} placeholder="Add a caption…"/></label>
  {preparing&&<button type="button" className="secondary-button" onClick={cancel}>Cancel preview</button>}
  {prepared?<button type="button" className="moment-publish-button" disabled={busy||preparing||preview?.file!==prepared} onClick={()=>onShare(prepared,caption)}><span aria-live="polite" aria-atomic="true">{busy?sharingLabel:'Share Moment'}</span>{!busy&&<Check size={17}/>}</button>:<button type="button" className="moment-publish-button" disabled={locked||files.length<2} onClick={()=>void prepare()}>{preparing?'Preparing preview…':'Preview layout'}</button>}
  {notice&&<p role="alert" className="media-error">{notice}</p>}
 </div>
}
