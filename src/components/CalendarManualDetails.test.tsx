import {act,cleanup,render,screen} from '@testing-library/react'
import {afterEach,expect,it,vi} from 'vitest'
import CalendarManualDetails from './CalendarManualDetails'
import {InterfaceLanguageContext} from '../lib/interfaceLanguage'
afterEach(()=>{cleanup();vi.useRealTimers()})
it('shows a generic localized event and exact reminder time, not a promise that an alert is set',()=>{
 const startAt=Date.now()+3600000
 render(<InterfaceLanguageContext.Provider value="fr"><CalendarManualDetails kind="call" startAt={startAt} lead={15}/></InterfaceLanguageContext.Provider>)
 const panel=screen.getByRole('region',{name:'Configuration manuelle du calendrier'})
 expect(panel).toHaveTextContent('Appel Chater')
 expect(panel).toHaveTextContent('15 min avant')
 expect(panel).toHaveTextContent('Chater n’a pas créé d’événement ni d’alarme')
 expect(panel.querySelectorAll('time')[1]).toHaveAttribute('dateTime',new Date(startAt-900000).toISOString())
})
it('removes manual details when the selected alert time passes, even if the event is still upcoming',()=>{
 vi.useFakeTimers()
 const startAt=Date.now()+61000
 render(<CalendarManualDetails kind="event" startAt={startAt} lead={1}/>)
 expect(screen.getByRole('region',{name:'Manual calendar setup'})).toBeInTheDocument()
 act(()=>vi.advanceTimersByTime(2000))
 expect(screen.queryByRole('region',{name:'Manual calendar setup'})).not.toBeInTheDocument()
 expect(screen.getByRole('status')).toHaveTextContent('Choose a future reminder')
})
