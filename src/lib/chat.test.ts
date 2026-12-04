import { describe, expect, it } from 'vitest'
import { isMomentReplyContext } from './chat'

describe('Moment reply chat context', () => {
  it('accepts a supported Moment reference', () => {
    expect(isMomentReplyContext({
      momentId: 'moment-123',
      ownerUid: 'alice',
      mediaType: 'image',
      caption: 'A day outside'
    })).toBe(true)
  })

  it('rejects incomplete or invalid Moment references', () => {
    expect(isMomentReplyContext(null)).toBe(false)
    expect(isMomentReplyContext({ momentId: 'moment-123', ownerUid: 'alice' })).toBe(false)
    expect(isMomentReplyContext({
      momentId: 'moment-123',
      ownerUid: 'alice',
      mediaType: 'unknown',
      caption: ''
    })).toBe(false)
    expect(isMomentReplyContext({
      momentId: 'moment-123',
      ownerUid: 'alice',
      mediaType: 'video',
      caption: 'x'.repeat(181)
    })).toBe(false)
  })
})
