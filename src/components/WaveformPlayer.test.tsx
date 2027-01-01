import {act,cleanup,fireEvent,render,screen,within} from '@testing-library/react'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import WaveformPlayer from './WaveformPlayer'
import {useNativePlaybackFocus} from '../lib/useNativePlaybackFocus'
import {beginAudioPlaybackIntent,playFocusedAudio} from '../lib/audioPlaybackFocus'

let paused=new WeakMap<HTMLMediaElement,boolean>()
let played:ReturnType<typeof vi.spyOn>
let pause:ReturnType<typeof vi.spyOn>
beforeEach(()=>{
 paused=new WeakMap()
 vi.spyOn(HTMLMediaElement.prototype,'paused','get').mockImplementation(function(this:HTMLMediaElement){return paused.get(this)??true})
 played=vi.spyOn(HTMLMediaElement.prototype,'play').mockImplementation(function(this:HTMLMediaElement){
  paused.set(this,false);this.dispatchEvent(new Event('play'));return Promise.resolve()
 })
 pause=vi.spyOn(HTMLMediaElement.prototype,'pause').mockImplementation(function(this:HTMLMediaElement){
  paused.set(this,true);this.dispatchEvent(new Event('pause'))
 })
})
afterEach(()=>{cleanup();vi.restoreAllMocks()})
it('keeps only the newly selected player playing and does not resume the old one',async()=>{
 const {container}=render(<><section aria-label="First"><WaveformPlayer url="blob:first" duration={15}/></section><section aria-label="Second"><WaveformPlayer url="blob:second" duration={20}/></section></>)
 const first=within(screen.getByRole('region',{name:'First'})),second=within(screen.getByRole('region',{name:'Second'}))
 const [one,two]=Array.from(container.querySelectorAll('audio'))
 fireEvent.click(first.getByRole('button',{name:'Play audio'}))
 expect(first.getByRole('button',{name:'Pause audio'})).toBeInTheDocument()
 fireEvent.click(second.getByRole('button',{name:'Play audio'}))
 expect(one.paused).toBe(true);expect(two.paused).toBe(false);expect(pause).toHaveBeenCalled()
 expect(first.getByRole('button',{name:'Play audio'})).toBeInTheDocument()
 fireEvent.click(second.getByRole('button',{name:'Pause audio'}));expect(two.paused).toBe(true);expect(one.paused).toBe(true)
 expect(played).toHaveBeenCalledTimes(2)
})
it('does not autoplay an older attachment that finishes loading after the latest intent',async()=>{
 const old=beginAudioPlaybackIntent(),current=beginAudioPlaybackIntent()
 const {container}=render(<><WaveformPlayer url="blob:new" autoplayIntent={current}/><WaveformPlayer url="blob:slow" autoplayIntent={old}/></>)
 const [newAudio,slow]=Array.from(container.querySelectorAll('audio'))
 await act(async()=>undefined)
 expect(newAudio.paused).toBe(false);expect(slow.paused).toBe(true)
 expect(played).toHaveBeenCalledTimes(1)
})
it('stops a late play resolution from taking over after a newer request',async()=>{
 const a=document.createElement('audio'),b=document.createElement('audio')
 let resolve!:()=>void
 played.mockImplementationOnce(()=>new Promise<void>(r=>{resolve=r}))
 const old=playFocusedAudio(a)
 await playFocusedAudio(b)
 paused.set(a,false);resolve();expect(await old).toBe(false)
 expect(a.paused).toBe(true);expect(b.paused).toBe(false)
 beginAudioPlaybackIntent()
})
it('uses confirmed duration, accessible elapsed/total time, clamped seeking and actual speed',()=>{
 const {container}=render(<WaveformPlayer url="blob:voice" duration={10} voice/>)
 const audio=container.querySelector('audio')!
 const scrub=screen.getByRole('slider',{name:'Audio playback position'})
 expect(scrub).toHaveAttribute('aria-valuetext','0:00 of 0:10')
 Object.defineProperty(audio,'duration',{configurable:true,value:8})
 fireEvent.loadedMetadata(audio)
 expect(scrub).toHaveAttribute('max','8')
 fireEvent.change(scrub,{target:{value:'3.5'}})
 expect(audio.currentTime).toBe(3.5)
 expect(scrub).toHaveAttribute('aria-valuetext','0:03 of 0:08')
 fireEvent.click(screen.getByRole('button',{name:'Playback speed: 1×'}))
 expect(audio.playbackRate).toBe(1.5)
 expect(screen.getByRole('button',{name:'Playback speed: 1.5×'})).toBeInTheDocument()
 fireEvent.click(screen.getByRole('button',{name:'Playback speed: 1.5×'}))
 expect(audio.playbackRate).toBe(2)
})
it('pauses and resets controls on source change without touching a newer player',()=>{
 const {container,rerender}=render(<WaveformPlayer url="blob:first" duration={10}/>)
 const first=container.querySelector('audio')!
 fireEvent.click(screen.getByRole('button',{name:'Play audio'}));first.currentTime=4;fireEvent.timeUpdate(first)
 fireEvent.click(screen.getByRole('button',{name:'Playback speed: 1×'}))
 rerender(<WaveformPlayer url="blob:second" duration={6}/>)
 expect(first.paused).toBe(true)
 expect(container.querySelector('audio')).not.toBe(first)
 expect(screen.getByRole('slider')).toHaveAttribute('aria-valuetext','0:00 of 0:06')
 expect(screen.getByRole('button',{name:'Playback speed: 1×'})).toBeInTheDocument()
 expect(screen.getByRole('button',{name:'Play audio'})).toBeInTheDocument()
})

function NativeFixture(){const focus=useNativePlaybackFocus();return <video {...focus} controls src="blob:gallery"/>}
it('native gallery playback pauses a voice note and unmount releases the native player',()=>{
 const {container,rerender}=render(<><WaveformPlayer url="blob:voice" duration={6}/><NativeFixture/></>)
 const voice=container.querySelector('audio')!,native=container.querySelector('video')!
 fireEvent.click(screen.getByRole('button',{name:'Play audio'}))
 expect(voice.paused).toBe(false)
 paused.set(native,false);fireEvent.play(native)
 expect(voice.paused).toBe(true);expect(native.paused).toBe(false)
 rerender(<WaveformPlayer url="blob:voice" duration={6}/>)
 expect(native.paused).toBe(true)
 expect(voice.paused).toBe(true)
})
