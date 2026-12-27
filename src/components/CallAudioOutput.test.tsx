import {useRef} from 'react'
import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,describe,expect,it,vi} from 'vitest'
import CallAudioOutput from './CallAudioOutput'
import {audioOutputChoices} from '../lib/callAudioOutput'
const device=(kind:MediaDeviceKind,deviceId:string,label:string)=>({kind,deviceId,label,groupId:'group',toJSON:()=>({})})
const output=device('audiooutput','headset','USB headset')
const defaultOutput=device('audiooutput','default','Default')
const input=device('audioinput','mic','Mic')
const camera=device('videoinput','cam','Camera')
function Harness({enabled=true,video=false,call='one'}:{enabled?:boolean;video?:boolean;call?:string}){
 return <Call key={call} enabled={enabled} video={video}/>
}
function Call({enabled,video}:{enabled:boolean;video:boolean}){
 const ref=useRef<HTMLMediaElement|null>(null)
 return <>{video?<video ref={el=>{ref.current=el}}/>:<audio ref={el=>{ref.current=el}}/>}<CallAudioOutput mediaRef={ref} enabled={enabled}/></>
}
let routes:WeakMap<HTMLMediaElement,string>
const setSink=vi.fn(async function(this:HTMLMediaElement,id:string){routes.set(this,id)})
const install=()=>{
 routes=new WeakMap()
 Object.defineProperty(HTMLMediaElement.prototype,'setSinkId',{configurable:true,value:setSink})
 Object.defineProperty(HTMLMediaElement.prototype,'sinkId',{configurable:true,get:function(this:HTMLMediaElement){return routes.get(this)||''}})
}
const getMedia=vi.fn()
const configure=(list?:()=>Promise<MediaDeviceInfo[]>,pick?:()=>Promise<MediaDeviceInfo>)=>Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{enumerateDevices:list,selectAudioOutput:pick,getUserMedia:getMedia}})
const open=()=>fireEvent.click(screen.getByRole('button',{name:'Audio output'}))
describe('call audio output',()=>{
 afterEach(()=>{cleanup();vi.clearAllMocks();vi.restoreAllMocks();Reflect.deleteProperty(HTMLMediaElement.prototype,'setSinkId');Reflect.deleteProperty(HTMLMediaElement.prototype,'sinkId');Reflect.deleteProperty(navigator,'mediaDevices')})
 it('filters out capture devices, hidden IDs, duplicate and system aliases',()=>{
  expect(audioOutputChoices([camera,input,defaultOutput,output,output,device('audiooutput','','Hidden'),device('audiooutput','second','')])).toEqual([{id:'',label:'System default'},{id:'headset',label:'USB headset'},{id:'second',label:'Audio output 2'}])
 })
 it('unsupported browser gives honest OS guidance without a fake selector',()=>{
  const list=vi.fn(async()=>[output]);configure(list)
  render(<Harness/>);open()
  expect(screen.getByText(/does not support in-app output selection/)).toBeInTheDocument()
  expect(screen.queryByRole('button',{name:'Choose output'})).not.toBeInTheDocument()
  expect(list).not.toHaveBeenCalled();expect(getMedia).not.toHaveBeenCalled()
 })
 it('explicit list and output selection routes only actual receiving audio, resets default',async()=>{
  install();const list=vi.fn(async()=>[input,output,defaultOutput]);configure(list)
  const {container}=render(<Harness/>)
  expect(list).not.toHaveBeenCalled();open();expect(list).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'Show available outputs'}))
  const headset=await screen.findByRole('button',{name:'USB headset'})
  expect(screen.queryByRole('button',{name:'Mic'})).not.toBeInTheDocument()
  fireEvent.click(headset)
  await screen.findByText('Audio output selected: USB headset.')
  expect(setSink.mock.contexts.at(-1)).toBe(container.querySelector('audio'))
  expect(setSink).toHaveBeenLastCalledWith('headset')
  expect(headset).toHaveAttribute('aria-pressed','true')
  fireEvent.click(screen.getByRole('button',{name:'Use system default'}))
  await screen.findByText('Audio output selected: System default.')
  expect(setSink).toHaveBeenLastCalledWith('');expect(getMedia).not.toHaveBeenCalled()
 })
 it('native picker is called from explicit click, video output routed; refusal preserves selected route',async()=>{
  install();const pick=vi.fn(async()=>output);configure(undefined,pick)
  const {container}=render(<Harness video/>);open();expect(pick).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'Choose output'}))
  expect(pick).toHaveBeenCalledTimes(1)
  await screen.findByText('Audio output selected: USB headset.')
  expect(setSink.mock.contexts.at(-1)).toBe(container.querySelector('video'))
  pick.mockRejectedValueOnce(Object.assign(new Error(),{name:'NotAllowedError'}))
  fireEvent.click(screen.getByRole('button',{name:'Choose output'}))
  await screen.findByText(/browser cancelled or denied/)
  expect(screen.getByText('USB headset',{selector:'strong'})).toBeInTheDocument()
  expect(setSink).toHaveBeenCalledTimes(1)
 })
 it('does not change route after browser rejection and flags disappearance on list refresh',async()=>{
  install();const list=vi.fn(async()=>[output]);configure(list)
  render(<Harness/>);open();fireEvent.click(screen.getByRole('button',{name:'Show available outputs'}))
  const headset=await screen.findByRole('button',{name:'USB headset'})
  setSink.mockRejectedValueOnce(Object.assign(new Error(),{name:'NotFoundError'}));fireEvent.click(headset)
  await screen.findByText(/That audio output is unavailable/);expect(screen.getByText('System default',{selector:'strong'})).toBeInTheDocument()
  fireEvent.click(headset);await screen.findByText('Audio output selected: USB headset.')
  list.mockResolvedValueOnce([]);fireEvent.click(screen.getByRole('button',{name:'Refresh outputs'}))
  await screen.findByText(/selected output is no longer listed/)
  expect(setSink).toHaveBeenCalledTimes(2)
  expect(screen.getByRole('button',{name:'Use system default'})).toBeEnabled()
 })
 it('late native picker cannot select a device on a new call or account',async()=>{
  install();let resolve:(d:MediaDeviceInfo)=>void=()=>undefined
  const pick=vi.fn(()=>new Promise<MediaDeviceInfo>(r=>{resolve=r}));configure(undefined,pick)
  const {rerender}=render(<Harness/>);open();fireEvent.click(screen.getByRole('button',{name:'Choose output'}))
  rerender(<Harness call="two"/>)
  await act(async()=>resolve(output));expect(setSink).not.toHaveBeenCalled()
  open();expect(screen.getByText('System default',{selector:'strong'})).toBeInTheDocument()
 })
 it('keeps successful selection through temporary reconnect without asking permission again',async()=>{
  install();const pick=vi.fn(async()=>output);configure(undefined,pick)
  const {rerender}=render(<Harness/>);open();fireEvent.click(screen.getByRole('button',{name:'Choose output'}))
  await screen.findByText('Audio output selected: USB headset.')
  rerender(<Harness enabled={false}/>);expect(screen.queryByRole('button',{name:'Audio output'})).not.toBeInTheDocument()
  rerender(<Harness enabled/>);await waitFor(()=>expect(screen.getByText('USB headset',{selector:'strong'})).toBeInTheDocument())
  expect(setSink).toHaveBeenCalledTimes(1);expect(pick).toHaveBeenCalledTimes(1)
 })
})
