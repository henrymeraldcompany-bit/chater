import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,describe,expect,it,vi} from 'vitest'
import CallAudioDataSaver from './CallAudioDataSaver'
import {InterfaceLanguageContext} from '../lib/interfaceLanguage'
afterEach(cleanup)
function fakeSender(){
 let encodings:RTCRtpEncodingParameters[]=[{active:true,maxBitrate:64000}]
 const set=vi.fn(async(p:RTCRtpSendParameters)=>{encodings=structuredClone(p.encodings)})
 const get=vi.fn(()=>({transactionId:'current',encodings:structuredClone(encodings),codecs:[],headerExtensions:[],rtcp:{}} as RTCRtpSendParameters))
 const getStats=vi.fn(async()=>new Map<string,unknown>([['out',{type:'outbound-rtp',kind:'audio',packetsSent:42,codecId:'codec'}],['codec',{type:'codec',mimeType:'audio/opus'}]]))
 const changeCodec=(mimeType:string)=>getStats.mockResolvedValue(new Map<string,unknown>([['out',{type:'outbound-rtp',kind:'audio',packetsSent:42,codecId:'codec'}],['codec',{type:'codec',mimeType}]]))
 return {sender:{getParameters:get,setParameters:set,getStats} as unknown as RTCRtpSender,get,set,getStats,changeCodec,changeCap:(maxBitrate:number)=>{encodings[0].maxBitrate=maxBitrate}}
}
describe('low-data audio call control',()=>{
 it('checks actual Opus, explicitly caps outgoing audio and restores the exact original bitrate',async()=>{
  const {sender,get,set,getStats}=fakeSender(),view=render(<CallAudioDataSaver sender={sender} enabled/>)
  expect(set).not.toHaveBeenCalled();expect(getStats).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'Low-data audio: Off'}))
  await screen.findByRole('button',{name:'Low-data audio: On',pressed:true})
  expect(get().encodings[0].maxBitrate).toBe(32000)
  expect(screen.getByText(/Actual data use varies/)).toBeInTheDocument()
  view.rerender(<CallAudioDataSaver sender={sender} enabled={false}/>)
  expect(screen.getByRole('button',{name:'Low-data audio: On',pressed:false})).toBeDisabled()
  expect(screen.getByText('Audio data limit will be checked after reconnection.')).toBeInTheDocument()
  view.rerender(<CallAudioDataSaver sender={sender} enabled/>)
  await screen.findByRole('button',{name:'Low-data audio: On',pressed:true})
  expect(set).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByRole('button',{name:'Low-data audio: On'}))
  await screen.findByRole('button',{name:'Low-data audio: Off',pressed:false})
  expect(get().encodings[0].maxBitrate).toBe(64000)
 })
 it('refuses an incompatible codec and a denied parameter operation',async()=>{
  const f=fakeSender();f.changeCodec('audio/PCMU');render(<CallAudioDataSaver sender={f.sender} enabled/>)
  fireEvent.click(screen.getByRole('button',{name:'Low-data audio: Off'}))
  await screen.findByText(/Outgoing Opus audio is not confirmed/)
  expect(f.set).not.toHaveBeenCalled()
  f.changeCodec('audio/opus');f.set.mockRejectedValueOnce(Error('unsupported'))
  fireEvent.click(screen.getByRole('button',{name:'Low-data audio: Off'}))
  await screen.findByText(/Could not change audio data usage/)
  expect(screen.getByRole('button',{name:'Low-data audio: Off',pressed:false})).toBeEnabled()
 })
 it('detects an ignored limit or a lost cap after reconnect and never reapplies automatically',async()=>{
  const f=fakeSender(),view=render(<CallAudioDataSaver sender={f.sender} enabled/>)
  f.set.mockResolvedValueOnce(undefined)
  fireEvent.click(screen.getByRole('button',{name:'Low-data audio: Off'}))
  await screen.findByRole('button',{name:'Restore normal audio',pressed:false})
  fireEvent.click(screen.getByRole('button',{name:'Restore normal audio'}))
  await screen.findByRole('button',{name:'Low-data audio: Off'})
  fireEvent.click(screen.getByRole('button',{name:'Low-data audio: Off'}))
  await screen.findByRole('button',{name:'Low-data audio: On',pressed:true})
  view.rerender(<CallAudioDataSaver sender={f.sender} enabled={false}/>)
  f.changeCap(64000)
  view.rerender(<CallAudioDataSaver sender={f.sender} enabled/>)
  await screen.findByText(/Audio data limit could not be confirmed/)
  expect(screen.getByRole('button',{name:'Restore normal audio',pressed:false})).toBeEnabled()
  expect(f.set).toHaveBeenCalledTimes(3)
 })
 it('cannot write after closing while waiting for codec statistics',async()=>{
  const f=fakeSender();let done!:(stats:Map<string,unknown>)=>void
  f.getStats.mockImplementationOnce(()=>new Promise(resolve=>{done=resolve}))
  const view=render(<CallAudioDataSaver sender={f.sender} enabled/>)
  fireEvent.click(screen.getByRole('button',{name:'Low-data audio: Off'}))
  fireEvent.click(screen.getByRole('button',{name:'Changing audio quality…'}))
  view.unmount()
  await act(async()=>done(new Map([['out',{type:'outbound-rtp',kind:'audio',packetsSent:42,codecId:'codec'}],['codec',{type:'codec',mimeType:'audio/opus'}]])))
  expect(f.set).not.toHaveBeenCalled()
 })
 it('changes language without changing data settings or sender identity',async()=>{
  const f=fakeSender(),view=render(<InterfaceLanguageContext.Provider value="fr"><CallAudioDataSaver sender={f.sender} enabled/></InterfaceLanguageContext.Provider>)
  fireEvent.click(screen.getByRole('button',{name:'Audio économique : désactivé'}))
  await screen.findByRole('button',{name:'Audio économique : activé',pressed:true})
  view.rerender(<InterfaceLanguageContext.Provider value="en"><CallAudioDataSaver sender={f.sender} enabled/></InterfaceLanguageContext.Provider>)
  await waitFor(()=>expect(screen.getByRole('button',{name:'Low-data audio: On',pressed:true})).toBeEnabled())
  expect(f.set).toHaveBeenCalledTimes(1)
 })
})
