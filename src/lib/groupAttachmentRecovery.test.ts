import {afterEach,expect,it,vi} from 'vitest'
import {getDocFromServer} from 'firebase/firestore'
import {readGroupAttachmentRecovery,saveGroupAttachmentRecovery,clearGroupAttachmentRecovery,retainGroupAttachmentRecoveries,clearAccountGroupAttachmentRecoveries,checkGroupAttachmentRecovery} from './groupAttachmentRecovery'
vi.mock('firebase/firestore',()=>({doc:vi.fn((...parts:unknown[])=>parts),getDocFromServer:vi.fn()}))
const db={} as never
const row=()=>({attachment:{ticketId:'fixture-ticket',name:'qa.txt',mime:'text/plain',size:4},text:'For @bobby',at:Date.now(),members:['alice','bob','carol'],replyToId:'reply',mentions:[{handle:'bobby',uid:'bob'}]})
const snap=(data:unknown,exists=true,fromCache=false,hasPendingWrites=false)=>({data:()=>data,exists:()=>exists,metadata:{fromCache,hasPendingWrites}}) as never
const parent=()=>snap({memberIds:['alice','carol','newbie'],adminOnly:true,adminIds:['newbie']})
const message=(r:ReturnType<typeof row>,changes={})=>snap({senderId:'alice',text:r.text,replyToId:r.replyToId,attachment:r.attachment,recipientIds:['carol','bob'],mentionBindings:r.mentions,createdAt:12345,...changes})
afterEach(()=>{sessionStorage.clear();vi.clearAllMocks();vi.mocked(getDocFromServer).mockReset()})
it('isolates by account and group; retains only current confirmed memberships and exact identity',()=>{
 const r=row()
 expect(saveGroupAttachmentRecovery('alice','g',r)).toBe(true)
 expect(readGroupAttachmentRecovery('alice','g')).toEqual(r)
 expect(readGroupAttachmentRecovery('bob','g')).toBeNull()
 expect(saveGroupAttachmentRecovery('alice','g',{...r,members:['alice','bob']})).toBe(false)
 expect(saveGroupAttachmentRecovery('alice','g',{...r,mentions:[{handle:'bobby',uid:'carol'}]})).toBe(false)
 expect(clearGroupAttachmentRecovery('alice','g','bad-ticket')).toBe(false)
 expect(saveGroupAttachmentRecovery('alice','g2',{...r,at:Date.now()-8*86400000})).toBe(false)
 expect(saveGroupAttachmentRecovery('alice','g2',{...r,members:['alice','alice','bob']})).toBe(false)
 expect(saveGroupAttachmentRecovery('alice','g2',r)).toBe(true)
 expect(saveGroupAttachmentRecovery('carol','g',r)).toBe(true)
 retainGroupAttachmentRecoveries('alice',new Set(['g2']))
 expect(readGroupAttachmentRecovery('alice','g')).toBeNull()
 expect(readGroupAttachmentRecovery('alice','g2')).toEqual(r)
 clearAccountGroupAttachmentRecoveries('alice')
 expect(readGroupAttachmentRecovery('alice','g2')).toBeNull()
 expect(readGroupAttachmentRecovery('carol','g')).toEqual(r)
})
it('confirms original recipients and bound mentions, even after current group permissions or other membership change',async()=>{
 const r=row()
 vi.mocked(getDocFromServer).mockResolvedValueOnce(parent()).mockResolvedValueOnce(message(r))
 expect(await checkGroupAttachmentRecovery(db,'alice','g',r)).toBe('confirmed')
 expect(getDocFromServer).toHaveBeenNthCalledWith(2,[db,'groups','g','messages','att_fixture-ticket'])
 for(const changes of [{recipientIds:['carol','newbie']},{recipientIds:['bob','bob']},{mentionBindings:[{handle:'bobby',uid:'carol'}]},{mentionBindings:[]},{text:'edited'},{replyToId:'wrong'},{senderId:'bob'},{attachment:{...r.attachment,name:'changed'}},{deletedAt:123},{forwarded:true},{createdAt:0}]){
  vi.mocked(getDocFromServer).mockResolvedValueOnce(parent()).mockResolvedValueOnce(message(r,changes))
  expect(await checkGroupAttachmentRecovery(db,'alice','g',r)).toBe('changed')
 }
})
it('rejects unconfirmed group access, missing records, pending and cached writes without any send',async()=>{
 const r=row()
 vi.mocked(getDocFromServer).mockResolvedValueOnce(snap({memberIds:['bob']}))
 await expect(checkGroupAttachmentRecovery(db,'alice','g',r)).rejects.toThrow('no longer available')
 expect(getDocFromServer).toHaveBeenCalledTimes(1)
 vi.mocked(getDocFromServer).mockResolvedValueOnce(parent()).mockResolvedValueOnce(snap(undefined,false))
 expect(await checkGroupAttachmentRecovery(db,'alice','g',r)).toBe('missing')
 vi.mocked(getDocFromServer).mockResolvedValueOnce(parent()).mockResolvedValueOnce(snap({},true,false,true))
 await expect(checkGroupAttachmentRecovery(db,'alice','g',r)).rejects.toThrow('could not be confirmed')
 vi.mocked(getDocFromServer).mockResolvedValueOnce(snap({memberIds:['alice']},true,true))
 await expect(checkGroupAttachmentRecovery(db,'alice','g',r)).rejects.toThrow('could not be confirmed')
})
