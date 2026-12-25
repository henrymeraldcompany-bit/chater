import {act,cleanup,fireEvent,render,screen} from '@testing-library/react'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import ChaterCallHistory from './ChaterCallHistory'
const listeners=vi.hoisted(()=>new Map<string,(s:unknown)=>void>())
vi.mock('../lib/firebase',()=>({firestoreDb:{}}))
vi.mock('firebase/firestore',()=>({
 collection:vi.fn((...p:unknown[])=>p),doc:vi.fn((...p:unknown[])=>p),
 where:vi.fn((...p:unknown[])=>p),orderBy:vi.fn((...p:unknown[])=>p),limit:vi.fn((...p:unknown[])=>p),
 query:vi.fn((...p:unknown[])=>p),
 onSnapshot:vi.fn((ref:unknown[],_options:unknown,next:(snapshot:unknown)=>void)=>{listeners.set((ref[1] as string[])[0],next);return vi.fn()}),
 getDoc:vi.fn(async()=>({exists:()=>true,data:()=>({displayName:'Test peer',username:'peer'})}))
}))
const row=(id:string,data:Record<string,unknown>)=>({id,data:()=>data})
const snap=(docs:unknown[],fromCache=false)=>({docs,empty:!docs.length,metadata:{fromCache}})
const base={callerId:'alice',calleeId:'peer',conversationId:'alice__peer',kind:'voice',state:'ended',createdAt:Date.now()-60000,answeredAt:Date.now()-59000}
beforeEach(()=>listeners.clear())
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
