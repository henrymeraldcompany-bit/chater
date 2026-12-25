import {afterEach,expect,it,vi} from 'vitest'
import {watchAppUpdates,CHECK_INTERVAL} from './appUpdate'
afterEach(()=>vi.useRealTimers())
it('registers with cache bypass, checks on foreground and notifies only after a replacement, without reloading',async()=>{
 vi.useFakeTimers()
 const sw=new EventTarget() as ServiceWorkerContainer
 const original={} as ServiceWorker
 Object.defineProperty(sw,'controller',{configurable:true,writable:true,value:original})
 const update=vi.fn(async()=>undefined)
 Object.defineProperty(sw,'register',{value:vi.fn(async()=>({update}))})
 const onReady=vi.fn(),stop=watchAppUpdates({serviceWorker:sw,documentTarget:document,windowTarget:window,onReady})
 await vi.advanceTimersByTimeAsync(1)
 expect(sw.register).toHaveBeenCalledWith(import.meta.env.BASE_URL+'sw.js',{scope:import.meta.env.BASE_URL,updateViaCache:'none'})
 expect(update).toHaveBeenCalledTimes(1)
 window.dispatchEvent(new Event('pageshow'));await vi.advanceTimersByTimeAsync(1)
 expect(update).toHaveBeenCalledTimes(1)
 await vi.advanceTimersByTimeAsync(CHECK_INTERVAL)
 expect(update).toHaveBeenCalledTimes(2)
 Object.defineProperty(sw,'controller',{value:{} as ServiceWorker})
 sw.dispatchEvent(new Event('controllerchange'))
 expect(onReady).toHaveBeenCalledTimes(1)
 stop()
 await vi.advanceTimersByTimeAsync(CHECK_INTERVAL)
 expect(update).toHaveBeenCalledTimes(2)
})
