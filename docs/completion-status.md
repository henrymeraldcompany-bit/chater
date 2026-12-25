# Chater completion tracker

The original 236-task roadmap is the scope; later product decisions take precedence. The current application remains on the original GitHub Pages URL and Firebase project. Work is released in small, tested increments, not by replacing the application with a mock.

## Release 1 — live messaging foundation

- Replace outdated message-request rules with verified-email, two-participant direct messaging rules.
- Atomically create the conversation and first message; require a real new message on conversation preview writes.
- Enforce both directions of a block, and allow a blocked participant to retain their existing read access.
- Scope Moments metadata reads to the owner and verified members with a real conversation; block either direction, and never query the whole Moments collection. Cloudinary assets are still public URLs; private delivery and expiration cleanup require an authenticated media service.
- Repair Cloudinary wallpaper URL validation, whitespace summaries and text export.
- Regression tests: existing 62 frontend tests, production build/lint, and a local, isolated Firestore emulator test for first messages, replies, blocking and Moments access with unrelated/unverified accounts.

## Release 2 — direct-message interactions

- Message actions: reply to an actual message, six reactions, copy, sender editing within 15 minutes, sender retraction within 48 hours (tombstone), device-only star and hide, and account/conversation-scoped local drafts.
- Firestore rules reject forged reaction keys, other-member edits, invalid reply IDs and resurrection of retracted messages. Atomic last-message preview adjustment on edit/retraction.
- Existing shared-chat account deletion still needs a trusted backend migration. The legacy client physical-delete privileges are not redesigned yet; do not describe Chater as audited or end-to-end encrypted.

## Release 3 — Groups foundation

- Replaced the signed-in Groups placeholder with stored, realtime groups, search, creation, invitations by verified usernames, accept/decline, group chat, name/description editing, admins-only posting, promotion/demotion, owner transfer, member removal/leave and empty-owner disband.
- Membership admission uses an atomic invite acceptance + group update; Firestore denies non-members, forged messages, unauthorized admin changes and removes access when a member leaves.
- Owner must transfer ownership before deleting an account with other group members; a sole owner's group is closed or deleted if empty. Ordinary account deletion removes its group memberships.
- Group history remains visible to admitted members. Group photos, invite links/QR, moderation/polls/events and richer media/actions are still pending.

## Release 4 — Chats inbox and live conversation signals

- Functional All/Unread/Favorites/Archived/Groups filters; local account-scoped pin, favorite, archive, manual unread and read markers. The Groups chip opens actual group conversations.
- Live typing indicator with throttled writes and expiry; private-chat sent/read indicators use Firestore timestamps rather than mock ticks.
- Owner-only cross-device read receipt setting; server rules refuse new read timestamps if disabled, and blocked/unrelated users cannot read or write presence.
- Inbox preferences are device-specific for now; cross-device unread/pins/favorites/archive and exact unread counts remain pending.

## Release 5 — Moments interactions

- Realtime per-owner feeds restricted to established conversations, with immediate local removal on blocking and periodic expiry filtering.
- A real viewer record per eligible member, owner-only viewer listing, likes, private replies linked to the direct chat, account-scoped muting, local viewed rings and individual Moment removal.
- Reply writes are atomic with the conversation summary; Firestore rejects unrelated/unverified viewers, forged replies and foreign view/like records. Owner and viewer privacy tested in isolated emulator.
- Moment removal deletes metadata and viewer records; the existing public Cloudinary URL may remain accessible outside Chater. Authenticated media delivery/retention, server expiry gate/cleanup, more audience choices and advanced composer features remain pending.

## Remaining work / release order

- Private contact/profile settings and username integrity, conversation menus, cross-device message/inbox preferences, exact unread counts, forwarding, scheduled messages, disappearing/view-once, and notification controls.
- Groups: photos, invite links/QR and configurable approval, activity logs, reply/reaction/mention, search/media, polls/events and moderation.
- Moments: audience choices, server expiry and media cleanup, reshare, reporting, multi-media/voice/music/camera editing and advanced composer.
- Authenticated media storage and delivery: safe upload validation, retry/cancel, attachment previews and download; do not upload confidential chat media to unsigned public URLs. Keep existing Cloudinary profile assets; no paid service activation without approval.
- Real WebRTC voice/video, signaling and reliability; secure TURN service if necessary; call history and invitations. Do not describe dialer placeholders as calls.
- Push, offline synchronization, data controls, complete settings, moderation/admin, account cleanup, accessibility/device QA and security review. E2EE requires an established reviewed protocol; do not claim encryption that is not implemented.
- Work through every remaining item in the original numbered roadmap; update this tracker with actual test/deployment evidence and open blockers. Never mark a feature complete just because its button exists.
