import {beforeEach,expect,it,vi} from 'vitest'
import {getDocFromServer,Timestamp} from 'firebase/firestore'
import {fetchPrivateAttachment} from './attachments'
import {encryptMediaArchive} from './mediaArchive'
import {fetchChatExportPrivacy} from './recentChatExport'
import {fetchGroupExportPrivacy} from './recentGroupExport'
import {prepareMediaArchive,type MediaArchiveContext,type MediaArchiveTarget} from './mediaArchiveExport'
const auth=vi.hoisted(()=>({currentUser:{uid:'a',emailVerified:true}}))
vi.mock('firebase/auth',()=>({getAuth:()=>auth}))
vi.mock('./firebase',()=>({firebaseApp:{}}))
vi.mock('firebase/firestore',async actual=>({Timestamp:(await actual<typeof import('firebase/firestore')>()).Timestamp,doc:vi.fn((...parts:unknown[])=>parts),getDocFromServer:vi.fn()}))
vi.mock('./attachments',()=>({fetchPrivateAttachment:vi.fn()}))
vi.mock('./mediaArchive',()=>({encryptMediaArchive:vi.fn(),validateMediaArchiveSelection:vi.fn(),wipeArchivedFiles:vi.fn()}))
vi.mock('./recentChatExport',()=>({fetchChatExportPrivacy:vi.fn()}))
vi.mock('./recentGroupExport',()=>({fetchGroupExportPrivacy:vi.fn()}))
const direct:MediaArchiveContext={db:{} as never,scope:'direct',uid:'a',peer:'b',id:'a__b'}
const group:MediaArchiveContext={db:{} as never,scope:'group',uid:'a',id:'g'}
const item:MediaArchiveTarget={id:'m1',senderId:'b',attachment:{ticketId:'ticket1',name:'file.jpg',mime:'image/jpeg',size:3}}
const stamp=Timestamp.fromMillis(123456)
const snap=(extra:Record<string,unknown>={},meta={fromCache:false,hasPendingWrites:false})=>({id:item.id,exists:()=>true,metadata:meta,data:()=>({senderId:'b',recipientId:'a',attachment:item.attachment,createdAt:stamp,...extra})}) as never
const run=(context=direct,visible=()=>true)=>prepareMediaArchive(context,[item],'long separate passphrase',new AbortController().signal,visible,()=>{})
beforeEach(()=>{
 vi.clearAllMocks();localStorage.clear();auth.currentUser.uid='a';auth.currentUser.emailVerified=true
 vi.mocked(fetchChatExportPrivacy).mockResolvedValue({hiddenIds:[],clearBefore:0})
 vi.mocked(fetchGroupExportPrivacy).mockResolvedValue({memberIds:['a','b'],groupName:'G',hiddenIds:[]})
 vi.mocked(getDocFromServer).mockResolvedValue(snap())
 vi.mocked(fetchPrivateAttachment).mockResolvedValue({size:3,arrayBuffer:async()=>Uint8Array.of(1,2,3).buffer} as Blob)
 vi.mocked(encryptMediaArchive).mockResolvedValue(Uint8Array.of(8))
})
it('reads exact selected direct and group messages, checks server visibility before and after encryption',async()=>{
 expect(await run()).toEqual(Uint8Array.of(8))
 expect(fetchPrivateAttachment).toHaveBeenCalledWith('direct','a__b','m1',expect.any(AbortSignal),'a')
 expect(getDocFromServer).toHaveBeenCalledTimes(2);expect(fetchChatExportPrivacy).toHaveBeenCalledTimes(4)
 expect(encryptMediaArchive).toHaveBeenCalledWith([{name:'file.jpg',bytes:Uint8Array.of(1,2,3)}],'long separate passphrase',expect.any(AbortSignal))
 expect(await run(group)).toEqual(Uint8Array.of(8))
 expect(fetchPrivateAttachment).toHaveBeenLastCalledWith('group','g','m1',expect.any(AbortSignal),'a')
})
it('denies hidden, cleared, pending, changed metadata, wrong recipients and retracted messages before any download',async()=>{
 for(const row of [snap({deletedAt:stamp}),snap({recipientId:'c'}),snap({attachment:{...item.attachment,size:4}}),snap({},{fromCache:false,hasPendingWrites:true})]){
  vi.mocked(getDocFromServer).mockResolvedValueOnce(row)
  await expect(run()).rejects.toThrow()
 }
 vi.mocked(fetchChatExportPrivacy).mockResolvedValueOnce({hiddenIds:['m1'],clearBefore:0})
 await expect(run()).rejects.toThrow()
 vi.mocked(fetchChatExportPrivacy).mockResolvedValueOnce({hiddenIds:[],clearBefore:123456})
 await expect(run()).rejects.toThrow()
 localStorage.setItem('chater:hidden-pending:a:direct_a__b','["m1"]')
 await expect(run()).rejects.toThrow()
 expect(fetchPrivateAttachment).not.toHaveBeenCalled()
})
it('withholds completed encrypted output after access, identity or server visibility changes',async()=>{
 vi.mocked(fetchChatExportPrivacy).mockResolvedValueOnce({hiddenIds:[],clearBefore:0}).mockResolvedValueOnce({hiddenIds:[],clearBefore:0}).mockResolvedValueOnce({hiddenIds:['m1'],clearBefore:0})
 await expect(run()).rejects.toThrow()
 expect(encryptMediaArchive).toHaveBeenCalledTimes(1)
 vi.mocked(encryptMediaArchive).mockImplementationOnce(async()=>{auth.currentUser.uid='other';return Uint8Array.of(8)})
 await expect(run()).rejects.toThrow()
})
