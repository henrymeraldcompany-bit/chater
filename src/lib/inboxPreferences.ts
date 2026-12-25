export type Organization = {favorite?:boolean;pinned?:boolean;archived?:boolean}
export type InboxPreference = Organization & {readAt?:number;forceUnread?:boolean}
export type InboxPreferences = Record<string,InboxPreference>
export const organizationFields=['favorite','pinned','archived'] as const
export function organization(value:unknown):Organization {
 const result:Organization={}
 if(value&&typeof value==='object')for(const key of organizationFields){
  const field=(value as Record<string,unknown>)[key]
  if(typeof field==='boolean')result[key]=field
 }
 return result
}
export function mergeOrganization(local:InboxPreference|undefined,remote:unknown):InboxPreference {
 const {readAt,forceUnread}=local||{}
 return {readAt,forceUnread,...organization(remote)}
}
export function loadInbox(uid:string|null):InboxPreferences {
 if(!uid)return {}
 try {
  const value:unknown=JSON.parse(localStorage.getItem('chater:inbox:'+uid)||'{}')
  if(!value||typeof value!=='object'||Array.isArray(value))return {}
  return Object.fromEntries(Object.entries(value).filter(([id,v])=>id!==uid&&id.length>0&&id.length<=128&&!id.includes('/')&&v&&typeof v==='object').map(([id,v])=>[id,{...organization(v),...((typeof v.readAt==='number'&&Number.isFinite(v.readAt))?{readAt:v.readAt}:{}),...(typeof v.forceUnread==='boolean'?{forceUnread:v.forceUnread}:{})}]))
 }catch{return {}}
}
export function saveInbox(uid:string|null,prefs:InboxPreferences){
 if(uid)try{localStorage.setItem('chater:inbox:'+uid,JSON.stringify(prefs))}catch{/* A cache is optional. */}
}
