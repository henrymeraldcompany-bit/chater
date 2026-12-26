import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import VoiceRecorder from './VoiceRecorder'
const trackStop=vi.fn()
class MockRecorder {
 static isTypeSupported(type:string){return type.startsWith('audio/webm')}
 mimeType='audio/webm;codecs=opus'
 state='inactive'
 ondataavailable?: (event:{data:Blob})=>void
 onstop?: ()=>void
 onerror?: ()=>void
 start(){this.state='recording'}
 pause(){this.state='paused'}
 resume(){this.state='recording'}
 requestData(){this.ondataavailable?.({data:new Blob(['test fixture bytes'],{type:'audio/webm'})})}
 stop(){if(this.state==='inactive')return;this.state='inactive';this.requestData();this.onstop?.()}
}
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.restoreAllMocks()})
describe('Private voice messages',()=>{
 it('records only after permission, pauses, resumes and sends a duration-labelled file only on Send',async()=>{
   const getUserMedia=vi.fn(async()=>({getTracks:()=>[{stop:trackStop}]}))
   vi.stubGlobal('MediaRecorder',MockRecorder)
   vi.stubGlobal('navigator',{mediaDevices:{getUserMedia}})
   vi.stubGlobal('URL',{createObjectURL:vi.fn(()=> 'blob:preview-test'),revokeObjectURL:vi.fn()})
   const ready=vi.fn(),cancel=vi.fn()
   render(<VoiceRecorder onReady={ready} onCancel={cancel}/>)
   expect(getUserMedia).not.toHaveBeenCalled()
   fireEvent.click(screen.getByRole('button',{name:'Start recording'}))
   await screen.findByRole('button',{name:'Pause recording'})
   expect(getUserMedia).toHaveBeenCalledWith(expect.objectContaining({video:false}))
   fireEvent.click(screen.getByRole('button',{name:'Pause recording'}))
   await screen.findByRole('button',{name:'Resume recording'})
   expect(ready).not.toHaveBeenCalled()
   expect(screen.getByRole('button',{name:'Play audio'})).toBeInTheDocument()
   fireEvent.click(screen.getByRole('button',{name:'Resume recording'}))
   await screen.findByRole('button',{name:'Pause recording'})
   fireEvent.click(screen.getByRole('button',{name:'Send voice message'}))
   expect(trackStop).toHaveBeenCalled()
   expect(ready).toHaveBeenCalledWith(expect.objectContaining({type:'audio/webm',name:expect.stringMatching(/^Voice message \d+-\d+ms\.webm$/)}))
 })
 it('discards recording without sending',async()=>{
   vi.stubGlobal('MediaRecorder',MockRecorder)
   vi.stubGlobal('navigator',{mediaDevices:{getUserMedia:vi.fn(async()=>({getTracks:()=>[{stop:trackStop}]}))}})
   const ready=vi.fn(),cancel=vi.fn()
   render(<VoiceRecorder onReady={ready} onCancel={cancel}/>)
   fireEvent.click(screen.getByRole('button',{name:'Start recording'}))
   await screen.findByRole('button',{name:'Discard voice recording'})
   fireEvent.click(screen.getByRole('button',{name:'Discard voice recording'}))
   expect(cancel).toHaveBeenCalled()
   expect(ready).not.toHaveBeenCalled()
 })
 it('does not silently start or upload when microphone permission fails',async()=>{
   vi.stubGlobal('MediaRecorder',MockRecorder)
   vi.stubGlobal('navigator',{mediaDevices:{getUserMedia:vi.fn(async()=>{throw new Error('denied')})}})
   const ready=vi.fn()
   render(<VoiceRecorder onReady={ready} onCancel={vi.fn()}/>)
   fireEvent.click(screen.getByRole('button',{name:'Start recording'}))
   await waitFor(()=>expect(screen.getByText(/Microphone access was denied/)).toBeInTheDocument())
   expect(ready).not.toHaveBeenCalled()
 })
})

function mockVoice(){
 const stop=vi.fn()
 const media=vi.fn(async()=>({getTracks:()=>[{stop}]}))
 let serial=0
 const create=vi.fn(()=> 'blob:voice-'+(++serial)),revoke=vi.fn()
 vi.stubGlobal('MediaRecorder',MockRecorder)
 vi.stubGlobal('navigator',{mediaDevices:{getUserMedia:media}})
 vi.stubGlobal('URL',{createObjectURL:create,revokeObjectURL:revoke})
 return {stop,media,create,revoke}
}

it('finishes a failed paused preview locally, releases capture, and sends the finalized file once only',async()=>{
 const m=mockVoice(),ready=vi.fn(),cancel=vi.fn()
 const view=render(<VoiceRecorder onReady={ready} onCancel={cancel}/>)
 fireEvent.click(screen.getByRole('button',{name:'Start recording'}))
 await screen.findByRole('button',{name:'Pause recording'})
 fireEvent.click(screen.getByRole('button',{name:'Pause recording'}))
 fireEvent.error(view.container.querySelector('audio')!)
 expect(screen.getByText(/Choose Finish to preview the complete recording/)).toBeInTheDocument()
 expect(ready).not.toHaveBeenCalled()
 expect(m.stop).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('button',{name:'Finish to preview'}))
 expect(await screen.findByText(/recording finished/)).toBeInTheDocument()
 expect(screen.queryByRole('button',{name:'Resume recording'})).not.toBeInTheDocument()
 expect(screen.getByRole('button',{name:'Play audio'})).toBeInTheDocument()
 expect(screen.queryByText(/paused preview is unavailable/)).not.toBeInTheDocument()
 expect(m.stop).toHaveBeenCalledTimes(1)
 expect(m.revoke).toHaveBeenCalledWith('blob:voice-1')
 expect(ready).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('button',{name:'Send voice message'}))
 expect(ready).toHaveBeenCalledTimes(1)
 expect(ready).toHaveBeenCalledWith(expect.objectContaining({type:'audio/webm',size:36}))
 fireEvent.click(screen.getByRole('button',{name:'Send voice message'}))
 expect(ready).toHaveBeenCalledTimes(1)
 expect(m.revoke).toHaveBeenCalledWith('blob:voice-2')
})
it('discards a finalized recording and revokes its local preview without sending',async()=>{
 const m=mockVoice(),ready=vi.fn(),cancel=vi.fn()
 render(<VoiceRecorder onReady={ready} onCancel={cancel}/>)
 fireEvent.click(screen.getByRole('button',{name:'Start recording'}))
 await screen.findByRole('button',{name:'Finish to preview'})
 fireEvent.click(screen.getByRole('button',{name:'Finish to preview'}))
 await screen.findByText(/recording finished/)
 expect(m.stop).toHaveBeenCalledTimes(1)
 fireEvent.click(screen.getByRole('button',{name:'Discard voice recording'}))
 expect(ready).not.toHaveBeenCalled();expect(cancel).toHaveBeenCalledTimes(1)
 expect(m.revoke).toHaveBeenCalledWith('blob:voice-1')
})
it('prevents a rapid Send while finish is pending and ignores a late onstop after account switch',async()=>{
 const m=mockVoice(),ready=vi.fn()
 const holder:{current:DelayedRecorder|null}={current:null}
 class DelayedRecorder extends MockRecorder{
  constructor(){super();holder.current=this}
  stop(){this.state='inactive'}
  complete(){this.requestData();this.onstop?.()}
 }
 vi.stubGlobal('MediaRecorder',DelayedRecorder)
 const view=render(<VoiceRecorder onReady={ready} onCancel={vi.fn()}/>)
 fireEvent.click(screen.getByRole('button',{name:'Start recording'}))
 await screen.findByRole('button',{name:'Finish to preview'})
 fireEvent.click(screen.getByRole('button',{name:'Finish to preview'}))
 expect(screen.getByText('Finalizing recording…')).toBeInTheDocument()
 expect(screen.getByRole('button',{name:'Send voice message'})).toBeDisabled()
 fireEvent.click(screen.getByRole('button',{name:'Send voice message'}))
 expect(ready).not.toHaveBeenCalled();expect(m.stop).toHaveBeenCalledTimes(1)
 view.unmount()
 holder.current!.complete()
 expect(ready).not.toHaveBeenCalled();expect(m.create).not.toHaveBeenCalled()
})
it('releases finalized preview on unmount without sending, including a repeated stop callback',async()=>{
 const m=mockVoice(),ready=vi.fn()
 const holder:{current:MockRecorder|null}={current:null}
 class DuplicateRecorder extends MockRecorder{constructor(){super();holder.current=this}}
 vi.stubGlobal('MediaRecorder',DuplicateRecorder)
 const view=render(<VoiceRecorder onReady={ready} onCancel={vi.fn()}/>)
 fireEvent.click(screen.getByRole('button',{name:'Start recording'}))
 await screen.findByRole('button',{name:'Finish to preview'})
 fireEvent.click(screen.getByRole('button',{name:'Finish to preview'}))
 await screen.findByText(/recording finished/)
 holder.current!.onstop?.()
 expect(screen.getByText(/recording finished/)).toBeInTheDocument()
 view.unmount()
 expect(ready).not.toHaveBeenCalled()
 expect(m.create).toHaveBeenCalledTimes(1);expect(m.revoke).toHaveBeenCalledWith('blob:voice-1')
})

it('stops a late microphone permission grant after the recorder is unmounted',async()=>{
 let resolve!:(stream:unknown)=>void
 const stop=vi.fn(),media=vi.fn(()=>new Promise(r=>{resolve=r}))
 vi.stubGlobal('MediaRecorder',MockRecorder);vi.stubGlobal('navigator',{mediaDevices:{getUserMedia:media}})
 const ready=vi.fn()
 const view=render(<VoiceRecorder onReady={ready} onCancel={vi.fn()}/>)
 fireEvent.click(screen.getByRole('button',{name:'Start recording'}))
 expect(screen.getByText(/Waiting for microphone/)).toBeInTheDocument()
 view.unmount()
 await act(async()=>resolve({getTracks:()=>[{stop}]}))
 expect(stop).toHaveBeenCalledTimes(1);expect(ready).not.toHaveBeenCalled()
})
it('does not suggest sending when the finalized browser preview itself fails',async()=>{
 mockVoice()
 const ready=vi.fn()
 const view=render(<VoiceRecorder onReady={ready} onCancel={vi.fn()}/>)
 fireEvent.click(screen.getByRole('button',{name:'Start recording'}))
 await screen.findByRole('button',{name:'Finish to preview'})
 fireEvent.click(screen.getByRole('button',{name:'Finish to preview'}))
 await screen.findByText(/recording finished/)
 fireEvent.error(view.container.querySelector('audio')!)
 expect(screen.getByText(/try playback again or discard/)).toBeInTheDocument()
 expect(screen.queryByText(/only after sending/)).not.toBeInTheDocument()
 expect(ready).not.toHaveBeenCalled()
})
