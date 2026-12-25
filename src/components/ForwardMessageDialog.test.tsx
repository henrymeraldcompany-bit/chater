import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ForwardMessageDialog from './ForwardMessageDialog'
import { forwardText, listForwardDestinations } from '../lib/forwarding'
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
  it('never forwards merely by opening or dismissing the picker',async()=>{
    const close=vi.fn()
    render(<ForwardMessageDialog uid="alice" text="Original text" onClose={close} onSent={vi.fn()}/>)
    await screen.findByText('Bob Tester')
    fireEvent.click(screen.getByRole('button',{name:'Close forwarding'}))
    expect(close).toHaveBeenCalled()
    expect(forwardText).not.toHaveBeenCalled()
  })
})
