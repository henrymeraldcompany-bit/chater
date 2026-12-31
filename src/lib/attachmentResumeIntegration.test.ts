// @vitest-environment node
import {File} from 'node:buffer'
import {webcrypto} from 'node:crypto'
import {afterEach,expect,it,vi} from 'vitest'
import {uploadPrivateAttachment} from './attachments'
import {RESUME_PART} from './resumableAttachment'
const fixtures=vi.hoisted(()=>({uid:'alice',verified:true,commit:vi.fn(async()=>undefined),set:vi.fn(),ticket:0}))
vi.mock('firebase/auth',()=>({getAuth:()=>({currentUser:{uid:fixtures.uid,emailVerified:fixtures.verified,getIdToken:async()=>fixtures.uid+'-token'}})}))
vi.mock('./firebase',()=>({firebaseApp:{},firestoreDb:{}}))
vi.mock('firebase/firestore',()=>({collection:(...p:unknown[])=>p,doc:(...p:unknown[])=>({id:p.length===1?'ticket-'+(++fixtures.ticket):p.at(-1)}),serverTimestamp:()=>0,writeBatch:()=>({set:fixtures.set,commit:fixtures.commit})}))
afterEach(()=>{vi.unstubAllGlobals();vi.clearAllMocks()})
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
