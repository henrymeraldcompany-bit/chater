import {useEffect,useRef,useState} from 'react'
import {ArrowLeft,ShieldCheck} from 'lucide-react'
import {collection,doc,documentId,getDocFromServer,getDocsFromServer,limit,orderBy,query,runTransaction,serverTimestamp,startAfter,where} from 'firebase/firestore'
import {firestoreDb} from '../lib/firebase'
import {useInterfaceLanguage,type InterfaceLabel} from '../lib/interfaceLanguage'
import {useModalKeyboardFocus} from '../lib/modalKeyboardFocus'
import {audienceEqual,defaultMomentAudience,MOMENT_AUDIENCE_MAX,readMomentAudience,type MomentAudience,type MomentAudienceMode} from '../lib/momentAudience'

const PAGE=40
type Choice={uid:string;name:string;username:string}
const labels:Record<MomentAudienceMode,InterfaceLabel>={contacts:'All my chats',except:'My chats except…',only:'Only share with…'}
export default function MomentAudienceSettings({uid,onClose}:{uid:string;onClose:()=>void}){
 const {t,systemNotice}=useInterfaceLanguage()
 const [saved,setSaved]=useState<MomentAudience|null>(null)
 const [draft,setDraft]=useState<MomentAudience>(defaultMomentAudience)
 const [choices,setChoices]=useState<Choice[]>([])
 const [cursor,setCursor]=useState<string|null>(null)
 const [more,setMore]=useState(true)
 const [search,setSearch]=useState('')
 const [loading,setLoading]=useState(false)
 const [saving,setSaving]=useState(false)
 const [notice,setNotice]=useState('')
 const [loadError,setLoadError]=useState(false)
 const [listError,setListError]=useState(false)
 const [attempt,setAttempt]=useState(0)
 const alive=useRef(false)
 const savingRef=useRef(false)
 const loadingRef=useRef(false)
 useEffect(()=>{
  alive.current=true
  let active=true
  const db=firestoreDb
  setSaved(null);setNotice('');setLoadError(false)
  if(!db){setLoadError(true);return()=>{alive.current=false}}
  void getDocFromServer(doc(db,'users',uid,'settings','momentAudience')).then(snap=>{
   const current=readMomentAudience(snap.exists()?snap.data():undefined,uid)
   if(active){setSaved(current);setDraft(current)}
  }).catch(()=>{if(active){setLoadError(true);setNotice('Could not confirm your current Moment privacy. No changes have been made.')}})
  return()=>{active=false;alive.current=false}
 },[uid,attempt])
 const loadChats=async()=>{
  if(!firestoreDb||loadingRef.current||!more)return
  const db=firestoreDb
  loadingRef.current=true;setLoading(true);setListError(false)
  try{
   const snap=await getDocsFromServer(query(collection(db,'conversations'),where('participants','array-contains',uid),orderBy(documentId()),...(cursor?[startAfter(cursor)]:[]),limit(PAGE+1)))
   const rows=snap.docs.slice(0,PAGE)
   const ids=[...new Set(rows.flatMap(row=>{
    const p=row.data().participants
    return Array.isArray(p)&&p.length===2&&p.includes(uid)?p.filter((id):id is string=>typeof id==='string'&&id!==uid&&/^[A-Za-z0-9_-]{1,128}$/.test(id)):[]
   }))]
   const contacts=await Promise.all(ids.map(async id=>{
    try{const profile=await getDocFromServer(doc(db,'users',id));const data=profile.data();if(!profile.exists()||!data)return null;return {uid:id,name:String(data.displayName||data.username||'Chater member'),username:String(data.username||'')}}catch{return null}
   }))
   if(!alive.current)return
   setChoices(previous=>[...new Map([...previous,...contacts.filter((p):p is Choice=>!!p)].map(p=>[p.uid,p])).values()])
   setCursor(rows.at(-1)?.id||cursor);setMore(snap.docs.length>PAGE)
  }catch{if(alive.current)setListError(true)}
  finally{loadingRef.current=false;if(alive.current)setLoading(false)}
 }
 const changeMode=(mode:MomentAudienceMode)=>{if(mode===draft.mode)return;setDraft({mode,peerUids:[]});setNotice('');if(mode!=='contacts'&&!choices.length&&!loading)void loadChats()}
 const toggle=(id:string)=>{
  if(draft.peerUids.includes(id)){setDraft(prev=>({...prev,peerUids:prev.peerUids.filter(peer=>peer!==id)}));return}
  if(draft.peerUids.length>=MOMENT_AUDIENCE_MAX){setNotice('Choose up to 100 chats.');return}
  setDraft(prev=>({...prev,peerUids:[...prev.peerUids,id]}));setNotice('')
 }
 const save=async()=>{
  if(!firestoreDb||!saved||savingRef.current||audienceEqual(saved,draft))return
  savingRef.current=true;setSaving(true);setNotice('')
  try{
   const next=readMomentAudience(draft,uid)
   const db=firestoreDb,ref=doc(db,'users',uid,'settings','momentAudience')
   await runTransaction(db,async tx=>{
    const snap=await tx.get(ref),current=readMomentAudience(snap.exists()?snap.data():undefined,uid)
    if(!audienceEqual(current,saved))throw Error('Privacy was changed on another device. Refresh before saving again.')
    tx.set(ref,{...next,updatedAt:serverTimestamp()})
   })
   if(alive.current){setSaved(next);setDraft(next);setNotice('Moment privacy saved.')}
  }catch(error){if(alive.current)setNotice(error instanceof Error?error.message:'Could not confirm your privacy change. Try again.')}
  finally{savingRef.current=false;if(alive.current)setSaving(false)}
 }
 const modalRef=useModalKeyboardFocus(true,'[data-moment-privacy-close]',onClose)
 const filtered=choices.filter(p=>(p.name+' '+p.username).toLowerCase().includes(search.trim().toLowerCase()))
 const unknown=draft.peerUids.filter(id=>!choices.some(p=>p.uid===id))
 return <section ref={modalRef} tabIndex={-1} className="moment-audience-dialog" role="dialog" aria-modal="true" aria-label={t("Moment privacy")}>
  <header className="moment-audience-header"><button type="button" className="icon-button" data-moment-privacy-close aria-label={t("Close Moment privacy")} onClick={onClose}><ArrowLeft size={21}/></button><div><strong>{t("Moment privacy")}</strong><small>{t("Choose who can see your Moments")}</small></div><ShieldCheck size={22}/></header>
  <div className="moment-audience-body">
   <p className="accent-help">{t("Only people with an existing direct chat can view your Moments. Blocking always takes priority. Changes apply to current and future Moments, but cannot retract files already downloaded or old public media links.")}</p>
   {!saved?<><p role="status">{loadError?systemNotice(notice):t('Checking your saved privacy…')}</p>{loadError&&<button className="secondary-button" type="button" onClick={()=>setAttempt(n=>n+1)}>{t("Retry")}</button>}</>:<>
    <fieldset className="moment-audience-modes" disabled={saving}><legend>{t("Who can view my Moments?")}</legend>{(['contacts','except','only'] as const).map(mode=><label key={mode}><input type="radio" name="moment-audience" checked={draft.mode===mode} onChange={()=>changeMode(mode)}/><span>{t(labels[mode])}<small>{t(mode==='contacts'?'All established chats (excluding blocks)':mode==='except'?'Hide from the people you select':'Visible only to the people you select')}</small></span></label>)}</fieldset>
    {draft.mode!=='contacts'&&<section aria-label={t("Choose Moment viewers")}>
     <div className="moment-audience-count"><strong>{draft.peerUids.length} {t("selected")}</strong>{draft.peerUids.length>0&&<button type="button" className="text-button" disabled={saving} onClick={()=>setDraft(prev=>({...prev,peerUids:[]}))}>{t("Clear selection")}</button>}</div>
     {draft.mode==='only'&&draft.peerUids.length===0&&<p className="accent-help">{t("Only you will be able to view your Moments.")}</p>}
     {unknown.length>0&&<p className="accent-help">{unknown.length} {t(unknown.length===1?'previously selected chat is':'previously selected chats are')} {t('not in the loaded list. Their selections are preserved until you clear them or change the mode.')}</p>}
     <label className="search-box"><input type="search" aria-label={t("Search loaded chats")} placeholder={t("Search loaded chats")} value={search} onChange={e=>setSearch(e.target.value)}/></label>
     <div className="moment-audience-choices">{filtered.map(peer=><label key={peer.uid}><span><strong>{peer.name}</strong><small>{peer.username?'@'+peer.username:'Chater member'}</small></span><input type="checkbox" aria-label={t('Select ')+peer.name} checked={draft.peerUids.includes(peer.uid)} disabled={saving} onChange={()=>toggle(peer.uid)}/></label>)}</div>
     {!filtered.length&&!loading&&!more&&<p className="accent-help">{t("No matching chats.")}</p>}
     {listError&&<p role="alert">{t("Could not load chats. Try again.")}</p>}
     {more&&<button type="button" className="secondary-button" disabled={loading||saving} onClick={()=>void loadChats()}>{t(loading?'Loading chats…':listError?'Retry loading chats':choices.length?'Load more chats':'Load chats')}</button>}
    </section>}
    {notice&&<p role="status" className="accent-help">{systemNotice(notice)}</p>}
    <div className="moment-audience-actions"><button className="secondary-button" type="button" disabled={saving} onClick={()=>setAttempt(n=>n+1)}>{t("Refresh saved choice")}</button><button className="primary-button" type="button" disabled={saving||audienceEqual(saved,draft)} onClick={()=>void save()}>{t(saving?'Saving…':'Save privacy')}</button></div>
   </>}
  </div>
 </section>
}
