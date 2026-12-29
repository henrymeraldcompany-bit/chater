import {afterEach,expect,it,vi} from 'vitest'
import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import LocalTranslationDialog from './LocalTranslationDialog'
afterEach(()=>{cleanup();vi.unstubAllGlobals()})
it('explains unavailable browser and never pretends to translate',()=>{
 vi.stubGlobal('Translator',undefined)
 render(<LocalTranslationDialog text="Private message" onClose={vi.fn()}/>)
 expect(screen.getByRole('status')).toHaveTextContent('not available')
 expect(screen.queryByRole('button',{name:'Check languages'})).not.toBeInTheDocument()
 expect(screen.queryByText('Private message')).not.toBeInTheDocument()
})
it('requires an explicit pair check and second download consent, shows truthful result and clears on language change',async()=>{
 const instance={translate:vi.fn(async()=> 'Bonjour'),destroy:vi.fn()}
 const api={availability:vi.fn(async()=> 'downloadable'),create:vi.fn(async()=>instance)}
 vi.stubGlobal('Translator',api)
 render(<LocalTranslationDialog text="Hello" onClose={vi.fn()}/>)
 expect(api.availability).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('button',{name:'Check languages'}))
 expect(await screen.findByRole('button',{name:'Download language packs and translate'})).toBeEnabled()
 expect(api.create).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('button',{name:'Download language packs and translate'}))
 expect(await screen.findByText('Bonjour')).toHaveAttribute('lang','fr')
 expect(instance.translate).toHaveBeenCalledWith('Hello',expect.objectContaining({signal:expect.any(AbortSignal)}))
 expect(instance.destroy).toHaveBeenCalledTimes(1)
 fireEvent.change(screen.getByLabelText('To'),{target:{value:'en'}})
 expect(screen.queryByText('Bonjour')).not.toBeInTheDocument()
 expect(screen.getByRole('button',{name:'Check languages'})).toBeDisabled()
})
it('reports unsupported pair and never creates the translator',async()=>{
 const api={availability:vi.fn(async()=> 'unavailable'),create:vi.fn()}
 vi.stubGlobal('Translator',api)
 render(<LocalTranslationDialog text="Hello" onClose={vi.fn()}/>)
 fireEvent.click(screen.getByRole('button',{name:'Check languages'}))
 expect(await screen.findByText(/language pair or device is not supported/)).toBeInTheDocument()
 expect(api.create).not.toHaveBeenCalled()
})
it('cancels a late translation and destroys the instance when dialog closes',async()=>{
 let resolve!:(value:string)=>void
 const instance={translate:vi.fn(()=>new Promise<string>(r=>{resolve=r})),destroy:vi.fn()}
 const api={availability:vi.fn(async()=> 'available'),create:vi.fn(async()=>instance)}
 vi.stubGlobal('Translator',api)
 const view=render(<LocalTranslationDialog text="Hello" onClose={vi.fn()}/>)
 fireEvent.click(screen.getByRole('button',{name:'Check languages'}))
 fireEvent.click(await screen.findByRole('button',{name:'Translate on device'}))
 await waitFor(()=>expect(instance.translate).toHaveBeenCalled())
 view.unmount()
 expect(instance.translate.mock.calls[0]).toBeDefined()
 await act(async()=>{resolve('Late result')})
 expect(instance.destroy).toHaveBeenCalledTimes(1)
 expect(screen.queryByText('Late result')).not.toBeInTheDocument()
})
