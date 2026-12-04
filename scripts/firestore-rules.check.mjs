import { readFileSync } from 'node:fs'
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment
} from '@firebase/rules-unit-testing'
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch
} from 'firebase/firestore'

const projectId = 'demo-chater-rules'
const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8')
const testEnv = await initializeTestEnvironment({
  projectId,
  firestore: { rules }
})

const pass = []
const check = (condition, message) => {
  if (!condition) throw new Error(message)
}

try {
  const aliceDb = testEnv.authenticatedContext('alice').firestore()
  const bobDb = testEnv.authenticatedContext('bob').firestore()
  const charlieDb = testEnv.authenticatedContext('charlie').firestore()

  await testEnv.withSecurityRulesDisabled(async context => {
    const db = context.firestore()
    for (const uid of ['alice', 'bob', 'charlie']) {
      await setDoc(doc(db, 'users', uid), {
        uid,
        username: uid,
        displayName: uid[0].toUpperCase() + uid.slice(1)
      })
    }

    await setDoc(doc(db, 'groups', 'group-one'), {
      name: 'Rules test group',
      description: '',
      ownerId: 'alice',
      adminIds: ['alice'],
      memberIds: ['alice', 'bob'],
      photoURL: '',
      inviteCode: 'test-code-123',
      invitePolicy: 'approval',
      inviteEnabled: true,
      onlyAdminsCanSend: false,
      membersCanAddMembers: true,
      membersCanChangePhoto: true
    })
    await setDoc(doc(db, 'groupInvites', 'test-code-123'), {
      groupId: 'group-one',
      groupName: 'Rules test group',
      description: '',
      policy: 'approval',
      active: true,
      createdBy: 'alice',
      updatedAt: new Date()
    })
    await setDoc(doc(db, 'groups', 'group-one', 'messages', 'message-one'), {
      senderId: 'alice',
      senderName: 'Alice',
      text: 'A reported message',
      kind: 'text',
      createdAt: new Date()
    })
  const validMention = doc(bobDb, 'groups', 'group-one', 'messages', 'mention-valid')
  await assertSucceeds(setDoc(validMention, {
    senderId: 'bob', senderName: 'Bob', text: 'Hello @alice', kind: 'text',
    mentionIds: ['alice'], createdAt: serverTimestamp()
  }))
  await assertFails(setDoc(doc(bobDb, 'groups', 'group-one', 'messages', 'mention-invalid'), {
    senderId: 'bob', senderName: 'Bob', text: 'Hello outsider', kind: 'text',
    mentionIds: ['charlie'], createdAt: serverTimestamp()
  }))
  pass.push('group mentions can reference only current group members')
    await setDoc(doc(db, 'moments', 'moment-one'), {
      uid: 'alice',
      displayName: 'Alice',
      mediaUrl: 'https://chater-media.henrymeraldcompany.workers.dev/media/users/alice/moments/test.png',
      mediaType: 'image',
      caption: 'A test Moment',
      createdAt: Date.now(),
      expiresAt: Date.now() + 60 * 60 * 1000
    })
  })

  const momentReportRef = doc(bobDb, 'reports', 'moment-report')
  await assertSucceeds(setDoc(momentReportRef, {
    reporterUid: 'bob', reportedUid: 'alice', momentId: 'moment-one',
    reason: 'spam', createdAt: serverTimestamp()
  }))
  await assertFails(setDoc(doc(aliceDb, 'reports', 'self-report'), {
    reporterUid: 'alice', reportedUid: 'alice', momentId: 'moment-one',
    reason: 'spam', createdAt: serverTimestamp()
  }))
  await assertFails(setDoc(doc(bobDb, 'reports', 'wrong-owner-report'), {
    reporterUid: 'bob', reportedUid: 'bob', momentId: 'moment-one',
    reason: 'spam', createdAt: serverTimestamp()
  }))
  pass.push('Moment reports verify the Moment owner and prevent self-reports')

  const aliceMutedMoments = doc(aliceDb, 'users', 'alice', 'mutedMoments', 'bob')
  await assertSucceeds(setDoc(aliceMutedMoments, {
    ownerUid: 'bob', displayName: 'Bob', createdAt: serverTimestamp()
  }))
  await assertSucceeds(getDoc(aliceMutedMoments))
  await assertFails(getDoc(doc(bobDb, 'users', 'alice', 'mutedMoments', 'bob')))
  await assertFails(setDoc(doc(aliceDb, 'users', 'alice', 'mutedMoments', 'alice'), {
    ownerUid: 'alice', displayName: 'Alice', createdAt: serverTimestamp()
  }))
  await assertSucceeds(deleteDoc(aliceMutedMoments))
  pass.push('Moment mutes are private to the account and can be removed')

  const aliceGroupPreference = doc(aliceDb, 'users', 'alice', 'groupPreferences', 'group-one')
  await assertSucceeds(setDoc(aliceGroupPreference, { muted: true, updatedAt: serverTimestamp() }))
  await assertSucceeds(getDoc(aliceGroupPreference))
  await assertFails(getDoc(doc(bobDb, 'users', 'alice', 'groupPreferences', 'group-one')))
  await assertFails(setDoc(doc(aliceDb, 'users', 'bob', 'groupPreferences', 'group-one'), {
    muted: true, updatedAt: serverTimestamp()
  }))
  pass.push('group mute preferences are private, member-scoped and user-owned')

  // Moment viewer records are self-written; view lists remain private to the owner.
  const bobMomentView = doc(bobDb, 'moments', 'moment-one', 'views', 'bob')
  await assertSucceeds(setDoc(bobMomentView, { uid: 'bob', viewedAt: serverTimestamp() }))
  await assertFails(setDoc(doc(aliceDb, 'moments', 'moment-one', 'views', 'alice'), {
    uid: 'alice', viewedAt: serverTimestamp()
  }))
  await assertSucceeds(getDocs(collection(aliceDb, 'moments', 'moment-one', 'views')))
  await assertFails(getDoc(bobMomentView))
  await assertFails(setDoc(doc(aliceDb, 'moments', 'moment-one', 'views', 'charlie'), {
    uid: 'charlie', viewedAt: serverTimestamp()
  }))
  pass.push('Moment view counts are visible only to the Moment owner')

  const bobMomentReaction = doc(bobDb, 'moments', 'moment-one', 'reactions', 'bob')
  await assertSucceeds(setDoc(bobMomentReaction, { uid: 'bob', emoji: '❤️', updatedAt: serverTimestamp() }))
  await assertSucceeds(getDoc(doc(charlieDb, 'moments', 'moment-one', 'reactions', 'bob')))
  await assertFails(setDoc(doc(aliceDb, 'moments', 'moment-one', 'reactions', 'bob'), {
    uid: 'bob', emoji: '🔥', updatedAt: serverTimestamp()
  }))
  await assertFails(setDoc(doc(aliceDb, 'moments', 'moment-one', 'reactions', 'alice'), {
    uid: 'alice', emoji: '❤️', updatedAt: serverTimestamp()
  }))
  await assertSucceeds(setDoc(bobMomentReaction, { uid: 'bob', emoji: '😂', updatedAt: serverTimestamp() }))
  const changedMomentReaction = await getDoc(bobMomentReaction)
  check(changedMomentReaction.data()?.emoji === '😂', 'The reaction owner should be able to change their reaction.')
  await assertFails(deleteDoc(doc(aliceDb, 'moments', 'moment-one', 'reactions', 'bob')))
  await assertSucceeds(deleteDoc(bobMomentReaction))
  pass.push('Moment reactions are live, changeable and removable only by their author')

  const bobMomentReply = doc(bobDb, 'moments', 'moment-one', 'replies', 'reply-one')
  await assertSucceeds(setDoc(bobMomentReply, {
    uid: 'bob', displayName: 'Bob', text: 'Great Moment!', createdAt: serverTimestamp()
  }))
  await assertSucceeds(getDoc(doc(charlieDb, 'moments', 'moment-one', 'replies', 'reply-one')))
  await assertFails(setDoc(doc(aliceDb, 'moments', 'moment-one', 'replies', 'spoofed'), {
    uid: 'bob', displayName: 'Bob', text: 'Spoofed reply', createdAt: serverTimestamp()
  }))
  await assertFails(updateDoc(bobMomentReply, { text: 'Edited without permission' }))
  await assertFails(setDoc(doc(aliceDb, 'moments', 'moment-one', 'replies', 'owner-reply'), {
    uid: 'alice', displayName: 'Alice', text: 'Reply to my own Moment', createdAt: serverTimestamp()
  }))
  pass.push('Moment replies are member-authored, cannot be tampered with and are unavailable to the Moment owner')

  // Moment replies use the normal private message-request gate when no chat exists.
  const momentReplyContext = {
    momentId: 'moment-one', ownerUid: 'alice', mediaType: 'image', caption: 'A test Moment'
  }
  const momentReplyRequest = {
    senderUid: 'charlie', recipientUid: 'alice', conversationId: 'alice__charlie',
    previewText: 'Nice photo!', messageText: 'Nice photo!', momentReply: momentReplyContext,
    status: 'pending', createdAt: serverTimestamp(), updatedAt: serverTimestamp()
  }
  await assertSucceeds(runTransaction(charlieDb, async transaction => {
    const momentRef = doc(charlieDb, 'moments', 'moment-one')
    const conversationRef = doc(charlieDb, 'conversations', 'alice__charlie')
    const incomingRequestRef = doc(charlieDb, 'users', 'charlie', 'messageRequests', 'alice')
    const outgoingRequestRef = doc(charlieDb, 'users', 'charlie', 'sentMessageRequests', 'alice')
    const [momentSnapshot, conversationSnapshot, incomingRequestSnapshot, outgoingRequestSnapshot] = await Promise.all([
      transaction.get(momentRef), transaction.get(conversationRef),
      transaction.get(incomingRequestRef), transaction.get(outgoingRequestRef)
    ])
    check(momentSnapshot.exists(), 'The Moment reply transaction should read the active Moment.')
    check(!conversationSnapshot.exists(), 'A first-time Moment reply should not create a conversation before acceptance.')
    check(!incomingRequestSnapshot.exists() && !outgoingRequestSnapshot.exists(), 'A first-time Moment reply should start without an existing request.')
    transaction.set(doc(charlieDb, 'users', 'alice', 'messageRequests', 'charlie'), momentReplyRequest)
    transaction.set(doc(charlieDb, 'users', 'charlie', 'sentMessageRequests', 'alice'), momentReplyRequest)
    transaction.set(doc(collection(charlieDb, 'moments', 'moment-one', 'replies')), {
      uid: 'charlie', displayName: 'Charlie', text: 'Nice photo!', createdAt: serverTimestamp()
    })
  }))
  const invalidMomentReply = { ...momentReplyRequest, senderUid: 'bob', conversationId: 'alice__bob', momentReply: { ...momentReplyContext, ownerUid: 'bob' } }
  const invalidMomentReplyBatch = writeBatch(bobDb)
  invalidMomentReplyBatch.set(doc(bobDb, 'users', 'alice', 'messageRequests', 'bob'), invalidMomentReply)
  invalidMomentReplyBatch.set(doc(bobDb, 'users', 'bob', 'sentMessageRequests', 'alice'), invalidMomentReply)
  await assertFails(invalidMomentReplyBatch.commit())
  pass.push('The complete first-time Moment reply transaction creates the private request and Moment reply together')

  // A sender can create paired private request documents, but cannot read the
  // recipient's inbox copy. The recipient may read both sides of the request.
  const requestText = 'Hello Bob, can we talk?'
  const requestData = {
    senderUid: 'alice',
    recipientUid: 'bob',
    conversationId: 'alice__bob',
    previewText: requestText,
    messageText: requestText,
    status: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  }
  const requestBatch = writeBatch(aliceDb)
  requestBatch.set(doc(aliceDb, 'users', 'bob', 'messageRequests', 'alice'), requestData)
  requestBatch.set(doc(aliceDb, 'users', 'alice', 'sentMessageRequests', 'bob'), requestData)
  await assertSucceeds(requestBatch.commit())
  await assertSucceeds(getDoc(doc(bobDb, 'users', 'bob', 'messageRequests', 'alice')))
  await assertSucceeds(getDoc(doc(bobDb, 'users', 'alice', 'sentMessageRequests', 'bob')))
  await assertFails(getDoc(doc(aliceDb, 'users', 'bob', 'messageRequests', 'alice')))
  await assertFails(getDoc(doc(charlieDb, 'users', 'bob', 'messageRequests', 'alice')))
  pass.push('private message-request reads and writes')

  // Only the recipient can accept. Acceptance and creation of the conversation
  // plus the original sender-authored message happen in one atomic transaction.
  const acceptBatch = writeBatch(bobDb)
  acceptBatch.update(doc(bobDb, 'users', 'bob', 'messageRequests', 'alice'), {
    status: 'accepted',
    updatedAt: serverTimestamp()
  })
  acceptBatch.update(doc(bobDb, 'users', 'alice', 'sentMessageRequests', 'bob'), {
    status: 'accepted',
    updatedAt: serverTimestamp()
  })
  await assertSucceeds(acceptBatch.commit())

  await assertSucceeds(runTransaction(bobDb, async transaction => {
    const conversationRef = doc(bobDb, 'conversations', 'alice__bob')
    const messageRef = doc(collection(bobDb, 'conversations', 'alice__bob', 'messages'))
    const requestRef = doc(bobDb, 'users', 'bob', 'messageRequests', 'alice')
    const [conversationSnapshot, requestSnapshot] = await Promise.all([
      transaction.get(conversationRef),
      transaction.get(requestRef)
    ])
    check(!conversationSnapshot.exists(), 'Conversation should not exist before request acceptance.')
    check(requestSnapshot.data()?.status === 'accepted', 'Request should be accepted before conversation creation.')
    const now = serverTimestamp()
    transaction.set(conversationRef, {
      participants: ['alice', 'bob'],
      createdAt: now,
      updatedAt: now,
      lastMessageText: requestText,
      lastMessageSenderId: 'alice',
      lastMessageAt: now
    })
    transaction.set(messageRef, {
      senderId: 'alice',
      recipientId: 'bob',
      text: requestText,
      createdAt: now
    })
  }))
  await assertSucceeds(setDoc(doc(bobDb, 'conversations', 'alice__bob', 'messages', 'moment-reply'), {
    senderId: 'bob', recipientId: 'alice', text: 'Nice photo!', createdAt: serverTimestamp(),
    momentReply: momentReplyContext
  }))
  await assertFails(setDoc(doc(bobDb, 'conversations', 'alice__bob', 'messages', 'invalid-moment-reply'), {
    senderId: 'bob', recipientId: 'alice', text: 'Wrong Moment owner', createdAt: serverTimestamp(),
    momentReply: { ...momentReplyContext, ownerUid: 'charlie' }
  }))
  await assertSucceeds(getDoc(doc(aliceDb, 'conversations', 'alice__bob')))
  await assertSucceeds(getDoc(doc(bobDb, 'conversations', 'alice__bob')))
  await assertFails(getDoc(doc(charlieDb, 'conversations', 'alice__bob')))
  pass.push('acceptance creates the conversation and preserves the original message')

  await testEnv.withSecurityRulesDisabled(async context => {
    const db = context.firestore()
    const legacyTime = new Date('2025-01-01T00:00:00.000Z')
    await setDoc(doc(db, 'conversations', 'legacy-alice-bob'), {
      participants: ['alice', 'bob'],
      createdAt: legacyTime,
      updatedAt: legacyTime,
      lastMessageText: 'An older conversation',
      lastMessageSenderId: 'alice',
      lastMessageAt: legacyTime
    })
  })
  await assertSucceeds(setDoc(doc(bobDb, 'conversations', 'legacy-alice-bob', 'messages', 'legacy-moment-reply'), {
    senderId: 'bob', recipientId: 'alice', text: 'Reply in an older chat',
    createdAt: serverTimestamp(), momentReply: momentReplyContext
  }))
  pass.push('older participant conversations can continue messaging without bypassing first-contact requests')

  // A third account cannot bypass the first-contact request requirement.
  await assertFails(runTransaction(charlieDb, async transaction => {
    const conversationRef = doc(charlieDb, 'conversations', 'alice__charlie')
    const messageRef = doc(collection(charlieDb, 'conversations', 'alice__charlie', 'messages'))
    const now = serverTimestamp()
    transaction.set(conversationRef, {
      participants: ['alice', 'charlie'],
      createdAt: now,
      updatedAt: now,
      lastMessageText: 'Bypass',
      lastMessageSenderId: 'charlie',
      lastMessageAt: now
    })
    transaction.set(messageRef, {
      senderId: 'charlie',
      recipientId: 'alice',
      text: 'Bypass',
      createdAt: now
    })
  }))
  pass.push('unaccepted first-contact conversations are denied')

  // Group members can report an existing message, but only administrators can
  // view and resolve reports.
  const reportRef = doc(bobDb, 'groups', 'group-one', 'reports', 'bob_message-one')
  await assertSucceeds(setDoc(reportRef, {
    reporterUid: 'bob',
    messageId: 'message-one',
    reportedUid: 'alice',
    messagePreview: 'A reported message',
    reason: 'spam',
    status: 'open',
    createdAt: serverTimestamp()
  }))
  await assertFails(getDoc(reportRef))
  await assertSucceeds(getDoc(doc(aliceDb, 'groups', 'group-one', 'reports', 'bob_message-one')))
  await assertFails(updateDoc(reportRef, {
    status: 'reviewed',
    reviewedBy: 'bob',
    reviewedAt: serverTimestamp()
  }))
  await assertSucceeds(updateDoc(doc(aliceDb, 'groups', 'group-one', 'reports', 'bob_message-one'), {
    status: 'reviewed',
    reviewedBy: 'alice',
    reviewedAt: serverTimestamp()
  }))
  pass.push('group report submission and administrator-only review')

  // A declined join request cannot be deleted or changed back to pending by
  // the requester, preventing repeat submissions through the same group.
  const joinRequestRef = doc(charlieDb, 'groups', 'group-one', 'joinRequests', 'charlie')
  await assertSucceeds(setDoc(joinRequestRef, {
    userId: 'charlie',
    displayName: 'Charlie',
    status: 'pending',
    inviteCode: 'test-code-123',
    createdAt: serverTimestamp()
  }))
  await assertSucceeds(updateDoc(doc(aliceDb, 'groups', 'group-one', 'joinRequests', 'charlie'), {
    status: 'rejected',
    reviewedBy: 'alice',
    reviewedAt: serverTimestamp()
  }))
  await assertFails(updateDoc(joinRequestRef, {
    status: 'pending',
    createdAt: serverTimestamp(),
    displayName: 'Charlie'
  }))
  await assertFails(deleteDoc(joinRequestRef))
  await assertFails(setDoc(joinRequestRef, {
    userId: 'charlie',
    displayName: 'Charlie',
    status: 'pending',
    inviteCode: 'test-code-123',
    createdAt: serverTimestamp()
  }))
  // Group workspace records are live for members and isolated from outsiders.
  const pollRef = doc(bobDb, 'groups', 'group-one', 'polls', 'poll-one')
  await assertSucceeds(setDoc(pollRef, {
    question: 'Which day works?',
    options: ['Friday', 'Saturday'],
    createdBy: 'bob',
    createdAt: serverTimestamp()
  }))
  await assertSucceeds(getDoc(doc(aliceDb, 'groups', 'group-one', 'polls', 'poll-one')))
  await assertFails(getDoc(doc(charlieDb, 'groups', 'group-one', 'polls', 'poll-one')))
  const bobVote = doc(bobDb, 'groups', 'group-one', 'polls', 'poll-one', 'votes', 'bob')
  await assertSucceeds(setDoc(bobVote, { userId: 'bob', optionIndex: 1, updatedAt: serverTimestamp() }))
  await assertFails(setDoc(doc(charlieDb, 'groups', 'group-one', 'polls', 'poll-one', 'votes', 'charlie'), {
    userId: 'charlie', optionIndex: 0, updatedAt: serverTimestamp()
  }))
  await assertFails(setDoc(bobVote, {
    userId: 'bob', optionIndex: 7, updatedAt: serverTimestamp()
  }))
  pass.push('member-only group polls and per-user validated votes')

  const eventRef = doc(bobDb, 'groups', 'group-one', 'events', 'event-one')
  await assertSucceeds(setDoc(eventRef, {
    title: 'Study group',
    description: 'Revision session',
    startsAt: '2030-06-01T10:00:00.000Z',
    location: 'Library',
    attendeeIds: [],
    createdBy: 'bob',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  }))
  await assertSucceeds(updateDoc(eventRef, { attendeeIds: ['bob'], updatedAt: serverTimestamp() }))
  await assertFails(updateDoc(eventRef, { attendeeIds: ['bob', 'charlie'], updatedAt: serverTimestamp() }))
  await assertFails(getDoc(doc(charlieDb, 'groups', 'group-one', 'events', 'event-one')))
  pass.push('group events and self-only RSVP membership changes')

  const taskRef = doc(bobDb, 'groups', 'group-one', 'tasks', 'task-one')
  await assertSucceeds(setDoc(taskRef, {
    title: 'Prepare slides', details: 'Draft the presentation', dueAt: '',
    completed: false, createdBy: 'bob', createdAt: serverTimestamp(), updatedAt: serverTimestamp()
  }))
  await assertSucceeds(updateDoc(taskRef, { completed: true, updatedAt: serverTimestamp() }))
  await assertFails(updateDoc(taskRef, { title: 'Unauthorized retitle', updatedAt: serverTimestamp() }))
  await assertFails(getDoc(doc(charlieDb, 'groups', 'group-one', 'tasks', 'task-one')))
  pass.push('group tasks with restricted status updates')

  const sharedLinkRef = doc(bobDb, 'groups', 'group-one', 'sharedLinks', 'link-one')
  await assertSucceeds(setDoc(sharedLinkRef, {
    title: 'Project document', url: 'https://example.com/document',
    createdBy: 'bob', createdAt: serverTimestamp()
  }))
  await assertFails(setDoc(doc(bobDb, 'groups', 'group-one', 'sharedLinks', 'unsafe-link'), {
    title: 'Unsafe link', url: 'javascript:alert(1)', createdBy: 'bob', createdAt: serverTimestamp()
  }))
  await assertFails(getDoc(doc(charlieDb, 'groups', 'group-one', 'sharedLinks', 'link-one')))
  pass.push('HTTPS-only member-shared group links')

  const groupReaction = doc(bobDb, 'groups', 'group-one', 'messages', 'message-one', 'reactions', 'bob')
  await assertSucceeds(setDoc(groupReaction, { userId: 'bob', emoji: '👍', updatedAt: serverTimestamp() }))
  await assertSucceeds(getDoc(doc(aliceDb, 'groups', 'group-one', 'messages', 'message-one', 'reactions', 'bob')))
  await assertFails(setDoc(doc(aliceDb, 'groups', 'group-one', 'messages', 'message-one', 'reactions', 'bob'), {
    userId: 'bob', emoji: '❤️', updatedAt: serverTimestamp()
  }))
  await assertFails(getDoc(doc(charlieDb, 'groups', 'group-one', 'messages', 'message-one', 'reactions', 'bob')))
  pass.push('group message reactions are member-only and user-owned')

  const groupReceipt = doc(bobDb, 'groups', 'group-one', 'readReceipts', 'bob')
  await assertSucceeds(setDoc(groupReceipt, { uid: 'bob', lastReadMessageId: 'message-one', readAt: serverTimestamp() }))
  await assertSucceeds(getDoc(doc(aliceDb, 'groups', 'group-one', 'readReceipts', 'bob')))
  await assertFails(getDoc(doc(charlieDb, 'groups', 'group-one', 'readReceipts', 'bob')))
  const groupTyping = doc(bobDb, 'groups', 'group-one', 'typing', 'bob')
  await assertSucceeds(setDoc(groupTyping, {
    uid: 'bob', displayName: 'Bob', isTyping: true, updatedAt: serverTimestamp()
  }))
  await assertFails(setDoc(doc(aliceDb, 'groups', 'group-one', 'typing', 'bob'), {
    uid: 'bob', displayName: 'Bob', isTyping: false, updatedAt: serverTimestamp()
  }))
  await assertFails(getDoc(doc(charlieDb, 'groups', 'group-one', 'typing', 'bob')))
  pass.push('group read receipts and typing presence belong to the current member')

  // Chat archive is intentionally removed; mute state remains private to
  // the account owner and the old archive field is rejected by the rules.
  const bobStateRef = doc(bobDb, 'users', 'bob', 'conversationStates', 'alice__bob')
  await assertSucceeds(setDoc(bobStateRef, {
    muted: true,
    updatedAt: serverTimestamp()
  }))
  await assertSucceeds(getDoc(bobStateRef))
  await assertFails(setDoc(doc(bobDb, 'users', 'bob', 'conversationStates', 'alice__bob'), {
    archived: true,
    updatedAt: serverTimestamp()
  }))
  await assertFails(getDoc(doc(aliceDb, 'users', 'bob', 'conversationStates', 'alice__bob')))
  pass.push('private mute preferences and rejected archive state')

  // A participant can update only their own read receipt and typing presence.
  const messagesSnapshot = await getDocs(collection(aliceDb, 'conversations', 'alice__bob', 'messages'))
  const firstMessageId = messagesSnapshot.docs[0]?.id
  check(Boolean(firstMessageId), 'The accepted request should create its original message.')
  const aliceReceipt = doc(aliceDb, 'conversations', 'alice__bob', 'readReceipts', 'alice')
  await assertSucceeds(setDoc(aliceReceipt, {
    uid: 'alice',
    lastReadMessageId: firstMessageId,
    readAt: serverTimestamp()
  }))
  await assertSucceeds(getDoc(aliceReceipt))
  await assertSucceeds(getDoc(doc(bobDb, 'conversations', 'alice__bob', 'readReceipts', 'alice')))
  await assertFails(getDoc(doc(charlieDb, 'conversations', 'alice__bob', 'readReceipts', 'alice')))

  const bobTyping = doc(bobDb, 'conversations', 'alice__bob', 'typing', 'bob')
  await assertSucceeds(setDoc(bobTyping, {
    uid: 'bob',
    isTyping: true,
    updatedAt: serverTimestamp()
  }))
  await assertFails(setDoc(doc(aliceDb, 'conversations', 'alice__bob', 'typing', 'bob'), {
    uid: 'bob',
    isTyping: false,
    updatedAt: serverTimestamp()
  }))
  await assertSucceeds(getDoc(doc(aliceDb, 'conversations', 'alice__bob', 'typing', 'bob')))
  await assertFails(getDoc(doc(charlieDb, 'conversations', 'alice__bob', 'typing', 'bob')))
  pass.push('participant-only read receipts and per-user typing presence')

  pass.push('declined group join requests cannot be resubmitted by the requester')


  // Saved messages and notes are private to the account owner.
  const bobSaved = doc(bobDb, 'users', 'bob', 'savedMessages', 'alice__bob_message')
  await assertSucceeds(setDoc(bobSaved, {
    conversationId: 'alice__bob',
    sourceMessageId: firstMessageId,
    senderUid: 'alice',
    text: requestText,
    note: 'Follow up later',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  }))
  await assertSucceeds(getDoc(bobSaved))
  await assertFails(getDoc(doc(aliceDb, 'users', 'bob', 'savedMessages', 'alice__bob_message')))
  await assertSucceeds(updateDoc(bobSaved, { note: 'Updated private note', updatedAt: serverTimestamp() }))
  await assertFails(updateDoc(doc(aliceDb, 'users', 'bob', 'savedMessages', 'alice__bob_message'), {
    note: 'Unauthorized note change',
    updatedAt: serverTimestamp()
  }))
  await assertSucceeds(deleteDoc(bobSaved))
  pass.push('private saved messages and owner-only notes')


  // Only the recipient can mark a message delivered, and the marker is write-once.
  const acceptedMessages = await getDocs(collection(bobDb, 'conversations', 'alice__bob', 'messages'))
  const receivedMessageId = acceptedMessages.docs[0]?.id
  check(Boolean(receivedMessageId), 'The accepted conversation should contain the original message.')
  const receivedMessageRef = doc(bobDb, 'conversations', 'alice__bob', 'messages', receivedMessageId)
  await assertSucceeds(updateDoc(receivedMessageRef, { deliveredAt: serverTimestamp() }))
  await assertFails(updateDoc(doc(aliceDb, 'conversations', 'alice__bob', 'messages', receivedMessageId), {
    deliveredAt: serverTimestamp()
  }))
  await assertFails(updateDoc(receivedMessageRef, { deliveredAt: serverTimestamp(), text: 'Changed while delivering' }))
  pass.push('recipient-only write-once delivery receipts')


  // Only the current group owner can transfer ownership to an existing member.
  const groupRef = doc(aliceDb, 'groups', 'group-one')
  await assertSucceeds(updateDoc(groupRef, {
    ownerId: 'bob',
    adminIds: ['alice', 'bob'],
    updatedAt: serverTimestamp()
  }))
  await assertFails(updateDoc(doc(charlieDb, 'groups', 'group-one'), {
    ownerId: 'charlie',
    adminIds: ['alice', 'bob', 'charlie'],
    updatedAt: serverTimestamp()
  }))
  const activityRef = doc(collection(bobDb, 'groups', 'group-one', 'activity'))
  await assertSucceeds(setDoc(activityRef, {
    actorUid: 'bob',
    actorName: 'Bob',
    action: 'owner_transferred',
    targetUid: 'bob',
    detail: 'Ownership transferred in emulator test',
    createdAt: serverTimestamp()
  }))
  await assertSucceeds(getDoc(doc(aliceDb, 'groups', 'group-one', 'activity', activityRef.id)))
  await assertFails(updateDoc(doc(aliceDb, 'groups', 'group-one', 'activity', activityRef.id), {
    detail: 'tampered',
  }))
  await assertFails(deleteDoc(doc(bobDb, 'groups', 'group-one', 'activity', activityRef.id)))
  pass.push('owner-only ownership transfer and append-only admin activity history')

  process.stdout.write('Firestore Rules tests passed: ' + pass.length + '\n' + pass.map(item => 'PASS ' + item).join('\n') + '\n')
} finally {
  await testEnv.cleanup()
}
