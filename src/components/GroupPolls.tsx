import {useEffect,useState,type FormEvent} from 'react'
import {BarChart3,Check,Plus,X} from 'lucide-react'
import {addDoc,collection,deleteField,doc,FieldPath,limit,onSnapshot,orderBy,query,serverTimestamp,updateDoc} from 'firebase/firestore'
import {firestoreDb} from '../lib/firebase'
import {pollResults,preparePoll,readPoll,type GroupPoll} from '../lib/groupPolls'

import {canCreateGroupActivity} from '../lib/groupActivityPermissions'
type Props={groupId:string;uid:string;memberIds:string[];adminIds:string[];adminOnly:boolean;memberCanCreate?:boolean;permissionReady?:boolean;memberName:(id:string)=>string;onClose:()=>void}
export default function GroupPolls({groupId,uid,memberIds,adminIds,adminOnly,memberCanCreate=true,permissionReady=true,memberName,onClose}:Props) {
  const db=firestoreDb
  const [polls,setPolls]=useState<GroupPoll[]>([])
  const [ready,setReady]=useState(false)
  const [loading,setLoading]=useState(true)
  const [notice,setNotice]=useState('')
  const [creating,setCreating]=useState(false)
  const [question,setQuestion]=useState('')
  const [options,setOptions]=useState(['',''])
  const [busy,setBusy]=useState(false)
  const [confirmClose,setConfirmClose]=useState('')
  const [showVoters,setShowVoters]=useState('')
  const isAdmin=adminIds.includes(uid)
  const canCreate=canCreateGroupActivity(uid,memberIds,adminIds,adminOnly,memberCanCreate,permissionReady)
  useEffect(()=>{
    if(!db){setLoading(false);return}
    setLoading(true);setReady(false)
    return onSnapshot(query(collection(db,'groups',groupId,'polls'),orderBy('createdAt','desc'),limit(20)),{includeMetadataChanges:true},snapshot=>{
      setLoading(false)
      if(snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites){setReady(false);return}
      setReady(true);setPolls(snapshot.docs.map(item=>readPoll(item.id,item.data())).filter((item):item is GroupPoll=>!!item))
    },()=>{setLoading(false);setReady(false);setPolls([]);setNotice('Could not load group polls. Check your connection or membership.')})
  },[db,groupId])
  const run=async(fn:()=>Promise<unknown>,success:string)=>{
    if(!ready||busy||!memberIds.includes(uid))return
    setBusy(true);setNotice('')
    try{await fn();setNotice(success)}
    catch{setNotice('Could not save this poll change. Check your connection and permissions.')}
    finally{setBusy(false)}
  }
  const create=(event:FormEvent)=>{
    event.preventDefault()
    const value=preparePoll(question,options)
    if(!value){setNotice('Enter a question and two to five different, non-empty options.');return}
    if(!db||!canCreate)return
    void run(async()=>{
      await addDoc(collection(db,'groups',groupId,'polls'),{...value,createdBy:uid,createdAt:serverTimestamp(),closed:false,votes:{}})
      setQuestion('');setOptions(['','']);setCreating(false)
    },'Poll created.')
  }
  const vote=(poll:GroupPoll,index:number|null)=>{
    if(!db||poll.closed||!memberIds.includes(uid))return
    void run(()=>updateDoc(doc(db,'groups',groupId,'polls',poll.id),new FieldPath('votes',uid),index===null?deleteField():index),index===null?'Vote removed.':'Vote saved.')
  }
  const close=(poll:GroupPoll)=>{
    if(!db||poll.closed||(!isAdmin&&poll.createdBy!==uid))return
    void run(async()=>{await updateDoc(doc(db,'groups',groupId,'polls',poll.id),{closed:true,closedAt:serverTimestamp()});setConfirmClose('')},'Poll closed.')
  }
  return <section className="group-polls" role="region" aria-label="Group polls">
    <div className="groups-heading"><div><p className="eyebrow">DECIDE TOGETHER</p><h2><BarChart3 size={22}/>Group polls</h2></div><button type="button" className="icon-button" aria-label="Close group polls" onClick={onClose}><X size={22}/></button></div>
    <p className="group-poll-help">One choice per member. Group members can see who voted. Results reflect current members' votes.</p>
    {notice&&<p role="status" className="conversation-list-notice">{notice}</p>}
    {loading?<p>Loading group polls…</p>:!ready&&<p role="status">Waiting for a confirmed connection. Poll changes are disabled.</p>}
    {!isAdmin&&(adminOnly||!memberCanCreate)&&<p className="accent-help">Only admins can create polls. You can still vote in existing polls.</p>}{canCreate&&!creating&&<button type="button" className="primary-button" disabled={!ready||busy} onClick={()=>setCreating(true)}><Plus size={18}/>Create poll</button>}
    {creating&&canCreate&&<form className="group-editor" onSubmit={create}>
      <h3>New poll</h3><label>Question<textarea value={question} onChange={e=>setQuestion(e.target.value)} aria-label="Poll question" maxLength={200} required rows={2}/></label>
      {options.map((option,index)=><label key={index}>Option {index+1}<input value={option} onChange={e=>setOptions(prev=>prev.map((v,i)=>i===index?e.target.value:v))} maxLength={80} required aria-label={'Poll option '+(index+1)}/></label>)}
      <div className="group-row-actions">{options.length<5&&<button type="button" className="secondary-button" onClick={()=>setOptions(prev=>[...prev,''])}>Add option</button>}{options.length>2&&<button type="button" className="text-button" onClick={()=>setOptions(prev=>prev.slice(0,-1))}>Remove last</button>}</div>
      <div className="group-row-actions"><button type="button" className="secondary-button" onClick={()=>setCreating(false)}>Cancel</button><button type="submit" className="primary-button" disabled={!ready||busy||!preparePoll(question,options)}>Publish poll</button></div>
    </form>}
    {ready&&!polls.length&&!creating&&<div className="empty-state"><BarChart3 size={36}/><h3>No polls yet</h3><p>Ask your group a question to start.</p></div>}
    <div className="group-poll-list">{polls.map(poll=>{
      const {counts,total}=pollResults(poll,memberIds)
      const myVote=poll.votes[uid]
      return <article className="group-poll-card" key={poll.id}>
        <div className="group-poll-title"><h3>{poll.question}</h3><span>{poll.closed?'Closed':'Open'}</span></div>
        <small>By {memberName(poll.createdBy)} · {total} {total===1?'vote':'votes'}</small>
        {poll.options.map((option,index)=><button className="group-poll-option" key={index} type="button" onClick={()=>vote(poll,index)} disabled={!ready||busy||poll.closed||!memberIds.includes(uid)} aria-pressed={myVote===index}>
          <span className="group-poll-fill" style={{width:(total?counts[index]/total*100:0)+'%'}}/><span className="group-poll-option-label">{myVote===index&&<Check size={15}/>}<span>{option}</span></span><strong>{counts[index]}</strong>
        </button>)}
        <div className="group-row-actions">{!poll.closed&&myVote!==undefined&&<button type="button" className="text-button" onClick={()=>vote(poll,null)} disabled={!ready||busy}>Remove vote</button>}
          <button type="button" className="text-button" onClick={()=>setShowVoters(showVoters===poll.id?'':poll.id)}>{showVoters===poll.id?'Hide voters':'View voters'}</button>
          {!poll.closed&&(isAdmin||poll.createdBy===uid)&&<button type="button" className="text-button" disabled={!ready||busy} onClick={()=>setConfirmClose(poll.id)}>Close poll</button>}
        </div>
        {showVoters===poll.id&&<div className="group-poll-voters">{poll.options.map((option,index)=><div key={index}><strong>{option}</strong><p>{memberIds.filter(id=>poll.votes[id]===index).map(memberName).join(', ')||'No votes'}</p></div>)}</div>}
        {confirmClose===poll.id&&!poll.closed&&(isAdmin||poll.createdBy===uid)&&<div className="group-editor"><strong>Close this poll? Voting cannot reopen.</strong><div className="group-row-actions"><button type="button" className="secondary-button" onClick={()=>setConfirmClose('')}>Cancel</button><button type="button" className="primary-button" disabled={!ready||busy} onClick={()=>close(poll)}>Confirm close</button></div></div>}
      </article>
    })}</div>
    {polls.length===20&&<small>Showing the 20 latest polls.</small>}
  </section>
}
