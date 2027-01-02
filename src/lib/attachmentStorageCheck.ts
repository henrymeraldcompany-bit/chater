import {getAuth} from 'firebase/auth'
import {firebaseApp} from './firebase'
export type AttachmentStorageStatus='matching'|'missing'|'size-mismatch'
type Target={uid:string;scope:'notes'|'direct'|'group';id:string;message?:string;ticket:string}
const validId=(s:unknown):s is string=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(s)
export function parseAttachmentStorageCheck(value:unknown):AttachmentStorageStatus{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid storage check.')
 const row=value as Record<string,unknown>
 if(Object.keys(row).length!==2||row.ok!==true||!['matching','missing','size-mismatch'].includes(row.status as string))throw Error('Invalid storage check.')
 return row.status as AttachmentStorageStatus
}
export async function checkAttachmentStorage(target:Target,signal:AbortSignal):Promise<AttachmentStorageStatus>{
 const {uid,scope,id,message,ticket}=target
 if(!validId(uid)||!validId(id)||!validId(ticket)||!['notes','direct','group'].includes(scope)||scope==='notes'&&(id!==ticket||message!==undefined)||scope!=='notes'&&!validId(message))throw Error('Invalid storage check.')
 const auth=firebaseApp?getAuth(firebaseApp):null,user=auth?.currentUser
 const active=()=>!signal.aborted&&navigator.onLine!==false&&user&&auth?.currentUser===user&&user.uid===uid&&user.emailVerified===true
 if(!active())throw Error('Storage check unavailable.')
 const token=await user!.getIdToken()
 if(!active())throw Error('Storage check cancelled.')
 const query=new URLSearchParams({scope,id,ticket,...(message?{message}:{})})
 const response=await fetch('https://chater-account-deletion.henrymeraldcompany.workers.dev/attachment-check?'+query,{headers:{Authorization:'Bearer '+token},cache:'no-store',signal})
 if(!response.ok||!active())throw Error('Storage check could not be confirmed.')
 const result=parseAttachmentStorageCheck(await response.json())
 if(!active())throw Error('Storage check cancelled.')
 return result
}
