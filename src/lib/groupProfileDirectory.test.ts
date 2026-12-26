import {describe,it,expect,vi} from 'vitest'
import {createGroupProfileDirectory,emptyGroupDirectory,GROUP_PROFILE_CONCURRENCY,type GroupDirectoryState} from './groupProfileDirectory'
const profile=(id:string)=>({displayName:'Name '+id,username:id,photoURL:'https://media.example/'+id})
const tick=async()=>{for(let n=0;n<10;n++)await Promise.resolve()}
type ReadResult=Record<string,unknown>|string|null
function fixture(){
 const pending:Array<{id:string,kind:'profile'|'handle',resolve:(value:ReadResult)=>void,reject:(e:Error)=>void}>=[]
 let running=0,peak=0
 const read=(kind:'profile'|'handle',id:string)=>new Promise<ReadResult>((resolve,reject)=>{
  running++;peak=Math.max(peak,running)
  pending.push({id,kind,resolve:value=>{running--;resolve(value)},reject:error=>{running--;reject(error)}})
 })
 const profiles=vi.fn(async(id:string)=>await read('profile',id) as Record<string,unknown>|null)
 const handles=vi.fn(async(handle:string)=>await read('handle',handle) as string|null)
 const pool=createGroupProfileDirectory('owner',profiles,handles)
 const distinct=(kind:'profile'|'handle')=>pending.filter(p=>p.kind===kind).map(p=>p.id)
 const settle=(id:string,value?:ReadResult)=>{const index=pending.findIndex(p=>p.id===id);if(index<0)throw Error('No pending '+id);const [task]=pending.splice(index,1);task.resolve(value===undefined?profile(id):value)}
 const fail=(id:string)=>{const index=pending.findIndex(p=>p.id===id);const [task]=pending.splice(index,1);task.reject(Error('Synthetic unavailable'))}
 const drain=async()=>{while(pending.length){for(const p of [...pending])settle(p.id);await tick()}}
 return {pool,profiles,handles,pending,distinct,settle,fail,drain,peak:()=>peak}
}
describe('bounded group member profile directory',()=>{
 it('loads only five requested authors regardless of membership size; incremental labels and reopening reuse current cache',async()=>{
  const f=fixture(),members=['owner',...Array.from({length:255},(_,i)=>'person'+i)]
  let latest=emptyGroupDirectory
  const session=f.pool.open('g',members,s=>latest=s)!
  session.request(members,['owner','person0','person1','person2','person3','former'],[],false)
  await tick()
  expect(f.distinct('profile')).toEqual(['owner','person0','person1','person2','person3'])
  f.settle('person0');await tick()
  expect(latest.profiles.map(p=>p.id)).toEqual(['person0'])
  expect(latest.loading).toBe(true)
  await f.drain();expect(latest.resolved).toBe(5)
  session.close()
  const reopened=f.pool.open('g',members,s=>latest=s)!
  reopened.request(members,['owner','person0','person1','person2','person3'],[],false)
  await tick();expect(f.profiles).toHaveBeenCalledTimes(5)
  const changed=members.filter(id=>id!=='person254').concat('new-person')
  reopened.request(changed,['owner','person0','person1','person2','person3'],[],false)
  await tick();expect(f.profiles).toHaveBeenCalledTimes(5)
 })
 it('loads the complete directory on intent with at most six in flight and prioritizes new authors ahead of queued selectors',async()=>{
  const f=fixture(),members=['owner',...Array.from({length:30},(_,i)=>'person'+i)]
  let latest=emptyGroupDirectory
  const session=f.pool.open('g',members,s=>latest=s)!
  session.request(members,['person29'],[],true);await tick()
  expect(f.pending).toHaveLength(GROUP_PROFILE_CONCURRENCY)
  expect(f.pending[0].id).toBe('person29')
  session.request(members,['person28','person29'],[],true)
  f.settle('person29');await tick()
  expect(f.distinct('profile')).toContain('person28')
  await f.drain()
  expect(latest.resolved).toBe(members.length);expect(latest.loading).toBe(false)
  expect(f.profiles).toHaveBeenCalledTimes(members.length);expect(f.peak()).toBeLessThanOrEqual(GROUP_PROFILE_CONCURRENCY)
 })
 it('checks exact handles before fetching a current profile and never retains a nonmember UID',async()=>{
  const f=fixture(),members=['owner','person1','person2']
  let latest=emptyGroupDirectory
  const s=f.pool.open('g',members,x=>latest=x)!
  s.request(members,['owner'],['person1','outside','person1','bad/handle'],false)
  await tick();expect(f.distinct('handle')).toEqual(['person1','outside'])
  f.settle('person1','person1');f.settle('outside','outsider');f.settle('owner');await tick()
  expect(f.distinct('profile')).toEqual(['person1'])
  f.settle('person1');await tick()
  expect(latest.profiles.map(p=>p.id)).toEqual(['owner','person1'])
  expect(f.profiles).not.toHaveBeenCalledWith('outsider')
  s.request(members,['owner'],['person1','outside'],false);await tick()
  expect(f.handles).toHaveBeenCalledTimes(2)
 })
 it('does not return stale profiles after member removal, rejoin, group removal, or owner teardown',async()=>{
  const f=fixture(),members=['owner','person1','person2']
  let latest:GroupDirectoryState=emptyGroupDirectory
  const s=f.pool.open('g',members,x=>latest=x)!
  s.request(members,['person1','person2'],[],false);await tick()
  f.settle('person2');await tick();expect(latest.profiles.map(p=>p.id)).toEqual(['person2'])
  s.request(['owner','person1'],['person1','person2'],[],false)
  expect(latest.profiles).toEqual([])
  s.request(['owner'],['person1'],[],false)
  s.request(['owner','person1'],['person1'],[],false);await tick()
  // First old request is still physically in flight; its token is invalid.
  f.settle('person1',{displayName:'Stale'});await tick()
  expect(latest.profiles).toEqual([])
  f.settle('person1',{displayName:'Fresh'});await tick()
  expect(latest.profiles[0].name).toBe('Fresh')
  f.pool.retain(new Map());const prior=latest
  s.request(members,['person2'],[],false);await tick();expect(latest).toBe(prior)
  let rejoined=emptyGroupDirectory
  const next=f.pool.open('g',members,x=>rejoined=x)!
  expect(rejoined.profiles).toEqual([])
  next.request(members,['person2'],[],false);await tick()
  f.pool.clear()
  f.settle('person2');await tick();expect(rejoined.profiles).toEqual([])
 })
 it('handles failures without retry loops, allows explicit retry, expires cache on reopen and isolates groups',async()=>{
  const f=fixture(),members=['owner','person1']
  let latest=emptyGroupDirectory
  const s=f.pool.open('g',members,x=>latest=x)!
  s.request(members,['person1'],[],false);await tick();f.fail('person1');await tick()
  expect(latest.failed).toBe(1);expect(f.profiles).toHaveBeenCalledTimes(1)
  s.request(members,['person1'],[],true);await tick()
  expect(f.profiles.mock.calls.filter(([id])=>id==='person1')).toHaveLength(1)
  s.retry();await tick();f.settle('person1');await f.drain()
  expect(latest.failed).toBe(0);expect(latest.resolved).toBe(2)
  s.close()
  const other=f.pool.open('other',members,x=>latest=x)!
  expect(latest.profiles).toEqual([])
  other.request(members,['person1'],[],false);await tick()
  expect(f.profiles.mock.calls.filter(([id])=>id==='person1')).toHaveLength(3)
  let time=0
  const read=vi.fn(async id=>profile(id))
  const ttl=createGroupProfileDirectory('owner',read,async()=>null,()=>time)
  const first=ttl.open('g',members,x=>latest=x)!
  first.request(members,['person1'],[],false);await tick();first.close()
  time=120001
  const expired=ttl.open('g',members,x=>latest=x)!
  expect(latest.profiles).toEqual([])
  expired.request(members,['person1'],[],false);await tick();expect(read).toHaveBeenCalledTimes(2)
 })
 it('cancels queued directory work on close; deduplicates already running work on immediate reopen',async()=>{
  const f=fixture(),members=['owner',...Array.from({length:15},(_,i)=>'person'+i)]
  let latest=emptyGroupDirectory
  const s=f.pool.open('g',members,x=>latest=x)!
  s.request(members,[],[],true);await tick();expect(f.profiles).toHaveBeenCalledTimes(6)
  s.close()
  const reopened=f.pool.open('g',members,x=>latest=x)!
  reopened.request(members,['person0'],[],false);await tick();expect(f.profiles).toHaveBeenCalledTimes(6)
  for(const task of [...f.pending])f.settle(task.id)
  await tick();expect(f.profiles).toHaveBeenCalledTimes(6)
  expect(latest.profiles.find(p=>p.id==='person0')).toBeDefined()
 })
})
