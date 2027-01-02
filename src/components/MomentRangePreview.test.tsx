import {useRef} from 'react'
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import MomentRangePreview from './MomentRangePreview'
import {InterfaceLanguageContext} from '../lib/interfaceLanguage'
function Fixture({start=2,end=4,disabled=false,silent=false,source='blob:fixture',french=false}:{start?:number;end?:number;disabled?:boolean;silent?:boolean;source?:string;french?:boolean}){
 const media=useRef<HTMLVideoElement>(null)
 return <InterfaceLanguageContext.Provider value={french?'fr':'en'}><video ref={media} aria-label="source" src={source}/><MomentRangePreview media={media} start={start} end={end} duration={10} disabled={disabled} source={source} silent={silent}/></InterfaceLanguageContext.Provider>
}
let paused=true
beforeEach(()=>{
 paused=true
 vi.spyOn(HTMLMediaElement.prototype,'duration','get').mockReturnValue(10)
 vi.spyOn(HTMLMediaElement.prototype,'paused','get').mockImplementation(()=>paused)
 vi.spyOn(HTMLMediaElement.prototype,'play').mockImplementation(async()=>{paused=false})
 vi.spyOn(HTMLMediaElement.prototype,'pause').mockImplementation(()=>{paused=true})
 vi.spyOn(document,'hidden','get').mockReturnValue(false)
})
afterEach(()=>{cleanup();vi.restoreAllMocks()})
const source=()=>screen.getByLabelText('source') as HTMLVideoElement
const play=()=>fireEvent.click(screen.getByRole('button',{name:'Play selected range'}))
it('seeks to selected start, stops at end and does not render or share anything',()=>{
 render(<Fixture/>);play()
 expect(source().currentTime).toBe(2);expect(paused).toBe(false)
 expect(screen.getByRole('button',{name:'Stop selected preview'})).toBeEnabled()
 source().currentTime=3.8;fireEvent.timeUpdate(source());expect(paused).toBe(false)
 source().currentTime=4.1;fireEvent.timeUpdate(source())
 expect(paused).toBe(true);expect(source().currentTime).toBe(4);expect(screen.getByRole('status')).toHaveTextContent('Selected preview finished.')
})
it('restores mute state on cancel and range changes, never auto-starts again',()=>{
 const view=render(<Fixture silent/>);play();expect(source().muted).toBe(true)
 fireEvent.click(screen.getByRole('button',{name:'Stop selected preview'}));expect(paused).toBe(true);expect(source().muted).toBe(false)
 play();view.rerender(<Fixture silent start={3} end={5}/>)
 expect(paused).toBe(true);expect(source().muted).toBe(false);expect(screen.getByRole('button',{name:'Play selected range'})).toBeEnabled()
})
it('stops on preparation, page hidden, native pause, source change and unmount',()=>{
 const view=render(<Fixture/>);play();view.rerender(<Fixture disabled/>);expect(paused).toBe(true)
 view.rerender(<Fixture/>);play();vi.spyOn(document,'hidden','get').mockReturnValue(true);fireEvent(document,new Event('visibilitychange'));expect(paused).toBe(true)
 vi.spyOn(document,'hidden','get').mockReturnValue(false);play();paused=true;fireEvent.pause(source());expect(screen.getByRole('button',{name:'Play selected range'})).toBeEnabled()
 play();view.rerender(<Fixture source="blob:other"/>);expect(paused).toBe(true);play();view.unmount();expect(paused).toBe(true)
})
it('reports playback rejection and blocks invalid selection',async()=>{
 vi.spyOn(HTMLMediaElement.prototype,'play').mockRejectedValueOnce(Error('blocked'))
 const view=render(<Fixture/>);await act(async()=>play())
 expect(screen.getByRole('status')).toHaveTextContent('Selected preview unavailable')
 view.rerender(<Fixture end={2.5}/>);expect(screen.getByRole('button',{name:'Play selected range'})).toBeDisabled()
})
it('uses French labels without modifying selected media and stops on an out-of-range seek',()=>{
 render(<Fixture french/>)
 fireEvent.click(screen.getByRole('button',{name:'Lire la plage sélectionnée'}))
 expect(source().currentTime).toBe(2)
 source().currentTime=0;fireEvent.seeking(source());expect(paused).toBe(true)
 expect(screen.getByRole('button',{name:'Lire la plage sélectionnée'})).toBeEnabled()
})
