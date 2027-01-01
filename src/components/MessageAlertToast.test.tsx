import {cleanup,fireEvent,render,screen} from '@testing-library/react'
import {afterEach,expect,it,vi} from 'vitest'
import MessageAlertToast from './MessageAlertToast'
import {InterfaceLanguageContext} from '../lib/interfaceLanguage'
afterEach(cleanup)
it('immediately removes names from visible and accessible alert content and keeps explicit navigation',()=>{
 const open=vi.fn(),dismiss=vi.fn()
 const view=render(<MessageAlertToast scope="direct" name="Private person" mode="named" onOpen={open} onDismiss={dismiss}/>)
 expect(screen.getByText('Private person')).toBeInTheDocument()
 view.rerender(<MessageAlertToast scope="direct" name="Private person" mode="private" onOpen={open} onDismiss={dismiss}/>)
 expect(screen.queryByText('Private person')).not.toBeInTheDocument()
 expect(view.container.innerHTML).not.toContain('Private person')
 expect(screen.getByText('Open Chater to read your message.')).toBeInTheDocument()
 fireEvent.click(screen.getByRole('button',{name:'Open chat'}));expect(open).toHaveBeenCalledOnce()
 fireEvent.click(screen.getByRole('button',{name:'Dismiss message alert'}));expect(dismiss).toHaveBeenCalledOnce()
 view.rerender(<MessageAlertToast scope="direct" name="Private person" mode="off" onOpen={open} onDismiss={dismiss}/>)
 expect(screen.queryByRole('status')).not.toBeInTheDocument()
})
it('never exposes group names on an unavailable preference and localizes only the generic labels',()=>{
 const view=render(<InterfaceLanguageContext.Provider value="fr"><MessageAlertToast scope="group" name="Sensitive group" mode="unavailable" onDismiss={vi.fn()}/></InterfaceLanguageContext.Provider>)
 expect(screen.getByText('Nouveau message de groupe')).toBeInTheDocument()
 expect(view.container.innerHTML).not.toContain('Sensitive group')
 expect(screen.queryByRole('button',{name:'Ouvrir le groupe'})).not.toBeInTheDocument()
 expect(screen.getByRole('button',{name:'Ignorer l’alerte de groupe'})).toBeInTheDocument()
})
