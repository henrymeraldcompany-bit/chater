import {InterfaceLanguageContext} from "../lib/interfaceLanguage"
import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import ChaterCallHistory from './ChaterCallHistory'
import {startAfter,limit,onSnapshot,Timestamp,where,runTransaction} from 'firebase/firestore'
const listeners=vi.hoisted(()=>new Map<string,(s:unknown)=>void>())
const txSet=vi.hoisted(()=>vi.fn())
const hiddenRows=vi.hoisted(()=>new Set<string>())
vi.mock('../lib/firebase',()=>({firestoreDb:{}}))
vi.mock('firebase/firestore',()=>({
 collection:vi.fn((...p:unknown[])=>p),doc:vi.fn((...p:unknown[])=>p),
 where:vi.fn((...p:unknown[])=>p),documentId:()=> '__name__',startAfter:vi.fn((...p:unknown[])=>p),orderBy:vi.fn((...p:unknown[])=>p),limit:vi.fn((...p:unknown[])=>p),
 query:vi.fn((...p:unknown[])=>p),
 onSnapshot:vi.fn((ref:unknown[],_options:unknown,next:(snapshot:unknown)=>void)=>{
  if(ref.at(-1)==='callHistory'){
   listeners.set('preference',next);next({exists:()=>false,metadata:{fromCache:false,hasPendingWrites:false}})
  }else if(JSON.stringify(ref[0]).includes('hiddenCalls')){
   const ids=(ref[1] as [string,string,string[]])[2]
   listeners.set('hidden:'+ids.join(','),next);next({docs:ids.filter(id=>hiddenRows.has(id)).map(id=>({id})),metadata:{fromCache:false,hasPendingWrites:false}})
  }else listeners.set((ref[1] as string[])[0],next)
  return vi.fn()
 }),
 Timestamp:class Timestamp{constructor(public seconds:number,public nanoseconds:number){} isEqual(other:{seconds:number;nanoseconds:number}){return this.seconds===other.seconds&&this.nanoseconds===other.nanoseconds}},
 serverTimestamp:()=> 'SERVER_TIME',runTransaction:vi.fn(async(_db,fn)=>fn({get:vi.fn(async(ref:unknown[])=>ref[1]==='calls'?{exists:():boolean=>true,id:ref.at(-1),data:()=>({callerId:'alice',calleeId:'peer',conversationId:'alice__peer',kind:'voice',state:'ended',createdAt:1000})}:{exists:():boolean=>false}),set:txSet})),
 getDoc:vi.fn(async()=>({exists:()=>true,data:()=>({displayName:'Test peer',username:'peer'})}))
}))
const row=(id:string,data:Record<string,unknown>)=>({id,data:()=>data})
const snap=(docs:unknown[],fromCache=false)=>({docs,empty:!docs.length,metadata:{fromCache}})
const base={callerId:'alice',calleeId:'peer',conversationId:'alice__peer',kind:'voice',state:'ended',createdAt:Date.now()-60000,answeredAt:Date.now()-59000}
beforeEach(()=>{listeners.clear();hiddenRows.clear();vi.clearAllMocks()})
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
 await waitFor(()=>expect(screen.getByRole('button',{name:'Older calls'})).toBeDisabled())
 act(()=>oldListener(snap(outbound)))
 expect(screen.getByRole('button',{name:'Older calls'})).toBeEnabled()
 expect(limit).toHaveBeenCalledWith(41)
 expect(screen.getAllByRole('button',{name:/Return voice call/})).toHaveLength(40)
 // Even after a successful snapshot, losing the connection disables paging.
 act(()=>oldListener(snap([],true)))
 await waitFor(()=>expect(screen.getByRole('button',{name:'Older calls'})).toBeDisabled())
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
 expect(vi.mocked(onSnapshot).mock.calls.filter(c=>!JSON.stringify(c[0]).includes('hiddenCalls'))).toHaveLength(7)
})


it('clears only a private server-time preference after confirmation and resets both history queries when confirmed',async()=>{
 render(<ChaterCallHistory uid="alice" blocked={[]} onCall={vi.fn()} onStartCall={vi.fn()}/>)
 const before=Date.now()-60000
 act(()=>listeners.get('callerId')?.(snap([row('old',{...base,createdAt:before})])))
 act(()=>listeners.get('calleeId')?.(snap([])))
 fireEvent.click(screen.getByRole('button',{name:'Clear call history'}))
 expect(screen.getByText(/does not erase shared call records/)).toBeInTheDocument()
 fireEvent.click(screen.getByRole('button',{name:'Cancel'}))
 expect(txSet).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('button',{name:'Clear call history'}))
 fireEvent.click(screen.getByRole('button',{name:'Clear for me'}))
 await screen.findByText(/Waiting for the confirmed history update/)
 expect(txSet).toHaveBeenCalledTimes(1)
 expect(txSet).toHaveBeenCalledWith([{},'users','alice','settings','callHistory'],{clearedThrough:'SERVER_TIME'})
 expect(screen.queryByText(/Answered · connection unconfirmed/)).not.toBeInTheDocument()
 const cutoff=new Timestamp(Math.floor(Date.now()/1000),123456789)
 act(()=>listeners.get('preference')?.({exists:()=>true,data:()=>({clearedThrough:cutoff}),metadata:{fromCache:false,hasPendingWrites:true}}))
 expect(screen.queryByText('Call history cleared for your account.')).not.toBeInTheDocument()
 act(()=>listeners.get('preference')?.({exists:()=>true,data:()=>({clearedThrough:cutoff}),metadata:{fromCache:false,hasPendingWrites:false}}))
 expect(await screen.findByText('Call history cleared for your account.')).toBeInTheDocument()
 expect(where).toHaveBeenCalledWith('createdAt','>',cutoff)
 act(()=>listeners.get('callerId')?.(snap([])))
 act(()=>listeners.get('calleeId')?.(snap([])))
 expect(await screen.findByText('No recent calls')).toBeInTheDocument()
 act(()=>listeners.get('calleeId')?.(snap([row('new',{...base,callerId:'peer',calleeId:'alice',createdAt:Date.now()+1000})])))
 expect(await screen.findByText(/Incoming · Voice/)).toBeInTheDocument()
})

it('disables clearing on an unconfirmed preference and leaves old history intact on transaction failure',async()=>{
 vi.mocked(runTransaction).mockRejectedValueOnce(new Error('offline'))
 render(<ChaterCallHistory uid="alice" blocked={[]} onCall={vi.fn()} onStartCall={vi.fn()}/>)
 act(()=>listeners.get('callerId')?.(snap([row('old',base)])))
 act(()=>listeners.get('calleeId')?.(snap([])))
 act(()=>listeners.get('preference')?.({exists:()=>false,metadata:{fromCache:true,hasPendingWrites:false}}))
 expect(screen.getByRole('button',{name:'Clear call history'})).toBeDisabled()
 const priorCaller=listeners.get('callerId'),priorCallee=listeners.get('calleeId')
 act(()=>listeners.get('preference')?.({exists:()=>false,metadata:{fromCache:false,hasPendingWrites:false}}))
 fireEvent.click(screen.getByRole('button',{name:'Clear call history'}))
 fireEvent.click(screen.getByRole('button',{name:'Clear for me'}))
 expect(await screen.findByText(/Could not clear history/)).toBeInTheDocument()
 // The failed write remounts history. Wait for both new live listeners
 // instead of accidentally delivering synthetic snapshots to disposed ones.
 await waitFor(()=>{expect(listeners.get('callerId')).not.toBe(priorCaller);expect(listeners.get('calleeId')).not.toBe(priorCallee)})
 act(()=>listeners.get('callerId')?.(snap([row('old',base)])))
 act(()=>listeners.get('calleeId')?.(snap([])))
 expect(await screen.findByText(/Answered · connection unconfirmed/)).toBeInTheDocument()
 expect(txSet).not.toHaveBeenCalled()
})

it('hides only confirmed terminal calls from this account and keeps paging over the original boundary',async()=>{
 const {unmount}=render(<ChaterCallHistory uid="alice" blocked={[]} onCall={vi.fn()} onStartCall={vi.fn()}/>)
 const time=Date.now()-60000
 const outgoing=row('finished',{...base,createdAt:time})
 const ringing=row('active',{...base,state:'ringing',createdAt:time+1000})
 act(()=>listeners.get('callerId')?.(snap([ringing,outgoing])))
 act(()=>listeners.get('calleeId')?.(snap([])))
 const remove=await screen.findByRole('button',{name:/Remove outgoing voice call/})
 expect(screen.getAllByRole('button',{name:/Remove outgoing/})).toHaveLength(1)
 expect(where).toHaveBeenCalledWith('__name__','in',['active','finished'])
 fireEvent.click(remove);fireEvent.click(screen.getByRole('button',{name:'Cancel'}))
 expect(txSet).not.toHaveBeenCalled()
 fireEvent.click(remove);fireEvent.click(screen.getByRole('button',{name:'Remove for me'}))
 await screen.findByText('Waiting for the confirmed history update…')
 expect(txSet).toHaveBeenCalledWith([{},'users','alice','hiddenCalls','finished'],{hiddenAt:'SERVER_TIME'})
 hiddenRows.add('finished')
 act(()=>listeners.get('hidden:active,finished')?.({docs:[{id:'finished'}],metadata:{fromCache:false,hasPendingWrites:false}}))
 expect(await screen.findByText('Call removed from your history on all devices.')).toBeInTheDocument()
 expect(screen.queryByRole('button',{name:/Remove outgoing/})).not.toBeInTheDocument()
 expect(screen.getByText(/Ringing/)).toBeInTheDocument()
 unmount()
 render(<ChaterCallHistory uid="alice" blocked={[]} onCall={vi.fn()} onStartCall={vi.fn()}/>)
 act(()=>listeners.get('callerId')?.(snap([ringing,outgoing])))
 act(()=>listeners.get('calleeId')?.(snap([])))
 await screen.findByText(/Ringing/)
 expect(screen.queryByText(/Answered · connection unconfirmed/)).not.toBeInTheDocument()
})
it('waits for server markers and never flashes a cached or pending hidden entry',async()=>{
 render(<ChaterCallHistory uid="alice" blocked={[]} onCall={vi.fn()} onStartCall={vi.fn()}/>)
 hiddenRows.add('old')
 act(()=>listeners.get('callerId')?.(snap([row('old',base)])))
 act(()=>listeners.get('calleeId')?.(snap([])))
 await screen.findByText('No visible calls on this page.')
 act(()=>listeners.get('hidden:old')?.({docs:[],metadata:{fromCache:true,hasPendingWrites:false}}))
 expect(screen.getByText('Verifying your private call history…')).toBeInTheDocument()
 expect(screen.queryByText(/Answered · connection unconfirmed/)).not.toBeInTheDocument()
 act(()=>listeners.get('hidden:old')?.({docs:[],metadata:{fromCache:false,hasPendingWrites:true}}))
 expect(screen.queryByText(/Answered · connection unconfirmed/)).not.toBeInTheDocument()
 act(()=>listeners.get('hidden:old')?.({docs:[{id:'old'}],metadata:{fromCache:false,hasPendingWrites:false}}))
 expect(await screen.findByText('No visible calls on this page.')).toBeInTheDocument()
})

it('localizes the history and confirmation without changing the actual unanswered predicate or callback contact',async()=>{
 const callback=vi.fn()
 const node=<ChaterCallHistory uid="alice" blocked={[]} onCall={callback} onStartCall={vi.fn()}/>
 const view=render(<InterfaceLanguageContext.Provider value="fr">{node}</InterfaceLanguageContext.Provider>)
 act(()=>listeners.get('callerId')?.(snap([row('answered',base)])))
 act(()=>listeners.get('calleeId')?.(snap([row('unanswered',{...base,callerId:'peer',calleeId:'alice',answeredAt:undefined})])))
 await screen.findByText(/Décroché · connexion non confirmée/)
 expect(screen.getByText(/Entrant · Vocal · Sans réponse/)).toBeInTheDocument()
 fireEvent.click(screen.getByRole('button',{name:'Entrants sans réponse'}))
 expect(screen.queryByText(/Décroché · connexion non confirmée/)).not.toBeInTheDocument()
 await screen.findByText('Test peer')
 expect(callback).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('button',{name:'Rappeler en vocal Test peer'}))
 expect(callback).toHaveBeenCalledWith(expect.objectContaining({uid:'peer'}),'voice')
 fireEvent.click(screen.getByRole('button',{name:'Effacer l’historique d’appels'}))
 expect(screen.getByText('Effacer votre historique d’appels ?')).toBeInTheDocument()
 fireEvent.click(screen.getByRole('button',{name:'Annuler'}))
 expect(txSet).not.toHaveBeenCalled()
 view.rerender(<InterfaceLanguageContext.Provider value="en">{node}</InterfaceLanguageContext.Provider>)
 expect(screen.getByRole('button',{name:'Unanswered incoming'})).toHaveAttribute('aria-pressed','true')
 expect(screen.getByText(/Incoming · Voice · Not answered/)).toBeInTheDocument()
})
