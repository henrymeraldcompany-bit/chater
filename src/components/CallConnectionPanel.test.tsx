import {afterEach,expect,it} from 'vitest'
import {cleanup,render,screen} from '@testing-library/react'
import CallConnectionPanel from './CallConnectionPanel'
import {InterfaceLanguageContext} from '../lib/interfaceLanguage'
afterEach(cleanup)
it('never invents missing metrics and labels incoming loss separately without call history',()=>{
 const {rerender}=render(<CallConnectionPanel details={null} video/>)
 expect(screen.getByText('Fresh connection data unavailable.')).toBeInTheDocument()
 expect(screen.getAllByText('Not yet measured')).toHaveLength(4)
 rerender(<CallConnectionPanel details={{roundTripMs:.2,audioLossPercent:0,videoLossPercent:.04,path:'relay'}} video/>)
 expect(screen.getByText('<1 ms')).toBeInTheDocument()
 expect(screen.getByText('0%')).toBeInTheDocument()
 expect(screen.getByText('<0.1%')).toBeInTheDocument()
 expect(screen.getByText('Relay connection')).toBeInTheDocument()
 expect(screen.getByText(/does not store or share addresses or media/)).toBeInTheDocument()
})
it('localizes connection status and uses French decimal formatting',()=>{
 render(<InterfaceLanguageContext.Provider value="fr"><CallConnectionPanel details={{roundTripMs:150,audioLossPercent:2.5,videoLossPercent:null,path:'mixed'}} video={false}/></InterfaceLanguageContext.Provider>)
 expect(screen.getByText('Détails de la connexion')).toBeInTheDocument()
 expect(screen.getByText('Trajets mixtes')).toBeInTheDocument()
 expect(screen.getByText('2,5%')).toBeInTheDocument()
 expect(screen.queryByText('Perte de paquets vidéo entrants')).not.toBeInTheDocument()
})
