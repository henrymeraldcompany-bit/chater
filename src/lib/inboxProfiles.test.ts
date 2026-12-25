import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {createInboxProfileCache,clearInboxProfileCache} from './inboxProfiles'
beforeEach(()=>{localStorage.clear();vi.useFakeTimers()})
afterEach(()=>vi.useRealTimers())
it('deduplicates contact and chat profile reads, persists only public labels, and isolates accounts',async()=>{
 const read=vi.fn(async()=>({username:'test_peer',displayName:'Test Peer',photoURL:'https://example.test/photo.jpg',lastMessageText:'secret private message',email:'private@example.test'}))
 const cache=createInboxProfileCache('account-a',read,()=>1000)
 await Promise.all([cache.load('peer'),cache.load('peer')])
 expect(read).toHaveBeenCalledTimes(1)
 vi.advanceTimersByTime(200)
 const raw=localStorage.getItem('chater:inbox-public-profiles:account-a')!
 expect(raw).toContain('Test Peer');expect(raw).not.toContain('private message');expect(raw).not.toContain('private@example.test')
 const warm=createInboxProfileCache('account-a',read,()=>2000)
 expect(warm.peek('peer')?.displayName).toBe('Test Peer')
 await warm.load('peer');expect(read).toHaveBeenCalledTimes(1)
 expect(createInboxProfileCache('account-b',read,()=>2000).peek('peer')).toBeNull()
 clearInboxProfileCache('account-a')
 expect(localStorage.getItem('chater:inbox-public-profiles:account-a')).toBeNull()
})
it('uses previously seen public labels immediately but refreshes stale ones in the background',async()=>{
 const read=vi.fn(async()=>({username:'peer',displayName:'Original'}))
 const first=createInboxProfileCache('account-a',read,()=>1000);await first.load('peer');vi.advanceTimersByTime(200)
 let complete:(v:Record<string,unknown>)=>void=()=>undefined
 const second=createInboxProfileCache('account-a',()=>new Promise(resolve=>{complete=resolve}),()=>180000)
 expect(second.peek('peer')?.displayName).toBe('Original')
 const loading=second.load('peer');expect(second.peek('peer')?.displayName).toBe('Original')
 complete({username:'peer',displayName:'New Name'});await loading
 expect(second.peek('peer')?.displayName).toBe('New Name')
 second.dispose();clearInboxProfileCache('account-a');vi.advanceTimersByTime(200)
 expect(localStorage.getItem('chater:inbox-public-profiles:account-a')).toBeNull()
})
