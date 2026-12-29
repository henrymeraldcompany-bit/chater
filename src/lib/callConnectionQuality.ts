import {useEffect,useState,type RefObject} from 'react'

type StatsRow={id:string;type:string;[key:string]:unknown}
type Counters={received:number;lost:number}
export type QualitySample={evidence:'weak'|'normal'|'unknown';counters:Map<string,Counters>}
const finite=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n)
const count=(n:unknown):n is number=>finite(n)&&Number.isSafeInteger(n)&&n>=0

/** Local heuristic only: selected transport RTT and interval inbound RTP loss.
 * Never retain addresses, SDP, candidate strings, endpoints or media content. */
export function sampleCallQuality(rows:Iterable<StatsRow>,previous:Map<string,Counters>):QualitySample{
 const list=[...rows],byId=new Map(list.map(r=>[r.id,r]))
 const selected=new Set(list.filter(r=>r.type==='transport'&&typeof r.selectedCandidatePairId==='string').map(r=>r.selectedCandidatePairId as string))
 if(!selected.size){
  const nominated=list.filter(r=>r.type==='candidate-pair'&&r.nominated===true&&r.state==='succeeded')
  // Do not guess when multiple obsolete/nominated pairs coexist.
  if(nominated.length===1)selected.add(nominated[0].id)
 }
 const rtts=[...selected].flatMap(id=>{const r=byId.get(id);return r?.type==='candidate-pair'&&r.state==='succeeded'&&finite(r.currentRoundTripTime)&&r.currentRoundTripTime>0?[r.currentRoundTripTime]:[]})
 const counters=new Map<string,Counters>()
 let lossWeak=false,lossNormal=false,lossUncertain=false
 for(const r of list){
  if(r.type!=='inbound-rtp'||!['audio','video'].includes(String(r.kind??r.mediaType))||!count(r.packetsReceived)||!count(r.packetsLost))continue
  counters.set(r.id,{received:r.packetsReceived,lost:r.packetsLost})
  const before=previous.get(r.id)
  if(!before||r.packetsReceived<before.received||r.packetsLost<before.lost)continue
  const received=r.packetsReceived-before.received,lost=r.packetsLost-before.lost,total=received+lost
  if(total<25)continue
  const fraction=lost/total
  if(fraction>=.08)lossWeak=true
  else if(fraction<=.03)lossNormal=true
  else lossUncertain=true
 }
 const weak=lossWeak||rtts.some(rtt=>rtt>=.6)
 const normal=!lossUncertain&&!rtts.some(rtt=>rtt>=.35)&&(lossNormal||rtts.length>0)
 return {evidence:weak?'weak':normal?'normal':'unknown',counters}
}
export type QualityTrend={weak:boolean;bad:number;good:number}
export function updateQualityTrend(prior:QualityTrend,evidence:QualitySample['evidence']):QualityTrend{
 const bad=evidence==='weak'?Math.min(2,prior.bad+1):0
 const good=evidence==='normal'?Math.min(2,prior.good+1):0
 return {bad,good,weak:bad>=2?true:good>=2?false:prior.weak}
}
const SAMPLE_MS=5000,STALE_MS=16000
export function useCallConnectionQuality(peer:RefObject<RTCPeerConnection|null>,sessionId:string,enabled:boolean){
 const [warning,setWarning]=useState<{id:string;peer:RTCPeerConnection}|null>(null)
 useEffect(()=>{
  setWarning(null)
  const pc=peer.current
  if(!enabled||!sessionId||!pc||typeof pc.getStats!=='function')return
  let active=true,busy=false,previous=new Map<string,Counters>(),trend:QualityTrend={bad:0,good:0,weak:false},lastEvidence=0,visibilityRevision=0
  const current=()=>active&&peer.current===pc&&pc.connectionState==='connected'
  const refresh=()=>{
   if(!current())return
   if(lastEvidence&&Date.now()-lastEvidence>STALE_MS){previous=new Map();trend={bad:0,good:0,weak:false};lastEvidence=0;setWarning(null)}
   if(busy||document.visibilityState!=='visible')return
   busy=true;const revision=visibilityRevision
   void Promise.resolve().then(()=>pc.getStats()).then(report=>{
    if(revision!==visibilityRevision||!current()||document.visibilityState!=='visible')return
    const rows:StatsRow[]=[]
    report.forEach(row=>rows.push(row as StatsRow))
    const result=sampleCallQuality(rows,previous);previous=result.counters
    if(result.evidence!=='unknown')lastEvidence=Date.now()
    trend=updateQualityTrend(trend,result.evidence)
    setWarning(trend.weak?{id:sessionId,peer:pc}:null)
   }).catch(()=>{if(current()){previous=new Map();trend={bad:0,good:0,weak:false};lastEvidence=0;setWarning(null)}}).finally(()=>{busy=false})
  }
  const visibility=()=>{visibilityRevision++;if(document.visibilityState!=='visible'){previous=new Map();trend={bad:0,good:0,weak:false};lastEvidence=0;setWarning(null)}else refresh()}
  refresh()
  const timer=setInterval(refresh,SAMPLE_MS)
  document.addEventListener('visibilitychange',visibility)
  return()=>{active=false;clearInterval(timer);document.removeEventListener('visibilitychange',visibility)}
 },[peer,sessionId,enabled])
 return !!(enabled&&warning?.id===sessionId&&warning.peer===peer.current)
}
