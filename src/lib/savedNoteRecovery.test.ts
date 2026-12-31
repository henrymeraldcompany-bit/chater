import {afterEach,expect,it,vi} from 'vitest'
import {getDocFromServer,runTransaction} from 'firebase/firestore'
import {readSavedNoteRecovery,storeSavedNoteRecovery,clearSavedNoteRecovery,checkSavedNote,createSavedTextNote,type SavedNoteRecovery} from './savedNoteRecovery'
vi.mock('firebase/firestore',()=>({doc:vi.fn((...parts:unknown[])=>parts),getDocFromServer:vi.fn(),runTransaction:vi.fn(),serverTimestamp:()=> 'SERVER'}))
const row=():Extract<SavedNoteRecovery,{kind:'pending'}>=>({kind:'pending',id:'abcdefghijklmnopqrst',text:'exact note',at:Date.now()})
const db={} as never
afterEach(()=>{sessionStorage.clear();vi.clearAllMocks();vi.mocked(getDocFromServer).mockReset();vi.mocked(runTransaction).mockReset()})
it('bounds and isolates same-tab state, refuses overwriting pending identity',()=>{
 const r=row()
 expect(storeSavedNoteRecovery('alice',r)).toBe(true)
 expect(readSavedNoteRecovery('bob')).toBe(null)
 expect(storeSavedNoteRecovery('alice',{...r,text:'different'})).toBe(false)
 expect(storeSavedNoteRecovery('alice',{kind:'draft',text:'draft',at:Date.now()})).toBe(false)
 expect(clearSavedNoteRecovery('alice','different')).toBe(false)
 expect(readSavedNoteRecovery('alice')).toEqual(r)
 expect(clearSavedNoteRecovery('alice',r.id)).toBe(true)
 expect(readSavedNoteRecovery('alice')).toBe(null)
 expect(storeSavedNoteRecovery('alice',{...r,at:Date.now()-8*86400000})).toBe(false)
})
it('checks server-only exact content and does not write or treat pending local snapshots as confirmation',async()=>{
 const r=row()
 const reply=(data:unknown,exists=true,fromCache=false,hasPendingWrites=false)=>({exists:()=>exists,data:()=>data,metadata:{fromCache,hasPendingWrites}})
 vi.mocked(getDocFromServer).mockResolvedValueOnce(reply({text:r.text,createdAt:12345}) as never)
 expect(await checkSavedNote(db,'alice',r)).toBe('confirmed')
 expect(getDocFromServer).toHaveBeenCalledWith([db,'users','alice','notes',r.id])
 vi.mocked(getDocFromServer).mockResolvedValueOnce(reply({},false) as never)
 expect(await checkSavedNote(db,'alice',r)).toBe('missing')
 vi.mocked(getDocFromServer).mockResolvedValueOnce(reply({text:'wrong',createdAt:12345}) as never)
 expect(await checkSavedNote(db,'alice',r)).toBe('mismatch')
 vi.mocked(getDocFromServer).mockResolvedValueOnce(reply({text:r.text,createdAt:12345},true,false,true) as never)
 await expect(checkSavedNote(db,'alice',r)).rejects.toThrow('could not be confirmed')
 expect(runTransaction).not.toHaveBeenCalled()
})
it('requires exact attachment fields and text, and rejects text notes with attachment',async()=>{
 const a={ticketId:'ticket-one',name:'file.txt',mime:'text/plain',size:8}
 const r={...row(),id:a.ticketId,attachment:a}
 const snap=(data:unknown)=>({exists:()=>true,data:()=>data,metadata:{fromCache:false,hasPendingWrites:false}})
 vi.mocked(getDocFromServer).mockResolvedValueOnce(snap({text:r.text,createdAt:12345,attachment:a}) as never)
 expect(await checkSavedNote(db,'alice',r)).toBe('confirmed')
 vi.mocked(getDocFromServer).mockResolvedValueOnce(snap({text:r.text,createdAt:12345,attachment:{...a,size:9}}) as never)
 expect(await checkSavedNote(db,'alice',r)).toBe('mismatch')
 vi.mocked(getDocFromServer).mockResolvedValueOnce(snap({text:r.text,createdAt:12345,attachment:a}) as never)
 expect(await checkSavedNote(db,'alice',row())).toBe('mismatch')
})
it('refuses an existing text identity or a cancelled transaction before writing',async()=>{
 const set=vi.fn()
 vi.mocked(runTransaction).mockImplementation((async(_db:unknown,fn:(tx:unknown)=>Promise<void>)=>fn({get:async()=>({exists:()=>true}),set})) as never)
 await expect(createSavedTextNote(db,'alice',row())).rejects.toThrow('already exists')
 const abort=new AbortController();abort.abort()
 await expect(createSavedTextNote(db,'alice',row(),abort.signal)).rejects.toThrow('cancelled')
 expect(set).not.toHaveBeenCalled()
})
