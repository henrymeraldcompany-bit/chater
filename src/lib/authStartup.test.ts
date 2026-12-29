import {beforeEach,describe,expect,it,vi} from 'vitest'
import type {FirebaseApp} from 'firebase/app'
import {browserLocalPersistence,browserSessionPersistence,getAuth,indexedDBLocalPersistence,initializeAuth,type Auth} from 'firebase/auth'
import {initializeChaterAuth} from './authStartup'

vi.mock('firebase/auth',()=>({
 initializeAuth:vi.fn(),getAuth:vi.fn(),
 indexedDBLocalPersistence:{type:'indexed'},browserLocalPersistence:{type:'local'},browserSessionPersistence:{type:'session'}
}))

describe('Email/password mobile startup',()=>{
 const app={name:'[DEFAULT]'} as FirebaseApp,slot={name:'chater-account-slot-1'} as FirebaseApp
 const auth={currentUser:{uid:'owner'}} as Auth
 const saved={currentUser:{uid:'other'}} as Auth
 beforeEach(()=>{vi.resetAllMocks()})
 it('preserves the exact SDK persistence chain for primary and saved accounts without a popup/redirect resolver',()=>{
  vi.mocked(initializeAuth).mockReturnValueOnce(auth).mockReturnValueOnce(saved)
  expect(initializeChaterAuth(app)).toBe(auth)
  expect(initializeChaterAuth(slot)).toBe(saved)
  const deps={persistence:[indexedDBLocalPersistence,browserLocalPersistence,browserSessionPersistence]}
  expect(initializeAuth).toHaveBeenNthCalledWith(1,app,deps)
  expect(initializeAuth).toHaveBeenNthCalledWith(2,slot,deps)
  expect(getAuth).not.toHaveBeenCalled()
 })
 it('reuses an already-initialized SDK Auth instance without replacing its session',()=>{
  vi.mocked(initializeAuth).mockImplementation(()=>{throw Object.assign(new Error('existing'),{code:'auth/already-initialized'})})
  vi.mocked(getAuth).mockReturnValue(auth)
  expect(initializeChaterAuth(app)).toBe(auth)
  expect(getAuth).toHaveBeenCalledWith(app)
 })
 it('surfaces other SDK initialization errors instead of guessing an account or changing persistence',()=>{
  vi.mocked(initializeAuth).mockImplementation(()=>{throw Error('persistence failure')})
  expect(()=>initializeChaterAuth(app)).toThrow('persistence failure')
  expect(getAuth).not.toHaveBeenCalled()
 })
})
