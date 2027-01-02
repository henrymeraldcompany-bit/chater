import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import MomentPhotoAudioEditor from './MomentPhotoAudioEditor'
import {photoAudioMime,preparePhotoAudioMoment} from '../lib/momentPhotoAudio'
vi.mock('../lib/momentPhotoAudio',async actual=>({...await actual<typeof import('../lib/momentPhotoAudio')>(),photoAudioMime:vi.fn(),preparePhotoAudioMoment:vi.fn()}))
const sound=new File(['audio'],'sound.wav',{type:'audio/wav'}),photo=new File(['image'],'photo.png',{type:'image/png'}),output=new File(['combined'],'output.webm',{type:'video/webm'})
const props={sound,caption:'caption',busy:false,sharingLabel:'Sharing…',onShare:vi.fn()}
let count=0
beforeEach(()=>{vi.clearAllMocks();vi.mocked(photoAudioMime).mockReturnValue('video/webm;codecs=vp8,opus');count=0
 vi.stubGlobal('URL',class extends URL{static createObjectURL=vi.fn(()=> 'blob:test-'+(++count));static revokeObjectURL=vi.fn()})
 vi.spyOn(HTMLMediaElement.prototype,'pause').mockImplementation(()=>undefined)
})
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals()})
function select(){
 const audio=screen.getByLabelText('Original selected audio')
 Object.defineProperty(audio,'duration',{value:40,configurable:true})
 fireEvent.loadedMetadata(audio)
 fireEvent.change(screen.getByLabelText('Choose photo for audio Moment'),{target:{files:[photo]}})
}
it('requires explicit preparation and then explicit share of the exact prepared video',async()=>{
 vi.mocked(preparePhotoAudioMoment).mockResolvedValue(output)
 render(<MomentPhotoAudioEditor {...props}/>)
 expect(screen.getByRole('button',{name:'Prepare video'})).toBeDisabled()
 select();expect(screen.getByText('Selected audio: 30.0 seconds')).toBeInTheDocument()
 fireEvent.change(screen.getByLabelText('Audio start'),{target:{value:'5'}})
 fireEvent.change(screen.getByLabelText('Audio end'),{target:{value:'12'}})
 expect(preparePhotoAudioMoment).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('button',{name:'Prepare video'}))
 await screen.findByLabelText('Photo and audio Moment preview')
 expect(preparePhotoAudioMoment).toHaveBeenCalledWith(photo,sound,5,12,expect.any(AbortSignal),expect.any(Function))
 expect(props.onShare).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('button',{name:'Share Moment'}))
 expect(props.onShare).toHaveBeenCalledWith(output,'caption')
 fireEvent.change(screen.getByLabelText('Audio end'),{target:{value:'13'}})
 expect(screen.queryByLabelText('Photo and audio Moment preview')).not.toBeInTheDocument()
 expect(screen.queryByRole('button',{name:'Share Moment'})).not.toBeInTheDocument()
})
it('aborts a cancelled operation and ignores the late file',async()=>{
 let resolve!:(f:File)=>void
 vi.mocked(preparePhotoAudioMoment).mockReturnValueOnce(new Promise(r=>{resolve=r}))
 render(<MomentPhotoAudioEditor {...props}/>);select()
 fireEvent.click(screen.getByRole('button',{name:'Prepare video'}))
 const signal=vi.mocked(preparePhotoAudioMoment).mock.calls[0][4]
 fireEvent.click(screen.getByRole('button',{name:'Cancel preparation'}))
 expect(signal.aborted).toBe(true)
 await act(async()=>resolve(output))
 expect(screen.queryByRole('button',{name:'Share Moment'})).not.toBeInTheDocument();expect(props.onShare).not.toHaveBeenCalled()
})
it('offers truthful unsupported-browser fallback and no preparation or upload',()=>{
 vi.mocked(photoAudioMime).mockReturnValue('')
 render(<MomentPhotoAudioEditor {...props}/>)
 expect(screen.getByRole('status')).toHaveTextContent('not supported')
 expect(screen.queryByRole('button',{name:'Prepare video'})).not.toBeInTheDocument()
 expect(preparePhotoAudioMoment).not.toHaveBeenCalled()
})
it('retains original inputs after failure and allows retry',async()=>{
 vi.mocked(preparePhotoAudioMoment).mockRejectedValueOnce(Error('Fixture failure')).mockResolvedValueOnce(output)
 const view=render(<MomentPhotoAudioEditor {...props}/>);select()
 fireEvent.click(screen.getByRole('button',{name:'Prepare video'}));expect(await screen.findByRole('alert')).toHaveTextContent('Fixture failure')
 fireEvent.click(screen.getByRole('button',{name:'Prepare video'}));await waitFor(()=>expect(screen.getByRole('button',{name:'Share Moment'})).toBeEnabled())
 view.rerender(<MomentPhotoAudioEditor {...props} busy/>);expect(screen.getByRole('button',{name:'Sharing…'})).toBeDisabled();expect(props.onShare).not.toHaveBeenCalled()
})

it('can listen to the selected audio before selecting a photo or preparing a video',()=>{
 vi.spyOn(HTMLMediaElement.prototype,'play').mockResolvedValue(undefined)
 render(<MomentPhotoAudioEditor {...props}/>)
 const original=screen.getByLabelText('Original selected audio') as HTMLAudioElement
 Object.defineProperty(original,'duration',{value:40,configurable:true});fireEvent.loadedMetadata(original)
 fireEvent.change(screen.getByLabelText('Audio start'),{target:{value:'5'}})
 fireEvent.change(screen.getByLabelText('Audio end'),{target:{value:'8'}})
 fireEvent.click(screen.getByRole('button',{name:'Play selected range'}))
 expect(original.currentTime).toBe(5)
 expect(preparePhotoAudioMoment).not.toHaveBeenCalled();expect(props.onShare).not.toHaveBeenCalled()
 fireEvent.change(screen.getByLabelText('Audio end'),{target:{value:'10'}})
 expect(screen.getByRole('button',{name:'Play selected range'})).toBeEnabled()
})
