import {fireEvent,render,screen,waitFor,cleanup,act} from '@testing-library/react'
import {afterEach,beforeEach,describe,it,expect,vi} from 'vitest'
import {InterfaceLanguageContext} from '../lib/interfaceLanguage'
import MomentVideoEditor from './MomentVideoEditor'
import {supportedTrimMime,trimMomentVideo} from '../lib/momentVideoTrim'
vi.mock('../lib/momentVideoTrim',async importOriginal=>({...await importOriginal<typeof import('../lib/momentVideoTrim')>(),supportedTrimMime:vi.fn(),trimMomentVideo:vi.fn()}))
const file=new File(['source video'],'original.webm',{type:'video/webm'})
const edited=new File(['prepared video'],'clip.mp4',{type:'video/mp4'})
const props={file,caption:'My caption',busy:false,sharingLabel:'Sharing…',onShare:vi.fn()}
function metadata(duration=45){const video=screen.getByLabelText('Original video') as HTMLVideoElement;Object.defineProperty(video,'duration',{value:duration,configurable:true});fireEvent.loadedMetadata(video)}
beforeEach(()=>{let index=0;vi.stubGlobal('URL',class extends URL{static createObjectURL=vi.fn(()=> 'blob:clip-'+(++index));static revokeObjectURL=vi.fn()});vi.spyOn(HTMLMediaElement.prototype,'pause').mockImplementation(()=>{});vi.mocked(supportedTrimMime).mockReturnValue('video/mp4');vi.mocked(trimMomentVideo).mockReset();vi.mocked(trimMomentVideo).mockResolvedValue(edited);props.onShare.mockClear()})
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals()})
describe('Moment video trim editor',()=>{
 it('prepares a separate file then shares only the exact reviewed clip and caption',async()=>{
  render(<MomentVideoEditor {...props}/>);metadata()
  expect(screen.getByText('Selected clip: 30.0 seconds')).toBeInTheDocument()
  fireEvent.change(screen.getByRole('slider',{name:'Clip start'}),{target:{value:'5'}})
  fireEvent.change(screen.getByRole('slider',{name:'Clip end'}),{target:{value:'12'}})
  expect(screen.queryByRole('button',{name:'Share Moment'})).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Prepare clip'}))
  await screen.findByLabelText('Prepared clip preview')
  expect(trimMomentVideo).toHaveBeenCalledWith(file,5,12,expect.any(AbortSignal),expect.any(Function),false)
  expect(props.onShare).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'Share Moment'}))
  expect(props.onShare).toHaveBeenCalledWith(edited,'My caption')
  fireEvent.change(screen.getByRole('slider',{name:'Clip end'}),{target:{value:'15'}})
  expect(screen.queryByRole('button',{name:'Share Moment'})).not.toBeInTheDocument()
 })
 it('aborts and ignores a late finished clip on cancellation',async()=>{
  let resolve!:(file:File)=>void
  vi.mocked(trimMomentVideo).mockReturnValue(new Promise(ok=>{resolve=ok}))
  render(<MomentVideoEditor {...props}/>);metadata()
  fireEvent.click(screen.getByRole('button',{name:'Prepare clip'}))
  const signal=vi.mocked(trimMomentVideo).mock.calls[0][3]
  fireEvent.click(screen.getByRole('button',{name:'Cancel preparation'}))
  expect(signal.aborted).toBe(true)
  await act(async()=>resolve(edited))
  expect(screen.queryByRole('button',{name:'Share Moment'})).not.toBeInTheDocument()
  expect(screen.getByRole('button',{name:'Prepare clip'})).toBeEnabled()
 })
 it('aborts on unmount and offers the original-only fallback on unsupported browsers',()=>{
  vi.mocked(trimMomentVideo).mockReturnValue(new Promise(()=>{}))
  const view=render(<MomentVideoEditor {...props}/>);metadata()
  fireEvent.click(screen.getByRole('button',{name:'Prepare clip'}))
  const signal=vi.mocked(trimMomentVideo).mock.calls[0][3];view.unmount();expect(signal.aborted).toBe(true)
  vi.mocked(supportedTrimMime).mockReturnValue('')
  render(<MomentVideoEditor {...props}/>);metadata()
  expect(screen.getByText(/Video trimming is not supported/)).toBeInTheDocument()
  expect(screen.queryByRole('button',{name:'Share Moment'})).not.toBeInTheDocument()
 })
 it('keeps original intact after render failure and disables invalid metadata',async()=>{
  vi.mocked(trimMomentVideo).mockRejectedValue(Error('Clip failed'))
  render(<MomentVideoEditor {...props}/>);metadata(.5)
  expect(screen.getByRole('button',{name:'Prepare clip'})).toBeDisabled()
  metadata(5);fireEvent.click(screen.getByRole('button',{name:'Prepare clip'}))
  await waitFor(()=>expect(screen.getByRole('alert')).toHaveTextContent('Clip failed'))
  expect(screen.getByLabelText('Original video')).toBeInTheDocument()
  expect(props.onShare).not.toHaveBeenCalled()
 })
})

it('invalidates a prepared audible clip on remove-sound selection and shares only the newly verified silent file',async()=>{
 const silent=new File(['silent output'],'silent.webm',{type:'video/webm'})
 render(<MomentVideoEditor {...props}/>);metadata(5)
 fireEvent.click(screen.getByRole('button',{name:'Prepare clip'}))
 await screen.findByLabelText('Prepared clip preview')
 fireEvent.click(screen.getByRole('checkbox',{name:'Remove sound from shared clip'}))
 expect(screen.queryByRole('button',{name:'Share Moment'})).not.toBeInTheDocument()
 expect(screen.getByText(/original video keeps its sound/)).toBeInTheDocument()
 vi.mocked(trimMomentVideo).mockResolvedValueOnce(silent)
 fireEvent.click(screen.getByRole('button',{name:'Prepare clip'}))
 await screen.findByText(/No audio track in the prepared clip/)
 expect(trimMomentVideo).toHaveBeenLastCalledWith(file,0,5,expect.any(AbortSignal),expect.any(Function),true)
 fireEvent.click(screen.getByRole('button',{name:'Share Moment'}))
 expect(props.onShare).toHaveBeenCalledWith(silent,'My caption')
})

it('allows a silent-only encoder without silently changing the original sound choice',()=>{
 vi.mocked(supportedTrimMime).mockImplementation(remove=>remove?'video/webm;codecs=vp8':'')
 render(<MomentVideoEditor {...props}/>);metadata(4)
 expect(screen.getByRole('button',{name:'Prepare clip'})).toBeDisabled()
 expect(screen.getByText(/Sound-preserving preparation is unavailable/)).toBeInTheDocument()
 fireEvent.click(screen.getByRole('checkbox',{name:'Remove sound from shared clip'}))
 expect(screen.getByRole('button',{name:'Prepare clip'})).toBeEnabled()
})

it('previews the selected silent range locally before encoding or sharing',()=>{
 vi.spyOn(HTMLMediaElement.prototype,'play').mockResolvedValue(undefined)
 render(<MomentVideoEditor {...props}/>);metadata(12)
 fireEvent.change(screen.getByRole('slider',{name:'Clip start'}),{target:{value:'2'}})
 fireEvent.change(screen.getByRole('slider',{name:'Clip end'}),{target:{value:'6'}})
 fireEvent.click(screen.getByRole('checkbox',{name:'Remove sound from shared clip'}))
 const original=screen.getByLabelText('Original video') as HTMLVideoElement
 fireEvent.click(screen.getByRole('button',{name:'Play selected range'}))
 expect(original.currentTime).toBe(2);expect(original.muted).toBe(true)
 expect(trimMomentVideo).not.toHaveBeenCalled();expect(props.onShare).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('button',{name:'Stop selected preview'}))
 expect(original.muted).toBe(false)
})

it('uses French editor controls and preserves the original English caption',()=>{
 render(<InterfaceLanguageContext.Provider value="fr"><MomentVideoEditor {...props}/></InterfaceLanguageContext.Provider>)
 const original=screen.getByLabelText('Vidéo originale')
 Object.defineProperty(original,'duration',{value:10,configurable:true});fireEvent.loadedMetadata(original)
 expect(screen.getByRole('button',{name:'Préparer le clip'})).toBeEnabled()
 expect(screen.getByRole('button',{name:'Lire la plage sélectionnée'})).toBeEnabled()
 expect(screen.getByRole('textbox')).toHaveValue('My caption')
})
