import {act,cleanup,fireEvent,render,screen} from '@testing-library/react'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import AttachmentStorageCheck from './AttachmentStorageCheck'
import {checkAttachmentStorage,parseAttachmentStorageCheck} from '../lib/attachmentStorageCheck'
import {InterfaceLanguageContext} from '../lib/interfaceLanguage'
vi.mock('../lib/attachmentStorageCheck',async actual=>({...await actual<typeof import('../lib/attachmentStorageCheck')>(),checkAttachmentStorage:vi.fn()}))
const props={uid:'alice',scope:'group' as const,id:'group-a',message:'message-a',ticket:'ticket-a',allowed:true}
beforeEach(()=>{vi.mocked(checkAttachmentStorage).mockReset();vi.mocked(checkAttachmentStorage).mockResolvedValue('matching')})
afterEach(()=>cleanup())
it('only checks on request, shows metadata distinction and never auto-checks',async()=>{
 render(<AttachmentStorageCheck {...props}/>)
 expect(checkAttachmentStorage).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('button',{name:'Check stored file'}))
 expect(await screen.findByRole('status')).toHaveTextContent('Stored file found; size matches.')
 expect(screen.getByRole('status')).toHaveTextContent('not downloaded or tested for playback')
 expect(checkAttachmentStorage).toHaveBeenCalledWith({uid:'alice',scope:'group',id:'group-a',message:'message-a',ticket:'ticket-a'},expect.any(AbortSignal))
 vi.mocked(checkAttachmentStorage).mockResolvedValueOnce('missing')
 fireEvent.click(screen.getByRole('button',{name:'Check stored file again'}))
 expect(await screen.findByRole('status')).toHaveTextContent('Stored file not found.')
 vi.mocked(checkAttachmentStorage).mockResolvedValueOnce('size-mismatch')
 fireEvent.click(screen.getByRole('button',{name:'Check stored file again'}))
 expect(await screen.findByRole('status')).toHaveTextContent('size differs')
})
it('cancels on explicit cancellation or access change and ignores late results',async()=>{
 let resolve!:(x:'matching')=>void
 vi.mocked(checkAttachmentStorage).mockReturnValue(new Promise(r=>resolve=r))
 const view=render(<AttachmentStorageCheck {...props}/>)
 fireEvent.click(screen.getByRole('button',{name:'Check stored file'}))
 let signal=vi.mocked(checkAttachmentStorage).mock.calls[0][1]
 fireEvent.click(screen.getByRole('button',{name:'Cancel check'}))
 expect(signal.aborted).toBe(true);await act(async()=>resolve('matching'))
 expect(screen.queryByRole('status')).not.toBeInTheDocument()
 vi.mocked(checkAttachmentStorage).mockReturnValue(new Promise(r=>resolve=r))
 fireEvent.click(screen.getByRole('button',{name:'Check stored file'}))
 signal=vi.mocked(checkAttachmentStorage).mock.calls[1][1]
 view.rerender(<AttachmentStorageCheck {...props} allowed={false}/>)
 expect(signal.aborted).toBe(true);await act(async()=>resolve('matching'))
 expect(screen.queryByRole('status')).not.toBeInTheDocument()
 expect(screen.queryByRole('button')).not.toBeInTheDocument()
})
it('reports a failed check as unknown, not missing, and supports French',async()=>{
 vi.mocked(checkAttachmentStorage).mockRejectedValueOnce(Error('network'))
 render(<InterfaceLanguageContext.Provider value="fr"><AttachmentStorageCheck {...props}/></InterfaceLanguageContext.Provider>)
 fireEvent.click(screen.getByRole('button',{name:'Vérifier le fichier stocké'}))
 expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de confirmer')
 expect(screen.queryByRole('status')).not.toBeInTheDocument()
})
it('accepts only the exact small response contract',()=>{
 expect(parseAttachmentStorageCheck({ok:true,status:'matching'})).toBe('matching')
 for(const value of [null,{},[],{ok:false,status:'missing'},{ok:true,status:'anything'},{ok:true,status:'matching',key:'private'}])expect(()=>parseAttachmentStorageCheck(value)).toThrow()
})
