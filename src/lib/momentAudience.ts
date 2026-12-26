export type MomentAudienceMode='contacts'|'except'|'only'
export type MomentAudience={mode:MomentAudienceMode;peerUids:string[]}
export const MOMENT_AUDIENCE_MAX=100
export const defaultMomentAudience=():MomentAudience=>({mode:'contacts',peerUids:[]})
export function readMomentAudience(data:unknown,uid:string):MomentAudience{
 if(data===undefined)return defaultMomentAudience()
 if(!data||typeof data!=='object')throw Error('Moment privacy settings are unavailable.')
 const {mode,peerUids}=data as Partial<MomentAudience>
 if((mode!=='contacts'&&mode!=='except'&&mode!=='only')||!Array.isArray(peerUids)||peerUids.length>MOMENT_AUDIENCE_MAX||
  new Set(peerUids).size!==peerUids.length||peerUids.some(peer=>typeof peer!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(peer)||peer===uid)||
  (mode==='contacts'&&peerUids.length))throw Error('Moment privacy settings are unavailable.')
 return {mode,peerUids:[...peerUids].sort()}
}
export function audienceEqual(a:MomentAudience,b:MomentAudience){
 return a.mode===b.mode&&a.peerUids.length===b.peerUids.length&&a.peerUids.every(peer=>b.peerUids.includes(peer))
}
