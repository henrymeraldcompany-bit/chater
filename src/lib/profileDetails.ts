import {doc,runTransaction,serverTimestamp,getDocFromServer,type Firestore} from 'firebase/firestore'
export type ProfileVisibility='everyone'|'contacts'|'only-me'
export type ProfileDetails={about:string;location:string;occupation:string;visibility:ProfileVisibility}
export const emptyProfileDetails:ProfileDetails={about:'',location:'',occupation:'',visibility:'everyone'}
export function profileVisibility(data:Record<string,unknown>):ProfileVisibility|null{
 const mode=data.profileDetailsVisibility
 return mode===undefined?'everyone':mode==='everyone'||mode==='contacts'||mode==='only-me'?mode:null
}
export function readProfileDetails(data:Record<string,unknown>,visibility:ProfileVisibility):ProfileDetails{
 const field=(key:string)=>typeof data[key]==='string'?data[key] as string:''
 return {about:field('about'),location:field('location'),occupation:field('occupation'),visibility}
}
const fields=(v:ProfileDetails)=>({about:v.about,location:v.location,occupation:v.occupation})
export function sameProfileDetails(a:ProfileDetails,b:ProfileDetails){return a.visibility===b.visibility&&a.about===b.about&&a.location===b.location&&a.occupation===b.occupation}
const confirmed=(s:{metadata?:{fromCache:boolean;hasPendingWrites:boolean}})=>s.metadata?.fromCache===false&&s.metadata.hasPendingWrites===false
export async function readRestrictedProfile(db:Firestore,uid:string,visibility:ProfileVisibility){
 if(visibility==='everyone')throw Error('Expected restricted profile.')
 const snap=await getDocFromServer(doc(db,'users',uid,'settings','profileDetails'))
 const data=snap.data()
 if(!confirmed(snap)||!snap.exists()||!data||data.visibility!==visibility)throw Error('Could not confirm profile details.')
 return readProfileDetails(data,visibility)
}
export async function saveProfileDetails(db:Firestore,uid:string,expected:ProfileDetails,next:ProfileDetails,active:()=>boolean){
 if(!active()||!['everyone','contacts','only-me'].includes(next.visibility)||next.about.length>160||next.location.length>60||next.occupation.length>60)throw Error('Profile details are unavailable or invalid.')
 const profile=doc(db,'users',uid),restricted=doc(db,'users',uid,'settings','profileDetails')
 await runTransaction(db,async tx=>{
  const current=await tx.get(profile),data=current.data()??{},visibility=profileVisibility(data)
  if(!visibility||!active())throw Error('Could not confirm profile details.')
  let actual=readProfileDetails(data,visibility)
  if(visibility!=='everyone'){
   const snap=await tx.get(restricted),privateData=snap.data()
   if(!snap.exists()||!privateData||privateData.visibility!==visibility)throw Error('Could not confirm private profile details.')
   actual=readProfileDetails(privateData,visibility)
  }
  if(!active()||!sameProfileDetails(actual,expected))throw Error('Profile details changed on another device. Refresh before saving.')
  if(next.visibility==='everyone'){
   tx.set(profile,{uid,...fields(next),profileDetailsVisibility:'everyone',updatedAt:serverTimestamp()},{merge:true})
   if(visibility!=='everyone')tx.delete(restricted)
  }else{
   tx.set(profile,{uid,about:'',location:'',occupation:'',profileDetailsVisibility:next.visibility,updatedAt:serverTimestamp()},{merge:true})
   tx.set(restricted,{...fields(next),visibility:next.visibility,updatedAt:serverTimestamp()})
  }
 })
}
