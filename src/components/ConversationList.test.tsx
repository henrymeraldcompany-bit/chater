import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getDoc, onSnapshot } from 'firebase/firestore'
import ConversationList from './ConversationList'

vi.mock('../lib/firebase', () => ({ firestoreDb: {} }))

vi.mock('firebase/firestore', () => ({
  collection: vi.fn((...parts: string[]) => ({ path: parts.slice(1).join('/') })),
  doc: vi.fn((...parts: string[]) => ({ path: parts.slice(1).join('/') })),
  getDoc: vi.fn(),
  onSnapshot: vi.fn(),
  query: vi.fn((reference: unknown) => reference),
  where: vi.fn(() => ({}))
}))

describe('ConversationList saved contacts', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
  })

  afterEach(() => {
    cleanup()
  })

  it('shows saved contacts in Chats and opens a direct conversation when tapped', async () => {
    const contactProfile = {
      uid: 'ada-user',
      username: 'ada_lovelace',
      displayName: 'Ada Lovelace',
      photoURL: 'https://media.example/ada.jpg'
    }
    vi.mocked(getDoc).mockResolvedValue({
      exists: () => true,
      data: () => contactProfile
    } as never)
    vi.mocked(onSnapshot).mockImplementation(((reference: { path: string }, _options:unknown, next: (snapshot: { docs: Array<{ id: string; data: () => Record<string, unknown> }> }) => void) => {
      void _options
      if (reference.path === 'conversations') {
        next({ docs: [] })
      } else {
        next({ docs: [{ id: 'ada-user', data: () => ({ uid: 'ada-user' }) }] })
      }
      return vi.fn()
    }) as never)

    const onOpen = vi.fn()
    render(
      <ConversationList
        userId="signed-in-user"
        search=""
        onOpen={onOpen}
        onStartConversation={vi.fn()}
        onFindPeople={vi.fn()}
      />
    )

    const contactRow = await screen.findByRole('button', { name: 'Open conversation with Ada Lovelace' })
    expect(contactRow).toBeInTheDocument()
    expect(contactRow).toHaveTextContent('Start chatting')
    expect(contactRow.querySelector('img')).toHaveAttribute('src', contactProfile.photoURL)

    fireEvent.click(contactRow)
    await waitFor(() => expect(onOpen).toHaveBeenCalledWith({
      uid: 'ada-user',
      username: 'ada_lovelace',
      displayName: 'Ada Lovelace',
      photoURL: 'https://media.example/ada.jpg'
    }))
  })

  it('shows unread conversations and correctly filters favorites and archived chats', async () => {
    vi.mocked(getDoc).mockResolvedValue({exists:()=>true,data:()=>({displayName:'Ada Lovelace',username:'ada',photoURL:''})} as never)
    vi.mocked(onSnapshot).mockImplementation(((reference:{path:string},_options:unknown,next:(s:unknown)=>void)=>{
      void _options
      next({docs:reference.path==='conversations'?[{id:'thread',data:()=>({participants:['signed-in-user','ada-user'],lastMessageText:'Incoming',lastMessageSenderId:'ada-user',lastMessageAt:Date.now()})}]:[]})
      return vi.fn()
    }) as never)
    const props={userId:'signed-in-user',search:'',onOpen:vi.fn(),onStartConversation:vi.fn(),onFindPeople:vi.fn()}
    const view=render(<ConversationList {...props} filter="Unread"/>)
    await screen.findByRole('button',{name:'Open conversation with Ada Lovelace'})
    expect(screen.getByLabelText('Unread')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'Chat options for Ada Lovelace'}))
    fireEvent.click(screen.getByRole('menuitem',{name:'Add to favorites'}))
    view.rerender(<ConversationList {...props} filter="Favorites"/>)
    expect(screen.getByRole('button',{name:'Open conversation with Ada Lovelace'})).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'Chat options for Ada Lovelace'}))
    fireEvent.click(screen.getByRole('menuitem',{name:'Archive chat'}))
    expect(screen.queryByRole('button',{name:'Open conversation with Ada Lovelace'})).not.toBeInTheDocument()
    view.rerender(<ConversationList {...props} filter="Archived"/>)
    expect(screen.getByRole('button',{name:'Open conversation with Ada Lovelace'})).toBeInTheDocument()
  })

  it('does not list a saved contact twice when a conversation already exists', async () => {
    const contactProfile = {
      uid: 'ada-user',
      username: 'ada_lovelace',
      displayName: 'Ada Lovelace',
      photoURL: ''
    }
    vi.mocked(getDoc).mockResolvedValue({
      exists: () => true,
      data: () => contactProfile
    } as never)
    vi.mocked(onSnapshot).mockImplementation(((reference: { path: string }, _options:unknown, next: (snapshot: { docs: Array<{ id: string; data: () => Record<string, unknown> }> }) => void) => {
      void _options
      if (reference.path === 'conversations') {
        next({ docs: [{
          id: 'conversation-id',
          data: () => ({
            participants: ['signed-in-user', 'ada-user'],
            lastMessageText: 'Hello',
            lastMessageSenderId: 'signed-in-user',
            lastMessageAt: 1
          })
        }] })
      } else {
        next({ docs: [{ id: 'ada-user', data: () => ({ uid: 'ada-user' }) }] })
      }
      return vi.fn()
    }) as never)

    render(
      <ConversationList
        userId="signed-in-user"
        search=""
        onOpen={vi.fn()}
        onStartConversation={vi.fn()}
        onFindPeople={vi.fn()}
      />
    )

    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: 'Open conversation with Ada Lovelace' })).toHaveLength(1)
      expect(screen.getByText('You: Hello')).toBeInTheDocument()
    })
  })
  it('renders authorized chats immediately without waiting for a slow profile and shares profile requests',async()=>{
    let complete:(v:unknown)=>void=()=>undefined
    vi.mocked(getDoc).mockImplementation(()=>new Promise(resolve=>{complete=resolve}) as never)
    const now=Date.now()
    vi.mocked(onSnapshot).mockImplementation(((reference:{path:string},options:unknown,next:(s:unknown)=>void)=>{
      void options
      next({docs:reference.path==='conversations'?[{id:'thread',data:()=>({participants:['signed-in-user','peer'],lastMessageText:'Already delivered',lastMessageSenderId:'peer',lastMessageAt:now})}]:[{id:'peer',data:()=>({uid:'peer'})}]})
      return vi.fn()
    }) as never)
    localStorage.setItem('chater:inbox-public-profiles:signed-in-user',JSON.stringify([{at:now-180000,profile:{uid:'peer',username:'peer_user',displayName:'Cached Peer',photoURL:''}}]))
    render(<ConversationList userId="signed-in-user" search="" onOpen={vi.fn()} onStartConversation={vi.fn()} onFindPeople={vi.fn()}/>)
    expect(screen.getByRole('button',{name:'Open conversation with Cached Peer'})).toHaveTextContent('Already delivered')
    expect(getDoc).toHaveBeenCalledTimes(1)
    complete({exists:()=>true,data:()=>({username:'peer_user',displayName:'Updated Peer'})})
    expect(await screen.findByRole('button',{name:'Open conversation with Updated Peer'})).toBeInTheDocument()
  })
})
