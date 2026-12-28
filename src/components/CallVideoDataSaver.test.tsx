import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,describe,expect,it,vi} from 'vitest'
import CallVideoDataSaver from './CallVideoDataSaver'
afterEach(cleanup)
function fakeSender(){
 let encodings:RTCRtpEncodingParameters[]=[{active:true,maxBitrate:900000}]
 const set=vi.fn(async(p:RTCRtpSendParameters)=>{encodings=structuredClone(p.encodings)})
 const get=vi.fn(()=>({transactionId:'current',encodings:structuredClone(encodings),codecs:[],headerExtensions:[],rtcp:{}} as RTCRtpSendParameters))
 return {sender:{getParameters:get,setParameters:set} as unknown as RTCRtpSender,get,set}
}
describe('low-data video call control',()=>{
 it('changes real sender settings only on click and restores the prior bitrate',async()=>{
  const {sender,get,set}=fakeSender()
  const r=render(<CallVideoDataSaver sender={sender} enabled={true}/>)
  expect(set).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'Low-data video: Off'}))
  await screen.findByRole('button',{name:'Low-data video: On',pressed:true})
  expect(get().encodings[0].maxBitrate).toBe(240000)
  r.rerender(<CallVideoDataSaver sender={sender} enabled={false}/>)
  expect(screen.getByRole('button',{name:'Low-data video: On'})).toBeDisabled()
  r.rerender(<CallVideoDataSaver sender={sender} enabled={true}/>)
  fireEvent.click(screen.getByRole('button',{name:'Low-data video: On'}))
  await screen.findByRole('button',{name:'Low-data video: Off',pressed:false})
  expect(get().encodings[0].maxBitrate).toBe(900000)
 })
 it('reports an unsupported or denied control without claiming success',async()=>{
  const {sender,set}=fakeSender();set.mockRejectedValueOnce(Error('Not supported'))
  render(<CallVideoDataSaver sender={sender} enabled={true}/>)
  fireEvent.click(screen.getByRole('button',{name:'Low-data video: Off'}))
  await screen.findByText(/Could not change video data usage/)
  expect(screen.getByRole('button',{name:'Low-data video: Off',pressed:false})).toBeEnabled()
 })
 it('offers restoration when the browser did not confirm a change',async()=>{
  const {sender,set}=fakeSender();set.mockResolvedValueOnce(undefined)
  render(<CallVideoDataSaver sender={sender} enabled={true}/>)
  fireEvent.click(screen.getByRole('button',{name:'Low-data video: Off'}))
  await screen.findByRole('button',{name:'Restore normal video'})
  fireEvent.click(screen.getByRole('button',{name:'Restore normal video'}))
  await screen.findByRole('button',{name:'Low-data video: Off'})
 })
 it('does not accept duplicate clicks or update a closed call after the operation settles',async()=>{
  const {sender,set}=fakeSender();let done=()=>{}
  set.mockImplementationOnce(()=>new Promise<void>(r=>{done=r}))
  const r=render(<CallVideoDataSaver sender={sender} enabled={true}/>)
  fireEvent.click(screen.getByRole('button',{name:'Low-data video: Off'}))
  fireEvent.click(screen.getByRole('button',{name:'Changing video quality…'}))
  expect(set).toHaveBeenCalledTimes(1)
  r.unmount();await act(async()=>done())
  await waitFor(()=>expect(screen.queryByRole('button')).not.toBeInTheDocument())
 })
})
