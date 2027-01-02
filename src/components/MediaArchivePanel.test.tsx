import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,expect,it,vi} from 'vitest'
import {MediaArchivePanel,MediaArchiveReader} from './MediaArchivePanel'
import {prepareMediaArchive,type MediaArchiveContext} from '../lib/mediaArchiveExport'
import {decryptMediaArchive,downloadArchivedFile,downloadMediaArchive} from '../lib/mediaArchive'
import {downloadMediaRecoveryZip} from '../lib/mediaRecoveryZip'
import {InterfaceLanguageContext} from '../lib/interfaceLanguage'
vi.mock('../lib/chatArchive',async actual=>({...await actual<typeof import('../lib/chatArchive')>(),archiveCryptoAvailable:()=>true}))
vi.mock('../lib/mediaArchive',async actual=>({...await actual<typeof import('../lib/mediaArchive')>(),decryptMediaArchive:vi.fn(),downloadArchivedFile:vi.fn(),downloadMediaArchive:vi.fn()}))
vi.mock('../lib/mediaRecoveryZip',async actual=>({...await actual<typeof import('../lib/mediaRecoveryZip')>(),downloadMediaRecoveryZip:vi.fn()}))
vi.mock('../lib/mediaArchiveExport',async actual=>({...await actual<typeof import('../lib/mediaArchiveExport')>(),prepareMediaArchive:vi.fn()}))
const context:MediaArchiveContext={db:{} as never,uid:'a',id:'a__b',scope:'direct',peer:'b'}
const targets=[{id:'m1',senderId:'b',attachment:{ticketId:'ticket1',name:'synthetic.jpg',mime:'image/jpeg',size:1024}}]
const pass='separate long passphrase'
afterEach(()=>{cleanup();vi.clearAllMocks()})
function choose(){
 fireEvent.click(screen.getByRole('button',{name:'Back up selected files'}))
 fireEvent.click(screen.getByRole('checkbox',{name:/synthetic.jpg/}))
 fireEvent.change(screen.getByLabelText('Media archive passphrase',{exact:true}),{target:{value:pass}})
 fireEvent.change(screen.getByLabelText('Confirm media archive passphrase'),{target:{value:pass}})
}
it('downloads only after explicit selection and matching passphrases',async()=>{
 vi.mocked(prepareMediaArchive).mockResolvedValue(Uint8Array.of(1,2,3))
 render(<MediaArchivePanel context={context} allowed targets={targets}/>)
 expect(prepareMediaArchive).not.toHaveBeenCalled()
 choose()
 fireEvent.click(screen.getByRole('button',{name:'Encrypt selected files'}))
 await waitFor(()=>expect(downloadMediaArchive).toHaveBeenCalledWith(Uint8Array.of(1,2,3)))
 expect(prepareMediaArchive).toHaveBeenCalledWith(context,targets,pass,expect.any(AbortSignal),expect.any(Function),expect.any(Function))
})
it('aborts on retraction or permission loss; a late result never downloads',async()=>{
 let complete!:(value:Uint8Array)=>void,signal!:AbortSignal
 vi.mocked(prepareMediaArchive).mockImplementationOnce((_c,_t,_s,abort)=>{signal=abort;return new Promise(r=>{complete=r})})
 const {rerender}=render(<MediaArchivePanel context={context} allowed targets={targets}/>)
 choose();fireEvent.click(screen.getByRole('button',{name:'Encrypt selected files'}))
 rerender(<MediaArchivePanel context={context} allowed={false} targets={[]}/>)
 expect(signal.aborted).toBe(true)
 await act(async()=>complete(Uint8Array.of(8)))
 expect(downloadMediaArchive).not.toHaveBeenCalled()
})
it('opens and recovers a selected archive locally and wipes decoded file bytes on close',async()=>{
 const decoded=[{name:'synthetic.jpg',bytes:Uint8Array.of(1,2,3)}]
 vi.mocked(decryptMediaArchive).mockResolvedValueOnce(decoded)
 render(<MediaArchiveReader/>)
 fireEvent.click(screen.getByRole('button',{name:'Open encrypted media archive'}))
 const file=new File([new Uint8Array(90)],'sample.chatermedia')
 Object.defineProperty(file,'arrayBuffer',{value:async()=>new ArrayBuffer(90)})
 fireEvent.change(screen.getByLabelText('Choose encrypted media archive'),{target:{files:[file]}})
 fireEvent.change(screen.getByLabelText('Media archive passphrase'),{target:{value:pass}})
 expect(decryptMediaArchive).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('button',{name:'Unlock media archive'}))
 fireEvent.click(await screen.findByRole('button',{name:'Download file 1'}))
 expect(downloadArchivedFile).toHaveBeenCalledWith(decoded[0])
 fireEvent.click(screen.getByRole('button',{name:'Close media archive'}))
 expect(decoded[0].bytes).toEqual(Uint8Array.of(0,0,0))
 expect(screen.queryByRole('button',{name:'Download file 1'})).not.toBeInTheDocument()
})

it('searches saved filenames locally and retains explicitly selected notes across searches',async()=>{
 const savedContext:MediaArchiveContext={db:{} as never,uid:'a',id:'a',scope:'notes'}
 const savedTargets=Array.from({length:101},(_,i)=>({id:'note'+i,senderId:'a',attachment:{ticketId:'note'+i,name:i===100?'last-file.jpg':'sample-'+i+'.jpg',mime:'image/jpeg',size:1024}}))
 vi.mocked(prepareMediaArchive).mockResolvedValue(Uint8Array.of(1,2,3))
 render(<MediaArchivePanel context={savedContext} allowed targets={savedTargets}/>)
 fireEvent.click(screen.getByRole('button',{name:'Back up saved files'}))
 expect(screen.getByText(/Only the first 100 matching saved files/)).toBeInTheDocument()
 expect(screen.queryByRole('checkbox',{name:/last-file.jpg/})).not.toBeInTheDocument()
 fireEvent.change(screen.getByRole('searchbox',{name:'Find saved files'}),{target:{value:'LAST-FILE'}})
 fireEvent.click(screen.getByRole('checkbox',{name:/last-file.jpg/}))
 fireEvent.change(screen.getByRole('searchbox',{name:'Find saved files'}),{target:{value:'sample-99'}})
 fireEvent.click(screen.getByRole('checkbox',{name:/sample-99.jpg/}))
 expect(screen.getByText(/2 selected/)).toBeInTheDocument()
 expect(prepareMediaArchive).not.toHaveBeenCalled()
 fireEvent.change(screen.getByLabelText('Media archive passphrase',{exact:true}),{target:{value:pass}})
 fireEvent.change(screen.getByLabelText('Confirm media archive passphrase'),{target:{value:pass}})
 fireEvent.click(screen.getByRole('button',{name:'Encrypt selected files'}))
 await waitFor(()=>expect(downloadMediaArchive).toHaveBeenCalledOnce())
 expect(prepareMediaArchive).toHaveBeenCalledWith(savedContext,[savedTargets[100],savedTargets[99]],pass,expect.any(AbortSignal),expect.any(Function),expect.any(Function))
})

async function unlockTwo(){
 fireEvent.click(screen.getByRole('button',{name:'Open encrypted media archive'}))
 const file=new File([new Uint8Array(90)],'sample.chatermedia')
 Object.defineProperty(file,'arrayBuffer',{value:async()=>new ArrayBuffer(90)})
 fireEvent.change(screen.getByLabelText('Choose encrypted media archive'),{target:{files:[file]}})
 fireEvent.change(screen.getByLabelText('Media archive passphrase'),{target:{value:pass}})
 fireEvent.click(screen.getByRole('button',{name:'Unlock media archive'}))
 await screen.findByRole('button',{name:'Download file 2'})
}
it('requires explicit unencrypted ZIP confirmation, preserves individual recovery and does not alter source bytes',async()=>{
 const decoded=[{name:'same.txt',bytes:Uint8Array.of(1)},{name:'SAME.TXT',bytes:Uint8Array.of(2)}]
 vi.mocked(decryptMediaArchive).mockResolvedValueOnce(decoded)
 render(<MediaArchiveReader/>)
 await unlockTwo()
 expect(downloadMediaRecoveryZip).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('button',{name:'Recover all files as ZIP'}))
 expect(screen.getByText('01-same.txt')).toBeInTheDocument()
 expect(screen.getByText('02-SAME.TXT')).toBeInTheDocument()
 expect(screen.getByText(/ZIP is not encrypted/)).toBeInTheDocument()
 expect(downloadMediaRecoveryZip).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('button',{name:'Cancel'}))
 expect(screen.queryByRole('button',{name:'Download unencrypted ZIP'})).not.toBeInTheDocument()
 fireEvent.click(screen.getByRole('button',{name:'Recover all files as ZIP'}))
 fireEvent.click(screen.getByRole('button',{name:'Download unencrypted ZIP'}))
 expect(downloadMediaRecoveryZip).toHaveBeenCalledOnce()
 expect(downloadMediaRecoveryZip).toHaveBeenCalledWith(decoded)
 expect(screen.getByText(/ZIP download requested/)).toBeInTheDocument()
 fireEvent.click(screen.getByRole('button',{name:'Download file 2'}))
 expect(downloadArchivedFile).toHaveBeenCalledWith(decoded[1])
 expect(decoded.map(f=>[...f.bytes])).toEqual([[1],[2]])
 fireEvent.click(screen.getByRole('button',{name:'Close media archive'}))
 expect(decoded.map(f=>[...f.bytes])).toEqual([[0],[0]])
})
it('closes a pending ZIP confirmation when changing archives, with failure fallback and French ZIP labels',async()=>{
 const decoded=[{name:'same.txt',bytes:Uint8Array.of(1)},{name:'SAME.TXT',bytes:Uint8Array.of(2)}]
 vi.mocked(decryptMediaArchive).mockResolvedValueOnce(decoded)
 vi.mocked(downloadMediaRecoveryZip).mockImplementationOnce(()=>{throw Error('local failure')})
 render(<InterfaceLanguageContext.Provider value="fr"><MediaArchiveReader/></InterfaceLanguageContext.Provider>)
 await unlockTwo()
 fireEvent.click(screen.getByRole('button',{name:'Récupérer tous les fichiers en ZIP'}))
 fireEvent.click(screen.getByRole('button',{name:'Télécharger le ZIP non chiffré'}))
 expect(screen.getByText(/Impossible de préparer le ZIP/)).toBeInTheDocument()
 expect(screen.getByRole('button',{name:'Download file 2'})).toBeEnabled()
 fireEvent.click(screen.getByRole('button',{name:'Récupérer tous les fichiers en ZIP'}))
 const changed=new File([new Uint8Array(90)],'other.chatermedia')
 fireEvent.change(screen.getByLabelText('Choose encrypted media archive'),{target:{files:[changed]}})
 expect(screen.queryByRole('button',{name:'Télécharger le ZIP non chiffré'})).not.toBeInTheDocument()
 expect(decoded.map(f=>[...f.bytes])).toEqual([[0],[0]])
 expect(downloadMediaRecoveryZip).toHaveBeenCalledOnce()
})
