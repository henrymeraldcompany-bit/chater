import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import type {Firestore} from 'firebase/firestore'
import GroupInvitePrivacy from './GroupInvitePrivacy'
import {InterfaceLanguageContext} from '../lib/interfaceLanguage'
import {readGroupInvitePrivacy,saveGroupInvitePrivacy} from '../lib/groupInvitePrivacy'
const f=vi.hoisted(()=>({data:new Map<string,Record<string,unknown>>(),reads:vi.fn(),writes:vi.fn(),transaction:vi.fn(),cache:false,stamp:1234}))
vi.mock('firebase/firestore',()=>{
 const snap=(path:string)=>({exists:()=>f.data.has(path),data:()=>f.data.get(path),metadata:{fromCache:f.cache,hasPendingWrites:false}})
 return {
  doc:(_db:unknown,...parts:string[])=>parts.join('/'),
  getDocFromServer:async(path:string)=>{await f.reads(path);return snap(path)},
  serverTimestamp:()=>({toMillis:()=>++f.stamp}),
  runTransaction:async(_db:unknown,callback:(tx:unknown)=>Promise<void>)=>{await f.transaction();const staged=new Map<string,Record<string,unknown>>();await callback({get:async(path:string)=>snap(path),set:(path:string,data:Record<string,unknown>)=>staged.set(path,data)});for(const [path,value] of staged){f.writes(path,value);f.data.set(path,value)}}
 }
})
const db={} as Firestore,path=(uid:string)=>'users/'+uid+'/settings/groupInvitePrivacy'
beforeEach(()=>{f.data.clear();f.cache=false;f.stamp=1234;vi.resetAllMocks();f.transaction.mockResolvedValue(undefined);f.reads.mockResolvedValue(undefined)})
afterEach(cleanup)
it('reads absent setting as existing default, saves only on explicit click and confirms server value',async()=>{
 render(<GroupInvitePrivacy db={db} uid="alice" online/>)
 const select=await screen.findByLabelText('Who can invite me to groups?')
 expect(select).toHaveValue('everyone')
 fireEvent.change(select,{target:{value:'nobody'}})
 expect(f.writes).not.toHaveBeenCalled();expect(screen.getByText('Current setting: Everyone')).toBeInTheDocument()
 fireEvent.click(screen.getByRole('button',{name:'Save invitation privacy'}))
 await screen.findByText('Invitation privacy saved.')
 expect(f.writes).toHaveBeenCalledTimes(1)
 expect(f.writes.mock.calls[0][0]).toBe(path('alice'));expect(f.data.get(path('alice'))?.mode).toBe('nobody')
 expect(screen.getByText('Current setting: Nobody')).toBeInTheDocument()
 expect(screen.getByRole('button',{name:'Save invitation privacy'})).toBeDisabled()
})
it('does not overwrite a changed setting; explicitly reloads confirmed account value',async()=>{
 render(<GroupInvitePrivacy db={db} uid="alice" online/>)
 fireEvent.change(await screen.findByLabelText('Who can invite me to groups?'),{target:{value:'nobody'}})
 f.data.set(path('alice'),{mode:'contacts',updatedAt:3000})
 fireEvent.click(screen.getByRole('button',{name:'Save invitation privacy'}))
 await screen.findByRole('alert')
 expect(f.writes).not.toHaveBeenCalled();expect(screen.queryByLabelText('Who can invite me to groups?')).not.toBeInTheDocument()
 fireEvent.click(screen.getByRole('button',{name:'Check invitation privacy again'}))
 expect(await screen.findByLabelText('Who can invite me to groups?')).toHaveValue('contacts')
})
it('unconfirmed cache or malformed values never display an enabled default; reload can recover',async()=>{
 f.cache=true
 render(<GroupInvitePrivacy db={db} uid="alice" online/>)
 expect(await screen.findByRole('alert')).toHaveTextContent('could not be confirmed')
 expect(screen.queryByLabelText('Who can invite me to groups?')).not.toBeInTheDocument()
 f.cache=false;f.data.set(path('alice'),{mode:'garbage',updatedAt:1234})
 fireEvent.click(screen.getByRole('button',{name:'Check invitation privacy again'}))
 await screen.findByRole('alert')
 expect(f.writes).not.toHaveBeenCalled()
})
it('ignores a late result after account switch and does not read when offline',async()=>{
 let resolve!:()=>void
 f.reads.mockImplementationOnce(()=>new Promise<void>(r=>{resolve=r}))
 const {rerender}=render(<GroupInvitePrivacy db={db} uid="alice" online/>)
 f.data.set(path('bob'),{mode:'contacts',updatedAt:3000})
 rerender(<GroupInvitePrivacy db={db} uid="bob" online/>)
 expect(await screen.findByLabelText('Who can invite me to groups?')).toHaveValue('contacts')
 await act(async()=>resolve())
 expect(screen.getByText('Current setting: People with an established chat')).toBeInTheDocument()
 const reads=f.reads.mock.calls.length
 rerender(<GroupInvitePrivacy db={db} uid="bob" online={false}/>)
 expect(screen.getByText('Reconnect to check invitation privacy.')).toBeInTheDocument();expect(f.reads).toHaveBeenCalledTimes(reads)
})
it('cancels an in-flight stale transaction before write and keeps independent readback scope',async()=>{
 const baseline=await readGroupInvitePrivacy(db,'alice')
 let current=true
 f.transaction.mockImplementationOnce(async()=>{current=false})
 await expect(saveGroupInvitePrivacy(db,'alice',baseline,'contacts',()=>current)).rejects.toThrow('could not be saved')
 expect(f.writes).not.toHaveBeenCalled()
})
it('supports French fixed labels without changing stored mode values',async()=>{
 render(<InterfaceLanguageContext.Provider value="fr"><GroupInvitePrivacy db={db} uid="alice" online/></InterfaceLanguageContext.Provider>)
 const select=await screen.findByLabelText('Qui peut m’inviter dans des groupes ?')
 expect(select).toHaveValue('everyone')
 fireEvent.change(select,{target:{value:'contacts'}})
 fireEvent.click(screen.getByRole('button',{name:'Enregistrer la confidentialité des invitations'}))
 await screen.findByText('Confidentialité des invitations enregistrée.')
 await waitFor(()=>expect(f.data.get(path('alice'))?.mode).toBe('contacts'))
})
