import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,describe,expect,it,vi} from 'vitest'
import {InterfaceLanguageContext} from '../lib/interfaceLanguage'
import type {ScheduledCall} from '../lib/callPlans'
import ScheduledCallPlans from './ScheduledCallPlans'
const f=vi.hoisted(()=>({prepare:vi.fn(),download:vi.fn()}))
vi.mock('../lib/callPlans',async original=>({...await original<typeof import('../lib/callPlans')>(),prepareCallPlanCalendar:f.prepare}))
vi.mock('../lib/groupEventCalendar',async original=>({...await original<typeof import('../lib/groupEventCalendar')>(),downloadEventCalendar:f.download}))
const p=():ScheduledCall=>({id:'plan1',target:{uid:'peer',displayName:'Private contact',username:'peer',photoURL:''},kind:'video',at:new Date(Date.now()+3600000).toISOString()})
afterEach(()=>{cleanup();vi.clearAllMocks();vi.useRealTimers()})
function setup(plan=p(),blocked:string[]=[]){const props={uid:'owner',rows:[plan],blocked,onCall:vi.fn(),onRemove:vi.fn()};return {props,view:render(<ScheduledCallPlans {...props}/>)}}
describe('call calendar prompt',()=>{
 it('requires explicit calendar download, never starts a call or writes a plan',async()=>{
  f.prepare.mockResolvedValue('calendar file')
  const {props}=setup()
  expect(screen.getByText(/does not automatically ring/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Calendar reminder'}))
  expect(screen.getByText(/without the contact name or call link/)).toBeInTheDocument()
  expect(f.download).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText('Calendar reminder time'),{target:{value:'5'}})
  fireEvent.click(screen.getByRole('button',{name:'Download calendar file'}))
  await waitFor(()=>expect(f.download).toHaveBeenCalledWith('calendar file','call'))
  expect(f.prepare).toHaveBeenCalledWith('owner',props.rows[0],5,'en',expect.any(Function))
  expect(props.onCall).not.toHaveBeenCalled()
  expect(props.onRemove).not.toHaveBeenCalled()
 })
 it('cancels a delayed preparation on removal, navigation, or account switch',async()=>{
  for(const end of ['remove','unmount','switch']){
   let resolve!:(s:string)=>void
   f.prepare.mockImplementationOnce(()=>new Promise<string>(r=>resolve=r))
   const {props,view}=setup()
   fireEvent.click(screen.getByRole('button',{name:'Calendar reminder'}))
   fireEvent.click(screen.getByRole('button',{name:'Download calendar file'}))
   if(end==='remove')fireEvent.click(screen.getByRole('button',{name:'Remove reminder for Private contact'}))
   else if(end==='switch')view.rerender(<ScheduledCallPlans key="another" {...props} uid="another" rows={[]}/>)
   else view.unmount()
   await act(async()=>resolve('late file'))
   expect(f.download).not.toHaveBeenCalled()
   view.unmount()
  }
 })
 it('does not offer a calendar file for blocked or past plans and translates the panel',()=>{
  const former={...p(),at:new Date(Date.now()-3600000).toISOString()}
  const v=setup(former)
  expect(screen.queryByRole('button',{name:'Calendar reminder'})).not.toBeInTheDocument()
  v.view.rerender(<ScheduledCallPlans {...v.props} rows={[p()]} blocked={['peer']}/>)
  expect(screen.queryByRole('button',{name:'Calendar reminder'})).not.toBeInTheDocument()
  v.view.unmount()
  render(<InterfaceLanguageContext.Provider value="fr"><ScheduledCallPlans {...v.props} rows={[p()]}/></InterfaceLanguageContext.Provider>)
  fireEvent.click(screen.getByRole('button',{name:'Rappel de calendrier'}))
  expect(screen.getByRole('button',{name:'Télécharger le fichier calendrier'})).toBeInTheDocument()
  expect(screen.getByLabelText('Heure du rappel de calendrier')).toBeInTheDocument()
 })
})
