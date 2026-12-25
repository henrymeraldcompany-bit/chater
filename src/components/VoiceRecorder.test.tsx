import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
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
