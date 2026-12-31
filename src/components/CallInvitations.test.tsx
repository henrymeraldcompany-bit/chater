import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,expect,it,vi} from 'vitest'
import {CallInvitations,ReceivedCallInvitation} from './CallInvitations'
import {loadOwnCallInvitation,loadReceivedCallInvitation,replaceCallInvitation,callLinkFromHash,readCallInvitation} from '../lib/callInvitations'
vi.mock('../lib/firebase',()=>({firestoreDb:{}}))
vi.mock('../lib/callInvitations',async original=>({...await original<typeof import('../lib/callInvitations')>(),loadOwnCallInvitation:vi.fn(),loadReceivedCallInvitation:vi.fn(),replaceCallInvitation:vi.fn()}))
vi.mock('./ChaterCallPicker',()=>({default:({onCall}:{onCall:(target:typeof bob,kind:'video')=>void})=><button type="button" onClick={()=>onCall(bob,'video')}>Create link for Bob</button>}))
const code='a'.repeat(48),bob={uid:'bob',displayName:'Bob',username:'bob',photoURL:''},alice={uid:'alice',displayName:'Alice',username:'alice',photoURL:''}
const link={code,ownerUid:'alice',recipientUid:'bob',conversationId:'alice__bob',kind:'video' as const,createdAt:Date.now()}
afterEach(()=>{cleanup();vi.clearAllMocks()})
it('only accepts a single valid opaque call fragment and matching conversation identity',()=>{
 expect(callLinkFromHash('#call='+code)).toBe(code)
 for(const hash of ['#call=bad','#invite='+code,'#call='+code+'&call='+code,'#call='+code+'&foo=1'])expect(callLinkFromHash(hash)).toBe('')
 expect(readCallInvitation(code,link)).toEqual(link)
 expect(readCallInvitation(code,{...link,conversationId:'other'})).toBeNull()
})
it('creates or revokes only after explicit selection and reloads server state',async()=>{
 vi.mocked(loadOwnCallInvitation).mockResolvedValueOnce(null).mockResolvedValueOnce(link).mockResolvedValueOnce(null)
 vi.mocked(replaceCallInvitation).mockResolvedValueOnce(code).mockResolvedValueOnce('')
 render(<CallInvitations uid="alice" blocked={[]}/>)
 expect(loadOwnCallInvitation).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('button',{name:'Check current link'}))
 await screen.findByText('No active call link.')
 fireEvent.click(screen.getByRole('button',{name:'Create link for Bob'}))
 await screen.findByRole('textbox',{name:'Private call invitation URL'})
 expect(replaceCallInvitation).toHaveBeenCalledWith({},'alice','',bob,'video')
 fireEvent.click(screen.getByRole('button',{name:'Revoke link'}))
 await screen.findByText('Call link revoked.')
 expect(replaceCallInvitation).toHaveBeenLastCalledWith({},'alice',code,null,'voice')
 expect(screen.queryByRole('textbox',{name:'Private call invitation URL'})).toBeNull()
})
it('requires both explicit checking and explicit call start; forwards the exact link to signaling',async()=>{
 const call=vi.fn()
 vi.mocked(loadReceivedCallInvitation).mockResolvedValueOnce({link,target:alice})
 render(<ReceivedCallInvitation uid="bob" code={code} blocked={[]} onClose={vi.fn()} onSignIn={vi.fn()} onCall={call}/>)
 expect(loadReceivedCallInvitation).not.toHaveBeenCalled();expect(call).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('button',{name:'Check invitation'}))
 await screen.findByRole('button',{name:'Start video call'})
 expect(call).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('button',{name:'Start video call'}))
 expect(call).toHaveBeenCalledWith(alice,'video',code)
})
it('denied or late closed invitation never starts a call',async()=>{
 const call=vi.fn(),close=vi.fn()
 vi.mocked(loadReceivedCallInvitation).mockRejectedValueOnce(Error('denied'))
 const view=render(<ReceivedCallInvitation uid="bob" code={code} blocked={[]} onClose={close} onSignIn={vi.fn()} onCall={call}/>)
 fireEvent.click(screen.getByRole('button',{name:'Check invitation'}))
 await screen.findByRole('alert')
 expect(screen.queryByRole('button',{name:'Start video call'})).toBeNull()
 let finish!:(data:{link:typeof link;target:typeof alice})=>void
 vi.mocked(loadReceivedCallInvitation).mockImplementationOnce(()=>new Promise(r=>{finish=r}))
 fireEvent.click(screen.getByRole('button',{name:'Check invitation'}))
 view.unmount();await act(async()=>finish({link,target:alice}))
 expect(call).not.toHaveBeenCalled()
})
it('blocked contact cannot start a call even after a confirmed check',async()=>{
 vi.mocked(loadReceivedCallInvitation).mockResolvedValueOnce({link,target:alice})
 const call=vi.fn(),common={uid:'bob',code,onClose:vi.fn(),onSignIn:vi.fn(),onCall:call}
 const view=render(<ReceivedCallInvitation {...common} blocked={[]}/>)
 fireEvent.click(screen.getByRole('button',{name:'Check invitation'}))
 await screen.findByRole('button',{name:'Start video call'})
 view.rerender(<ReceivedCallInvitation {...common} blocked={['alice']}/>)
 await waitFor(()=>expect(screen.queryByRole('button',{name:'Start video call'})).toBeNull())
 expect(call).not.toHaveBeenCalled()
})
