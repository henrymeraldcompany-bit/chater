import {getAuth} from 'firebase/auth'
import {collection,doc,getDocFromServer,getDocsFromServer,limit,query,where,type Firestore} from 'firebase/firestore'
import {activeMomentsQuery,isActiveMomentExpiry} from './activeMoments'
import {firebaseApp} from './firebase'
import {CHATER_MEDIA_BASE_URL,migratedChaterMedia,privateMomentParts} from './media'

export const MEDIA_REFERENCE_LIMIT=50
export const MEDIA_REFERENCE_KINDS=['current','mapped','publicMoment','review'] as const
export type MediaReferenceKind=typeof MEDIA_REFERENCE_KINDS[number]
type ReferenceScope='profile'|'general'|'chat'|'moment'
type Row={scanned:number;partial:boolean;counts:Record<MediaReferenceKind,number>}
export type MomentAuditScope='active'|'historical'
export type MediaReferenceAudit={profile:Row;wallpaper:Row;chats:Row;moments:Row;checkedAt:number;momentScope:MomentAuditScope;momentCutoff:number|null}
const id=(value:string)=>/^[A-Za-z0-9_-]{1,128}$/.test(value)
const confirmed=(s:{metadata:{fromCache:boolean;hasPendingWrites:boolean}})=>s.metadata.fromCache===false&&s.metadata.hasPendingWrites===false
const object=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{}
const row=(scanned:number,partial=false):Row=>({scanned,partial,counts:{current:0,mapped:0,publicMoment:0,review:0}})

/** Only classify stored identifiers. Never fetch URLs or reveal raw references. */
export function classifyMediaReference(value:unknown,uid:string,scope:ReferenceScope,recordId=''):MediaReferenceKind|null{
 if(value===undefined||value===null||value==='')return scope==='moment'?'review':null
 if(typeof value!=='string'||value.length>2048||!id(uid))return 'review'
 const privateParts=privateMomentParts(value)
 if(scope==='moment'&&privateParts&&privateParts.owner===uid&&privateParts.id===recordId)return 'current'
 try{
  const original=new URL(value)
  if(original.protocol!=='https:'||original.username||original.password||original.search||original.hash)return 'review'
  const resolved=migratedChaterMedia(value)
  const url=new URL(resolved)
  if(url.origin!==new URL(CHATER_MEDIA_BASE_URL).origin||url.protocol!=='https:'||url.search||url.hash||url.username||url.password)return 'review'
  const parts=url.pathname.split('/').map(decodeURIComponent)
  if(parts[0]!==''||parts[1]!=='media'||parts[2]!=='users'||parts[3]!==uid||parts.slice(4).some(p=>!p||!/^[-A-Za-z0-9_.%]+$/.test(p)||p.includes('..')))return 'review'
  const path=parts.slice(4)
  const matches=scope==='profile'?path.length===2&&path[0]==='profile':
   scope==='general'?path.length===3&&path[0]==='wallpapers'&&path[1]==='general':
   scope==='chat'?path.length===4&&path[0]==='wallpapers'&&path[1]==='chats'&&path[2]===recordId:
   path.length===2&&path[0]==='moments'
  if(!matches)return 'review'
  // A historical public Moment is not an authenticated private Moment,
  // even when its old identifier resolves to the current R2 service.
  if(scope==='moment')return 'publicMoment'
  return resolved===value?'current':'mapped'
 }catch{return 'review'}
}
function count(target:Row,value:unknown,uid:string,scope:ReferenceScope,recordId=''){
 const kind=classifyMediaReference(value,uid,scope,recordId)
 if(kind)target.counts[kind]++
}

/** Explicit read-only bounded owner check; no writes, media downloads or
 * cross-account queries. A failed/unconfirmed query never yields a clean audit. */
export async function checkMediaReferences(db:Firestore,uid:string,active:()=>boolean,momentScope:MomentAuditScope='active'):Promise<MediaReferenceAudit>{
 const auth=firebaseApp?getAuth(firebaseApp):null,user=auth?.currentUser
 const check=()=>{if(!active()||!id(uid)||!user||auth?.currentUser!==user||user.uid!==uid||user.emailVerified!==true)throw Error('Media check unavailable.')}
 check()
 if(momentScope!=='active'&&momentScope!=='historical')throw Error('Invalid Moment audit scope.')
 const profileSnap=await getDocFromServer(doc(db,'users',uid));check()
 const data=profileSnap.data()
 if(!confirmed(profileSnap)||!profileSnap.exists()||data?.uid!==uid)throw Error('Profile could not be confirmed.')
 const profile=row(1),wallpaper=row(1)
 count(profile,data.photoURL,uid,'profile')
 count(wallpaper,object(data.preferences).wallpaperImageUrl,uid,'general')
 const chatsSnap=await getDocsFromServer(query(collection(db,'users',uid,'chatPreferences'),limit(MEDIA_REFERENCE_LIMIT+1)));check()
 if(!confirmed(chatsSnap)||chatsSnap.docs.length>MEDIA_REFERENCE_LIMIT+1||chatsSnap.docs.some(d=>!confirmed(d)))throw Error('Chat wallpapers could not be confirmed.')
 const chats=row(Math.min(chatsSnap.docs.length,MEDIA_REFERENCE_LIMIT),chatsSnap.docs.length>MEDIA_REFERENCE_LIMIT)
 for(const d of chatsSnap.docs.slice(0,MEDIA_REFERENCE_LIMIT))count(chats,d.data().imageUrl,uid,'chat',d.id)
 const momentCutoff=momentScope==='active'?Date.now():null
 const momentsQuery=momentCutoff===null?query(collection(db,'moments'),where('uid','==',uid)):activeMomentsQuery(db,uid,momentCutoff)
 const momentsSnap=await getDocsFromServer(query(momentsQuery,limit(MEDIA_REFERENCE_LIMIT+1)));check()
 if(!confirmed(momentsSnap)||momentsSnap.docs.length>MEDIA_REFERENCE_LIMIT+1||momentsSnap.docs.some(d=>!confirmed(d)||d.data().uid!==uid||momentCutoff!==null&&!isActiveMomentExpiry(d.data().expiresAt,momentCutoff)))throw Error('Moments could not be confirmed.')
 const moments=row(Math.min(momentsSnap.docs.length,MEDIA_REFERENCE_LIMIT),momentsSnap.docs.length>MEDIA_REFERENCE_LIMIT)
 for(const d of momentsSnap.docs.slice(0,MEDIA_REFERENCE_LIMIT))count(moments,d.data().mediaUrl,uid,'moment',d.id)
 return {profile,wallpaper,chats,moments,checkedAt:Date.now(),momentScope,momentCutoff}
}
