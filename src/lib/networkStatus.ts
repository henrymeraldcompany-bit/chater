import {useEffect,useState} from 'react'

// Browser reachability is a hint, not a request to the messaging service.
export function useOnlineStatus(){
 const [online,setOnline]=useState(()=>navigator.onLine!==false)
 useEffect(()=>{
  const refresh=()=>setOnline(navigator.onLine!==false)
  window.addEventListener('online',refresh);window.addEventListener('offline',refresh);refresh()
  return()=>{window.removeEventListener('online',refresh);window.removeEventListener('offline',refresh)}
 },[])
 return online
}
