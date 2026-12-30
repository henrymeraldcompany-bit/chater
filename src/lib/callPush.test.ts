import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest'
import {webcrypto} from 'node:crypto'
import type {User} from 'firebase/auth'
import {enableCallPush,disableCallPush,deactivateCallPush,reconcileCallPush,getCallPushEnabled,getCallPushStatus,notifyIncomingCall,notifyMissedCall,enableMissedCallPush,disableMissedCallPush,getMissedCallPushStatus,enableMessagePush,disableMessagePush,getMessagePushStatus,syncMessagePushPreferences,notifyCommittedMessage} from './callPush'
const user=(uid:string)=>({uid,emailVerified:true,getIdToken:vi.fn(async()=>uid+'-token')}) as unknown as User
const sub={endpoint:'https://fcm.googleapis.com/fcm/send/synthetic',options:{applicationServerKey:null},toJSON:()=>({endpoint:'https://fcm.googleapis.com/fcm/send/synthetic',keys:{p256dh:'public-test',auth:'auth-test'}}),unsubscribe:vi.fn(async()=>true)}
const state=new Map<string,Response>()
let existing:typeof sub|null=null
const registration={pushManager:{getSubscription:vi.fn(async()=>existing),subscribe:vi.fn(async()=>{existing=sub;return sub})}}
const permission=vi.fn(async():Promise<NotificationPermission>=>'granted')
const mockNotification={permission:'granted' as NotificationPermission,requestPermission:permission}
const network=vi.fn<(url:string,options?:RequestInit)=>Promise<Response>>(async(url)=>new Response(JSON.stringify(url.endsWith('/public-key')?{publicKey:'BAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'}:{ok:true,accepted:1}),{status:200,headers:{'content-type':'application/json'}}))
const cache={match:vi.fn(async(key:string)=>state.get(key)?.clone()),put:vi.fn(async(key:string,response:Response)=>{state.set(key,response.clone())})}
describe('call notification subscription',()=>{
 beforeEach(()=>{
  vi.clearAllMocks();localStorage.clear();state.clear();existing=null;mockNotification.permission='granted'
  vi.stubGlobal('Notification',mockNotification);vi.stubGlobal('PushManager',class{});vi.stubGlobal('isSecureContext',true)
  vi.stubGlobal('crypto',webcrypto)
  vi.stubGlobal('caches',{has:vi.fn(async()=>state.size>0),open:vi.fn(async()=>cache)})
  Object.defineProperty(navigator,'serviceWorker',{configurable:true,value:{ready:Promise.resolve(registration),getRegistration:vi.fn(async()=>registration)}})
  vi.stubGlobal('fetch',network)
 })
 afterEach(()=>{vi.unstubAllGlobals();Reflect.deleteProperty(navigator,'serviceWorker')})
 it('enables only after browser permission and actual authenticated registration',async()=>{
  mockNotification.permission='default'
  permission.mockImplementationOnce(async()=>{mockNotification.permission='granted';return 'granted'})
  const account=user('alice')
  await enableCallPush(account)
  expect(permission).toHaveBeenCalledTimes(1)
  expect(registration.pushManager.subscribe).toHaveBeenCalledWith(expect.objectContaining({userVisibleOnly:true}))
  const request=network.mock.calls.find(([url])=>url.endsWith('/register'))!
  const body=JSON.parse(request[1]!.body as string)
  expect(body.deviceKey).toMatch(/^[A-Za-z0-9_-]{43}$/)
  expect(body.sequence).toBeGreaterThan(0)
  expect(request[1]?.headers).toMatchObject({authorization:'Bearer alice-token'})
  expect(await getCallPushEnabled('alice')).toBe(true)
  expect(await getCallPushEnabled('other')).toBe(false)
 })
 it('does not register or prompt again if notification permission is denied',async()=>{
  mockNotification.permission='denied';permission.mockResolvedValueOnce('denied')
  await expect(enableCallPush(user('alice'))).rejects.toThrow('Notifications are not allowed')
  expect(network).not.toHaveBeenCalled()
  expect(registration.pushManager.subscribe).not.toHaveBeenCalled()
 })
 it('restores same-account notifications without a network write or popup and suppresses inactive accounts',async()=>{
  const alice=user('alice'),bob=user('bob')
  await enableCallPush(alice);network.mockClear();permission.mockClear()
  await reconcileCallPush(alice)
  expect(network).not.toHaveBeenCalled();expect(permission).not.toHaveBeenCalled()
  await reconcileCallPush(bob)
  expect(network.mock.calls.some(([url])=>url.endsWith('/unregister'))).toBe(true)
  const marker=await [...state.values()][0]!.clone().json()
  expect(marker).toMatchObject({uid:'bob',enabled:false})
  expect(await getCallPushEnabled('bob')).toBe(false)
  await deactivateCallPush(bob)
  expect(await [...state.values()][0]!.clone().json()).toMatchObject({uid:null,enabled:false})
 })
 it('reports a missing owner marker as needing repair and restores only after exact registration',async()=>{
  const alice=user('alice')
  await enableCallPush(alice)
  state.clear() // Synthetic eviction or sibling app cache cleanup.
  expect(await getCallPushStatus('alice')).toBe('repair')
  expect(await getCallPushEnabled('alice')).toBe(false)
  network.mockClear();permission.mockClear()
  network.mockImplementationOnce(async()=>{
   expect(await [...state.values()][0]!.clone().json()).toMatchObject({uid:'alice',enabled:false})
   return new Response(JSON.stringify({ok:true}),{status:200})
  })
  await reconcileCallPush(alice)
  expect(network).toHaveBeenCalledTimes(1)
  expect(network.mock.calls[0]?.[0]).toMatch(/register$/)
  expect(JSON.parse(network.mock.calls[0]![1]!.body as string).subscription).toEqual(sub.toJSON())
  expect(permission).not.toHaveBeenCalled()
  expect(registration.pushManager.subscribe).toHaveBeenCalledTimes(1)
  expect(await getCallPushStatus('alice')).toBe('on')
 })
 it('never restores a marker when repair registration fails or account opted out',async()=>{
  const alice=user('alice')
  await enableCallPush(alice);state.clear();network.mockClear()
  network.mockRejectedValueOnce(Error('offline'))
  await reconcileCallPush(alice)
  expect(await getCallPushStatus('alice')).toBe('repair')
  expect(await [...state.values()][0]!.clone().json()).toMatchObject({enabled:false})
  localStorage.removeItem('chater:call-push:enabled:alice')
  state.clear();network.mockClear()
  await reconcileCallPush(alice)
  expect(network).not.toHaveBeenCalled()
  expect(await getCallPushStatus('alice')).toBe('off')
  expect(await [...state.values()][0]!.clone().json()).toMatchObject({enabled:false})
 })
 it('re-registers changed subscription keys even when browser endpoint and owner are unchanged',async()=>{
  const alice=user('alice')
  await enableCallPush(alice)
  existing={...sub,toJSON:()=>({...sub.toJSON(),keys:{p256dh:'new-test-key',auth:'auth-test'}})}
  expect(await getCallPushStatus('alice')).toBe('repair')
  network.mockClear()
  await reconcileCallPush(alice)
  expect(network).toHaveBeenCalledTimes(1)
  expect(JSON.parse(network.mock.calls[0]![1]!.body as string).subscription.keys.p256dh).toBe('new-test-key')
  expect(await getCallPushStatus('alice')).toBe('on')
 })
 it('does not revive a marker after switching away during a repair request',async()=>{
  const alice=user('alice')
  await enableCallPush(alice);state.clear();network.mockClear()
  let finish!:(response:Response)=>void
  let started!:()=>void
  const pending=new Promise<void>(resolve=>{started=resolve})
  network.mockImplementationOnce(async()=>{started();return new Promise<Response>(resolve=>{finish=resolve})})
  const repair=reconcileCallPush(alice)
  await pending
  await deactivateCallPush(alice)
  finish(new Response(JSON.stringify({ok:true}),{status:200}))
  await repair
  expect(await [...state.values()][0]!.clone().json()).toMatchObject({uid:null,enabled:false})
  expect(await getCallPushEnabled('alice')).toBe(false)
 })
 it('does not overwrite a newer tab owner marker when an old registration resolves late',async()=>{
  const alice=user('alice')
  await enableCallPush(alice);state.clear();network.mockClear()
  let finish!:(response:Response)=>void
  let started!:()=>void
  const pending=new Promise<void>(resolve=>{started=resolve})
  network.mockImplementationOnce(async()=>{started();return new Promise<Response>(resolve=>{finish=resolve})})
  const repair=reconcileCallPush(alice)
  await pending
  const key=[...state.keys()][0]!
  const sequence=(await state.get(key)!.clone().json()).sequence
  state.set(key,new Response(JSON.stringify({uid:'bob',enabled:true,sequence:sequence+1})))
  finish(new Response(JSON.stringify({ok:true}),{status:200}))
  await repair
  expect(await state.get(key)!.clone().json()).toMatchObject({uid:'bob',enabled:true})
  expect(await getCallPushEnabled('alice')).toBe(false)
 })
 it('sends only the existing call ID to the authenticated notification service',async()=>{
  await notifyIncomingCall(user('alice'),'valid-call-id')
  const [url,options]=network.mock.calls[0]!
  expect(url).toMatch(/\/notify$/)
  expect(JSON.parse(options!.body as string)).toEqual({callId:'valid-call-id'})
  expect(options!.headers).toMatchObject({authorization:'Bearer alice-token'})
 })
 it('registers a separate missed-call flag, disables it without removing incoming calls, and sends only a verified call ID',async()=>{
  const alice=user('alice')
  await expect(enableMissedCallPush(alice)).rejects.toThrow('Enable incoming-call notifications first')
  await enableCallPush(alice)
  expect(await getMissedCallPushStatus(alice.uid)).toBe('off')
  await enableMissedCallPush(alice)
  const reg=network.mock.calls.filter(([url])=>url.endsWith('/register')).at(-1)!
  expect(JSON.parse(reg[1]!.body as string)).toMatchObject({callEnabled:true,missedEnabled:true})
  expect(await getMissedCallPushStatus(alice.uid)).toBe('on')
  expect(await [...state.values()][0]!.clone().json()).toMatchObject({enabled:true,missedEnabled:true})
  network.mockClear()
  await notifyMissedCall(alice,'only-call-id')
  expect(network.mock.calls[0]?.[0]).toMatch(/notify-missed$/)
  expect(JSON.parse(network.mock.calls[0]![1]!.body as string)).toEqual({callId:'only-call-id'})
  await disableMissedCallPush(alice)
  expect(await getMissedCallPushStatus(alice.uid)).toBe('off')
  expect(await getCallPushStatus(alice.uid)).toBe('on')
  expect(await [...state.values()][0]!.clone().json()).toMatchObject({enabled:true,missedEnabled:false})
  await enableMissedCallPush(alice);await disableCallPush(alice)
  expect(await getMissedCallPushStatus(alice.uid)).toBe('off')
 })
 it('enables message push separately and waits for confirmed privacy synchronization',async()=>{
  const alice=user('message-alice')
  await enableMessagePush(alice)
  const registrationRequest=network.mock.calls.find(([url])=>url.endsWith('/register'))!
  expect(JSON.parse(registrationRequest[1]!.body as string)).toMatchObject({callEnabled:false,messageEnabled:true})
  expect(await getCallPushStatus(alice.uid)).toBe('off')
  expect(await getMessagePushStatus(alice.uid)).toBe('repair')
  await syncMessagePushPreferences(alice,{mutedDirect:['peer'],mutedGroups:['group'],blocked:['blocked']})
  expect(await getMessagePushStatus(alice.uid)).toBe('on')
  expect(await [...state.values()][0]!.clone().json()).toMatchObject({uid:alice.uid,enabled:false,messageEnabled:true,messageReady:true,messagePrefs:{mutedDirect:['peer'],mutedGroups:['group'],blocked:['blocked']}})
  const preferenceRequest=network.mock.calls.find(([url])=>url.endsWith('/message-prefs'))!
  expect(JSON.parse(preferenceRequest[1]!.body as string)).toMatchObject({mutedDirect:['peer'],mutedGroups:['group'],blocked:['blocked'],version:expect.any(Number)})
  await enableCallPush(alice)
  expect(await getCallPushStatus(alice.uid)).toBe('on')
  expect(await getMessagePushStatus(alice.uid)).toBe('on')
  await disableCallPush(alice)
  expect(await getCallPushStatus(alice.uid)).toBe('off')
  expect(await getMessagePushStatus(alice.uid)).toBe('on')
  expect(sub.unsubscribe).not.toHaveBeenCalled()
  await disableMessagePush(alice)
  expect(await getMessagePushStatus(alice.uid)).toBe('off');expect(sub.unsubscribe).toHaveBeenCalled()
 })
 it('does not activate message push if privacy synchronization fails; switching clears both purposes',async()=>{
  const alice=user('prefs-fail')
  await enableMessagePush(alice)
  network.mockRejectedValueOnce(Error('offline'))
  await syncMessagePushPreferences(alice,{mutedDirect:[],mutedGroups:[],blocked:[]})
  expect(await getMessagePushStatus(alice.uid)).toBe('repair')
  await deactivateCallPush(alice)
  expect(await [...state.values()][0]!.clone().json()).toMatchObject({uid:null,enabled:false,messageEnabled:false})
 })
 it('sends committed message IDs only, with bounded group batches',async()=>{
  const alice=user('alice')
  await notifyCommittedMessage(alice,'direct','alice__bob','message-id')
  await notifyCommittedMessage(alice,'group','group-id','group-msg',9)
  const requests=network.mock.calls.filter(([url])=>url.endsWith('/notify-message'))
  expect(requests).toHaveLength(4)
  expect(JSON.parse(requests[0][1]!.body as string)).toEqual({scope:'direct',id:'alice__bob',messageId:'message-id',batch:0})
  expect(requests.slice(1).map(([,opt])=>JSON.parse(opt!.body as string).batch).sort()).toEqual([0,1,2])
 })
 it('turning notifications off clears local opt-in and unsubscribes the browser',async()=>{
  const account=user('alice')
  await enableCallPush(account)
  await disableCallPush(account)
  expect(sub.unsubscribe).toHaveBeenCalled()
  expect(await getCallPushEnabled('alice')).toBe(false)
  expect(await [...state.values()][0]!.clone().json()).toMatchObject({uid:'alice',enabled:false})
 })
})
