import {act,cleanup,fireEvent,render,screen} from '@testing-library/react'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import ChaterCallHistory from './ChaterCallHistory'
import {startAfter,limit,onSnapshot} from 'firebase/firestore'
const listeners=vi.hoisted(()=>new Map<string,(s:unknown)=>void>())
vi.mock('../lib/firebase',()=>({firestoreDb:{}}))
vi.mock('firebase/firestore',()=>({
 collection:vi.fn((...p:unknown[])=>p),doc:vi.fn((...p:unknown[])=>p),
 where:vi.fn((...p:unknown[])=>p),documentId:()=> '__name__',startAfter:vi.fn((...p:unknown[])=>p),orderBy:vi.fn((...p:unknown[])=>p),limit:vi.fn((...p:unknown[])=>p),
 query:vi.fn((...p:unknown[])=>p),
 onSnapshot:vi.fn((ref:unknown[],_options:unknown,next:(snapshot:unknown)=>void)=>{listeners.set((ref[1] as string[])[0],next);return vi.fn()}),
 getDoc:vi.fn(async()=>({exists:()=>true,data:()=>({displayName:'Test peer',username:'peer'})}))
}))
const row=(id:string,data:Record<string,unknown>)=>({id,data:()=>data})
const snap=(docs:unknown[],fromCache=false)=>({docs,empty:!docs.length,metadata:{fromCache}})
const base={callerId:'alice',calleeId:'peer',conversationId:'alice__peer',kind:'voice',state:'ended',createdAt:Date.now()-60000,answeredAt:Date.now()-59000}
beforeEach(()=>{listeners.clear();vi.clearAllMocks()})
afterEach(cleanup)
it('does not call an empty cache an empty history and waits for both account queries',async()=>{
 render(<ChaterCallHistory uid="alice" blocked={[]} onCall={vi.fn()} onStartCall={vi.fn()}/>)
 act(()=>listeners.get('callerId')?.(snap([],true)))
 act(()=>listeners.get('calleeId')?.(snap([])))
 expect(screen.getByText('Loading recent calls…')).toBeInTheDocument()
 act(()=>listeners.get('callerId')?.(snap([])))
 expect(await screen.findByText('No recent calls')).toBeInTheDocument()
})
it('shows actual connection evidence, filters unanswered calls, and requires an explicit callback click',async()=>{
 const callback=vi.fn()
 render(<ChaterCallHistory uid="alice" blocked={[]} onCall={callback} onStartCall={vi.fn()}/>)
 act(()=>listeners.get('callerId')?.(snap([row('answered',base)])))
 act(()=>listeners.get('calleeId')?.(snap([row('unanswered',{...base,callerId:'peer',calleeId:'alice',answeredAt:undefined})])))
 expect(await screen.findByText(/Answered · connection unconfirmed/)).toBeInTheDocument()
 expect(screen.getByText(/Not answered/)).toBeInTheDocument()
 await screen.findAllByText('Test peer')
 expect(callback).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('button',{name:'Unanswered incoming'}))
 expect(screen.queryByText(/Answered · connection unconfirmed/)).not.toBeInTheDocument()
 fireEvent.click(screen.getByRole('button',{name:'Return voice call to Test peer'}))
 expect(callback).toHaveBeenCalledWith(expect.objectContaining({uid:'peer'}),'voice')
})


it('pages both directions after the exact final displayed call and refuses unconfirmed cursors',async()=>{
 render(<ChaterCallHistory uid="alice" blocked={[]} onCall={vi.fn()} onStartCall={vi.fn()}/>)
 const time=Date.now()-100_000
 const incoming=(id:string,at:number)=>row(id,{...base,callerId:'peer',calleeId:'alice',createdAt:at,answeredAt:undefined})
 const outgoing=(id:string,at:number)=>row(id,{...base,createdAt:at})
 const outbound=Array.from({length:41},(_,i)=>outgoing('out'+i,time-i*2))
 const inbound=Array.from({length:41},(_,i)=>incoming('in'+i,time-i*2-1))
 const oldListener=listeners.get('callerId')!
 act(()=>oldListener(snap(outbound,true)))
 act(()=>listeners.get('calleeId')?.(snap(inbound)))
 expect(screen.getByRole('button',{name:'Older calls'})).toBeDisabled()
 act(()=>oldListener(snap(outbound)))
 expect(screen.getByRole('button',{name:'Older calls'})).toBeEnabled()
 expect(limit).toHaveBeenCalledWith(41)
 expect(screen.getAllByRole('button',{name:/Return voice call/})).toHaveLength(40)
 // Even after a successful snapshot, losing the connection disables paging.
 act(()=>oldListener(snap([],true)))
 expect(screen.getByRole('button',{name:'Older calls'})).toBeDisabled()
 act(()=>oldListener(snap(outbound)))
 fireEvent.click(screen.getByRole('button',{name:'Older calls'}))
 expect(startAfter).toHaveBeenCalledTimes(2)
 expect(startAfter).toHaveBeenCalledWith(time-39,'in19')
 expect(screen.getByText('Loading older calls…')).toBeInTheDocument()
 // Old page's late listener cannot replace the new page.
 act(()=>oldListener(snap(outbound)))
 expect(screen.getByText('Loading older calls…')).toBeInTheDocument()
 act(()=>listeners.get('callerId')?.(snap([outgoing('tail1',time-40)])))
 act(()=>listeners.get('calleeId')?.(snap([incoming('tail2',time-41)])))
 expect(screen.getAllByRole('button',{name:/Return voice call/})).toHaveLength(2)
 expect(screen.getByText(/Page 2/)).toBeInTheDocument()
 expect(screen.queryByRole('button',{name:'Older calls'})).not.toBeInTheDocument()
 fireEvent.click(screen.getByRole('button',{name:'Back to recent calls'}))
 expect(screen.getByText('Loading recent calls…')).toBeInTheDocument()
 expect(onSnapshot).toHaveBeenCalledTimes(6)
})
