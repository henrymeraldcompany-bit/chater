import {InterfaceLanguageContext} from '../lib/interfaceLanguage'
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,describe,expect,it,vi} from 'vitest'
import AccountSwitcher from './AccountSwitcher'
import type {AccountSlotStore} from '../lib/accountSlots'
import type {User} from 'firebase/auth'
const active={uid:'alice',email:'alice@example.test',displayName:'Alice',photoURL:null} as User
const saved={slot:0,uid:'bob',email:'bob@example.test',name:'Bob',photo:''}
const makeStore=(accounts=[saved]):AccountSlotStore=>({list:vi.fn(async()=>accounts),add:vi.fn(async()=>undefined),switch:vi.fn(async()=>undefined),remove:vi.fn(async()=>undefined),forget:vi.fn(async()=>undefined)})
afterEach(cleanup)
describe('Account settings switcher',()=>{
 it('shows the current and saved accounts and switches without asking for a password',async()=>{
  const store=makeStore()
  render(<AccountSwitcher user={active} store={store} onChange={fn=>fn()}/>)
  expect(screen.getByText('Active')).toBeInTheDocument()
  fireEvent.click(await screen.findByRole('button',{name:'Switch to Bob'}))
  await waitFor(()=>expect(store.switch).toHaveBeenCalledWith(0))
 })
 it('adds a new verified sign-in through an explicit email and password form',async()=>{
  const store=makeStore()
  render(<AccountSwitcher user={active} store={store} onChange={fn=>fn()}/>)
  fireEvent.click(await screen.findByRole('button',{name:'Add account'}))
  fireEvent.change(screen.getByLabelText('Email address'),{target:{value:'new@example.test'}})
  fireEvent.change(screen.getByLabelText('Password'),{target:{value:'qa-password'}})
  expect(store.add).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'Add and switch'}))
  await waitFor(()=>expect(store.add).toHaveBeenCalledWith('new@example.test','qa-password'))
  await waitFor(()=>expect(screen.getByLabelText('Password')).toHaveValue(''))
 })
 it('does not offer a fifth account',async()=>{
  const store=makeStore([saved,{...saved,slot:1,uid:'cathy',name:'Cathy'},{...saved,slot:2,uid:'david',name:'David'}])
  render(<AccountSwitcher user={active} store={store} onChange={fn=>fn()}/>)
  await screen.findByText(/Account limit reached/)
  expect(screen.queryByRole('button',{name:'Add account'})).not.toBeInTheDocument()
 })
})

it('changes language without touching identities, drafts or saved sessions',async()=>{
 const store=makeStore(),onChange=vi.fn(async(fn:()=>Promise<void>)=>fn())
 const view=render(<InterfaceLanguageContext.Provider value="fr"><AccountSwitcher user={active} store={store} onChange={onChange}/></InterfaceLanguageContext.Provider>)
 expect(await screen.findByRole('button',{name:'Passer au compte Bob'})).toBeInTheDocument()
 expect(screen.getByText('alice@example.test')).toBeInTheDocument()
 fireEvent.click(screen.getByRole('button',{name:'Ajouter un compte'}))
 fireEvent.change(screen.getByLabelText('Adresse e-mail'),{target:{value:'new@example.test'}})
 fireEvent.change(screen.getByLabelText('Mot de passe'),{target:{value:'not-a-real-password'}})
 view.rerender(<InterfaceLanguageContext.Provider value="en"><AccountSwitcher user={active} store={store} onChange={onChange}/></InterfaceLanguageContext.Provider>)
 expect(screen.getByLabelText('Email address')).toHaveValue('new@example.test')
 expect(screen.getByLabelText('Password')).toHaveValue('not-a-real-password')
 expect(onChange).not.toHaveBeenCalled();expect(store.add).not.toHaveBeenCalled();expect(store.remove).not.toHaveBeenCalled()
})
