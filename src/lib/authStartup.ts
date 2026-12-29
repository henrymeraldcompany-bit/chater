import type {FirebaseApp} from 'firebase/app'
import {initializeAuth,getAuth,indexedDBLocalPersistence,browserLocalPersistence,browserSessionPersistence,type Auth} from 'firebase/auth'

// Chater signs in with email/password, not a federated popup or redirect.
// Firebase's default browser getAuth() proactively loads a cross-origin
// auth-domain iframe on mobile and Safari, before it restores the user.
// Keep the exact default SDK persistence order and app identity, omit only
// the unused resolver. No manually stored tokens or skipped verification.
// https://firebase.google.com/docs/auth/web/custom-dependencies
export function initializeChaterAuth(app:FirebaseApp):Auth {
 try{
  return initializeAuth(app,{persistence:[indexedDBLocalPersistence,browserLocalPersistence,browserSessionPersistence]})
 }catch(error){
  // If another module initialized this exact SDK app first, reuse that
  // existing instance rather than inventing a new app or losing a session.
  if((error as {code?:string})?.code==='auth/already-initialized')return getAuth(app)
  throw error
 }
}
