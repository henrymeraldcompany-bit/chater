import { getApps, initializeApp } from 'firebase/app'
import {initializeChaterAuth} from './authStartup'
import { reload, signInWithEmailAndPassword, signOut, updateCurrentUser, type Auth, type User } from 'firebase/auth'

export const MAX_CHATER_ACCOUNTS=4
const SLOT_NAMES=['chater-account-slot-1','chater-account-slot-2','chater-account-slot-3'] as const
export type SavedAccount={slot:number;uid:string;email:string;name:string;photo:string}
export type AccountSlotStore={
  list:()=>Promise<SavedAccount[]>
  add:(email:string,password:string)=>Promise<void>
  switch:(slot:number)=>Promise<void>
  remove:(slot:number)=>Promise<void>
  forget:(uid:string)=>Promise<void>
}
type AccountOperations={
  signIn:(auth:Auth,email:string,password:string)=>Promise<User>
  authenticate:(user:User)=>Promise<void>
  assign:(auth:Auth,user:User)=>Promise<void>
  signOut:(auth:Auth)=>Promise<void>
}
const firebaseOperations:AccountOperations={
  signIn:async(auth,email,password)=>(await signInWithEmailAndPassword(auth,email,password)).user,
  authenticate:async user=>{await user.getIdToken(true);await reload(user);if(!user.emailVerified)throw Error('Verify this account’s email before adding it.')},
  assign:(auth,user)=>updateCurrentUser(auth,user),
  signOut:auth=>signOut(auth)
}

// A fixed three-slot pool plus the default active Firebase Auth instance.
// Firebase SDK owns each persisted session; no password or manual token storage.
export function createAccountSlotStore(active:Auth,slots:Auth[],ops:AccountOperations=firebaseOperations):AccountSlotStore {
  let tail:Promise<unknown>=Promise.resolve()
  const ready=async()=>{await Promise.all([active,...slots].map(a=>a.authStateReady()))}
  const exclusive=<T,>(fn:()=>Promise<T>):Promise<T>=>{
    const run=()=>typeof navigator!=='undefined'&&navigator.locks?navigator.locks.request('chater-account-switch',fn):fn()
    const next=tail.then(run,run);tail=next.catch(()=>undefined);return next
  }
  const list=async()=>{
    await ready()
    const seen=new Set<string>(active.currentUser?[active.currentUser.uid]:[])
    const result:SavedAccount[]=[]
    slots.forEach((slot,index)=>{
      const user=slot.currentUser
      if(!user||seen.has(user.uid))return
      seen.add(user.uid);result.push({slot:index,uid:user.uid,email:user.email||'',name:user.displayName||'Chater account',photo:user.photoURL||''})
    })
    return result
  }
  const swap=async(slot:Auth,user:User)=>{
    const previous=active.currentUser
    if(previous?.uid===user.uid)throw Error('You are already using that account.')
    await ops.authenticate(user)
    if(previous) {
      await ops.assign(slot,previous)
      try{await ops.assign(active,user)}
      catch(error){await ops.assign(slot,user).catch(()=>undefined);throw error}
    }else{
      await ops.assign(active,user)
      await ops.signOut(slot).catch(()=>undefined)
    }
  }
  return {
    list,
    add:(email,password)=>exclusive(async()=>{
      await ready()
      const before=active.currentUser
      if(!before)throw Error('Sign in to your first account before adding another.')
      const accounts=await list()
      if(accounts.length>=MAX_CHATER_ACCOUNTS-1)throw Error('You can use up to four accounts on this device.')
      // A duplicate copy of the active account can be cleared safely after
      // an abnormal interrupted switch because the default session is intact.
      const empty=slots.find(a=>!a.currentUser)||slots.find(a=>a.currentUser?.uid===before.uid)
      if(!empty)throw Error('Remove a saved account first.')
      if(empty.currentUser)await ops.signOut(empty)
      let candidate:User|undefined
      try{
        candidate=await ops.signIn(empty,email.trim(),password)
        if(candidate.uid===before.uid||accounts.some(a=>a.uid===candidate!.uid))throw Error('That account is already added. Select it from your account list.')
        if(active.currentUser?.uid!==before.uid)throw Error('The active account changed in another tab. Try again.')
        await swap(empty,candidate)
      }catch(error){
        // The previous active session remains available. Never leave an
        // unverified or duplicate newly entered session on this device.
        if(empty.currentUser?.uid===candidate?.uid)await ops.signOut(empty).catch(()=>undefined)
        throw error
      }
    }),
    switch:index=>exclusive(async()=>{
      await ready()
      const slot=slots[index],user=slot?.currentUser
      if(!slot||!user)throw Error('This account is no longer saved. Add it again.')
      await swap(slot,user)
    }),
    remove:index=>exclusive(async()=>{
      await ready()
      const slot=slots[index]
      if(!slot?.currentUser)throw Error('This saved account is already removed.')
      await ops.signOut(slot)
    }),
    forget:uid=>exclusive(async()=>{
      await ready()
      await Promise.all(slots.filter(a=>a.currentUser?.uid===uid).map(a=>ops.signOut(a)))
    })
  }
}

let store:AccountSlotStore|undefined
export function accountSlotStore(auth:Auth|null):AccountSlotStore|null {
  if(!auth?.app)return null
  if(!store){
    const slots=SLOT_NAMES.map(name=>{
      const app=getApps().find(item=>item.name===name)||initializeApp(auth.app.options,name)
      return initializeChaterAuth(app)
    })
    store=createAccountSlotStore(auth,slots)
  }
  return store
}
