import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import type {Firestore} from 'firebase/firestore'
import {createMixedForwardBatch,mixedForwardChoices,type MixedForwardRow,type MixedForwardSelection} from './mixedForwardBatch'
import {fetchPrivateAttachment,uploadPrivateAttachment} from './attachments'
const f=vi.hoisted(()=>({store:new Map<string,Record<string,unknown>>(),serial:0,commits:0,failAt:0,afterCommit:undefined as undefined|(()=>void),writes:[] as string[]}))
vi.mock('./callPush',()=>({notifyMessageForAccount:vi.fn()}))
vi.mock('./attachments',()=>({ATTACHMENT_LIMIT:10485760,supportedAttachmentName:(name:string)=>/\.(txt|jpg)$/.test(name),fetchPrivateAttachment:vi.fn(),uploadPrivateAttachment:vi.fn()}))
vi.mock('firebase/firestore',()=>{
 const snapshot=(path:string)=>({exists:()=>f.store.has(path),data:()=>f.store.get(path),metadata:{fromCache:false,hasPendingWrites:false}})
 return {collection:(parent:{path?:string},...parts:string[])=>({path:[parent.path,...parts].filter(Boolean).join('/')}),
 doc:(parent:{path?:string},...parts:string[])=>{const path=parts.length?[parent.path,...parts].filter(Boolean).join('/'):(parent.path+'/auto'+(++f.serial));return {path,id:path.split('/').at(-1)}},
 getDocFromServer:async(ref:{path:string})=>snapshot(ref.path),serverTimestamp:()=> 'server-time',
 runTransaction:async(_db:unknown,callback:(tx:unknown)=>Promise<unknown>)=>{
  const changes=new Map<string,Record<string,unknown>>()
  const result=await callback({get:async(ref:{path:string})=>snapshot(ref.path),set:(r:{path:string},data:Record<string,unknown>)=>changes.set(r.path,data),update:(r:{path:string},data:Record<string,unknown>)=>changes.set(r.path,{...f.store.get(r.path),...data})})
  if(changes.size){
   f.commits++;for(const [path,data] of changes){f.store.set(path,data);if(path.includes('/messages/'))f.writes.push(path)}f.afterCommit?.()
   if(f.commits===f.failAt)throw Error('acknowledgement lost')
  }
  return result
 }}
})
const db={} as Firestore
const a={id:'a',senderId:'bob',text:'First text',kind:'text' as const}
const b={id:'b',senderId:'bob',text:'File caption',kind:'file' as const,attachment:{ticketId:'old-ticket',name:'file.txt',mime:'text/plain',size:4}}
const c={id:'c',senderId:'alice',text:'Last text',kind:'text' as const}
const rows:MixedForwardRow[]=[a,b,c]
const group={kind:'group' as const,id:'g',name:'Group',detail:'Group',recent:0}
const direct={kind:'direct' as const,id:'alice__cathy',peerId:'cathy',name:'Cathy',detail:'Direct',recent:0}
const copy={...b.attachment,ticketId:'new-ticket'}
const signal=()=>new AbortController().signal
const available=()=>true
function seed(scope:'direct'|'group'='direct'):MixedForwardSelection{
 const id=scope==='direct'?'alice__bob':'source-group',path=scope==='direct'?'conversations':'groups'
 f.store.set(path+'/'+id,scope==='direct'?{participants:['alice','bob']}:{memberIds:['alice','bob'],adminIds:['alice'],adminOnly:false})
 for(const row of rows)f.store.set(path+'/'+id+'/messages/'+row.id,{senderId:row.senderId,text:row.text,...(row.attachment?{attachment:row.attachment}:{})})
 f.store.set('groups/g',{memberIds:['alice','cathy'],adminIds:['alice'],adminOnly:false})
 f.store.set('conversations/alice__cathy',{participants:['alice','cathy']})
 return {scope,id,initialId:'b',choices:rows}
}
beforeEach(()=>{
 vi.clearAllMocks();f.store.clear();f.writes=[];f.serial=0;f.commits=0;f.failAt=0;f.afterCommit=undefined
 vi.mocked(fetchPrivateAttachment).mockResolvedValue(new Blob(['data']))
 vi.mocked(uploadPrivateAttachment).mockResolvedValue(copy)
})
afterEach(()=>vi.restoreAllMocks())
it('includes valid loaded text and media in chat order, no pending or removed rows, bounded around initial',()=>{
 const many=Array.from({length:40},(_,i)=>({...a,id:'n'+i,text:'Text '+i}))
 const choices=mixedForwardChoices([...many.slice(0,20),b,...many.slice(20),{...a,id:'gone',deletedAt:1},{...b,id:'pending',pending:true},{...b,id:'bad',attachment:{...b.attachment,size:0}}],b.id)
 expect(choices).toHaveLength(21);expect(choices.findIndex(row=>row.id===b.id)).toBe(10);expect(choices.filter(row=>row.kind==='file')).toEqual([b])
 expect(mixedForwardChoices([a,b],'missing')).toEqual([])
 expect(mixedForwardChoices([{...b,deletedAt:1}],b.id)).toEqual([])
})
it.each([['direct',group],['group',direct]] as const)('uses actual text transactions and private copy for mixed %s source; lost acknowledgement rechecks exact ID',async(scope,destination)=>{
 const source=seed(scope),ordered=[c,b,a]
 const session=createMixedForwardBatch(db,'alice',source,ordered,destination)
 expect(fetchPrivateAttachment).not.toHaveBeenCalled();expect(f.commits).toBe(0)
 f.failAt=2
 const progress=vi.fn(),s=signal()
 await expect(session.send(s,available,progress)).rejects.toThrow('acknowledgement lost')
 expect(session.confirmedCount()).toBe(1);expect(session.hasPrepared()).toBe(true)
 const prefix=destination.kind==='group'?'groups/g':'conversations/alice__cathy'
 expect(f.writes).toEqual([prefix+'/messages/auto1',prefix+'/messages/att_new-ticket'])
 await session.send(signal(),available,progress)
 expect(session.confirmedCount()).toBe(3);expect(f.writes).toEqual([prefix+'/messages/auto1',prefix+'/messages/att_new-ticket',prefix+'/messages/auto2'])
 expect(f.commits).toBe(3);expect(fetchPrivateAttachment).toHaveBeenCalledTimes(1);expect(uploadPrivateAttachment).toHaveBeenCalledTimes(1)
 expect(fetchPrivateAttachment).toHaveBeenCalledWith(scope,source.id,'b',s,'alice')
 const uploaded=vi.mocked(uploadPrivateAttachment).mock.calls[0][0]
 expect(uploaded.name).toBe(b.attachment.name);expect(uploaded.size).toBe(4)
 const copied=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=reject;reader.readAsText(uploaded)})
 expect(copied).toBe('data')
 const destRows=f.writes.map(path=>f.store.get(path))
 expect(destRows.map(d=>d?.text)).toEqual(['First text','File caption','Last text'])
 expect(destRows[1]?.attachment).toEqual(copy)
 expect(destRows.every(d=>d?.senderId==='alice'&&d.forwarded===true&&!('replyToId' in d)&&!('sourceId' in d))).toBe(true)
 expect(JSON.stringify(destRows)).not.toContain('old-ticket')
 expect(progress).toHaveBeenLastCalledWith(3,3,'Confirmed',false)
})
it('freezes group membership across a text-to-file boundary and stops before download',async()=>{
 const source=seed(),session=createMixedForwardBatch(db,'alice',source,rows,group)
 f.afterCommit=()=>f.store.set('groups/g',{memberIds:['alice','cathy','new'],adminIds:['alice'],adminOnly:false})
 await expect(session.send(signal(),available,vi.fn())).rejects.toThrow('membership changed')
 expect(session.confirmedCount()).toBe(1);expect(fetchPrivateAttachment).not.toHaveBeenCalled();expect(f.writes).toHaveLength(1)
})
it('freezes group membership across file-to-text, denies changed or locally hidden remaining originals',async()=>{
 const source=seed(),session=createMixedForwardBatch(db,'alice',source,[b,c],group)
 f.afterCommit=()=>f.store.set('groups/g',{memberIds:['alice','cathy','new'],adminIds:['alice'],adminOnly:false})
 await expect(session.send(signal(),available,vi.fn())).rejects.toThrow('membership changed')
 expect(session.confirmedCount()).toBe(1);expect(f.writes).toHaveLength(1)
 f.store.set('groups/g',{memberIds:['alice','cathy'],adminIds:['alice'],adminOnly:false});f.afterCommit=undefined
 await expect(session.send(signal(),row=>row.id!=='c',vi.fn())).rejects.toThrow('selected message')
 f.store.set('conversations/alice__bob/messages/c',{senderId:'alice',text:'Different'})
 await expect(session.send(signal(),available,vi.fn())).rejects.toThrow('selected message')
 expect(f.writes).toHaveLength(1)
})
it('rejects duplicate, unselected or altered choice, and never promises stop during text commit',async()=>{
 const source=seed()
 expect(()=>createMixedForwardBatch(db,'alice',source,[a,a],group)).toThrow(/five available/)
 expect(()=>createMixedForwardBatch(db,'alice',source,[{...a,text:'changed'}],group)).toThrow(/five available/)
 const session=createMixedForwardBatch(db,'alice',source,[a],group)
 await session.send(signal(),available,(_done,_total,_status,stop)=>expect(stop).toBe(false))
 expect(session.canStop()).toBe(false)
})
