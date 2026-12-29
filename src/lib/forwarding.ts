import {groupAdminsOnly} from './groupPosting'
import {notifyMessageForAccount} from './callPush'
import { collection, doc, getDoc, getDocs, query, runTransaction, serverTimestamp, where, type Firestore } from 'firebase/firestore'
import { createConversationId, isValidChatMessage, normalizeChatMessage, timestampToMillis } from './chat'

export type ForwardDestination = { kind:'direct'|'group'; id:string; name:string; detail:string; recent:number; peerId?:string }

export async function listForwardDestinations(db:Firestore, uid:string):Promise<ForwardDestination[]> {
  const [direct,groups,blocked]=await Promise.all([
    getDocs(query(collection(db,'conversations'),where('participants','array-contains',uid))),
    getDocs(query(collection(db,'groups'),where('memberIds','array-contains',uid))),
    getDocs(collection(db,'users',uid,'blocked'))
  ])
  const blockedIds=new Set(blocked.docs.map(item=>item.id))
  const contacts=await Promise.all(direct.docs.map(async item=>{
    const data=item.data()
    const peerId=Array.isArray(data.participants)&&data.participants.length===2?data.participants.find(id=>typeof id==='string'&&id!==uid):undefined
    if(!peerId||blockedIds.has(peerId)||item.id!==createConversationId(uid,peerId))return null
    try {
      const profile=await getDoc(doc(db,'users',peerId))
      if(!profile.exists())return null
      const p=profile.data()
      return {kind:'direct' as const,id:item.id,peerId,name:String(p.displayName||p.username||'Chater member'),detail:p.username?'@'+p.username:'Direct chat',recent:timestampToMillis(data.lastMessageAt)}
    }catch{return null}
  }))
  const groupTargets=groups.docs.flatMap(item=>{
    const g=item.data()
    if(groupAdminsOnly(g)&&(!Array.isArray(g.adminIds)||!g.adminIds.includes(uid)))return []
    return [{kind:'group' as const,id:item.id,name:String(g.name||'Group'),detail:'Group · '+(Array.isArray(g.memberIds)?g.memberIds.length:0)+' members',recent:timestampToMillis(g.lastMessageAt)}]
  })
  return [...contacts.filter((item):item is NonNullable<typeof item>=>item!==null),...groupTargets].sort((a,b)=>b.recent-a.recent||a.name.localeCompare(b.name))
}

export async function forwardText(db:Firestore,uid:string,destination:ForwardDestination,value:string) {
  const text=normalizeChatMessage(value)
  if(!isValidChatMessage(text))throw new Error('There is no text to forward.')
  const summary=text.replace(/\s+/g,' ').slice(0,180)
  if(destination.kind==='direct'){
    const peer=destination.peerId
    if(!peer||destination.id!==createConversationId(uid,peer))throw new Error('This chat is unavailable.')
    const thread=doc(db,'conversations',destination.id)
    const message=doc(collection(thread,'messages'))
    await runTransaction(db,async tx=>{
      const snapshot=await tx.get(thread)
      const participants=snapshot.data()?.participants
      if(!snapshot.exists()||!Array.isArray(participants)||participants.length!==2||!participants.includes(uid)||!participants.includes(peer))throw new Error('This chat is unavailable.')
      tx.set(message,{senderId:uid,recipientId:peer,text,forwarded:true,createdAt:serverTimestamp()})
      tx.update(thread,{lastMessageText:summary,lastMessageSenderId:uid,lastMessageId:message.id,lastMessageAt:serverTimestamp(),updatedAt:serverTimestamp()})
    })
    notifyMessageForAccount(uid,'direct',destination.id,message.id)
  }else{
    const group=doc(db,'groups',destination.id)
    const message=doc(collection(group,'messages'))
    const recipientCount=await runTransaction(db,async tx=>{
      const snapshot=await tx.get(group), data=snapshot.data(),members=data?.memberIds
      if(!Array.isArray(members)||!members.includes(uid)||groupAdminsOnly(data)&&(!Array.isArray(data?.adminIds)||!data.adminIds.includes(uid)))throw Error('This group is unavailable or only admins can post.')
      tx.set(message,{senderId:uid,text,forwarded:true,recipientIds:members.filter(id=>id!==uid),createdAt:serverTimestamp()})
      tx.update(group,{lastMessageText:summary,lastMessageId:message.id,lastMessageAt:serverTimestamp(),lastMessageOrigin:{id:message.id,senderId:uid},updatedAt:serverTimestamp()})
      return members.length-1
    })
    if(recipientCount>0)notifyMessageForAccount(uid,'group',destination.id,message.id,recipientCount)
  }
}
