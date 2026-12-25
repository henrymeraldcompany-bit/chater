import {describe,expect,it,vi} from 'vitest'
import {createAccountSlotStore,MAX_CHATER_ACCOUNTS} from './accountSlots'
import type {Auth,User} from 'firebase/auth'
const user=(uid:string,verified=true)=>({uid,email:uid+'@example.test',displayName:uid,photoURL:null,emailVerified:verified}) as User
const auth=(u:User|null)=>({currentUser:u,authStateReady:async()=>undefined}) as unknown as Auth
function fixture(){
 const active=auth(user('alice')),slots=[auth(null),auth(null),auth(null)]
 const replace=(a:Auth,u:User|null)=>Object.assign(a,{currentUser:u})
 const ops={signIn:vi.fn(async(a:Auth,email:string)=>{const u=user(email.split('@')[0],!email.startsWith('unverified'));replace(a,u);return u}),authenticate:vi.fn(async(u:User)=>{if(!u.emailVerified)throw Error('Verify email')}),assign:vi.fn(async(a:Auth,u:User)=>{replace(a,u)}),signOut:vi.fn(async(a:Auth)=>{replace(a,null)})}
 return {active,slots,ops,store:createAccountSlotStore(active,slots,ops)}
}
describe('Account switching',()=>{
 it('keeps up to four unique accounts and switches without a password again',async()=>{
  const {active,store,ops}=fixture()
  await store.add('bob@example.test','password')
  expect(active.currentUser?.uid).toBe('bob')
  await store.add('cathy@example.test','password')
  await store.add('david@example.test','password')
  expect((await store.list()).length+1).toBe(MAX_CHATER_ACCOUNTS)
  await expect(store.add('fifth@example.test','password')).rejects.toThrow('four')
  const bob=(await store.list()).find(a=>a.uid==='bob')!
  const previousSignIns=ops.signIn.mock.calls.length
  await store.switch(bob.slot)
  expect(active.currentUser?.uid).toBe('bob')
  expect(ops.signIn.mock.calls.length).toBe(previousSignIns)
  expect((await store.list()).map(a=>a.uid)).toEqual(expect.arrayContaining(['alice','cathy','david']))
 })
 it('rejects duplicate or unverified accounts without changing the current user',async()=>{
  const {active,store}=fixture()
  await expect(store.add('alice@example.test','password')).rejects.toThrow('already added')
  await expect(store.add('unverified@example.test','password')).rejects.toThrow('Verify')
  expect(active.currentUser?.uid).toBe('alice')
  expect(await store.list()).toEqual([])
 })
 it('removes only the chosen saved session and preserves the active account',async()=>{
  const {active,store}=fixture()
  await store.add('bob@example.test','password')
  const alice=(await store.list())[0]
  await store.remove(alice.slot)
  expect(await store.list()).toEqual([])
  expect(active.currentUser?.uid).toBe('bob')
 })
 it('restores the selected slot when activation fails',async()=>{
  const {active,store,ops}=fixture()
  await store.add('bob@example.test','password')
  const alice=(await store.list())[0]
  ops.assign.mockImplementationOnce(async(a,u)=>{Object.assign(a,{currentUser:u})}).mockRejectedValueOnce(Error('network'))
  await expect(store.switch(alice.slot)).rejects.toThrow('network')
  expect(active.currentUser?.uid).toBe('bob')
  expect((await store.list())[0].uid).toBe('alice')
 })
})
