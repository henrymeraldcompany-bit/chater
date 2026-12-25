import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest'
import type {User} from 'firebase/auth'
import {enableCallPush,disableCallPush,deactivateCallPush,reconcileCallPush,getCallPushEnabled,notifyIncomingCall} from './callPush'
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
  vi.stubGlobal('caches',{open:vi.fn(async()=>cache)})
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
 it('sends only the existing call ID to the authenticated notification service',async()=>{
  await notifyIncomingCall(user('alice'),'valid-call-id')
  const [url,options]=network.mock.calls[0]!
  expect(url).toMatch(/\/notify$/)
  expect(JSON.parse(options!.body as string)).toEqual({callId:'valid-call-id'})
  expect(options!.headers).toMatchObject({authorization:'Bearer alice-token'})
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
