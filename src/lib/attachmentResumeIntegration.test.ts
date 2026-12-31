// @vitest-environment node
import {File} from 'node:buffer'
import {webcrypto} from 'node:crypto'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {uploadPrivateAttachment} from './attachments'
import {RESUME_PART,RESUME_WINDOW_MS} from './resumableAttachment'
const fixtures=vi.hoisted(()=>({uid:'alice',verified:true,commit:vi.fn(async()=>undefined),set:vi.fn(),ticket:0}))
vi.mock('firebase/auth',()=>({getAuth:()=>({currentUser:{uid:fixtures.uid,emailVerified:fixtures.verified,getIdToken:async()=>fixtures.uid+'-token'}})}))
vi.mock('./firebase',()=>({firebaseApp:{},firestoreDb:{}}))
vi.mock('firebase/firestore',()=>({collection:(...p:unknown[])=>p,doc:(...p:unknown[])=>({id:p.length===1?'ticket-'+(++fixtures.ticket):p.at(-1)}),serverTimestamp:()=>0,writeBatch:()=>({set:fixtures.set,commit:fixtures.commit})}))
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
