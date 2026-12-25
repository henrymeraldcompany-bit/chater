import {useEffect,useState} from 'react'
import {RefreshCcw,X} from 'lucide-react'
import {watchAppUpdates} from '../lib/appUpdate'
export default function AppUpdateNotice(){
 const [ready,setReady]=useState(false)
 useEffect(()=>{
  if(!import.meta.env.PROD||!('serviceWorker' in navigator))return
  return watchAppUpdates({serviceWorker:navigator.serviceWorker,documentTarget:document,windowTarget:window,onReady:()=>setReady(true)})
 },[])
 if(!ready)return null
 return <aside className="app-update-notice" role="status"><RefreshCcw size={19}/><div><strong>Chater update ready</strong><small>Refresh when you're finished chatting or calling.</small></div><button type="button" className="secondary-button" onClick={()=>window.location.reload()}>Refresh</button><button type="button" className="icon-button" aria-label="Dismiss update notice" onClick={()=>setReady(false)}><X size={18}/></button></aside>
}
