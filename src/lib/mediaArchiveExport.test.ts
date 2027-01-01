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

const notes:MediaArchiveContext={db:{} as never,uid:'a',id:'a',scope:'notes'}
const saved:MediaArchiveTarget={id:'saved-ticket',senderId:'a',attachment:{ticketId:'saved-ticket',name:'saved.txt',mime:'text/plain',size:3}}
const noteSnap=(extra:Record<string,unknown>={},metadata={fromCache:false,hasPendingWrites:false},exists=true)=>({id:saved.id,exists:()=>exists,metadata,data:()=>({text:'private caption',createdAt:stamp,attachment:saved.attachment,...extra})}) as never
const saveRun=(context=notes,targets=[saved],visible=()=>true)=>prepareMediaArchive(context,targets,'long separate passphrase',new AbortController().signal,visible,()=>{})
it('backs up only immutable owner notes, using the exact notes download route and existing archive format',async()=>{
 vi.mocked(getDocFromServer).mockResolvedValue(noteSnap())
 expect(await saveRun()).toEqual(Uint8Array.of(8))
 expect(getDocFromServer).toHaveBeenCalledTimes(2)
 expect(getDocFromServer).toHaveBeenCalledWith([notes.db,'users','a','notes',saved.id])
 expect(fetchPrivateAttachment).toHaveBeenCalledWith('notes',saved.id,undefined,expect.any(AbortSignal),'a')
 expect(fetchChatExportPrivacy).not.toHaveBeenCalled();expect(fetchGroupExportPrivacy).not.toHaveBeenCalled()
 expect(encryptMediaArchive).toHaveBeenCalledWith([{name:'saved.txt',bytes:Uint8Array.of(1,2,3)}],'long separate passphrase',expect.any(AbortSignal))
})
it('rejects other owner, mismatched note identity and noncurrent/invalid records before fetching',async()=>{
 for(const [context,targets] of [[{...notes,id:'other'},[saved]],[notes,[{...saved,senderId:'other'}]],[notes,[{...saved,id:'wrong'}]],[{...notes,peer:'b'},[saved]]] as [MediaArchiveContext,MediaArchiveTarget[]][]){
  await expect(saveRun(context,targets)).rejects.toThrow()
 }
 expect(getDocFromServer).not.toHaveBeenCalled()
 for(const record of [noteSnap({},undefined,false),noteSnap({createdAt:0}),noteSnap({text:null}),noteSnap({deletedAt:stamp}),noteSnap({attachment:{...saved.attachment,size:4}}),noteSnap({attachment:{...saved.attachment,ticketId:'other'}}),noteSnap({},{fromCache:true,hasPendingWrites:false}),noteSnap({},{fromCache:false,hasPendingWrites:true})]){
  vi.mocked(getDocFromServer).mockResolvedValueOnce(record)
  await expect(saveRun()).rejects.toThrow()
 }
 expect(fetchPrivateAttachment).not.toHaveBeenCalled()
})
it('does not return encrypted saved output if the note disappears, account changes, or file size mismatches',async()=>{
 vi.mocked(getDocFromServer).mockResolvedValueOnce(noteSnap()).mockResolvedValueOnce(noteSnap({},undefined,false))
 await expect(saveRun()).rejects.toThrow()
 expect(encryptMediaArchive).toHaveBeenCalledTimes(1)
 vi.mocked(getDocFromServer).mockResolvedValue(noteSnap())
 vi.mocked(encryptMediaArchive).mockImplementationOnce(async()=>{auth.currentUser.uid='other';return Uint8Array.of(8)})
 await expect(saveRun()).rejects.toThrow()
 auth.currentUser.uid='a'
 vi.mocked(fetchPrivateAttachment).mockResolvedValueOnce({size:2,arrayBuffer:async()=>new ArrayBuffer(2)} as Blob)
 await expect(saveRun()).rejects.toThrow()
 expect(encryptMediaArchive).toHaveBeenCalledTimes(2)
})
