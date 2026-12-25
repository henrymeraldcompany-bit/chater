type UpdateInputs={serviceWorker:ServiceWorkerContainer;documentTarget:Document;windowTarget:Window;onReady:()=>void;now?:()=>number}
export const CHECK_INTERVAL=5*60*1000
export function watchAppUpdates({serviceWorker,documentTarget,windowTarget,onReady,now=Date.now}:UpdateInputs){
 let stopped=false,busy=false,lastCheck=-Infinity,controller=serviceWorker.controller
 let registration:ServiceWorkerRegistration|undefined
 const changed=()=>{
  const next=serviceWorker.controller
  if(next&&controller&&next!==controller&&!stopped)onReady()
  controller=next
 }
 const check=async()=>{
  if(stopped||busy||documentTarget.visibilityState!=='visible'||windowTarget.navigator.onLine===false||now()-lastCheck<30000)return
  busy=true;lastCheck=now()
  try{
   registration??=await serviceWorker.register(import.meta.env.BASE_URL+'sw.js',{scope:import.meta.env.BASE_URL,updateViaCache:'none'})
   if(!stopped&&controller)await registration.update()
  }catch{/* A temporary offline/busy update must never block Chater. */}
  finally{busy=false}
 }
 serviceWorker.addEventListener('controllerchange',changed)
 documentTarget.addEventListener('visibilitychange',check)
 windowTarget.addEventListener('online',check)
 windowTarget.addEventListener('pageshow',check)
 const timer=windowTarget.setInterval(check,CHECK_INTERVAL)
 void check()
 return()=>{stopped=true;windowTarget.clearInterval(timer);serviceWorker.removeEventListener('controllerchange',changed);documentTarget.removeEventListener('visibilitychange',check);windowTarget.removeEventListener('online',check);windowTarget.removeEventListener('pageshow',check)}
}
