import {createContext} from 'react'
const prefix='chater:media-data-saver:'
export const AUTO_PREVIEW_LIMIT=1024*1024
export function browserPrefersReducedData(){
  return typeof navigator!=='undefined'&&(navigator as Navigator&{connection?:{saveData?:boolean}}).connection?.saveData===true
}
export function readDataSaver(uid:string){
  try{const stored=localStorage.getItem(prefix+uid);if(stored==='true'||stored==='false')return stored==='true'}catch{/* Storage is optional. */}
  return browserPrefersReducedData()
}
export function writeDataSaver(uid:string,enabled:boolean){
  try{localStorage.setItem(prefix+uid,String(enabled))}catch{/* Retain the in-session preference. */}
}
export function shouldAutoloadMedia(dataSaver:boolean,size:number) {
  return !dataSaver&&Number.isFinite(size)&&size>0&&size<=AUTO_PREVIEW_LIMIT
}
export const MediaDataSaverContext=createContext<boolean|null>(null)
