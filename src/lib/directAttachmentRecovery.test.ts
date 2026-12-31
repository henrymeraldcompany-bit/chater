import {afterEach,expect,it,vi} from 'vitest'
import {getDocFromServer} from 'firebase/firestore'
import {readDirectAttachmentRecovery,saveDirectAttachmentRecovery,clearDirectAttachmentRecovery,clearAccountDirectAttachmentRecovery,checkDirectAttachmentRecovery} from './directAttachmentRecovery'
vi.mock('firebase/firestore',()=>({doc:vi.fn((...parts:unknown[])=>parts),getDocFromServer:vi.fn()}))
const db={} as never
const row=()=>({attachment:{ticketId:'test-ticket',name:'note.txt',mime:'text/plain',size:4},text:'Caption',at:Date.now(),replyToId:'reply'})
const snap=(d:unknown,exists=true,fromCache=false,hasPendingWrites=false)=>({exists:()=>exists,data:()=>d,metadata:{fromCache,hasPendingWrites}}) as never
const thread=()=>snap({participants:['alice','bob']})
const message=(r:ReturnType<typeof row>,overrides={})=>snap({senderId:'alice',recipientId:'bob',text:r.text,replyToId:r.replyToId,attachment:r.attachment,createdAt:12345,...overrides})
afterEach(()=>{sessionStorage.clear();vi.clearAllMocks();vi.mocked(getDocFromServer).mockReset()})
it('keeps only bounded exact metadata for this account and thread, without replacing an unresolved upload',()=>{
 const r=row();expect(saveDirectAttachmentRecovery('alice','bob',r)).toBe(true)
 expect(readDirectAttachmentRecovery('alice','bob')).toEqual(r)
 expect(readDirectAttachmentRecovery('bob','alice')).toBeNull()
 expect(readDirectAttachmentRecovery('alice','eve')).toBeNull()
 expect(saveDirectAttachmentRecovery('alice','bob',{...r,text:'changed'})).toBe(false)
 expect(clearDirectAttachmentRecovery('alice','bob','other')).toBe(false)
 expect(saveDirectAttachmentRecovery('alice','eve',{...r,at:Date.now()-8*86400000})).toBe(false)
 expect(saveDirectAttachmentRecovery('alice','eve',{...r,attachment:{...r.attachment,size:0}})).toBe(false)
 expect(saveDirectAttachmentRecovery('bob','alice',r)).toBe(true)
 clearAccountDirectAttachmentRecovery('alice')
 expect(readDirectAttachmentRecovery('alice','bob')).toBeNull()
 expect(readDirectAttachmentRecovery('bob','alice')).toEqual(r)
})
it('confirms only the exact server conversation and message, including caption, reply and full attachment metadata',async()=>{
 const r=row();vi.mocked(getDocFromServer).mockResolvedValueOnce(thread()).mockResolvedValueOnce(message(r))
 expect(await checkDirectAttachmentRecovery(db,'alice','bob',r)).toBe('confirmed')
 expect(getDocFromServer).toHaveBeenNthCalledWith(2,[db,'conversations','alice__bob','messages','att_test-ticket'])
 for(const override of [{senderId:'bob'},{recipientId:'eve'},{text:'changed'},{replyToId:'elsewhere'},{attachment:{...r.attachment,size:5}},{attachment:{...r.attachment,mime:'image/png'}},{attachment:{...r.attachment,name:'wrong'}},{deletedAt:123},{forwarded:true}, {createdAt:0}]){
  vi.mocked(getDocFromServer).mockResolvedValueOnce(thread()).mockResolvedValueOnce(message(r,override))
  expect(await checkDirectAttachmentRecovery(db,'alice','bob',r)).toBe('changed')
 }
})
it('never recreates a missing or deleted message or treats pending/cache results as confirmation',async()=>{
 const r=row()
 vi.mocked(getDocFromServer).mockResolvedValueOnce(snap(undefined,false))
 expect(await checkDirectAttachmentRecovery(db,'alice','bob',r)).toBe('missing')
 expect(getDocFromServer).toHaveBeenCalledTimes(1)
 vi.mocked(getDocFromServer).mockResolvedValueOnce(thread()).mockResolvedValueOnce(snap(undefined,false))
 expect(await checkDirectAttachmentRecovery(db,'alice','bob',r)).toBe('missing')
 vi.mocked(getDocFromServer).mockResolvedValueOnce(thread()).mockResolvedValueOnce(snap({},true,true))
 await expect(checkDirectAttachmentRecovery(db,'alice','bob',r)).rejects.toThrow('could not be confirmed')
 vi.mocked(getDocFromServer).mockResolvedValueOnce(snap({participants:['alice','eve']}))
 await expect(checkDirectAttachmentRecovery(db,'alice','bob',r)).rejects.toThrow('not available')
})
