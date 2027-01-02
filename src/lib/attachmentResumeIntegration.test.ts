// @vitest-environment node
import {File} from 'node:buffer'
import {webcrypto} from 'node:crypto'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {uploadPrivateAttachment} from './attachments'
import {readTabUploadResume,resumeContextKey,rememberTabUploadResume,type ResumeContext} from './tabUploadResume'
import {RESUME_PART,RESUME_WINDOW_MS} from './resumableAttachment'
const fixtures=vi.hoisted(()=>({uid:'alice',verified:true,commit:vi.fn(async()=>undefined),set:vi.fn(),ticket:0,read:vi.fn()}))
vi.mock('firebase/auth',()=>({getAuth:()=>({currentUser:{uid:fixtures.uid,emailVerified:fixtures.verified,getIdToken:async()=>fixtures.uid+'-token'}})}))
vi.mock('./firebase',()=>({firebaseApp:{},firestoreDb:{}}))
vi.mock('firebase/firestore',()=>({collection:(...p:unknown[])=>p,doc:(...p:unknown[])=>({id:p.length===1?'ticket-'+(++fixtures.ticket):p.at(-1),path:p.slice(1).join('/')}),getDocFromServer:fixtures.read,serverTimestamp:()=>0,writeBatch:()=>({set:fixtures.set,commit:fixtures.commit})}))
beforeEach(()=>{fixtures.uid='alice';fixtures.verified=true;fixtures.ticket=0})
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();vi.clearAllMocks()})
it('uses one actual attachment ticket, skips the server-confirmed first part and never completes a short/wrong attachment',async()=>{
 vi.stubGlobal('crypto',webcrypto)
 const file=new File([new Uint8Array(RESUME_PART+7)],'large.txt',{type:'text/plain'}) as unknown as globalThis.File
 const calls:{url:string;bytes:number;auth:string;hash:string}[]=[]
 let stage='empty',fail=true
 class FakeXHR{
  url='';headers:Record<string,string>={};status=200;responseText='';upload={onprogress:()=>undefined};timeout=0
  onload=()=>{};onerror=()=>{};onabort=()=>{};ontimeout=()=>{};onloadend=()=>{}
  open(_m:string,url:string){this.url=url}
  setRequestHeader(k:string,v:string){this.headers[k]=v}
  abort(){this.onabort();this.onloadend()}
  send(body?:Blob){
   calls.push({url:this.url,bytes:body?.size||0,auth:this.headers.Authorization,hash:this.headers['X-Chater-File-Sha256']})
   const temp=new URL(this.url),op=temp.pathname.split('-').at(-1),id=temp.searchParams.get('ticket')
   if(op==='first')stage='half'
   if(op==='finish'&&fail){fail=false;this.onerror();this.onloadend();return}
   if(op==='finish')stage='complete'
   this.responseText=JSON.stringify({ok:true,stage,...(stage==='complete'?{attachment:{ticketId:id,name:file.name,mime:file.type,size:file.size}}:{})})
   this.onload();this.onloadend()
  }
 }
 vi.stubGlobal('XMLHttpRequest',FakeXHR)
 const upload=()=>uploadPrivateAttachment(file,'alice','notes','alice','')
 await expect(upload()).rejects.toThrow('could not connect')
 expect(fixtures.commit).toHaveBeenCalledTimes(1)
 expect(await upload()).toMatchObject({ticketId:'ticket-1',size:file.size})
 expect(fixtures.commit).toHaveBeenCalledTimes(1)
 expect(calls.map(c=>[new URL(c.url).pathname,c.bytes])).toEqual([['/attachment-resume-status',0],['/attachment-resume-first',RESUME_PART],['/attachment-resume-finish',7],['/attachment-resume-status',0],['/attachment-resume-finish',7]])
 expect(new Set(calls.map(c=>c.hash)).size).toBe(1);expect(calls[0].hash).toMatch(/^[a-f0-9]{64}$/)
 expect(calls.every(c=>c.auth==='Bearer alice-token'&&new URL(c.url).searchParams.get('ticket')==='ticket-1')).toBe(true)
 fixtures.uid='bob';await expect(upload()).rejects.toThrow('Sign in');expect(calls.length).toBe(5)
})

// Deterministic transport-speed model: advance a synthetic clock by the exact
// request bytes/rate. This exercises the real XHR timeouts and retry path, not
// a claim about a particular carrier or the production network.
it.each([450,300])('permits a modeled %i kb/s first part and resumes only the remaining 3 MiB after interruption',async rate=>{
 vi.stubGlobal('crypto',webcrypto)
 const file=new File([new Uint8Array(8*1024*1024)],'slow.txt',{type:'text/plain'}) as unknown as globalThis.File
 const calls:{op:string;bytes:number;timeout:number;id:string|null}[]=[]
 let now=20_000,stage='empty',interrupt=true
 vi.spyOn(Date,'now').mockImplementation(()=>now)
 class ModeledXHR{
  url='';status=200;responseText='';upload:{onprogress:(event:{lengthComputable:boolean;loaded:number})=>void}={onprogress:()=>undefined};timeout=0
  onload=()=>{};onerror=()=>{};onabort=()=>{};ontimeout=()=>{};onloadend=()=>{}
  open(_m:string,url:string){this.url=url}
  setRequestHeader(){}
  send(body?:Blob){
   const u=new URL(this.url),op=u.pathname.split('-').at(-1)!,id=u.searchParams.get('ticket')
   const bytes=body?.size||0;calls.push({op,bytes,timeout:this.timeout,id})
   const elapsed=Math.ceil(bytes*8/rate)
   if(elapsed>=this.timeout){now+=this.timeout;this.ontimeout();this.onloadend();return}
   now+=elapsed
   if(op==='first')stage='half'
   if(op==='finish'&&interrupt){interrupt=false;this.onerror();this.onloadend();return}
   if(op==='finish')stage='complete'
   this.upload.onprogress({lengthComputable:true,loaded:bytes})
   this.responseText=JSON.stringify({ok:true,stage,...(stage==='complete'?{attachment:{ticketId:id,name:file.name,mime:file.type,size:file.size}}:{})})
   this.onload();this.onloadend()
  }
 }
 vi.stubGlobal('XMLHttpRequest',ModeledXHR)
 const progress:number[]=[]
 const upload=()=>uploadPrivateAttachment(file,'alice','notes','alice','',undefined,p=>progress.push(p))
 await expect(upload()).rejects.toThrow('could not connect')
 expect(calls.map(c=>[c.op,c.bytes,c.timeout])).toEqual([['status',0,120000],['first',RESUME_PART,180000],['finish',3*1024*1024,180000]])
 expect(progress).not.toContain(100)
 expect(await upload()).toMatchObject({ticketId:'ticket-1',size:file.size})
 expect(calls.slice(3).map(c=>[c.op,c.bytes])).toEqual([['status',0],['finish',3*1024*1024]])
 expect(new Set(calls.map(c=>c.id))).toEqual(new Set(['ticket-1']))
 expect(progress.at(-1)).toBe(100);expect(fixtures.commit).toHaveBeenCalledTimes(1)
})
it('times out below the adjusted boundary and never automatically resends or exceeds the original ticket window',async()=>{
 vi.stubGlobal('crypto',webcrypto)
 const file=new File([new Uint8Array(8*1024*1024)],'slower.txt',{type:'text/plain'}) as unknown as globalThis.File
 let now=40_000,rate=200,stage='empty'
 const start=now,calls:{op:string;bytes:number;timeout:number}[]=[]
 vi.spyOn(Date,'now').mockImplementation(()=>now)
 class ModeledXHR{
  url='';status=200;responseText='';upload={onprogress:()=>undefined};timeout=0
  onload=()=>{};onerror=()=>{};onabort=()=>{};ontimeout=()=>{};onloadend=()=>{}
  open(_m:string,url:string){this.url=url}
  setRequestHeader(){}
  send(body?:Blob){
   const op=new URL(this.url).pathname.split('-').at(-1)!,bytes=body?.size||0
   calls.push({op,bytes,timeout:this.timeout})
   const elapsed=Math.ceil(bytes*8/rate)
   if(elapsed>=this.timeout){now+=this.timeout;this.ontimeout();this.onloadend();return}
   now+=elapsed;if(op==='first')stage='half'
   this.responseText=JSON.stringify({ok:true,stage});this.onload();this.onloadend()
  }
 }
 vi.stubGlobal('XMLHttpRequest',ModeledXHR)
 const upload=()=>uploadPrivateAttachment(file,'alice','notes','alice','')
 await expect(upload()).rejects.toThrow(/first upload part timed out.*original upload start/)
 expect(calls).toEqual([{op:'status',bytes:0,timeout:120000},{op:'first',bytes:RESUME_PART,timeout:180000}])
 // Explicit retry at the end of the original ticket; even a faster network
 // cannot extend it. No final part, no new ticket, no further automatic retry.
 rate=450;now=start+RESUME_WINDOW_MS-1000
 await expect(upload()).rejects.toThrow(/expired.*select the file again/)
 expect(calls.slice(2)).toEqual([{op:'status',bytes:0,timeout:1000},{op:'first',bytes:RESUME_PART,timeout:1000}])
 await expect(upload()).rejects.toThrow(/expired/)
 expect(calls).toHaveLength(4);expect(fixtures.commit).toHaveBeenCalledTimes(1)
})

const noteContext:ResumeContext={uid:'alice',scope:'notes',targetUid:'alice',conversationId:''}
function memoryStorage(){
 const data=new Map<string,string>()
 return {get length(){return data.size},key:(i:number)=>[...data.keys()][i]??null,getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>data.set(k,v),removeItem:(k:string)=>data.delete(k),data}
}
const serverSnapshot=(data:unknown,cache=false)=>({exists:()=>data!==null,data:()=>data??undefined,metadata:{fromCache:cache,hasPendingWrites:false}})
it.each(['notes','direct','group'] as const)('explicitly reselects exact bytes after an interrupted %s upload; new File uses only remaining part',async scope=>{
 vi.stubGlobal('crypto',webcrypto)
 const storage=memoryStorage();vi.stubGlobal('sessionStorage',storage)
 const c:ResumeContext=scope==='notes'?noteContext:scope==='group'?{uid:'alice',scope,targetUid:'team',conversationId:'team'}:{uid:'alice',scope,targetUid:'bob',conversationId:'alice__bob'}
 const bytes=new Uint8Array(RESUME_PART+7);bytes[0]=35
 const make=()=>new File([bytes],'large.txt',{type:'text/plain'}) as unknown as globalThis.File
 let stage='empty',fail=true
 const calls:{op:string;bytes:number;id:string|null;hash:string}[]=[]
 class Xhr{
  url='';status=200;responseText='';upload={onprogress:()=>undefined};timeout=0;headers:Record<string,string>={}
  onload=()=>{};onerror=()=>{};onabort=()=>{};ontimeout=()=>{};onloadend=()=>{}
  open(_m:string,url:string){this.url=url}
  setRequestHeader(k:string,v:string){this.headers[k]=v}
  send(body?:Blob){
   const u=new URL(this.url),op=u.pathname.split('-').at(-1)!,id=u.searchParams.get('ticket')
   calls.push({op,bytes:body?.size||0,id,hash:this.headers['X-Chater-File-Sha256']})
   if(op==='first')stage='half'
   if(op==='finish'&&fail){fail=false;this.onerror();this.onloadend();return}
   if(op==='finish')stage='complete'
   this.responseText=JSON.stringify({ok:true,stage,...(stage==='complete'?{attachment:{ticketId:id,name:'large.txt',mime:'text/plain',size:bytes.length}}:{})});this.onload();this.onloadend()
  }
 }
 vi.stubGlobal('XMLHttpRequest',Xhr)
 const upload=(file:globalThis.File,resumeTicket?:string)=>uploadPrivateAttachment(file,c.uid,c.scope,c.targetUid,c.conversationId,undefined,undefined,{remember:true,resumeTicket})
 await expect(upload(make())).rejects.toThrow('could not connect')
 const record=readTabUploadResume(c)!
 expect(record.attachment.ticketId).toBe('ticket-1')
 expect(storage.data.size).toBe(1);expect([...storage.data.values()][0].length).toBeLessThan(700)
 const {attachment:a}=record
 fixtures.read.mockImplementation(async (ref:{path:string})=>ref.path.endsWith('/attachmentTickets/ticket-1')?serverSnapshot({scope:c.scope,targetUid:c.targetUid,conversationId:c.conversationId,name:a.name,mime:a.mime,size:a.size,createdAt:record.at}):ref.path==='conversations/alice__bob'?serverSnapshot({participants:['alice','bob']}):ref.path==='groups/team'?serverSnapshot({memberIds:['alice','bob']}):serverSnapshot(null))
 const wrong=new File([new Uint8Array(bytes.length)],'large.txt',{type:'text/plain'}) as unknown as globalThis.File
 await expect(upload(wrong,'ticket-1')).rejects.toThrow('differs')
 expect(calls).toHaveLength(3);expect(fixtures.read).not.toHaveBeenCalled()
 expect(await upload(make(),'ticket-1')).toMatchObject({ticketId:'ticket-1'})
 expect(calls.map(({op,bytes})=>[op,bytes])).toEqual([['status',0],['first',RESUME_PART],['finish',7],['status',0],['finish',7]])
 expect(new Set(calls.map(c=>c.id))).toEqual(new Set(['ticket-1']))
 expect(new Set(calls.map(c=>c.hash))).toEqual(new Set([record.sha256]))
 expect(fixtures.commit).toHaveBeenCalledTimes(1);expect(readTabUploadResume(c)).toBeNull();expect(storage.data.size).toBe(0)
})
it('denies forged scope, cache, existing message, expired or wrong identity before any network upload',async()=>{
 vi.stubGlobal('crypto',webcrypto);vi.stubGlobal('sessionStorage',memoryStorage())
 const file=new File([new Uint8Array(RESUME_PART+1)],'large.txt',{type:'text/plain'}) as unknown as globalThis.File
 const hash=Array.from(new Uint8Array(await webcrypto.subtle.digest('SHA-256',await file.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('')
 const row={attachment:{ticketId:'existing',name:file.name,mime:file.type,size:file.size},at:Date.now(),sha256:hash,context:resumeContextKey(noteContext)}
 expect(rememberTabUploadResume(noteContext,row)).toBe(true)
 const xhr=vi.fn();vi.stubGlobal('XMLHttpRequest',xhr)
 const run=(uid='alice')=>uploadPrivateAttachment(file,uid,'notes',uid,'',undefined,undefined,{remember:true,resumeTicket:'existing'})
 const server={scope:'notes',targetUid:'alice',conversationId:'',name:file.name,mime:file.type,size:file.size,createdAt:row.at}
 fixtures.read.mockResolvedValueOnce(serverSnapshot({...server,scope:'group'}));await expect(run()).rejects.toThrow('no longer available')
 fixtures.read.mockResolvedValueOnce(serverSnapshot(server,true));await expect(run()).rejects.toThrow('no longer available')
 fixtures.read.mockResolvedValueOnce(serverSnapshot(server)).mockResolvedValueOnce(serverSnapshot({text:'already sent'}));await expect(run()).rejects.toThrow('already has')
 fixtures.uid='bob';await expect(run()).rejects.toThrow('Sign in')
 await expect(run('bob')).rejects.toThrow('no longer available')
 fixtures.uid='alice';vi.spyOn(Date,'now').mockReturnValue(row.at+RESUME_WINDOW_MS);await expect(run()).rejects.toThrow('no longer available')
 expect(xhr).not.toHaveBeenCalled();expect(fixtures.commit).not.toHaveBeenCalled()
})
it('stopping during an unconfirmed reloaded ticket read cancels immediately and ignores the late server result',async()=>{
 vi.stubGlobal('crypto',webcrypto);vi.stubGlobal('sessionStorage',memoryStorage())
 const file=new File([new Uint8Array(RESUME_PART+1)],'large.txt',{type:'text/plain'}) as unknown as globalThis.File
 const hash=Array.from(new Uint8Array(await webcrypto.subtle.digest('SHA-256',await file.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('')
 const row={attachment:{ticketId:'existing',name:file.name,mime:file.type,size:file.size},at:Date.now(),sha256:hash,context:resumeContextKey(noteContext)}
 expect(rememberTabUploadResume(noteContext,row)).toBe(true)
 let reply!:(value:unknown)=>void
 fixtures.read.mockImplementationOnce(()=>new Promise(r=>{reply=r}))
 const xhr=vi.fn();vi.stubGlobal('XMLHttpRequest',xhr)
 const controller=new AbortController()
 const upload=uploadPrivateAttachment(file,'alice','notes','alice','',controller.signal,undefined,{remember:true,resumeTicket:'existing'})
 const rejected=expect(upload).rejects.toThrow('Upload cancelled')
 await vi.waitFor(()=>expect(fixtures.read).toHaveBeenCalledTimes(1))
 controller.abort();await rejected
 reply(serverSnapshot({scope:'notes',targetUid:'alice',conversationId:'',name:file.name,mime:file.type,size:file.size,createdAt:row.at}))
 await new Promise(r=>setTimeout(r,10))
 expect(fixtures.read).toHaveBeenCalledTimes(1);expect(xhr).not.toHaveBeenCalled();expect(readTabUploadResume(noteContext)).toEqual(row)
})
