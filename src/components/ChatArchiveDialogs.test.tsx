import {afterEach,expect,it,vi} from 'vitest'
import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {ChatArchiveReader,EncryptedArchiveDialog} from './ChatArchiveDialogs'
import {decryptChatArchive} from '../lib/chatArchive'
vi.mock('../lib/chatArchive',async original=>({...await original<typeof import('../lib/chatArchive')>(),archiveCryptoAvailable:()=>true,decryptChatArchive:vi.fn()}))
afterEach(()=>{cleanup();vi.resetAllMocks()})
const pass='a separate secure passphrase'
it('requires matching passphrases and explicit export; clears password fields, aborts on cancel',async()=>{
 let signal!:AbortSignal,finish!:(value:boolean)=>void
 const onExport=vi.fn(({signal:s}:{secret:string;signal:AbortSignal})=>{signal=s;return new Promise<boolean>(resolve=>{finish=resolve})})
 const onClose=vi.fn()
 render(<EncryptedArchiveDialog onClose={onClose} onExport={onExport}/>)
 const submit=screen.getByRole('button',{name:'Encrypt and download'})
 expect(submit).toBeDisabled()
 fireEvent.change(screen.getByLabelText('Archive passphrase',{exact:true}),{target:{value:pass}})
 expect(submit).toBeDisabled()
 fireEvent.change(screen.getByLabelText('Confirm archive passphrase'),{target:{value:pass}})
 fireEvent.click(submit)
 expect(onExport).toHaveBeenCalledWith({secret:pass,signal:expect.any(AbortSignal)})
 expect(screen.getByLabelText('Archive passphrase',{exact:true})).toHaveValue('')
 fireEvent.click(screen.getByRole('button',{name:'Cancel'}))
 expect(signal.aborted).toBe(true);expect(onClose).toHaveBeenCalledTimes(1)
 await act(async()=>finish(true))
 expect(onClose).toHaveBeenCalledTimes(1)
})
it('opens a selected archive only on explicit unlock, never renders HTML and clears on close',async()=>{
 vi.mocked(decryptChatArchive).mockResolvedValue('Chater — <img src=x> private history')
 render(<ChatArchiveReader/>)
 fireEvent.click(screen.getByRole('button',{name:'Open encrypted archive'}))
 const file=new File([new Uint8Array(100)],'private.chaterbackup')
 Object.defineProperty(file,'arrayBuffer',{value:async()=>new ArrayBuffer(100)})
 fireEvent.change(screen.getByLabelText('Choose encrypted archive'),{target:{files:[file]}})
 fireEvent.change(screen.getByLabelText('Archive passphrase'),{target:{value:pass}})
 expect(decryptChatArchive).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('button',{name:'Unlock archive'}))
 await waitFor(()=>expect(screen.getByLabelText('Archived messages')).toHaveTextContent('<img src=x> private history'))
 expect(screen.queryByRole('img')).not.toBeInTheDocument()
 expect(screen.getByLabelText('Archive passphrase')).toHaveValue('')
 fireEvent.click(screen.getByRole('button',{name:'Close archive'}))
 expect(screen.queryByLabelText('Archived messages')).not.toBeInTheDocument()
 expect(screen.queryByLabelText('Archive passphrase')).not.toBeInTheDocument()
})
