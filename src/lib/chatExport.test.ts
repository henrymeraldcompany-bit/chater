import {describe,expect,it} from 'vitest'
import {buildVisibleChatExport,isLocallyVisibleMessage} from './chatExport'
import type {ChatMessage} from './chat'

const cutoff=Date.parse('2026-12-24T23:00:00Z')
const first=Date.parse('2026-12-24T23:59:00Z')
const second=Date.parse('2026-12-25T00:01:00Z')
const row=(id:string,createdAt:unknown,text:string,extra:Partial<ChatMessage>={}):ChatMessage=>({
  id,createdAt,senderId:'a',recipientId:'b',text,...extra
})
const options={hidden:new Set(['hidden']),clearBefore:cutoff,serverConfirmed:true,currentUserId:'a',peerId:'b',peerName:'Friend\nspoof',peerUsername:'friend'}

describe('visible chat export',()=>{
  it('exports the same local visibility across dates and omits pending data, deleted content and private attachment identifiers',()=>{
    const messages=[
      row('old',cutoff-1,'CLEAR_SECRET'),
      row('boundary',cutoff,'CLEAR_BOUNDARY'),
      row('hidden',first,'HIDDEN_SECRET'),
      row('first',first,'First line\nSecond line'),
      row('pending',second,'PENDING_SECRET',{pending:true}),
      row('unsynced',null,'NO_TIMESTAMP'),
      row('invalid',1e20,'INVALID_DATE'),
      row('other',second,'OTHER_CHAT',{recipientId:'c'}),
      row('deleted',second,'DELETED_SECRET',{deletedAt:second,attachment:{name:'DELETED_ATTACHMENT',ticketId:'SECRET_TICKET',size:10,mime:'image/jpeg'}}),
      row('attach',second,'Caption',{senderId:'b',recipientId:'a',attachment:{name:'photo\r\n01.jpg',ticketId:'SECRET_TICKET',size:10,mime:'image/jpeg'}}),
      row('unsafe',second,'',{attachment:{name:'https://private.example/token',ticketId:'SECRET_TICKET',size:10,mime:'image/jpeg'}})
    ]
    expect(messages.filter(m=>isLocallyVisibleMessage(m,options.hidden,cutoff)).map(m=>m.id)).not.toContain('boundary')
    const result=buildVisibleChatExport({...options,messages})
    expect(result.status).toBe('ready')
    if(result.status!=='ready')throw new Error('Expected export')
    expect(result.count).toBe(4)
    expect(result.filename).toBe('chater-friend-chat.txt')
    expect(result.text).toContain('Timestamps in UTC')
    expect(result.text).toContain('[2026-12-24T23:59:00.000Z] You: First line\n    Second line')
    expect(result.text).toContain('[2026-12-25T00:01:00.000Z] You: [Deleted message]')
    expect(result.text).toContain('[2026-12-25T00:01:00.000Z] Friend spoof: Caption [Attachment: photo 01.jpg]')
    expect(result.text).toContain('[Attachment: file]')
    for(const secret of ['CLEAR_SECRET','CLEAR_BOUNDARY','HIDDEN_SECRET','PENDING_SECRET','NO_TIMESTAMP','INVALID_DATE','OTHER_CHAT','DELETED_SECRET','DELETED_ATTACHMENT','SECRET_TICKET','https://private.example/token'])expect(result.text).not.toContain(secret)
  })
  it('does not export cached snapshots or empty/only pending/hidden messages',()=>{
    expect(buildVisibleChatExport({...options,serverConfirmed:false,messages:[row('text',first,'cached')]})).toEqual({status:'not-ready'})
    expect(buildVisibleChatExport({...options,messages:[]})).toEqual({status:'empty'})
    expect(buildVisibleChatExport({...options,messages:[row('hidden',first,'hidden'),row('pending',second,'pending',{pending:true})]})).toEqual({status:'empty'})
  })
  it('retains real text URLs and names while sanitizing the download filename',()=>{
    const result=buildVisibleChatExport({...options,peerUsername:'../evil\nname',messages:[row('one',first,'https://example.com/reference')]})
    expect(result).toMatchObject({status:'ready',filename:'chater-evilname-chat.txt',count:1})
    if(result.status==='ready')expect(result.text).toContain('https://example.com/reference')
  })
})
