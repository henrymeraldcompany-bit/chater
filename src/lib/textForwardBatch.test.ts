import {afterEach,describe,expect,it,vi} from 'vitest'
import type {Firestore} from 'firebase/firestore'
import {createTextForwardBatch,textForwardChoices} from './textForwardBatch'
import {notifyMessageForAccount} from './callPush'
const f=vi.hoisted(()=>({store:new Map<string,Record<string,unknown>>(),serial:0,commitCount:0,failAt:0,afterCommit:undefined as undefined|(()=>void)}))
vi.mock('./callPush',()=>({notifyMessageForAccount:vi.fn()}))
vi.mock('./firebase',()=>({firestoreDb:{},firebaseApp:null}))
vi.mock('firebase/firestore',()=>({
 collection:(parent:{path:string},part:string)=>({path:parent.path+'/'+part}),
 doc:(parent:{path?:string},...parts:string[])=>{const path=parts.length?parts.join('/'):(parent.path+'/auto'+(++f.serial));return {path,id:path.split('/').at(-1)}},
 serverTimestamp:()=> 'server-time',
 runTransaction:async(_db:unknown,callback:(tx:unknown)=>Promise<unknown>)=>{
  const changes=new Map<string,Record<string,unknown>>()
  const get=async(ref:{path:string})=>({exists:()=>f.store.has(ref.path),data:()=>f.store.get(ref.path)})
  const result=await callback({get,set:(r:{path:string},data:Record<string,unknown>)=>changes.set(r.path,data),update:(r:{path:string},data:Record<string,unknown>)=>changes.set(r.path,{...f.store.get(r.path),...data})})
  if(changes.size){f.commitCount++;for(const [path,data] of changes)f.store.set(path,data);f.afterCommit?.();if(f.failAt===f.commitCount)throw Error('acknowledgement lost')}
  return result
 }
}))
const db={} as Firestore
const rows=[{id:'a',senderId:'bob',text:'First'},{id:'b',senderId:'alice',text:'Second'},{id:'c',senderId:'bob',text:'Third'}]
const selection={scope:'direct' as const,id:'alice__bob',initialId:'b',choices:rows}
const group={kind:'group' as const,id:'g',name:'Study',detail:'Group',recent:0}
function seed(){f.store.set('conversations/alice__bob',{participants:['alice','bob']});for(const row of rows)f.store.set('conversations/alice__bob/messages/'+row.id,{senderId:row.senderId,text:row.text});f.store.set('groups/g',{memberIds:['alice','cathy'],adminIds:['alice']})}
const signal=()=>new AbortController().signal
describe('multiple text message forwarding',()=>{
 afterEach(()=>{f.store.clear();f.serial=0;f.commitCount=0;f.failAt=0;f.afterCommit=undefined;vi.clearAllMocks()})
 it('limits choices to confirmed loaded plain text surrounding the original',()=>{
  const many=Array.from({length:60},(_,i)=>({id:'m'+i,senderId:'bob',text:'Message '+i}))
  const result=textForwardChoices([...many,{id:'pending',senderId:'bob',text:'No',pending:true},{id:'file',senderId:'bob',text:'Caption',attachment:{}},{id:'gone',senderId:'bob',text:'Removed',deletedAt:1}],'m5')
  expect(result.length).toBe(21);expect(result.some(row=>row.id==='m5')).toBe(true)
  expect(textForwardChoices(many,'missing')).toEqual([])
  expect(textForwardChoices([{...rows[0],deletedAt:2}],rows[0].id)).toEqual([])
 })
 it('preserves order, forward labels, correct group preview origin and no source metadata',async()=>{
  seed();const session=createTextForwardBatch(db,'alice',selection,rows,group),progress=vi.fn()
  await session.send(signal(),()=>true,progress)
  expect(session.confirmedCount()).toBe(3);expect(f.commitCount).toBe(3)
  expect(f.store.get('groups/g/messages/auto1')).toEqual({senderId:'alice',text:'First',recipientIds:['cathy'],forwarded:true,createdAt:'server-time'})
  expect(f.store.get('groups/g/messages/auto2')?.text).toBe('Second')
  expect(f.store.get('groups/g')?.lastMessageOrigin).toEqual({id:'auto3',senderId:'alice'})
  expect(progress).toHaveBeenLastCalledWith(3,3)
  expect(notifyMessageForAccount).toHaveBeenCalledTimes(3)
 })
 it('checks the exact existing ID after lost acknowledgement without duplicate rows',async()=>{
  seed();f.failAt=2;const session=createTextForwardBatch(db,'alice',selection,rows,group)
  await expect(session.send(signal(),()=>true,vi.fn())).rejects.toThrow('acknowledgement lost')
  expect(session.confirmedCount()).toBe(1);expect(f.commitCount).toBe(2)
  await session.send(signal(),()=>true,vi.fn())
  expect(session.confirmedCount()).toBe(3);expect(f.commitCount).toBe(3)
  expect([...f.store.keys()].filter(k=>k.startsWith('groups/g/messages/'))).toHaveLength(3)
 })
 it('stops on edited/retracted originals and never silently sends to new group members',async()=>{
  seed();const changed=createTextForwardBatch(db,'alice',selection,rows,group)
  f.afterCommit=()=>{f.store.set('conversations/alice__bob/messages/b',{senderId:'alice',text:'changed',editedAt:4})}
  await expect(changed.send(signal(),()=>true,vi.fn())).rejects.toThrow('selected message')
  expect(changed.confirmedCount()).toBe(1)
  seed();f.afterCommit=()=>f.store.set('groups/g',{memberIds:['alice','cathy','new'],adminIds:['alice']})
  const membership=createTextForwardBatch(db,'alice',selection,rows,group)
  await expect(membership.send(signal(),()=>true,vi.fn())).rejects.toThrow('membership changed')
  expect(membership.confirmedCount()).toBe(1)
 })
 it('uses separate direct destination rows and refuses a locally hidden choice',async()=>{
  seed();f.store.set('conversations/alice__cathy',{participants:['alice','cathy']})
  const destination={kind:'direct' as const,id:'alice__cathy',peerId:'cathy',name:'Cathy',detail:'Direct',recent:0}
  const session=createTextForwardBatch(db,'alice',selection,rows,destination)
  await expect(session.send(signal(),row=>row.id!=='b',vi.fn())).rejects.toThrow('selected message')
  expect(f.store.get('conversations/alice__cathy/messages/auto1')).toEqual({senderId:'alice',recipientId:'cathy',text:'First',forwarded:true,createdAt:'server-time'})
  expect(f.store.has('conversations/alice__cathy/messages/auto2')).toBe(false)
  expect(session.confirmedCount()).toBe(1)
 })
})
