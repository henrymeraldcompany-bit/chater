import {useEffect,useRef,useState} from 'react'
import {HardDrive} from 'lucide-react'
import {fetchAccountStorageUsage,storageBytes,STORAGE_CATEGORIES,type AccountStorageUsage as Usage} from '../lib/accountStorageUsage'
const labels={attachments:'Chat and saved files',moments:'Moments',profile:'Profile photos',wallpapers:'Chat wallpapers',groupAvatars:'Uploaded group images',other:'Other stored media'}
export default function AccountStorageUsage({uid,online}:{uid:string;online:boolean}){
 const [scanResult,setResult]=useState<{uid:string;data:Usage}|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(false)
 const result=scanResult?.uid===uid&&online?scanResult.data:null
 const operation=useRef<AbortController|null>(null)
 const owner=useRef(uid);owner.current=uid
 useEffect(()=>()=>{
  operation.current?.abort();operation.current=null
 },[])
 useEffect(()=>{
  operation.current?.abort();operation.current=null;setBusy(false);setResult(null);setError(false)
 },[uid,online])
 const cancel=()=>{operation.current?.abort();operation.current=null;setBusy(false)}
 const run=async(extended=false)=>{
  if(!uid||!online||operation.current)return
  const request=new AbortController();operation.current=request;setBusy(true);if(!extended)setResult(null);setError(false)
  try{
   const data=await fetchAccountStorageUsage(uid,request.signal,extended)
   if(operation.current===request&&owner.current===uid&&!request.signal.aborted)setResult({uid,data})
  }catch{if(operation.current===request&&owner.current===uid&&!request.signal.aborted)setError(true)}
  finally{if(operation.current===request){operation.current=null;setBusy(false)}}
 }
 return <section className="theme-settings" aria-label="Account storage">
  <div className="accent-settings-heading"><h3>Account storage</h3><HardDrive size={18} aria-hidden="true"/></div>
  <p className="accent-help">Check the actual media stored under your account. This does not download, delete or change any file.</p>
  <button type="button" className="secondary-button" disabled={busy||!online||!uid} onClick={()=>void run()}>{busy?'Checking storage…':result?'Check storage again':'Check storage usage'}</button>
  {busy&&<button type="button" className="text-button" onClick={cancel}>Cancel check</button>}
  {!online&&<p className="accent-help">Connect to the internet to check.</p>}
  {error&&<p role="alert" className="accent-help">Could not confirm account storage. Try again.</p>}
  {result&&<section role="status" aria-label="Storage usage results">
    <p><strong>{result.partial?'At least ':''}{storageBytes(result.bytes)}</strong> · {result.partial?'at least ':''}{result.count} stored object{result.count===1?'':'s'}</p>
    {result.partial&&<p className="accent-help">Partial result: more objects existed beyond this bounded check. Each category below is the amount observed, not the account total.</p>}
    {result.partial&&result.maxPages!==5&&<button type="button" className="secondary-button" disabled={busy||!online} onClick={()=>void run(true)}>Check up to 5,000 objects</button>}
    {result.maxPages===5&&<p className="accent-help">Extended check: {result.pages} of 5 metadata pages checked. {result.partial?'The scan reached its limit; more objects may exist.':'The end of the account listing was reached.'} Files may change during a scan.</p>}
    <ul className="service-diagnostics-list">{STORAGE_CATEGORIES.map(key=><li key={key}><strong>{labels[key]}</strong><span>{storageBytes(result.categories[key].bytes)} · {result.categories[key].count}</span></li>)}</ul>
    <p className="accent-help">Checked at {new Date(result.checkedAt).toLocaleString()}. This counts stored objects, including retained or unreferenced uploads, not messages or phone storage. Files owned by other members and shared group storage outside your account are excluded. It is not a billing estimate or quota.</p>
  </section>}
 </section>
}
