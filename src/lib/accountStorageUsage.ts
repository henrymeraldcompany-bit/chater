import { getAuth } from 'firebase/auth'
import { firebaseApp } from './firebase'

export const STORAGE_CATEGORIES=['attachments','moments','profile','wallpapers','groupAvatars','other'] as const
type Category=typeof STORAGE_CATEGORIES[number]
type Count={count:number;bytes:number}
export type AccountStorageUsage=Count&{categories:Record<Category,Count>;partial:boolean;checkedAt:number}
const endpoint='https://chater-account-deletion.henrymeraldcompany.workers.dev/storage-usage'
const integer=(value:unknown):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0
const record=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value)
export function parseAccountStorageUsage(value:unknown):AccountStorageUsage{
 if(!record(value)||value.ok!==true||value.scope!=='account-r2-prefix'||!integer(value.count)||value.count>1000||!integer(value.bytes)||
    typeof value.partial!=='boolean'||!integer(value.checkedAt)||value.checkedAt<=0||!record(value.categories))throw Error('Invalid account storage response.')
 const categories={} as Record<Category,Count>
 let count=0,bytes=0
 for(const key of STORAGE_CATEGORIES){
  const entry=value.categories[key]
  if(!record(entry)||!integer(entry.count)||!integer(entry.bytes)||entry.count>1000||(!entry.count&&entry.bytes))throw Error('Invalid account storage category.')
  categories[key]={count:entry.count,bytes:entry.bytes};count+=entry.count;bytes+=entry.bytes
 }
 if(count!==value.count||bytes!==value.bytes||!Number.isSafeInteger(bytes)||!Number.isFinite(new Date(value.checkedAt).getTime()))throw Error('Invalid account storage totals.')
 return {count,bytes,categories,partial:value.partial,checkedAt:value.checkedAt}
}
export async function fetchAccountStorageUsage(uid:string,signal:AbortSignal):Promise<AccountStorageUsage>{
 const auth=firebaseApp?getAuth(firebaseApp):null,user=auth?.currentUser
 const active=()=>!signal.aborted&&!!uid&&auth?.currentUser?.uid===uid&&auth.currentUser.emailVerified===true
 if(!user||!active())throw Error('Sign in to check storage.')
 const token=await user.getIdToken()
 if(!active())throw Error('Storage check cancelled.')
 const response=await fetch(endpoint,{headers:{Authorization:'Bearer '+token},cache:'no-store',signal})
 if(!response.ok||!active())throw Error('Account storage could not be confirmed.')
 const data=parseAccountStorageUsage(await response.json())
 if(!active())throw Error('Storage check cancelled.')
 return data
}
export function storageBytes(bytes:number){
 if(bytes<1024)return bytes+' B'
 const units=['KiB','MiB','GiB','TiB','PiB']
 let size=bytes/1024,index=0
 while(size>=1024&&index<units.length-1){size/=1024;index++}
 return (Math.floor(size*10)/10).toLocaleString(undefined,{maximumFractionDigits:1})+' '+units[index]
}
