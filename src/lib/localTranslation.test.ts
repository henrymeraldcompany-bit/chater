import {afterEach,expect,it,vi} from 'vitest'
import {browserTranslator,checkTranslationPair,translateOnDevice,translationStillVisible,translationTarget} from './localTranslation'
const pair={sourceLanguage:'en',targetLanguage:'fr'}
afterEach(()=>vi.unstubAllGlobals())
it('only allows valid, confirmed, unchanged, still-visible text in an authorized thread',()=>{
 const row={id:'m',text:'Hello'}
 const target=translationTarget(row)
 expect(target).toEqual(row)
 expect(translationStillVisible(target,[row],true)).toBe(true)
 expect(translationStillVisible(target,[row],false)).toBe(false)
 expect(translationStillVisible(target,[],true)).toBe(false)
 expect(translationStillVisible(target,[{...row,text:'Edited'}],true)).toBe(false)
 expect(translationStillVisible(target,[{...row,pending:true}],true)).toBe(false)
 expect(translationStillVisible(target,[{...row,deletedAt:1}],true)).toBe(false)
 expect(translationTarget({...row,text:' '})).toBeNull()
 expect(translationTarget({...row,text:'x'.repeat(4001)})).toBeNull()
})
it('checks pair without transferring text, uses only browser API and cleans up the exact translator',async()=>{
 const monitor=new EventTarget(),progress=vi.fn(),controller=new AbortController()
 const instance={translate:vi.fn(async()=> 'Bonjour'),measureInputUsage:vi.fn(async()=>4),inputQuota:10,destroy:vi.fn()}
 const api={availability:vi.fn(async()=> 'downloadable'),create:vi.fn(async(options:{monitor:(target:EventTarget)=>void})=>{options.monitor(monitor);monitor.dispatchEvent(Object.assign(new Event('downloadprogress'),{loaded:.42}));return instance})}
 vi.stubGlobal('Translator',api)
 const local=browserTranslator()!
 expect(await checkTranslationPair(local,pair)).toBe('downloadable')
 expect(api.availability).toHaveBeenCalledWith(pair)
 expect(api.create).not.toHaveBeenCalled()
 expect(await translateOnDevice(local,pair,'Hello',controller.signal,progress)).toBe('Bonjour')
 expect(progress).toHaveBeenCalledWith(42)
 expect(instance.translate).toHaveBeenCalledWith('Hello',{signal:controller.signal})
 expect(instance.destroy).toHaveBeenCalledTimes(1)
 expect(await checkTranslationPair(local,{...pair,targetLanguage:'en'})).toBe('unavailable')
})
it('rejects over-quota input without invoking translate, discards a late instance after cancellation',async()=>{
 const instance={translate:vi.fn(async()=> 'Bonjour'),measureInputUsage:vi.fn(async()=>11),inputQuota:10,destroy:vi.fn()}
 let resolve!:(value:typeof instance)=>void
 const api={availability:vi.fn(async()=> 'available'),create:vi.fn(async()=>instance)}
 vi.stubGlobal('Translator',api)
 await expect(translateOnDevice(browserTranslator()!,pair,'Hello',new AbortController().signal,vi.fn())).rejects.toThrow('limit')
 expect(instance.translate).not.toHaveBeenCalled();expect(instance.destroy).toHaveBeenCalledTimes(1)
 api.create.mockImplementation(()=>new Promise(r=>{resolve=r}))
 const controller=new AbortController()
 const promise=translateOnDevice(browserTranslator()!,pair,'Hello',controller.signal,vi.fn())
 controller.abort();resolve(instance)
 await expect(promise).rejects.toMatchObject({name:'AbortError'})
 expect(instance.destroy).toHaveBeenCalledTimes(2)
 expect(instance.translate).not.toHaveBeenCalled()
})
