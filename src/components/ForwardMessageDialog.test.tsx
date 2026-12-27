import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ForwardMessageDialog from './ForwardMessageDialog'
import {createAttachmentForward} from '../lib/attachmentForward'
import { forwardText, listForwardDestinations } from '../lib/forwarding'
vi.mock('../lib/attachmentForward',()=>({createAttachmentForward:vi.fn()}))
vi.mock('../lib/firebase',()=>({firestoreDb:{}}))
vi.mock('../lib/forwarding',()=>({forwardText:vi.fn(),listForwardDestinations:vi.fn()}))
const direct={kind:'direct' as const,id:'alice__bob',peerId:'bob',name:'Bob Tester',detail:'@bob',recent:2}
const group={kind:'group' as const,id:'qa-group',name:'QA Group',detail:'Group · 2 members',recent:1}
describe('Message forwarding',()=>{
  beforeEach(()=>{vi.clearAllMocks();vi.mocked(listForwardDestinations).mockResolvedValue([direct,group]);vi.mocked(forwardText).mockResolvedValue(undefined)})
  afterEach(cleanup)
  it('requires an explicit destination and send, then reports the successful forward',async()=>{
    const sent=vi.fn()
    render(<ForwardMessageDialog uid="alice" text="Original text" onClose={vi.fn()} onSent={sent}/>)
    expect(screen.getByRole('button',{name:'Choose a chat'})).toBeDisabled()
    const row=await screen.findByRole('button',{name:/QA Group/})
    fireEvent.click(row)
    expect(forwardText).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button',{name:'Forward to QA Group'}))
    await waitFor(()=>expect(sent).toHaveBeenCalledWith('QA Group'))
    expect(forwardText).toHaveBeenCalledWith({},'alice',group,'Original text')
  })
  it('filters named chats and leaves a failed forward available for retry',async()=>{
    vi.mocked(forwardText).mockRejectedValueOnce(new Error('denied'))
    const sent=vi.fn()
    render(<ForwardMessageDialog uid="alice" text="Original text" onClose={vi.fn()} onSent={sent}/>)
    await screen.findByText('Bob Tester')
    fireEvent.change(screen.getByLabelText('Search chats to forward to'),{target:{value:'bob'}})
    expect(screen.queryByText('QA Group')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:/Bob Tester/}))
    fireEvent.click(screen.getByRole('button',{name:'Forward to Bob Tester'}))
    await screen.findByRole('alert')
    expect(sent).not.toHaveBeenCalled()
    expect(screen.getByRole('button',{name:'Forward to Bob Tester'})).toBeEnabled()
  })
  it('shows the file and caption and creates a bound transfer only on explicit Forward',async()=>{
    const send=vi.fn(async()=>undefined),sent=vi.fn()
    vi.mocked(createAttachmentForward).mockReturnValue({send,hasPrepared:()=>false})
    const source={scope:'direct' as const,id:'alice__bob',messageId:'original',senderId:'bob',text:'My caption',attachment:{ticketId:'old-file',name:'photo.jpg',mime:'image/jpeg',size:100}}
    render(<ForwardMessageDialog uid="alice" text="My caption" attachmentSource={source} onClose={vi.fn()} onSent={sent}/>)
    expect(screen.getByText('photo.jpg')).toBeInTheDocument()
    expect(createAttachmentForward).not.toHaveBeenCalled()
    fireEvent.click(await screen.findByRole('button',{name:/QA Group/}))
    expect(createAttachmentForward).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button',{name:'Forward to QA Group'}))
    await waitFor(()=>expect(sent).toHaveBeenCalledWith('QA Group'))
    expect(createAttachmentForward).toHaveBeenCalledWith({},'alice',source,group)
    expect(send).toHaveBeenCalledWith(expect.any(AbortSignal),expect.any(Function))
    expect(forwardText).not.toHaveBeenCalled()
  })
  it('reuses the prepared transfer on retry and cannot change its destination',async()=>{
    const send=vi.fn().mockRejectedValueOnce(new Error('Network interrupted')).mockResolvedValueOnce(undefined),sent=vi.fn()
    vi.mocked(createAttachmentForward).mockReturnValue({send,hasPrepared:()=>true})
    const source={scope:'group' as const,id:'source-group',messageId:'m',senderId:'bob',text:'',attachment:{ticketId:'old-file',name:'note.txt',mime:'text/plain',size:12}}
    render(<ForwardMessageDialog uid="alice" text="" attachmentSource={source} onClose={vi.fn()} onSent={sent}/>)
    fireEvent.click(await screen.findByRole('button',{name:/QA Group/}))
    fireEvent.click(screen.getByRole('button',{name:'Forward to QA Group'}))
    expect(await screen.findByRole('alert')).toHaveTextContent('Retry the same destination')
    expect(screen.getByRole('button',{name:/Bob Tester/})).toBeDisabled()
    fireEvent.click(screen.getByRole('button',{name:'Forward to QA Group'}))
    await waitFor(()=>expect(sent).toHaveBeenCalledWith('QA Group'))
    expect(createAttachmentForward).toHaveBeenCalledTimes(1)
    expect(send).toHaveBeenCalledTimes(2)
  })
  it('aborts a forwarding transfer if the original view disappears',async()=>{
    let finish:()=>void=()=>{}
    const send=vi.fn((signal:AbortSignal)=>new Promise<void>(resolve=>{expect(signal.aborted).toBe(false);finish=resolve})),sent=vi.fn()
    vi.mocked(createAttachmentForward).mockReturnValue({send,hasPrepared:()=>false})
    const source={scope:'group' as const,id:'source-group',messageId:'m',senderId:'bob',text:'',attachment:{ticketId:'old-file',name:'note.txt',mime:'text/plain',size:12}}
    const view=render(<ForwardMessageDialog uid="alice" text="" attachmentSource={source} onClose={vi.fn()} onSent={sent}/>)
    fireEvent.click(await screen.findByRole('button',{name:/QA Group/}))
    fireEvent.click(screen.getByRole('button',{name:'Forward to QA Group'}))
    await waitFor(()=>expect(send).toHaveBeenCalled())
    const signal=send.mock.calls[0][0] as AbortSignal
    view.unmount()
    expect(signal.aborted).toBe(true)
    finish()
    expect(sent).not.toHaveBeenCalled()
  })
  it('never forwards merely by opening or dismissing the picker',async()=>{
    const close=vi.fn()
    render(<ForwardMessageDialog uid="alice" text="Original text" onClose={close} onSent={vi.fn()}/>)
    await screen.findByText('Bob Tester')
    fireEvent.click(screen.getByRole('button',{name:'Close forwarding'}))
    expect(close).toHaveBeenCalled()
    expect(forwardText).not.toHaveBeenCalled()
  })
})
