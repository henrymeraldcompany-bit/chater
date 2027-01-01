import {collection,doc,getDocFromServer,getDocsFromServer,limit,query,where,type Firestore,type QuerySnapshot} from 'firebase/firestore'

export const CLOSURE_GROUP_CHECK_LIMIT=100
export const CLOSURE_CHECK_WINDOW_MS=60_000
type GroupData=Record<string,unknown>
type Readiness={closing:boolean;checked:number;partial:boolean;transferNames:string[];transferCount:number;soleOwnerCount:number;memberCount:number;startedAt:number}
export const isConfirmedClosureSnapshot=(s:{metadata:{fromCache:boolean;hasPendingWrites:boolean}})=>s.metadata?.fromCache===false&&s.metadata?.hasPendingWrites===false
const validId=(id:unknown):id is string=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(id)

/** Reject ambiguous or locally modified membership before any destructive step. */
export function classifyClosureGroups(snapshot:QuerySnapshot,uid:string){
 if(!validId(uid)||!isConfirmedClosureSnapshot(snapshot))throw Error('Group membership could not be confirmed. Try again when connected.')
 const ids=new Set<string>()
 return snapshot.docs.map(row=>{
  const data=row.data() as GroupData
  const memberIds=data.memberIds
  if(!isConfirmedClosureSnapshot(row)||!validId(row.id)||ids.has(row.id)||!validId(data.ownerId)||!Array.isArray(memberIds)||!memberIds.every(validId)||new Set(memberIds).size!==memberIds.length||!memberIds.includes(uid)||!memberIds.includes(data.ownerId))throw Error('Group membership could not be confirmed. Try again when connected.')
  ids.add(row.id)
  return {row,kind:data.ownerId!==uid?'member':memberIds.length>1?'transfer':'soleOwner',name:typeof data.name==='string'&&data.name.trim()?data.name.trim().slice(0,80):'Unnamed group'} as const
 })
}

/** User-requested read-only preview. It never unlocks or performs deletion. */
export async function checkAccountClosureReadiness(db:Firestore,uid:string,active:()=>boolean):Promise<Readiness>{
 const startedAt=Date.now()
 const ensure=()=>{if(!active()||!validId(uid))throw Error('Account changed. Reopen Account settings.')}
 ensure()
 const closure=await getDocFromServer(doc(db,'accountClosures',uid));ensure()
 if(!isConfirmedClosureSnapshot(closure))throw Error('Account status could not be confirmed.')
 if(closure.exists())return {closing:true,checked:0,partial:false,transferNames:[],transferCount:0,soleOwnerCount:0,memberCount:0,startedAt}
 const membership=await getDocsFromServer(query(collection(db,'groups'),where('memberIds','array-contains',uid),limit(CLOSURE_GROUP_CHECK_LIMIT+1)));ensure()
 const classified=classifyClosureGroups(membership,uid)
 if(classified.length>CLOSURE_GROUP_CHECK_LIMIT+1)throw Error('Group check exceeded its limit.')
 const sample=classified.slice(0,CLOSURE_GROUP_CHECK_LIMIT)
 const transfers=sample.filter(g=>g.kind==='transfer')
 return {closing:false,checked:sample.length,partial:classified.length>CLOSURE_GROUP_CHECK_LIMIT,transferNames:transfers.slice(0,10).map(g=>g.name),transferCount:transfers.length,soleOwnerCount:sample.filter(g=>g.kind==='soleOwner').length,memberCount:sample.filter(g=>g.kind==='member').length,startedAt}
}
