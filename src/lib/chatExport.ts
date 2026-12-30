import {exportScopeText,type ExportDateRange} from './exportDateRange'
import {timestampToMillis,type ChatMessage} from './chat'
import type {GroupHistoryMessage} from './directHistorySession'

/** Device-local visibility, independent of temporary search and starred filters. */
export function isLocallyVisibleMessage(message:ChatMessage,hidden:ReadonlySet<string>,clearBefore:number):boolean{
  return !message.deletedAt&&!hidden.has(message.id)&&(!clearBefore||timestampToMillis(message.createdAt)>clearBefore)
}

function singleLine(value:string):string{
  return value.replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu,' ').trim()
}

function safeAttachmentName(value:unknown):string{
  // A filename, never a stored path, URL, ticket, or raw attachment metadata.
  if(typeof value!=='string'||/[\\/]/.test(value))return 'file'
  return singleLine(value).slice(0,240)||'file'
}

export type ChatExportResult={status:'not-ready'|'empty'}|{status:'ready';text:string;filename:string;count:number}

export function buildVisibleChatExport({messages,hidden,clearBefore,serverConfirmed,currentUserId,peerId,peerName,peerUsername,recentLimit}:{
  messages:readonly ChatMessage[];hidden:ReadonlySet<string>;clearBefore:number;serverConfirmed:boolean;
  currentUserId:string;peerId:string;peerName:string;peerUsername:string;recentLimit?:{limit:number;truncated:boolean;range?:ExportDateRange;page?:number}
}):ChatExportResult{
  if(!serverConfirmed)return {status:'not-ready'}
  const confirmed=messages.filter(message=>{
    const stamp=timestampToMillis(message.createdAt)
    const correctPair=(message.senderId===currentUserId&&message.recipientId===peerId)||(message.senderId===peerId&&message.recipientId===currentUserId)
    return correctPair&&isLocallyVisibleMessage(message,hidden,clearBefore)&&!message.pending&&stamp>0&&Number.isFinite(new Date(stamp).getTime())
  })
  if(!confirmed.length)return {status:'empty'}
  const name=singleLine(peerName)||'Chater member'
  const rows=confirmed.map(message=>{
    const time=new Date(timestampToMillis(message.createdAt)).toISOString()
    const sender=message.senderId===currentUserId?'You':name
    const body=[
      message.text,
      message.attachment?'[Attachment: '+safeAttachmentName(message.attachment.name)+']':''
    ].filter(Boolean).join(' ')
    return '['+time+'] '+sender+': '+body.replace(/\r\n?|\u2028|\u2029/g,'\n').replace(/\n/g,'\n    ')
  })
  const username=peerUsername.replace(/[^a-zA-Z0-9_-]/g,'').slice(0,60)||'contact'
  return {status:'ready',count:confirmed.length,filename:'chater-'+username+(recentLimit?.range?'-'+recentLimit.range.from+'-'+recentLimit.range.through:'')+(recentLimit?.page?'-part-'+recentLimit.page:'')+'-chat.txt',text:[
    'Chater — '+(recentLimit?.page?'chat history with ':recentLimit?.range?'dated chat history with ':recentLimit?'recent chat history with ':'visible chat with ')+name,
    'Text only · '+confirmed.length+' confirmed message'+(confirmed.length===1?'':'s')+' · Timestamps in UTC (ISO 8601)',
    (recentLimit?exportScopeText(recentLimit):'Currently loaded messages;')+' Excludes cleared/hidden and unsynced messages. Media files and attachment links are not included.',
    '',
    ...rows,
    ''
  ].join('\n')}
}

/** Group history can be read by current members, including messages written
 * before joining. Never include attachment metadata or historical profile IDs. */
export function buildVisibleGroupExport({messages,hidden,serverConfirmed,owner,groupName,memberIds,memberNames,mayHaveOlder,recentLimit}:{
  messages:readonly GroupHistoryMessage[];hidden:ReadonlySet<string>;serverConfirmed:boolean;
  owner:string;groupName:string;memberIds:readonly string[];memberNames:ReadonlyMap<string,string>;mayHaveOlder:boolean;recentLimit?:{limit:number;truncated:boolean;range?:ExportDateRange;page?:number}
}):ChatExportResult{
  if(!serverConfirmed||!memberIds.includes(owner))return {status:'not-ready'}
  const activeMembers=new Set(memberIds)
  const confirmed=messages.filter(m=>{
    const stamp=timestampToMillis(m.createdAt)
    return !m.deletedAt&&!hidden.has(m.id)&&!m.pending&&!!m.senderId&&stamp>0&&Number.isFinite(new Date(stamp).getTime())&&!!(m.text||m.attachment||m.deletedAt)
  })
  if(!confirmed.length)return {status:'empty'}
  const name=singleLine(groupName)||'Group'
  const rows=confirmed.map(m=>{
    const time=new Date(timestampToMillis(m.createdAt)).toISOString()
    const sender=m.senderId===owner?'You':activeMembers.has(m.senderId)?singleLine(memberNames.get(m.senderId)||'')||'Chater member':'Former or unknown member'
    const body=[m.text,m.attachment?'[Attachment omitted]':''].filter(Boolean).join(' ')
    return '['+time+'] '+sender+': '+body.replace(/\r\n?|\u2028|\u2029/g,'\n').replace(/\n/g,'\n    ')
  })
  // A generic filename keeps private group names out of download listings.
  return {status:'ready',count:confirmed.length,filename:recentLimit&&!recentLimit.range&&!recentLimit.page?'chater-recent-group-chat.txt':'chater-group'+(recentLimit?.range?'-'+recentLimit.range.from+'-'+recentLimit.range.through:'-chat')+(recentLimit?.page?'-part-'+recentLimit.page:'')+'.txt',text:[
    'Chater — '+(recentLimit?.page?'group history: ':recentLimit?.range?'dated group history: ':recentLimit?'recent group history: ':'visible group chat: ')+name,
    'Text only · '+confirmed.length+' confirmed message'+(confirmed.length===1?'':'s')+' · Timestamps in UTC (ISO 8601)',
    (recentLimit?exportScopeText(recentLimit):(mayHaveOlder?'Partial history: older messages are not loaded. ':'')+'Only currently loaded messages.')+' Excludes hidden and unsynced messages. Media files, filenames and attachment links are not included.',
    '',...rows,''
  ].join('\n')}
}

/** Trigger a local download only, keeping the URL alive for browsers that start it asynchronously. */
export function downloadChatText(text:string,filename:string):void{
  const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}))
  const link=document.createElement('a')
  try{
    link.href=url
    link.download=filename
    document.body.appendChild(link)
    link.click()
  }finally{
    link.remove()
    window.setTimeout(()=>URL.revokeObjectURL(url),30000)
  }
}
