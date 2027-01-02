import {useEffect,useState,type RefObject} from 'react'

type StatsRow={id:string;type:string;[key:string]:unknown}
type Counters={received:number;lost:number}
export type CallConnectionDetails={roundTripMs:number|null;audioLossPercent:number|null;videoLossPercent:number|null;path:'direct'|'relay'|'mixed'|'unknown'}
export type QualitySample={evidence:'weak'|'normal'|'unknown';counters:Map<string,Counters>;details:CallConnectionDetails}
const finite=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n)
const count=(n:unknown):n is number=>finite(n)&&Number.isSafeInteger(n)&&n>=0

/** Local heuristic only: selected transport RTT and interval inbound RTP loss.
 * Never retain addresses, SDP, candidate strings, endpoints or media content. */
export function sampleCallQuality(rows:Iterable<StatsRow>,previous:Map<string,Counters>):QualitySample{
 const list=[...rows],byId=new Map(list.map(r=>[r.id,r]))
 const actualSelected=new Set(list.filter(r=>r.type==='transport'&&typeof r.selectedCandidatePairId==='string').map(r=>r.selectedCandidatePairId as string))
 const selected=new Set(actualSelected)
 if(!selected.size){
  const nominated=list.filter(r=>r.type==='candidate-pair'&&r.nominated===true&&r.state==='succeeded')
  // Do not guess when multiple obsolete/nominated pairs coexist.
  if(nominated.length===1)selected.add(nominated[0].id)
 }
 const rtts=[...selected].flatMap(id=>{const r=byId.get(id);return r?.type==='candidate-pair'&&r.state==='succeeded'&&finite(r.currentRoundTripTime)&&r.currentRoundTripTime>0?[r.currentRoundTripTime]:[]})
 // Only an explicitly selected transport may describe the actual route.
 // Candidate metadata is inspected but never returned or stored.
 const routes=[...actualSelected].map(id=>{
  const pair=byId.get(id)
  if(pair?.type!=='candidate-pair'||pair.state!=='succeeded'||typeof pair.localCandidateId!=='string'||typeof pair.remoteCandidateId!=='string')return 'unknown'
  const local=byId.get(pair.localCandidateId),remote=byId.get(pair.remoteCandidateId)
  if(local?.type!=='local-candidate'||remote?.type!=='remote-candidate')return 'unknown'
  const types=[local.candidateType,remote.candidateType]
  if(types.some(t=>!['host','srflx','prflx','relay'].includes(String(t))))return 'unknown'
  return types.includes('relay')?'relay':'direct'
 })
 const path:CallConnectionDetails['path']=!routes.length||routes.includes('unknown')?'unknown':routes.every(r=>r==='relay')?'relay':routes.every(r=>r==='direct')?'direct':'mixed'
 const actualRtts=[...actualSelected].flatMap(id=>{const r=byId.get(id);return r?.type==='candidate-pair'&&r.state==='succeeded'&&finite(r.currentRoundTripTime)&&r.currentRoundTripTime>0&&r.currentRoundTripTime<=60?[r.currentRoundTripTime*1000]:[]})
 const details:CallConnectionDetails={roundTripMs:actualRtts.length?Math.max(...actualRtts):null,audioLossPercent:null,videoLossPercent:null,path}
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
  const field=(r.kind??r.mediaType)==='audio'?'audioLossPercent':'videoLossPercent'
  details[field]=Math.max(details[field]??0,fraction*100)
  if(fraction>=.08)lossWeak=true
  else if(fraction<=.03)lossNormal=true
  else lossUncertain=true
 }
 const weak=lossWeak||rtts.some(rtt=>rtt>=.6)
 const normal=!lossUncertain&&!rtts.some(rtt=>rtt>=.35)&&(lossNormal||rtts.length>0)
 return {evidence:weak?'weak':normal?'normal':'unknown',counters,details}
}
export type QualityTrend={weak:boolean;bad:number;good:number}
export function updateQualityTrend(prior:QualityTrend,evidence:QualitySample['evidence']):QualityTrend{
 const bad=evidence==='weak'?Math.min(2,prior.bad+1):0
 const good=evidence==='normal'?Math.min(2,prior.good+1):0
 return {bad,good,weak:bad>=2?true:good>=2?false:prior.weak}
}
const SAMPLE_MS=5000,STALE_MS=16000
export function useCallConnectionQuality(peer:RefObject<RTCPeerConnection|null>,sessionId:string,enabled:boolean){
 const [sample,setSample]=useState<{id:string;peer:RTCPeerConnection;weak:boolean;details:CallConnectionDetails}|null>(null)
 useEffect(()=>{
  setSample(null)
  const pc=peer.current
  if(!enabled||!sessionId||!pc||typeof pc.getStats!=='function')return
  let active=true,busy=false,previous=new Map<string,Counters>(),trend:QualityTrend={bad:0,good:0,weak:false},lastEvidence=0,lastSample=0,visibilityRevision=0
  const current=()=>active&&peer.current===pc&&pc.connectionState==='connected'
  const refresh=()=>{
   if(!current())return
   if(lastEvidence&&Date.now()-lastEvidence>STALE_MS){previous=new Map();trend={bad:0,good:0,weak:false};lastEvidence=0;setSample(null)}
   if(lastSample&&Date.now()-lastSample>STALE_MS){previous=new Map();lastSample=0;setSample(null)}
   if(busy||document.visibilityState!=='visible')return
   busy=true;const revision=visibilityRevision,started=Date.now()
   void Promise.resolve().then(()=>pc.getStats()).then(report=>{
    if(revision!==visibilityRevision||!current()||document.visibilityState!=='visible'||Date.now()-started>STALE_MS)return
    const rows:StatsRow[]=[]
    report.forEach(row=>rows.push(row as StatsRow))
    const result=sampleCallQuality(rows,previous);previous=result.counters
    if(result.evidence!=='unknown')lastEvidence=Date.now()
    trend=updateQualityTrend(trend,result.evidence)
    lastSample=Date.now();setSample({id:sessionId,peer:pc,weak:trend.weak,details:result.details})
   }).catch(()=>{if(current()){previous=new Map();trend={bad:0,good:0,weak:false};lastEvidence=0;lastSample=0;setSample(null)}}).finally(()=>{busy=false})
  }
  const visibility=()=>{visibilityRevision++;if(document.visibilityState!=='visible'){previous=new Map();trend={bad:0,good:0,weak:false};lastEvidence=0;lastSample=0;setSample(null)}else refresh()}
  refresh()
  const timer=setInterval(refresh,SAMPLE_MS)
  document.addEventListener('visibilitychange',visibility)
  return()=>{active=false;clearInterval(timer);document.removeEventListener('visibilitychange',visibility)}
 },[peer,sessionId,enabled])
 const current=enabled&&sample?.id===sessionId&&sample.peer===peer.current&&peer.current?.connectionState==='connected'?sample:null
 return {weak:!!current?.weak,details:current?.details??null}
}
