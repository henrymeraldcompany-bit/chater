import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {getAuth} from 'firebase/auth'
import {checkAttachmentStorage} from './attachmentStorageCheck'
vi.mock('./firebase',()=>({firebaseApp:{}}))
vi.mock('firebase/auth',()=>({getAuth:vi.fn()}))
const user={uid:'alice',emailVerified:true,getIdToken:vi.fn(async()=> 'fixture-token')},auth={currentUser:user as typeof user|null}
const target={uid:'alice',scope:'direct' as const,id:'alice__bob',message:'msg',ticket:'ticket'}
const network=vi.fn()
beforeEach(()=>{auth.currentUser=user;vi.mocked(getAuth).mockReturnValue(auth as never);network.mockReset();network.mockResolvedValue(Response.json({ok:true,status:'matching'}));vi.stubGlobal('fetch',network)})
afterEach(()=>vi.unstubAllGlobals())
it('uses exact scope, message and ticket with a verified current bearer and no-store',async()=>{
 const signal=new AbortController().signal
 expect(await checkAttachmentStorage(target,signal)).toBe('matching')
 const [url,options]=network.mock.calls[0];const parsed=new URL(url)
 expect(parsed.pathname).toBe('/attachment-check')
 expect(Object.fromEntries(parsed.searchParams)).toEqual({scope:'direct',id:'alice__bob',ticket:'ticket',message:'msg'})
 expect(options).toEqual({headers:{Authorization:'Bearer fixture-token'},cache:'no-store',signal})
})
it('rejects arbitrary identifiers, wrong account and already cancelled calls before reading',async()=>{
 for(const v of [{...target,id:'../private'},{...target,uid:'bob'},{...target,scope:'notes' as const,id:'different',message:undefined}])await expect(checkAttachmentStorage(v,new AbortController().signal)).rejects.toThrow()
 const op=new AbortController();op.abort();await expect(checkAttachmentStorage(target,op.signal)).rejects.toThrow()
 expect(network).not.toHaveBeenCalled()
})
it('rejects stale auth and failed HTTP without classifying missing',async()=>{
 network.mockResolvedValueOnce(new Response('',{status:404}))
 await expect(checkAttachmentStorage(target,new AbortController().signal)).rejects.toThrow()
 network.mockImplementationOnce(async()=>{auth.currentUser={...user,uid:'bob'};return Response.json({ok:true,status:'missing'})})
 await expect(checkAttachmentStorage(target,new AbortController().signal)).rejects.toThrow()
})
