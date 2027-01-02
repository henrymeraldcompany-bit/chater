# Chater completion tracker

The original 236-task roadmap is the scope; later product decisions take precedence. The current application remains on the original GitHub Pages URL and Firebase project. Work is released in small, tested increments, not by replacing the application with a mock. See [the numbered delivery checklist](numbered-delivery-checklist.md) for all 236 original requirements and their current status.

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
- Inbox preferences were device-specific in R4; R35 synchronizes pin/favorite/archive while unread markers and exact unread counts remain pending.

## Release 5 — Moments interactions

- Realtime per-owner feeds restricted to established conversations, with immediate local removal on blocking and periodic expiry filtering.
- A real viewer record per eligible member, owner-only viewer listing, likes, private replies linked to the direct chat, account-scoped muting, local viewed rings and individual Moment removal.
- Reply writes are atomic with the conversation summary; Firestore rejects unrelated/unverified viewers, forged replies and foreign view/like records. Owner and viewer privacy tested in isolated emulator.
- Moment removal deletes metadata and viewer records; the existing public Cloudinary URL may remain accessible outside Chater. Authenticated media delivery/retention, server expiry gate/cleanup, more audience choices and advanced composer features remain pending.

## Release 6 — Private attachments and Saved Messages

- Actual authenticated file uploads to Cloudinary raw/authenticated storage, with server-verified Firebase identity, a destination-bound and rate-bound attachment ticket, 10 MiB file cap (current free raw-asset limit), real upload progress, cancellation and retry.
- Attachment records are permitted only in the correct private direct conversation or owner's Saved Messages. Download performs a Firestore authorized read using the caller's token, then streams a short-lived signed Cloudinary download through the Worker; no public delivery URLs or service secrets are shipped.
- Direct-chat file messages and previews, media/links/docs browser, private notes and file notes, and private note deletion. Account-deletion cleanup also covers authenticated raw assets. Current media is transport/access controlled, not audited end-to-end encryption.
- 67 frontend tests, signed Cloudinary URL parity and Worker unit tests, plus isolated Firestore upload-ticket/owner/participant/forgery/retraction tests. Existing Worker secret bindings preserved; anonymous endpoints deny access. Production QA used a 61-byte text file in the authorized tester's private Saved Messages: uploaded, downloaded byte-for-byte, and removed the note and stored asset. No real contacts received a test file. Cloudinary rejects .bin extensions, so the Worker derives the actual supported extension from the original filename.
- Larger video, group attachments, multiple/resumable transfers, media compression and abandoned-upload retention are remaining tasks. Avoid claiming unlimited capacity; Cloudinary free credits are shared.

## Remaining work / release order

- Private contact/profile settings and username integrity, conversation menus, cross-device message/inbox preferences, exact unread counts, forwarding, scheduled messages, disappearing/view-once, and notification controls.
- Groups: photos, invite links/QR and configurable approval, activity logs, reply/reaction/mention, search/media, polls/events and moderation.
- Moments: audience choices, server expiry and media cleanup, reshare, reporting, multi-media/voice/music/camera editing and advanced composer.
- Media: migrate legacy public Moments and wallpaper assets to safe authenticated delivery, group attachments, voice notes, multiple/resumable uploads, compression, larger video, usage indicators and orphan retention. Keep existing Cloudinary profile assets; no paid service activation without approval.
- Real WebRTC voice/video, signaling and reliability; secure TURN service if necessary; call history and invitations. Do not describe dialer placeholders as calls.
- Push, offline synchronization, data controls, complete settings, moderation/admin, account cleanup, accessibility/device QA and security review. E2EE requires an established reviewed protocol; do not claim encryption that is not implemented.
- Work through every remaining item in the original numbered roadmap; update this tracker with actual test/deployment evidence and open blockers. Never mark a feature complete just because its button exists.

### WhatsApp-inspired direct-message appearance and truthful receipt states
- Compact left/right bubbles, tails, inline time and status icons, overlapping reaction pills and grouped counts. Long-press/right-click or message actions opens the anchored emoji picker; expandable emoji choices remain participant-controlled.
- Pending send uses a clock, server-accepted uses one gray check, recipient-client fetch acknowledgment uses two gray checks, and a permitted read acknowledgment uses two checks in the selected account accent. Older timestamp-only signals are not treated as proof. Disabling read receipts suppresses new read acknowledgment and colored ticks, not delivery acknowledgment.
- Firestore verifies that every new receipt references an actual incoming message and timestamp, restricts it to the recipient, and prevents rollback. Delivery works while the receiving Chater client is running, not a fabricated server or push receipt. Group receipt aggregation and background push delivery remain future work.

### Usability benchmark and next stages (Henry, 25 December)
User direction: complete the historical roadmap, and aim to surpass WhatsApp in ease of use while retaining Chater's identity. Prefer real functions and a consistent mobile interaction model over decorative mockups or inaccessible controls. Official WhatsApp references:
- [Receipt semantics](https://faq.whatsapp.com/665923838265756/): distinct accepted, delivered, read and played states; group aggregation; receipt privacy.
- [Reaction interaction](https://faq.whatsapp.com/424198503229937/): long press, emoji selection, and reaction-detail inspection.
- [Search](https://faq.whatsapp.com/1131773267485499/), [pinned messages](https://faq.whatsapp.com/294619079641794/), [starred messages](https://faq.whatsapp.com/1221996151866148/), and [archive management](https://faq.whatsapp.com/1426887324388733/): searchable content, jump to original message, reliable retention and cross-device preferences.
- [Privacy](https://www.whatsapp.com/privacy): encryption, audience selection, locked chats, unknown caller controls, and group consent are benchmarks, not claims that Chater currently provides them.
Next: improve direct and group interactions, reply navigation, date separators, message info, reaction details and shared group functions; then voice notes/media, offline and notification reliability, real calls, cross-device preferences and accessibility. Prioritize safe authorization and privacy, test on narrow Android and iOS layouts plus keyboard/desktop, preserve existing data and avoid paid infrastructure without owner approval. Never claim end-to-end encryption or feature parity before it is independently verified.

## Release 8 — Conversation navigation and group interaction consistency
- Date separators, jump from a quoted reply to its original message, highlight the target, and a new-message shortcut that avoids pulling someone away from older messages. Read acknowledgments pause while away from the latest messages, searching or viewing starred items.
- Direct-message reaction details show who reacted and permit removing one's own reaction. Message info shows only confirmed status, not invented per-message delivery/read times.
- Group messages now share the compact bubble design, inline timestamps, reply navigation and persistent long-press emoji reactions with details. Group replies and reactions are server-validated for membership, existing local reply targets and own reaction keys. Group pending/sent ticks are real; group-wide delivered/read aggregation remains pending.
- 70 UI tests and isolated Firestore membership/forged-reply/reaction tests passed locally.

## Release 9 — Private voice notes in direct chats
- Mic button appears when the composer is empty, with explicit microphone permission and a bounded recording (up to five minutes / 10 MiB). Stop, privately preview, discard or use a recording, then send deliberately. Microphone tracks and object URLs are released on cancellation/unmount.
- Records a browser-supported WebM/Opus, MP4/M4A or Ogg audio file; uses the existing verified private attachment upload and download pipeline, with an inline audio playback card and a concise inbox preview. No public audio URL, no silent capture and no automatic sending.
- 72 UI tests cover capability/permission, stop, preview and explicit selection; existing attachment security tests passed. Real physical Android/iPhone microphone recording and playback remain device QA; group voice notes, waveform and played receipts remain pending.

Live release 9: CI and GitHub Pages deployment succeeded; the tester account verified the live microphone button and recorder panel. No real microphone was activated in that browser check.

## Release 10 — Chater-native media appearance and compact voice recorder
- Restored the original Chater theme formulas for every sent/received chat bubble (selected accent at 14% over panel, original border and incoming panel), retaining improved bubble shapes and receipt colors. The WhatsApp reference is a layout benchmark only; no fixed green palette.
- Authorized in-view private media thumbnails, direct photo viewer, video still/play overlay with true duration, and compact document cards. Download uses the existing authenticated proxy; data-saver visitors can explicitly load media.
- Inline voice and audio messages now have real decoded waveform peaks when available, play/pause, seek, speed controls, duration and sender avatar. When waveform decoding is unavailable, an honest progress track is shown.
- The compact recorder opens from the microphone button, supports elapsed recording time excluding pauses, measured waveform, pause/resume, available paused playback, discard and explicit Send; new voice files preserve the captured duration rather than the erroneous browser WebM duration. Limits stop for review instead of auto-sending.
- 76 frontend regression tests and the attachment Worker suite passed locally. Physical-device recording and genuine audio/video playback still need device QA; no uploaded screenshot or private conversation content was copied into the repository.

## Release 11 — Explicit forwarding across direct and group chats
- Long-press or use the message actions to forward text from either chat type to an existing direct conversation or an eligible group. Search by name or username, select a destination, review the text and send explicitly. One destination at a time; no automatic bulk sends or exposure of original IDs, identities, reply chains or private attachment tickets.
- The destination receives its own real message with a Forwarded label and an atomic inbox preview update. The existing Chater bubble theme and receipt semantics are unchanged. User-blocked direct recipients and groups with restricted posting are excluded from the picker; Firestore also enforces both directions of blocking, group membership and posting authority at send time.
- Firestore validates the forwarded flag, rejects unrelated users, forged sender IDs, conflicting reply/attachment fields and edits to the flag. 79 frontend tests, attachment Worker suite, Firestore emulator regression, lint and production build passed. Private media and multi-message forwarding remain pending instead of forwarding access-bound URLs or tickets.
- Benchmark: [WhatsApp forwarding](https://faq.whatsapp.com/887468535575482/). The initial Chater flow deliberately limits each send to one selected destination.

## Release 12 — Group editing, retraction and member lookup
- Group text messages now provide sender-only editing for 15 minutes, a visible Edited timestamp, and sender or current admin retraction within 48 hours. Admin retractions show who moderated; removal clears text and reactions and leaves an irreversible tombstone. Members cannot revive, react to or newly quote a removed message.
- Latest-message edits/deletion update the group preview in the same transaction, without moving the message time or fabricating a new send. Firestore verifies permissions, timestamps, immutable author/retraction identity and matching previews.
- Long press also offers Copy and Delete for me (local device only); hidden messages no longer appear through quoted replies. Group settings can search members by display name and username. The original Chater theme remains unchanged.
- 81 frontend tests, Worker tests and isolated Firestore tests covering authorized edits, sender/admin retractions, outsider and non-admin denial, immutable tombstones, preview integrity, and expired windows passed; lint and production build passed. Cross-device hiding, group attachment operations, report review and admin activity logs remain pending.
- WhatsApp benchmarks: [editing](https://faq.whatsapp.com/6614640168569481/) and [deletion](https://faq.whatsapp.com/1370476507114859/).

## Release 13 — Group receipt and typing signals
- New group sends (also forwarded text) store the immutable membership snapshot at send time, excluding the sender. Firestore verifies the exact recipient set. Old messages without that snapshot and sole-member groups remain sent-only, not falsely delivered/read.
- Each recipient client acknowledges delivery after fetching the server-confirmed conversation history. A read-through acknowledgement is sent only in a visible group at the latest messages, outside search, settings or message overlays, when the account read-receipt setting allows it. Group message checks remain gray single until all original recipients acknowledge delivery, gray double after all delivery acknowledgements, and a double check in the user's Chater accent after all read acknowledgements if permitted. Message info gives per-recipient confirmed status, not fabricated times.
- Throttled private group typing signals expire automatically; members cannot write another member's signal, outsiders cannot read them, and admins-only posting suppresses restricted members' typing. Privacy read acknowledgements honor Chater's setting even in groups. Removed members cannot write; their historical confirmed state remains.
- 85 frontend tests, Worker tests and isolated Firestore regressions passed; forged recipients and receipt IDs, unrelated accounts, privacy-disabled reads, rollback and restricted typing denied. Group acknowledgement is currently only while a recipient opens the group client, not push delivery; edited-message re-read confirmation and multi-device physical QA are pending.
- Benchmark: [WhatsApp group receipt behavior](https://faq.whatsapp.com/665923838265756/). The original Chater palette is preserved.

## Release 14 — Group private attachments and voice notes
- Groups share the direct-chat attachment and recorder interaction: choose a supported file or explicitly start/stop/pause/preview/send a voice recording, view in-thread photos, videos, audio waveforms and document cards, and search attachment names. The original Chater theme remains unchanged.
- Group files use the existing authenticated Cloudinary raw-storage proxy (10 MiB per file on current plan), with atomic destination-bound upload tickets and current membership/posting checks. Firestore requires the correct uploader and group ticket and permits text-less file messages; the Worker resolves the actual group message using the caller’s Firebase authorization, never a public URL. Group metadata and receipt snapshots remain transactionally consistent.
- Sender/admin retraction removes the private attachment reference with the tombstone; subsequent retrieval is denied. Orphan file cleanup and trusted retention, group media browser, multiple or resumable transfers, media forwarding, larger files and physical device QA still remain.
- 86 frontend tests plus Worker group upload/download/denial tests and isolated Firestore regressions passed. Test recipients are synthetic; no real contacts receive test files. No paid storage activated.

## Release 15 — User-controlled low-data chat media
- Settings → Data usage → Data saver for chat media prevents automatic attachment downloads in direct chats, groups and Saved Messages. Device/account-specific choice persists across reloads, with reduced-data browser preference as an initial suggestion rather than an assumed network type. Explicit opening, playback and downloading still use the same authenticated access.
- In standard mode, only near-viewport attachments up to 1 MiB automatically fetch; larger photos, audio and video wait for a tap. This avoids downloading three 8 MiB clips merely by scrolling. Unloaded media retains its file size and tap-to-load affordance, original Chater colors, and truthful receipt semantics. Never imply that a placeholder is a retrieved thumbnail.
- Automated tests include three 8 MiB group video placeholders, zero fetches before the tap and exactly one authorized request when selected. 89 frontend tests, Worker suite, lint and build passed; no backend or pricing change. Physical device network measurements, smaller authorized thumbnails, compression, Moments and call data controls remain pending.
- Device QA should check a known JPEG/H.264 MP4 and a recorded voice note before ordinary iPhone Photos picks (raw HEIC/HEIF and MOV are not currently allowlisted). No need to change a phone's settings without observing an actual issue.

## Release 16 — Four-account switching (Henry's Dec 25 request)
- Settings → Account displays the active account, up to three other verified saved accounts, Add account and Switch account, with Sign out and Delete account retained below. Adding signs in with the other account's own verified email/password; existing accounts switch without retyping a password when their saved session is valid. Remove from this device signs out only the inactive session, never deletes its profile.
- The Firebase SDK, not Chater's custom storage, persists the three named secondary Auth sessions. The default app's existing Auth and Firestore are used for all active data. No password or manual token storage. Successful switch reloads the app behind a blocking screen to discard old account-specific UI; active sign-out and deletion discard any duplicate saved session. Multiple tabs follow the default Firebase Auth change.
- Scheduled-call records are now account/device scoped, preventing cross-account display. Legacy unassigned records are preserved, and only the existing authenticated account on initial app load can adopt them.
- A four-account limit, duplicate rejection, verified-email check, error rollback and sign-out/removal were tested with synthetic accounts. Actual Firebase Auth emulator created and verified five test users, then verified four SDK sessions, an attempted fifth, switching without passwords, removal and signing out/switching again. 96 frontend tests and Worker tests passed; production build and lint passed. Actual physical Android/iOS multi-account persistence remains device QA.
- Firebase [updateCurrentUser](https://firebase.google.com/docs/reference/js/auth.auth#authupdatecurrentuser) is the supported same-project session-copy API. No new infrastructure or billing.

## Release 17 — Tail-free chat bubbles (Henry's Dec 25 screenshot correction)
- Removed the triangular corner tails from both sent and received message bubbles, including group messages, text, photos, video, voice messages, and documents. The existing Chater palette, chosen bubble shape, border, reactions, and sent/delivered/read indicators remain unchanged.

## Release 18 — Initial real one-to-one WebRTC calls
- Direct chat header voice/video buttons and the Calls shortcut now offer established Chater conversation partners, rather than only a phone dialer. Incoming calls appear while the recipient's app is open, with explicit accept/decline. Microphone and camera permission are requested only after an intentional outgoing or incoming-accept action; track mute/camera controls, local/remote video and End are implemented.
- Actual WebRTC peer connections exchange authenticated Firestore offer/answer SDP; the status shows connected only after the browser reports a connected peer. Initial non-trickle ICE gathers available candidates with STUN and a bounded wait. There is no TURN relay or background push; calls can fail on restrictive NAT/mobile networks. Timeouts end without fabricating a connection. This is not a claim of audited encrypted messaging.
- Firestore enforces established chat pairs, verification, both-direction block, caller rate limits, receiver-only acceptance, expiry, immutable identities and terminal clearing of SDP. Call data is participant-only. A tab that closes before cleanup may leave expired signaling data; trusted retention and recent call history remain pending.
- 102 frontend tests including call state, no microphone on inbound ring/decline, explicit acceptance and track cleanup; isolated Firestore tests for forged caller, outsider, rate, receiver-only answer/expiry and tombstone cleanup. Worker suite, lint and build passed. Actual two-physical-device media connectivity has not yet been verified. No test call was placed to a real contact.
- Sources: [WebRTC peer connections](https://webrtc.org/getting-started/peer-connections), [W3C WebRTC specification](https://www.w3.org/TR/webrtc/).

## Release 19 — Private recent call history and account boundaries
- Calls → Recent reads the newest 40 incoming and 40 outgoing records for the active account only, merges/deduplicates them by server time, and displays up to 60 recent calls. See contact, direction, voice/video type, date, ringing/declined/unanswered or answered status; filter unanswered incoming calls and explicitly return a call. An empty server result is distinguished from a loading cache or failed query. Blocked contacts cannot be called back from history.
- Each peer now records its own one-time, server-timestamped connection confirmation only after the WebRTC connection reports connected. Firestore rejects markers before acceptance, after termination, duplicate markers, and writes to the other participant's marker. An accepted answer alone is not proof of connectivity: historic or incomplete records say "Answered · connection unconfirmed"; both devices' markers are required for a confirmed connection. A ringing timeout is no longer written as an explicit decline. No duration is fabricated.
- On account-key change, unmount or page navigation Chater stops old local capture and attempts final signaling. A stale asynchronous incoming lookup cannot reopen a call after its listener is torn down. Remote disconnect and ringing timeouts remain the fallback on abrupt mobile shutdown. Added synthetic keyed-account cleanup, page navigation and private history tests; actual two-device account-switch/voice/video QA is still needed.
- 108 frontend tests, Worker suite, isolated Firestore checks for participant-only ordered history queries and own immutable connection markers, lint and production build passed. Two collection-scope Firestore indexes are defined in `firestore.indexes.json`. Older history pagination, clear/delete history, trusted retention of expired signaling, background missed-call notifications, relay coverage and physical handset verification remain open.

## Release 20 — Chater-only calling (Henry's December 25 correction)
- Removed the entire regular phone-number dialer from Make a call, including the native telephone link, number field, and Call now button. Both authenticated Chater voice and video actions remain. Signed-out users receive a sign-in prompt rather than a dialer.
- Scheduling now selects an existing Chater contact and voice/video type, saves an account-scoped reminder locally, and allows an explicit Chater call or reminder removal; it never dials or alerts anyone automatically. Prior numeric phone reminders remain untouched in their legacy local-storage keys and are not displayed in the new workflow.
- 109 frontend tests and attachment Worker suite passed, including a signed-in contact picker, phone-number absence, scheduled Chater video reminder creation/removal, and legacy-record preservation. No backend billing or rule change.

## Release 21 — Flip camera and show a profile icon when camera is off
- Henry reported that the existing voice and video calls are very good and asked for camera switching plus a profile icon instead of a black remote screen. Connected video calls now have a Flip camera button; the app releases the previous physical camera before requesting the opposite facing camera, uses the existing WebRTC video sender to replace its track, and retains the original microphone and peer connection. If no second camera is available, it restores the original camera when possible or leaves video off with an honest error.
- Camera off stops actual camera capture and removes the video track from the existing sender, rather than only transmitting black frames. The reliable ordered camera-state data channel carries the current camera state to the other participant, including on channel opening. The remote display uses their existing profile image or initial, with a camera-off label; microphone audio continues in the mounted media element. Camera on reacquires only video. The self-view also shows the account icon during camera-off and mirrors only the front camera. Remote track mute/unmute is the fallback for older/unavailable control channels.
- Pending camera requests are generation-scoped so ending or switching accounts releases late-arriving streams. No new backend privileges, storage, billing, or changes to regular phone-dialer removal.
- 117 frontend tests (including both camera-channel roles, real sender method calls against synthetic tracks, local/remote avatars, restoration, microphone preservation, and pending-switch cancellation), Worker suite, lint and production build passed. `tests/call-camera-browser.html` is an optional Vite-hosted synthetic WebRTC peer/video-frame test; local headless Chromium gathered zero ICE candidates, so it could not establish the actual two-peer connection here. This is not evidence of a production failure. Physical front/rear switch and camera-off rendering on two updated phones still require real-device QA.
- Sources: [replaceTrack](https://developer.mozilla.org/en-US/docs/Web/API/RTCRtpSender/replaceTrack) and [camera facing constraints](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia).

## Release 22 — Fast verified account restoration and progressive inbox
- Henry reported slow account synchronization on every refresh. The 600 ms artificial splash floor is now 150 ms, with the SDK's initial auth-state callback rather than a timer deciding when authentication is ready. A verified Firebase session opens its authenticated shell, avatar and per-account cached appearance immediately; no second redundant network reload or foreground profile fetch. An unverified session still must reverify, and a failed verification never opens private UI.
- The profile and cross-device appearance synchronise in the background, with account-generation guards preventing late results from a signed-out or switched account. User edits win over a late appearance lookup. Startup no longer writes unchanged appearance or repairs already canonical profile metadata. Profile editing waits only for its own initial lookup; authoritative username changes check the current server profile rather than relying on a cached username.
- Inbox rows render as soon as the authorized conversation query returns instead of blocking until every contact profile fetch completes. A capped, account-specific cache retains only public display names, usernames and avatar URLs (not private messages, tokens, receipts or conversation content); related conversation/contact reads share one in-flight fetch. It revalidates stale labels, batches local writes, and clears on sign-out/deletion. An empty cached query is not represented as an authoritative empty server inbox.
- Moments owner subscriptions now start only when opening Moments, and delivery acknowledgment avoids requesting an entire range when the saved receipt already covers the latest timestamp. Existing authorization, account-switch isolation, verification and receipt semantics are retained.
- 123 frontend tests, Worker suite, lint and build passed. Synthetic regression holds profile synchronization and extra auth reload indefinitely and still opens the verified account at the 150 ms splash floor; verifies unverified deny, delayed prior-account isolation, immediate cached inbox rows and deduplicated public-profile reads. Actual opening time still depends on browser/Firebase SDK initialization and network; no device-independent instant-load guarantee.

## Release 23 — Opt-in incoming-call notifications when Chater is closed
- Henry requested OS-level incoming-call alerts even while the website/PWA is closed. Calls and Settings → Notifications now offer Enable call notifications for the active account/device. One explicit browser permission prompt is required; iPhone/iPad support requires a Home Screen-installed web app (16.4+). The generated PWA service worker receives the actual Web Push payload outside the open page, shows a generic voice/video call notification, then focuses/opens Chater when tapped; the existing real incoming overlay handles ringing and answering if still within 90 seconds. A disabled, expired or inactive-account registration receives no app-displayed call alert.
- A new dedicated Cloudflare Worker and D1 database (no paid plan activation, no changes to existing attachment Worker or separate archive) verify Firebase identity and authoritative caller/callee/ringing call through Firestore, reject unauthenticated/other-user/expired requests, claim each call once, and send only to recipient's registered device subscriptions. RFC 8291 encrypted payload + RFC 8292 VAPID through Web Crypto, strict browser push-host allowlist with no redirects. Private VAPID signing key is a server-only secret, endpoints and subscription keys never returned or logged. Per-device revisions and locally persisted service-worker account state reject stale switch/sign-out requests and suppress alerts intended for inactive accounts. Push failure never prevents normal foreground calling.
- 128 frontend tests, attachment Worker suite and independent call-push Worker test passed, including real cryptographic decryption/signature parity using independent Node implementations, private D1 registration, authorization, send idempotency, stale/revoked subscriptions, local active-account preference, service-worker notification/click and expiry. Lint/build passed. Live push server health/public-key checks succeeded, and unauthenticated notify returned 401. Physical background alert delivery on the user's phones requires permission and two authorized phones; no live call was made to a real contact for testing.
- Background push is not a native OS full-screen phone call, does not answer automatically, and is subject to network, browser and OS notification settings. Missed-call alerts, chat/group/Moment notifications, and configurable mute/quiet hours remain pending. Sources: [Push API](https://developer.mozilla.org/en-US/docs/Web/API/Push_API), [WebKit iOS/iPadOS Home Screen Web Push](https://webkit.org/blog/13878/), [RFC 8291](https://www.rfc-editor.org/rfc/rfc8291), [RFC 8292](https://www.rfc-editor.org/rfc/rfc8292).

## Release 24 — Fix and accelerate personal/general image chat themes
- Reproduced Henry's exact upload problem against the existing unsigned Cloudinary preset with a synthetic JPEG: the former `use_asset_folder_as_public_id_prefix` parameter was forbidden. An explicit account-scoped `public_id` plus `asset_folder` successfully uploaded the same JPEG (1,013 bytes); the generated QA asset was deleted. No user wallpaper was changed.
- Both general and individual chat themes now prepare images locally, accept up to 30 MiB source photos, and resize large images to at most 1,600 pixels along the longest edge and 400 KiB before cloud transfer. The smaller image is immediately applied on the device; network upload and Firestore appearance save occur afterward. Only remote Cloudinary URLs are written to account preferences.
- A failed cloud transfer or preference save leaves an account/chat-scoped local preview, with a Retry sync action. A successful transfer is remembered so retrying only Firestore does not upload again; successful account sync removes the pending image. Reloads show pending photos, a newer theme selection cannot be overwritten by a late old upload/read, and account deletion clears the account's pending local photos. The existing Cloudinary wallpaper delivery model is retained; migration of existing public wallpaper assets to private access remains separate.
- 132 frontend tests, attachment and call-push Worker suites, lint and production build passed, including allowed unsigned multipart fields and cleanup prefix, 4 MB synthetic image resized to 180 KB in the regression fixture, immediate preview during slow network, failed-upload retry and local account isolation. The live preset was separately checked with generated media; physical large-photo decoding and upload on different phone types still need device acceptance.

## Release 25 — Real contact-only online and last-seen status
- In an established direct conversation the header shows the peer's server-confirmed `online` or local-time `last seen today/yesterday/date at time` when available; typing still takes priority. Unknown/cached-only, privacy-hidden, or blocked peer states show no invented availability.
- Each active foreground app tab uses its own account-scoped Firebase presence session. The publisher reports foreground state, refreshes the confirmed timestamp at most once per two minutes, and attempts to report offline on hide/navigation/account switch. If connectivity disappears abruptly, the client stops considering the last online heartbeat fresh after 155 seconds; last-seen is the actual most recently confirmed server timestamp. Inactive saved accounts, background call push and permission states never count as online. Multiple recent device sessions are combined without treating one device's close as the whole account going offline.
- Settings → Privacy and security → Online and last seen provides an owner-controlled sharing switch, defaulting to established unblocked direct-chat partners only. Firestore restricts queries/writes to authenticated verified accounts, checks the actual two-person conversation and both-direction block, bounds recipient reads to 12 sessions, enforces server timestamps and a bounded client freshness check (stale queued updates cannot manufacture new activity), denies identity forgery and restricts write frequency. The owner can remove their presence, including account deletion. Only the open direct conversation subscribes to the peer's availability.
- No new infrastructure, paid services or broad contact presence polling. At two-minute heartbeats, 42 devices each foreground for eight hours would generate about 10,080 heartbeat writes plus transitions, before regular chat writes; monitor existing free-tier quota as user count grows. Trusted pruning of inactive legacy session records and real multi-physical-device timing tests remain pending.
- 136 frontend tests, attachment/call-push Worker suites, lint and build passed. Isolated Firestore emulator confirmed real participant query, ownership, privacy and block denial, server/freshness bounds, multi-session and cleanup. Frontend tests verify online/last seen/blocked/cache-only states, visibility transitions, heartbeat bounds and stale expiry. Actual physical online/offline timing is still device QA; refresh both devices to publish the new status.

## Release 26 — Searchable shared media, links, documents and audio

- Direct chats and group settings share a real Media, links, and docs browser with photo/video, links, documents and audio tabs, search by file name/link/sender, newest-first day grouping, counts, combined visible attachment sizes and a direct jump to the original message.
- Browse up to 24 entries at a time, with Show more for earlier entries. No extra Firestore subscription or eager bulk download; private files load only when the user expands a specific item and use the existing authenticated message-bound attachment proxy, retaining the device's data-saver preference. External links open only on explicit click with no opener or referrer. Retracted, pending, hidden and locally cleared direct messages are excluded; permission failures clear group messages. Read receipts pause while browsing and while jumping to older messages.
- Frontend regression includes categorization, unsafe and duplicate URLs, explicit authenticated group/direct message targets, bounded rendering, live retraction removal, search, original-message navigation and group settings entry. Combined sizes reflect available shared attachment metadata, not a storage quota or orphan-file cleanup. Full physical-device acceptance and trusted storage retention remain pending.

## Release 27 — Restored Cloudflare R2 uploads and reliable app updates

- Recovered the exact previously implemented R2 media gateway from the
  `chater-roadmap-101-200` and `cloudflare-r2-storage` branches. The supplied
  Cloudflare preview URL is associated with the same original Chater repository,
  not the separate Claude ZIP. Restored the authenticated client uploads for
  profile photos, general and personal wallpaper, and Moments in current main,
  keeping current chat, calls, account switching and appearance features.
- New private direct/group/note files use the existing `chater-media` R2 bucket
  through the existing member-authorized private attachment gateway. Old
  attachment reads remain backward-compatible during migration; no new upload
  uses the former provider. Account deletion covers both storage providers until
  legacy copies and references have been verified. Existing user media is not
  deleted during the cutover.
- Current public media URL behavior remains compatible with the historical
  gateway; Moment delivery denies expired records. Private audience-aware
  wallpaper/Moment serving remains a separate security improvement.
- Updated the PWA to check for new service workers on foreground/reconnect and
  periodically while visible, bypass HTTP caching for worker updates, and show
  a user-controlled refresh notice rather than reloading during a conversation
  or call. Online navigation prefers the current server HTML and falls back to
  its precached shell when offline. Round voice avatars are preserved regardless
  of the portrait photo's original aspect ratio.
- Stage 1: verified current R2 gateway and tests; all new uploads move to R2.
  Stage 2: verify transfer of each known legacy object before converting old
  URLs and retiring the legacy credential bindings. Original files are held
  intact while copied; no paid subscription or new bucket created.

## Release 28 — Verified storage cutover to Cloudflare R2

- All 19 former Chater objects (8 private files, 10 images, 1 video; 13,415,439
  bytes) were copied to the existing R2 bucket and independently read back with
  matching SHA-256 and size. No new legacy object appeared on rechecking.
  Additionally copied and byte-compared four original preview-R2 objects
  (5,933,394 bytes) from the earlier test bucket, including profile, group
  avatar and personal group theme files. No source object was overwritten or
  lost. Temporary server-side migration schedule removed after verification.
- All normal runtime media uploads, downloads and account cleanup use R2.
  The compatibility adapter translates previously stored provider and test
  bucket URLs to their verified R2 equivalents; it never fetches those old
  provider URLs. Verified-account hydration writes the new canonical profile
  and appearance references without changing unrelated accounts or chat
  history. The provider's old API code and secret bindings are removed from
  the live Worker. Old originals remain an independent rollback backup pending
  explicit owner decision on permanent removal (no new writes to that provider).
- Real live general wallpaper upload on the authorized tester account succeeded
  through the R2 gateway, returned an actual R2 URL, synced the Firestore
  appearance, then restored the prior default theme and removed the exact
  generated test object. Local Chromium tested online fresh navigation and
  offline precached app shell; actual handset online/presence QA remains.

## Release 29 — Bounded startup and bottom-aligned GOZIE attribution

- The splash remains centered on the Chater mark; “FROM GOZIE” is aligned to the bottom with device safe-area spacing.
- A verified Firebase session still opens immediately after the 150 ms minimum splash, with profile/inbox work independent. If the initial account observer has not returned in 1.6 seconds, the splash exits into a lightweight account-connection view that reports the wait and provides Retry connection without signing out or discarding saved data. The SDK's own authStateReady promise is also observed as a secondary confirmation route. A session is never guessed from a timer or local cache.
- Startup retry safely unsubscribes and reattaches the official auth observer, ignores stale callbacks and retains account-isolation rules. SDK failures or unavailable connections display a recoverable state rather than an indefinite brand screen. Late verified callbacks open the actual app automatically. No change to authentication, storage or chat records.
- Synthetic regression tests cover delayed observer, retry and a late verified user, error recovery and footer placement semantics. Real mobile connectivity conditions vary; a disconnected device cannot retrieve server-only chats until it reconnects.

## Release 30 — Shared pinned messages in direct and group chats

- Long-press a confirmed message or open its message actions, then choose Pin for both (direct) or Pin for group (group administrators). A chat has one shared pin until explicitly changed or unpinned. The compact accent-colored banner identifies who pinned it and jumps to the original message, including attachment messages.
- Firestore stores only the message ID, pinning member and server timestamp at a fixed per-conversation pointer. Both established, unblocked direct-chat participants can manage it. Only current group administrators change a group pin, while all current group members can read it. A pin cannot reference another chat, an absent or already retracted message, a forged member, a client timestamp or copied message contents. A transaction compares the prior pointer so a stale action cannot remove another participant's newer pin.
- The banner uses the actual locally visible message instead of a duplicated text record; it does not reveal pending, retracted, hidden, cleared or unavailable messages. Removed group members and blocked direct participants lose pin access. Pins disappear on account/chat change and never falsely report an unconfirmed offline write. Original chat colors and tail-free bubbles are preserved.
- Isolated Firestore emulator passed direct and group authorization, server timestamp, pointer-only payloads, blocked participant denial, group admin changes, removed member denial, wrong/deleted IDs, and existing full regression. UI tests cover confirmed subscriptions, account/chat changes, stale replacement, visibility, original-message jump and admin controls. Trusted orphan-retention cleanup and multi-pin/expiration choices remain separate.

## Release 31 — Group @username mentions
- Typing a standalone @handle in a group composer offers up to six matching
  current group members; matches actual valid handles and display names.
  Tapping a suggestion fills only the handle at the caret, retaining the
  surrounding message; Tab selects a sole result and Escape dismisses.
- Text messages highlight exact current-member handles in the account accent,
  underline a handle matching the local member, and leave ordinary email
  addresses, unknown handles and lookalike substrings as plain text. No extra
  profile query or Firestore permission change. The text is sent through the
  existing authorized group-message path, without new notification side effects.
- 167 frontend tests and both Worker suites pass, covering real composer
  selection and send, current-member filtering, cursor replacement, and exact
  matching. Mention display resolves current usernames; immutable UID-based
  targeting and special background mention alerts remain future work.

## Release 32 — Real group polls
- The bar-chart control in group chat and Group settings opens a dedicated
  group poll board. Members can create a question and two to five distinct
  options, choose one option, change or withdraw their own vote, view current
  member votes and real totals, and return without losing their message draft.
  The creator or an administrator can explicitly close a poll permanently.
  Admin-only posting restricts poll creation, not voting. Votes are visible
  to current members; these polls are not anonymous.
- The board listens to only the latest 20 polls while open. Server-confirmed
  snapshots enable controls; cache-only/pending/error states never fabricate
  confirmed votes. Read acknowledgments pause while the board is open.
  Counts exclude former members, and group membership changes remove access.
  Poll creation does not send a normal chat message or push notification.
- Firestore rules check current verified membership, bounded list queries,
  option shape, creator, server timestamp, independent own-vote keys, valid
  choice indices, immutable question/options, and creator/admin closure.
  Polls cannot be reopened or deleted through the client. A 512-entry vote
  map bounds history. Older poll browsing, retention and push are future work.
- 173 frontend tests plus the new group-entry integration regression (174
  in aggregate), both Worker suites, and isolated Firestore rules regression
  passed, including nonmember, forgery, removed member, admin-only, close
  and vote-integrity cases; no actual user's poll was created for testing.

## Release 33 — Group events and confirmed attendance
- Group settings → Group events opens a real event board. Members can create
  an event with a title, future start time (up to one year), optional place and
  description. The selected local time becomes an actual UTC instant stored
  in the event; readers see it in their own device time zone.
- Current verified members can respond Going, Maybe or Can't go, change or
  remove their own response, and view real current-member attendance lists.
  The creator or an administrator may confirm permanent cancellation before
  the start; cancelled and past events are read-only. Admin-only posting
  restricts event creation, not attendance responses.
- The board listens to a maximum of 20 latest-created event documents only
  when opened; pending/offline snapshots cannot be represented as confirmed
  attendance. Group message drafts are preserved and read receipts pause while
  viewing events. No real message or push reminder is sent automatically.
- Firestore requires a verified current group member, bounded queries, a
  future and bounded server-validated instant, immutable details, server
  timestamps, a bounded RSVP map with only the caller's own valid selection,
  and creator/admin cancellation. Removed members lose access. Older event
  browsing was added in R34; event editing, push reminders and trusted retention remain open.
- UI, helper, group-entry, Worker and isolated Firestore permission tests cover
  creation, time validation, independent RSVP, current-member counts,
  cancellation and revoked membership. Production users' events are untouched
  for testing.

### Group event ordering and history (R34)
- The upcoming board uses an indexed, bounded query of noncancelled events
  ordered by scheduled start, so newly created but distant events cannot
  displace the nearest meetup. Each page is at most 20 documents; cursor
  navigation allows access to additional pages. The time cutoff rolls
  forward when a displayed event begins.
- Past and cancelled lists are opened on demand, with bounded pagination.
  Cancelled records are sorted by cancellation time; past records by
  scheduled start. The label explicitly identifies device-local time.
- Membership and RSVP/cancellation rules are unchanged. A synthetic
  overflow fixture exercises the nearest active event, paging, history,
  authorized RSVP and denied outsider reads. Upcoming ordering requires
  the deployed events(cancelled ASC, startAt ASC) collection index.


### R35 — owner-only cross-device inbox organization
- Direct-chat pin, favorite and archive choices follow the signed-in account
  across devices through private per-peer preference documents. Only confirmed
  server snapshots control synced choices; device caches allow offline display,
  while organization changes require a connection. Each transaction merges
  only the explicitly changed flag. Manual unread/read markers remain local,
  so no apparent delivery/read receipt is created by organization changes.
- On upgrade, old local choices migrate only for a missing server document,
  with a transactional existence recheck to preserve newer remote choices.
  Stored flags are typed, owner-only and verified-account restricted; no
  other chat participant can view or modify them. Account deletion removes
  the corresponding docs and device inbox cache.
- Regression coverage: existing inbox and profile flows, remote preference
  precedence and retained local read marker, migration, race and offline
  behavior; isolated Firestore ownership, typed flags, independent merge,
  denied receipt spoofing and owner cleanup.

### R36 — complete bounded inbox migration
- Legacy inbox preferences are drained in sequential transactions of at most
  20 records, not dependent on a fresh listener callback after each batch.
  The current account remains isolated; server-confirmed flags and per-record
  transactional existence checks protect newer remote choices. The test
  fixture migrates 24 of 25 cached choices in two batches without a new
  snapshot, while retaining the newer server unpin and local unread marker.

### R37 — private group profile photos
- Group admins can choose or remove a profile photo in Group settings;
  the group list, thread header and settings show the current image or the
  existing group icon. The client compresses the selected image to 400 KiB.
- New photos are group-owned R2 objects under a dedicated private route.
  The Worker verifies the Firebase signature, reads the current group using
  the caller's token and checks membership and administrator role for upload
  or cleanup. Downloads require the exact live avatar pointer; anonymous,
  outsider, revoked-member, stale-reference and public media URL reads fail.
  Downloads use private no-store responses and temporary browser object URLs.
- The group document stores only a validated generated filename, with optional
  field compatibility for old groups. Only admins can update it, not other
  members. Transactional compare prevents overwriting a concurrent edit.
  Replaced or removed photos are cleaned up best-effort after pointer changes;
  orphan retention and legacy public preview assets are separate future work.
- Authenticated synthetic Worker tests and isolated member/admin rules tests
  verify the privacy boundary. UI and client tests cover admin-only selection,
  actual upload reference, stale pointer handling and authenticated fetch.

### R38 — group photo mobile data and privacy refinement
- Group list images now request only when they enter a 160 px viewport
  preload margin; offscreen rows remain placeholder icons. The mounted
  thread owns one temporary private object URL shared by header and
  settings instead of requesting the same current photo twice.
- A changed photo or account requires a fresh authorized download; old
  requests abort and object URLs are revoked on replacement or unmount.
  No persistent cache or public URL was added; Worker membership and
  current-reference checks remain unchanged.
- The isolated 30-row test requests zero images until visibility, then six
  at first visibility and four more on the next simulated scroll. A real
  local Chromium synthetic fixture at 390×680 with simulated 3G
  (400 kbps download, 150 ms latency) made nine initial requests for
  30 rows, then 20 unique requests after scrolling directly to row 19.
  This is fixture evidence, not a measurement of production traffic.

### R39 — revocable group invite links and admin admission
- Group admins can generate a high-entropy 192-bit invite link, share it
  explicitly, replace it or revoke it. Only the current link is valid for 7
  days; the current code is stored in a separate admin-only settings document,
  not in group metadata. Links use a URL fragment so the code is not attached
  to ordinary HTTP requests. Verified holders can read only the minimal
  invitation preview; collection listing, revoked/expired links and links
  issued by an administrator who lost their role are denied.
- Opening a link never joins a group automatically. A signed-in verified
  requester must explicitly request membership (or withdraw). Current
  administrators view a bounded pending queue and explicitly approve/decline.
  An atomic request resolution and exact single-member append is required for
  admission; a direct outsider write, forged request or stale/revoked-link
  approval is denied. Existing direct invitations continue to work.
- UI and isolated Firestore tests exercise creation, private settings,
  preview, revocation/replacement, withdrawal, self-approval denial,
  non-admin denial and actual approved membership. No real invite was sent.
- QR generation, optional approval-free joins and retention of resolved
  request history remain separate roadmap work.

### R40 — invitation replacement recovery and bounded active queue
- Opening the replacement link shows when an applicant's existing pending
  request belongs to the older link. An explicit Withdraw old request action
  is followed by a separate Request with this link action; no automatic
  submission or weakened approval is permitted.
- The default administrator queue filters pending records by current link
  code **before** applying its 20-document limit, using two simple equality
  filters (Firestore's automatic single-field indexes can be merged). A
  separate All pending view supports declining stale requests, with no
  stale approvals. Source changes and unconfirmed snapshots disable
  controls until the matching queue has a confirmed server result.
- An isolated 20-stale-plus-one-current fixture confirms the old query would
  hide the valid request, while the filtered query finds it. Existing
  requester withdrawal, resubmission and admin-only admission rules are
  unchanged; outsider queries remain denied. UI tests cover the replacement
  journey without any automatic requests and the two bounded views.

### R41 — locally generated group invitation QR codes
- Admins can show or save a QR image of their confirmed, current group
  invite link while retaining Copy link for same-phone sharing. The exact
  full invite URL including its fragment is rendered locally into a
  lossless data GIF with a four-module quiet zone; no third-party QR
  service receives the link. Revoke/replacement hides the old QR and the
  existing server validity and admin approval checks are unchanged.
- Groups provides a Scan invite entry; in-app profile scanning also
  accepts a pasted or scanned Chater group link and opens the existing
  invitation preview, never joining automatically or navigating to a
  foreign origin. Native camera QR detection is used where available,
  with a locally loaded jsQR fallback on unsupported browsers; scanning
  is permission-based, throttled, and camera tracks stop on exit.
- Profile QR generation is also local, eliminating the former external
  QR image URL. The exact pinned open-source dependencies are
  qrcode-generator 2.0.4 (MIT) and jsQR 1.4.0 (Apache-2.0);
  notices are distributed under public/licenses.
- Independent QR decoding verifies the exact complete invite fragment,
  profile payload, and local fallback. A synthetic 390×680 Chromium
  fixture decoded the rendered 280px data image with zero external
  requests. No production QR invitation was created or shared.

### R42 — camera-free group invite entry and explicit scanning
- Groups now opens a clear paste-first invitation panel through Open invite,
  accepting only a Chater group invite URL. Profile QR discovery likewise
  exposes manual entry before any camera permission. Neither path reads
  the clipboard or invokes the camera until Scan QR with camera is pressed.
- While camera permission is pending, denied, or unsupported, manual entry
  remains usable. Stop camera, closing the panel, manual submission and
  account changes end scanning; a permission grant arriving after cleanup
  stops its tracks instead of starting a hidden preview. Camera failure
  returns to a usable retry button.
- Group links still open only the existing minimal preview and require
  explicit membership requests and administrator approval. Invalid input,
  paste-only, permission denial/retry, pending-grant stop/close and reopen
  are covered by regression tests. Physical Android/iOS scanning is not
  established by these synthetic tests.

### R43 — Data Saver covers Moments
- The Moments rail no longer mounts any original image, video or audio
  file while Data Saver is enabled, including the user's own card,
  off-screen contacts and the viewer's fallback avatar. Familiar card
  layout and standard preview mode remain intact. The existing account-
  and device-scoped Data Saver setting governs this behavior.
- The viewer waits for an explicit Load photo or Load and play action
  for each Moment, including the next story reached automatically or by
  swiping. Pending loads can be skipped or cancelled; errors offer retry.
  Photo progression begins only after the image loads. Views are recorded
  only on successful image load or actual audio/video playing, not on
  metadata, failure, an unloaded placeholder, or skipping. Like and
  private reply remain unavailable until the Moment is actually opened.
  Closing or changing accounts prevents reuse of prior load permission.
- Synthetic component tests exercise rail URLs, per-item consent, pause,
  failure, cancellation, next/previous, and seen writes. A real local
  Chromium 390×680 fixture with 21 cards under simulated 3G (400 kbps
  download, 150 ms latency) observed zero original media requests from
  the rail, including after scrolling, zero before explicit viewer load,
  one explicitly requested video, and zero next-audio or external
  requests. This is controlled fixture evidence, not measured carrier
  traffic. Existing Moment audience/expiry rules are unchanged; private
  asset authorization and physical handset testing remain separate.

### R44 — private group announcements
- Members can open Announcements directly inside a group thread or from
  group settings. The board opens only on demand and pauses thread read
  receipts while visible. Current administrators can publish a title and
  a message; members can read but cannot change posts. The newest 20
  notices load first, with live cursor pages for older and newer notices.
- Firestore verifies current membership and administrator status, requires
  server timestamps and matching authorship, bounds title/message size,
  denies unbounded lists, and disallows editing or deleting notices.
  Current admins can explicitly archive a notice with server-recorded
  attribution; archival is irreversible but the notice stays readable.
- UI tests verify member/admin controls, confirmed-only publishing,
  archive confirmation, membership loss, bounded navigation, and Android
  back behavior. Isolated rules tests exercise genuine member and admin
  contexts, forged authorship, unverified and outsider denial, immutable
  content, bounded history, and access after removal. Push notifications
  and trusted archival retention are separate remaining work.

### R45 — private group message reports
- Members may explicitly report another member's still-visible message
  using the message action menu and a predefined reason. The report records
  the exact message and sender, the authenticated reporter and server time,
  without duplicating the original message. One deterministic report per
  member/message prevents repeat submissions.
- Current administrators access Group reports in group settings. The
  pending queue and all-report history use bounded 20-record cursor pages
  and confirmed snapshots. Admins can explicitly inspect the current
  message or jump to it when loaded, and mark a report reviewed or
  dismissed with confirmation. Review decisions are final and attributed;
  they do not automatically delete messages or change membership.
- Firestore permits only verified current group members to create reports
  about actual other-member messages. Only the reporter or current admins
  can read the record; only admins can list and review it. Forged sender,
  duplicate, self-report, outsider, unbounded query, member review and
  rewriting a final decision are rejected. Existing moderation actions
  remain unchanged. Report records are not a full group administration
  audit; message edits/deletions may change what can be reviewed, and
  platform escalation, notifications and trusted retention remain pending.
- Also corrected the existing event history UI: switching to Past or
  Cancelled immediately disables RSVP and cancellation controls, even
  before the next periodic time update; server restrictions are unchanged.

### R46 — group foreground alerts and private mute choices
- A signed-in verified account listens to its own current group summaries.
  Initial history, cached/pending snapshots, same-message edits, old
  messages, self-sends and active-group messages do not raise an alert.
  A fresh changed summary is checked against the actual server message and
  its sender, timestamp and membership before a lightweight in-app notice.
  The notice shows only the group name, coalesces latest changes, expires
  after ten seconds and can open the group from the main screen without
  replacing an open conversation or unsent draft. These are foreground
  alerts, not background push or guaranteed delivery for every message.
- Group settings now offers Mute/Unmute group alerts, persisted in private
  owner-only users/{uid}/groupMutes/{groupId} records and reflected in the
  group list. Writes require current membership; group admins cannot see
  other members' choices. The account can delete its preference after
  leaving a group, and account deletion removes these records.
- Unconfirmed preferences and pending changes suppress alerts rather than
  displaying misleading notifications; no audio or message-body data is
  exposed in the notice. Switching accounts cancels old pending checks
  and clears visible alerts. The current group alert board and private
  preferences are independently tested; background group push and
  notification retention remain outstanding.

### R47 — direct chat foreground alerts and account mute choices
- A fresh confirmed direct summary is matched to its actual server message,
  exact sender/recipient and timestamp before an in-app alert; own messages,
  history on initial load/reconnect, same-message edits, open chats, blocked
  senders, muted chats and unconfirmed privacy choices are suppressed. New
  conversations qualify only if created after the foreground baseline.
  The toast shows only the public sender name, never text or attachment data.
  It coalesces latest alerts, expires after ten seconds, and opens the chat
  only from the main screen without interrupting drafts or dialogs. These
  are foreground notifications, not closed-app push or guaranteed per-message delivery.
- Mute/unmute in Chat options persists in private verified owner-only
  users/{uid}/directMutes/{peerUid} records; the inbox shows a muted badge.
  Explicit false overrides the old device-only setting; ambiguous legacy
  pair-level mutes are honored conservatively until an account chooses.
  Other accounts cannot inspect or modify these records. Account deletion
  removes them. Pending/unconfirmed changes suppress alerts rather than
  pretending settings are saved. Account switches cancel stale reads.
- Benchmark: [WhatsApp mute/unmute guidance](https://faq.whatsapp.com/694350718331007/) distinguishes private mute choices from message receipt and unread counts. Chater retains delivery/read receipts and unread state independently; timed mute and closed-app notifications are future work.

### R48 — private new Moment media
- New photo, video and audio Moments receive a preassigned document ID.
  Uploads are stored beneath the uploader's private-moments ID path; the
  public media route cannot serve those objects. The authenticated Worker
  reads the exact current Moment document using the viewer's Firebase
  token, honoring current conversation audience and either block, checking
  exact owner, filename, MIME and matching document/object expiry. Deleted,
  expired, unpublished, wrong-path and unauthorized media are denied.
- The client obtains media only on mounted viewer request (explicit in
  Data Saver), sends the token only to the configured exact private origin,
  uses temporary object URLs and revokes on close/change/account switch or
  expiry. Rail previews no longer request private original files; original
  Data Saver and genuine image-load/play view receipts remain intact.
- New Firestore writes require the production private route bound to the
  authenticated owner and document ID. Old clients must refresh to publish;
  existing public legacy Moment objects are preserved for compatibility and
  remain subject to their existing delivery expiry. Already downloaded
  copies cannot be recalled. This is access control, not end-to-end encryption.
  The tested expiry-cleanup handler includes private Moment paths, but no
  production Cron is currently configured. Access expires on the server
  regardless. Explicit owner removal denies further access immediately
  after document deletion, with best-effort physical cleanup. A bounded
  private-only scheduled purge remains to be configured without deleting
  retained legacy backup objects.

### R49 — bounded private Moment file retention
- Hourly private-only cleanup is configured on the existing media Worker.
  Each run inspects at most two R2 listing pages of up to 250 objects,
  continuing from an internal checkpoint and wrapping at the end of the
  listing. It purges only generated private Moment keys with matching
  owner, Moment ID, category, supported extension and explicit expired
  timestamp. Legacy public media, migrated backups, profile photos,
  wallpapers, attachments and malformed records are excluded.
- The checkpoint advances only after the page's delete succeeds.
  The scheduled handler reports failure instead of swallowing it. The
  internal checkpoint contains counts and cursor only and is not exposed
  by any public media route. No new bucket or paid-plan activation.
  Immediate access expiry remains independent of the physical purge;
  under larger inventories a full scan may take several hourly runs.
  Expired Firestore document retention is still outstanding.

### R50 — complete chronological call-history browsing
- Calls → Recent calls now offers Older calls, Newer calls and Back to recent
  calls. Each page merges up to 41 incoming and 41 outgoing records from the
  verified account's two private Firestore queries, displays at most 40, and
  uses the last displayed timestamp plus document ID for both next-page
  queries. This preserves exact nanosecond ordering and equal-time boundaries
  across the two directions without skipping or duplicating records.
- Only server-confirmed pages establish cursors; offline/pending snapshots
  cannot advance. Old listeners are detached on page changes. A failed page
  can be retried or returned to recent calls. The unanswered filter clearly
  applies to the current page. Existing call status evidence, blocked-contact
  protection and explicit callback interaction are unchanged. No personal
  removal or missed-call push is claimed in this increment.
- Firebase's documented [query cursors](https://firebase.google.com/docs/firestore/query-data/query-cursors)
  use a timestamp and document ID to resolve identical sort values.

### R51 — Moment audience privacy
- Moments → Privacy has three account-specific choices: all established
  chats, exclude selected chats, or share only with selected chats (empty
  selection means only the owner). Explicit Save uses a compare-and-update
  transaction, preventing a concurrent changed choice from being overwritten.
  Chat choices are read from the server in 40-record pages; the picker
  preserves selections outside the loaded page and caps the list at 100.
- Firebase rules enforce the live private preference in addition to existing
  direct-conversation and both-direction block requirements, for single Moment
  reads, scoped feeds, viewer receipts/reactions and Moment replies. R48's
  existing authenticated media Worker reads the actual authorized Moment doc
  with the caller token so no additional public asset path exists. The owner
  remains able to view their own posts and past viewer records. Ordinary
  direct messages are unaffected by the extra audience settings. Account
  deletion clears the preference after removing owned Moments.
- The preference affects new requests for current and future Moments; it
  cannot revoke already downloaded files or legacy public links. Initial
  default remains all established chats. Benchmark: [WhatsApp status privacy](https://faq.whatsapp.com/502161774931737/)
  provides comparable audience choices, while Chater applies its preference to
  current posts as well; legacy asset protection remains a distinct task.

### R52 — personal call history clearing
- Calls → Recent calls → Clear call history offers an explicit confirmation.
  The owner-only settings/callHistory server timestamp hides calls started
  at or before the clearing boundary on all updated clients; new calls remain.
  It does not delete shared call records, end active calls, remove scheduled
  calls or change another participant's view. Account deletion cleans up
  the private preference. There is no per-item removal or physical erasure
  in this release.
- The preference must first be server-confirmed. A transaction fails offline
  rather than scheduling a later clear, and pending writes do not establish
  a new cutoff. Confirmed changes reset both paginated participant queries
  with a strict createdAt range on the already indexed sort field.
  Benchmark: [WhatsApp call log](https://faq.whatsapp.com/743219147158705/?cms_platform=android);
  [Firestore order and limit](https://firebase.google.com/docs/firestore/query-data/order-limit-data).

### R53 — real favorite call contacts
- Calls → Favorites now reads the same account-private favorite flags as the
  Chats list, instead of a permanent empty placeholder. Only real established
  chats with a server-verified profile and current confirmed own block list
  are eligible. Bounded 20-contact pages use a document ID cursor. Cached or
  pending preferences, invalid/absent conversations and blocked accounts cannot
  trigger callbacks. Voice and video buttons require an explicit user tap and
  use the existing verified call-signaling rules.
- Choose favorites in Chats returns to the inbox where users can add favorites.
  Removing a favorite from Calls merges only the favorite flag through the
  existing owner-only transaction, preserving archived/pinned settings.
  Account changes, page navigation and disconnected preference snapshots
  discard stale profile results. No new Firebase rule or billing change.
- Benchmark: [WhatsApp favorites](https://faq.whatsapp.com/1681880345919972/?cms_platform=android)
  shares favorites between Chats and Calls. Chater currently adds them via
  the existing Chats options and removes them from either view, without
  duplicating account organization state.

### R54 — queued direct-chat attachments
- Direct conversations accept up to five selected files, each 1 byte–10 MiB
  and within the existing allowed formats. Users may add/remove files before
  sending; a single explicit Send processes the queue sequentially. The
  caption and reply go on the first confirmed message only, not every file.
  Real XHR progress is shown; the next ticket is delayed at least 3.3 seconds
  after the previous upload attempt, preserving the existing server 3-second
  rate guard even on fast transfers.
- Confirmed uploaded tickets are retained in the mounted queue before sending
  the message. Ticket-derived message IDs and an exact existing-message
  transaction check prevent a retry from duplicating an already committed
  attachment or replacing the newest conversation preview. A partial failure
  removes confirmed successes only and keeps the remaining files. Stop cancels
  a pending transfer or rate wait and stops further messages; a transaction
  already committed cannot be recalled. Account/conversation changes abort
  the queue. No new storage provider, billing, index or Firestore rule.
- The queue is in-memory, not an offline/background uploader. If an uploaded
  ticket expires, remove/reselect the unsent file after checking chat history;
  no automatic reupload of an ambiguous committed message. Group and saved
  messages still use single-file selection. Resumable transfer and orphan
  cleanup remain separate. For comparable UX see [WhatsApp media sharing](https://faq.whatsapp.com/453914586839706/?cms_platform=web)
  and [Firestore transaction behavior](https://firebase.google.com/docs/firestore/manage-data/transactions).

### R55 — group attachment queues and total size
- Group chats now use the same five-file selection, count and per-file
  validation, paced 3.3-second uploads, actual progress, stop and retained
  uploaded ticket retry as R54 direct chats. The shared queue panel shows the
  sum of all remaining selected file sizes, and separately the total for
  files not yet uploaded when a confirmed ticket is retained. These are
  full-file payload sizes, not measured HTTP overhead or partial progress.
- Group message transactions re-read current membership/admin privileges;
  each new message records the exact current recipient IDs for receipts.
  An in-progress selection stops instead of silently expanding to a changed
  group member set, and a new explicit Send uses the current members.
  Already committed ticket IDs are acknowledged without duplicating messages
  or changing the latest group preview. Caption/reply and mentions go with
  only the first message. Account/group exit and loss of posting permission
  stop pending work; committed messages remain.
- No Firestore rule or Worker change, no provider change or billing. Original
  files are preserved; a 120-second whole-request upload timeout still applies.
  For illustration, a full 10 MiB transfer at 512 kbps needs about 164 seconds
  before overhead; this is not an Airtel/MTN measurement. Optional local photo
  compression, byte-level resumable transfer, saved-message multi-file
  handling and orphan cleanup remain separate.

### R56 — optional smaller photos before sending
- The shared direct/group attachment queue leaves the selected original file
  untouched by default. Ordinary still JPG/JPEG files from 256 KiB to 10 MiB
  offer an explicit Smaller photo action. Local canvas conversion uses
  orientation-aware decode, a 1600-pixel maximum edge and reduced quality
  or dimensions until the result is JPEG, at most 1 MiB and at least 10%
  smaller. Show actual total and per-file sizes before Send; Use original
  restores the exact selected File. Conversion may reduce quality and remove
  image metadata. Unsupported/malformed, oversized decoded, motion or
  multipicture JPEGs remain original; no silent change to other formats.
- While conversion is in progress Send is locked and Cancel resizing is
  available. Account/conversation switch or loss of posting permission
  aborts/discards pending conversion, and late decoded resources release.
  A converted File is retained in the in-memory queue across normal retry;
  no re-encoding or quality changes to an uploaded, unconfirmed ticket.
  No upload before explicit Send; existing rate and private R2/Firestore
  permissions and separate receive-side Data Saver unchanged.
- The 120-second XHR total deadline remains. Smaller still photos can reduce
  transfer time on weak upstream connections; no byte-level resumption, no
  guarantee for every image, and no carrier or iOS/Android hardware claim.
- Isolated real Chromium QA with a generated EXIF-rotated camera-size JPEG:
  10,307,188 original bytes (display orientation 3000×4000) became 988,120 bytes
  at 1200×1600, still JPEG, with original unchanged. A local synthetic
  512-kbps upstream transfer delivered exactly 988,120 bytes in 15.6 seconds.
  External requests were blocked; no production file, object or contact
  was used. This demonstrates one fixture, not a universal compression ratio.

### R57 — finalize and preview a voice note before sending
- The shared private direct/group recorder now provides a distinct Finish to
  preview control during recording or pause. Pause remains resumable; Finish
  stops capture and releases the microphone, finalizes a local audio file and
  displays playback/seek, Discard and explicit Send. The review explains that
  a finalized recording cannot resume. Send can still send directly.
- A failed unfinished paused preview now points to Finish instead of
  suggesting a message must be sent. Completed preview failure explains
  playback retry or discard. One-shot send/finalize guards prevent repeated
  callbacks; cancellation, stale recorder events, late permission, account
  switch and unmount clean capture and temporary URLs. Audio playback stops
  when its preview is replaced or unmounted. Chater's existing colors,
  waveform, duration-labeled file format and private attachment flow remain.
  No upload or message callback before explicit Send. No new backend or billing.
- Comparable flow: [WhatsApp voice preview](https://faq.whatsapp.com/1044960269529733/?cms_platform=web).
  The [MediaRecorder specification](https://w3c.github.io/mediacapture-record/#dom-mediarecorder-start)
  only guarantees combined completed recording playback, not unfinished
  fragments. Physical iPhone/Android and cross-browser codec QA remain open.
- Isolated Chromium QA using a generated tone fixture as a fake microphone:
  actual MediaRecorder WebM/Opus capture, pause/resume, Finish, microphone
  track ended before Send, local playback and seek to 0.8 seconds, explicit
  one-file callback (18,741 bytes, about 2.3 seconds), separate discard with
  no callback and ended track. Mobile-width viewport had no horizontal
  overflow; external requests blocked, no production microphone or real
  message. This is a synthetic desktop Chromium codec check, not handset QA.

### R58 — export only the visible, confirmed direct-chat transcript
- Direct chat > More > Export visible chat (text only) builds a local UTF-8
  transcript from the currently loaded server-confirmed messages. It reuses
  the same device-only hidden and clear-cutoff filter as the conversation,
  independent of temporary search and starred views. Pending writes, missing
  or invalid timestamps and nonparticipants' rows are not exported. Deleted
  messages retain only a placeholder, never their historical content or
  attachment metadata.
- Full ISO timestamps explicitly use UTC. Normal message text is preserved;
  multiline continuations are indented. Attachment descriptions include
  sanitized filenames only, never object URLs, private tickets or media
  bytes. A cached/failed/unconfirmed listener cannot export, and a confirmed
  empty view generates no download. Metadata-only snapshot transitions update
  readiness. The export title and notice explain the loaded-text scope.
- The download remains local, uses a sanitized filename, and releases its
  temporary object URL after a short delay for asynchronous browser downloads.
  Isolated Chromium generated an actual 346-byte UTF-8 transcript spanning
  midnight with two confirmed messages and no cleared, hidden or pending rows.
  No production chat transcript was exported. Group/cross-device full history
  and media-inclusive backup remain separate roadmap work.

### R59 — private Saved Messages multi-file queue
- Saved Messages now uses the shared attachment queue for up to five files
  (1 byte through 10 MiB each), including cumulative selection, total size,
  remaining transfer size, actual XHR percent, optional local Smaller photo
  / Use original, and Stop saving. Only explicit Save starts transfer, and
  note text accompanies the first confirmed item, never subsequent files.
- Sequential uploads respect 3.3 seconds after each attempted upload. A
  previously uploaded ticket stays in the queue if its note transaction
  cannot be confirmed. Retry reads the same owner-only immutable note at
  its existing ticket-derived ID; exact attachment metadata confirms prior
  success without re-uploading or overwriting. A mismatch fails closed.
  Confirmed files leave the queue, pending files remain for explicit retry;
  a caption attached to an unconfirmed uploaded item stays locked. Stop,
  close or account switch aborts further work and release resources.
  An already committed file is not undone by stopping. No background queue
  persistence or byte-level resumable transfer.
- Existing verified account and notes-only Firestore/R2 permission checks,
  private attachment renderer, Data Saver and single text notes are
  unchanged. No new billing or rule deployment. Synthetic component tests
  cover timed partial success, retry without duplicate write or upload,
  cancellation, size/selection limits and unmount. Isolated Firestore
  regression checks immutable owner-scoped note/ticket IDs, rate and
  outsider/unverified denial. No production file selected or uploaded.

### R60 — truthful foreground read presentation
- Direct and group conversation read confirmation now requires a confirmed
  incoming row, eligible read preference, near-latest thread, no covering
  menus, message actions/info, dialogs or other known overlays, and actual
  meaningful row intersection with the scroll and visual viewport. Three
  hit tests in the exposed region distinguish a rendered row from one
  covered by a sticky element or other screen. Full-screen calls, public
  contact profiles, media viewers and account switches are explicit blockers.
- A single coalesced animation-frame check watches the candidate during
  relevant scroll, visibility, resize and DOM/overlay changes, with no
  Firestore polling. On closure, recheck its actual exposure rather than
  advancing merely because the sheet disappeared. Unmount/candidate/account
  changes cancel outstanding checks. A read transaction compares the
  current server watermark, advances only when newer, and merges just
  read fields, preserving delivery and typing. Recipient fetch delivery,
  privacy opt-out, original gray/accent tick styling and group aggregation
  remain separate. This represents UI presentation, not proof of human attention.
- Two simulated direct clients: receiver's Message info covers new inbound,
  sender displays delivered, cached snapshots and offscreen/parent-call/
  hidden-tab/opt-out states cannot advance, then actual visible row updates
  to read once. Separate isolated Chromium fixture with real layout and
  scroll/sheet/call coverage confirmed the same presented/unpresented
  transition and no duplicate receipt. No real contact message or call.
  Existing Firestore verification covers both direct/group monotonic
  transactions and preservation of delivered/typing fields. Physical
  handset and cross-browser QA remain open.

### R61 — honest background-call notification readiness and repair

- Settings and Calls no longer treat a browser PushSubscription alone as
  notification readiness. They also require the user's saved opt-in, granted
  permission, current account, exact registered subscription fingerprint,
  recent successful registration and the active owner's service-worker
  Cache Storage marker. Readiness refreshes on focus, visible-page return
  and registration changes without polling or automatically prompting.
- When the preference is on but registration or marker is missing, the UI
  shows **Call notifications need attention**, with Repair and Turn off
  actions. Verified startup reconciliation can re-register an existing
  subscription without a permission prompt, but cannot enable a replacement
  marker until authenticated registration succeeds. On failure or account
  switch the worker still suppresses the wrong owner's alert. A digest
  binds the subscription endpoint and keys without duplicating credentials
  in local storage; prior registrations upgrade on the next successful
  reconciliation. The worker requires literal enabled=true.
- The original FUTO Maps service worker revision c4003b3028cc2a9ef4604b95252e539083c4e5f7
  has origin-wide activation cache deletion, not just its own namespace.
  Chater and FUTO's separate paths share one origin. A missing marker can
  suppress incoming calls until a verified Chater session repairs it.
  This is a synthetic reproducible case, not evidence of a missed user call.
  FUTO code and production browser caches were not changed; a separate
  namespace-only cleanup fixture is the comparison. No phone notification,
  permission request, or real-contact call was sent during testing.
- The indicator reflects device-side readiness, not guaranteed delivery
  from the network or OS. Physical Android/iOS tests, cross-app isolation
  in the FUTO repository and closed-app missed-call/message alerts remain
  separate work.

### R62 — bounded report-only attachment storage health

- Added an offline maintenance command with a documented evidence contract
  and runnable synthetic fixture (see `docs/attachment-storage-report.md`).
  Chater's upload-before-commit flow can leave data when the client stops;
  the tool is deliberately unable to delete, modify, query or transfer
  production files. The aggregate-only output distinguishes referenced,
  retry/grace, possible abandoned and unknown bytes. At most 200 objects,
  20 references per object and 1 MiB of input; duplicate keys fail closed.
- Current R2 names and owner/category/size metadata do not establish the
  deterministic writer or immutable ticket/destination history. The future
  provenance version is reserved, not emitted by production. Current direct
  and group rules still allow arbitrary message IDs and the ticket owner can
  delete/recreate a ticket. Therefore an exact absent `att_<ticket>` is
  insufficient; authoritative complete reference coverage at the same
  snapshot is also required. Any real matching observation wins even with
  lost acknowledgment; denied, stale, ambiguous, legacy or truncated
  evidence is unknown. Grace is one day after both ticket expiry and upload.
- Generated file fixtures prove successful save, ambiguous acknowledgment,
  stopped-before-commit, retry and boundary protection, arbitrary IDs,
  unavailable lookups, metadata conflicts, unknown/legacy objects, duplicate
  rejection and CLI privacy. Actual generated bytes uploaded by the existing
  isolated Worker are unknown without provenance and remain intact. The
  sample shows 100 referenced, 300 retry/grace, 200 potential and 400 unknown
  bytes. This is a demonstration, **not** a measured production problem.
- No Firestore rules, Worker deployments, R2 buckets, lifecycle policies,
  production object reads/deletes or billing changed. The command and docs
  live in source control, outside the public app bundle. A separate,
  authorized bounded inventory and future immutable provenance mechanism
  must precede any real retention proposal. Existing old media/backups stay
  preserved.

### R63 — direct inbox Unread follows actual presentation

- Opening a direct thread, receiving a new preview, or selecting its peer
  no longer advances the device-local inbox read marker. The same R60
  server-confirmed visible-row gate now advances that private account/peer
  marker, independently of the peer-facing read-receipt privacy setting.
  Offscreen rows, overlays, hidden tabs, cached/pending rows, blocked threads
  and unsuccessful fetches cannot automatically clear Unread.
- An actual presentation emits an account-scoped device-local event and
  persists a monotonic marker, including when the inbox is not mounted.
  Mounted inboxes merge only read fields, preserving favorite, pin and
  archive preferences. Explicit Mark as read/unread still works; tapping
  a manually unread thread alone does not clear it, and a stale older row
  cannot undo a newer manual marker. Privacy off keeps the sender's gray
  delivered ticks even after the receiver's local indicator clears.
- No extra per-row Firestore subscriptions, writes or reads; R60 receipt
  transactions remain unchanged and group receipt behavior is retained.
  This is device-local, direct-chat preview-based unread state, not exact
  message counts, group unread synchronization or cross-device inbox state.
  A latest outgoing preview can still obscure an older inbound on another
  device; older historical incorrectly cleared markers are not reconstructed.
  Future owner-private inbound counters are separate work.
- Synthetic receiver/sender and inbox tests cover menus, hidden/cache/offscreen
  rows, call covers, permission failure, read privacy, manual marking,
  monotonic stale observations and account isolation. Isolated Chromium
  exercises real scrolling and overlay geometry, with local Unread clearing
  while peer receipts remain gray, then peer receipts enabled separately.

### R64 — interrupted personal wallpaper sync; bounded direct-history pilot

- Fixed a reproducible ordering regression in personal-chat wallpapers.
  Before the fix, a delayed image upload in a closed chat could overwrite
  the newer preset selected in a reopened chat, in both local cache and
  Firestore. The operation is now invalidated synchronously on close or
  owner/chat change, and the R2 upload receives an abort signal. Replacing
  or removing the selected image also invalidates and cancels prior work.
  Even an upload that ignores cancellation cannot commit the old choice.
- Prepared previews remain account/chat scoped and can be retried after
  reopening. If the image was already uploaded, retry writes only the
  preference, without uploading again. Cached/pending reads cannot declare
  an upload confirmed; an older read or late completion cannot replace the
  current choice. A write already handed to the same Firestore client
  cannot be canceled, but subsequent explicit choices enqueue their own
  later write; stale acknowledgments do not modify the new UI or pending
  preview. Cross-device simultaneous preference edits still follow server
  write order. This does not delete unused uploaded objects.
- The original R63 failure was reproduced with a deferred upload, then
  passed after the change. Regression tests also cover account isolation,
  canceled-preview retry, late pref read, current upload and URL-only
  retry after failed preference sync, and delayed acknowledgments. Actual
  isolated Chromium at 393×852 exercised the real chat component and local
  image preview, close/reopen, preset, late canceled completion and reload.
  Chater colors and general theme
  behavior remain unchanged. No real user's files were uploaded or deleted.
- Direct history performance foundation: exact server Timestamp (including
  nanoseconds) and document-ID descending cursor, initial discovery limited
  to 60 documents, then fixed live ranges rather than copying evicted rows
  out of a rolling query. Isolated emulator with 1,000 synthetic records
  proved 60 returned initially (94% fewer docs in that query only; ~537 ms
  local emulator, not mobile or production latency), older cursor boundaries,
  new arrival, retraction/edit, physical boundary deletion, exact lookup and
  denied outsiders. The fixed-range handoff requires a second confirmed
  snapshot and can grow as new messages arrive. No production usage measured.
- The paging module is deliberately **not wired to the live thread yet**.
  Integrating it requires stable scroll anchoring, confirmed current range
  lifecycle/permission handling, pending writes, safe older quote/pin lookup,
  and explicit partial scope for search, media, starred and text export.
  Keep existing history intact until these UI behaviors are tested. See
  [direct-history-paging](direct-history-paging.md) for the integration contract.

### R65 — live bounded direct conversation history

- The original direct chat now discovers up to 60 most recent server-ordered
  documents rather than subscribing to the entire history when opened. Short
  histories retain the bounded live listener. For a confirmed full page, a
  fixed inclusive head boundary is established before retiring discovery,
  preserving already shown messages while new messages arrive. Older pages
  load only on explicit request, in exact timestamp (nanoseconds) and ID
  order. Each loaded range stays live for edits, retractions and deletion.
  The user can cancel a slow older-page request without losing earlier
  loaded messages. No rules changes or production test messages.
- Older navigation preserves the first visible row's position; a genuine new
  arrival while reading older messages shows the existing jump-to-latest
  shortcut. Pending outgoing rows remain visible with clock status. Account
  departure or denied access closes listeners and prevents stale callbacks;
  cached snapshots cannot establish cursor boundaries or trigger fresh
  confirmed export/read receipt. R60/R63 actual foreground exposure remains
  required. Waiting for first sync is not an empty-chat declaration.
- Search, starred messages, shared media and R58 text export explicitly
  disclose the loaded window. Users can request older pages from a quoted
  reply, unavailable-to-window pin, search, or media browser. Hidden/cleared
  or known removed rows do not masquerade as unloaded; actual retractions
  display tombstones and live range deletion replaces the snapshot. There is
  no background full-history search or falsely deleted unloaded target.
- Isolated real Firestore emulator with 1,000 synthetic messages confirmed
  the 60-document initial discovery, fixed range, exact same-time boundaries,
  60+60 live controller, authorized older edit/deletion, participant denial
  and teardown. Isolated Chromium with the real chat component, 393×852
  viewport and 240 ms synthetic query delay confirmed initial 60 rows, later
  121 including a concurrent new arrival, 0 px anchor shift and working
  jump to latest. No real contact, file, or receipt write was used. Initial
  discovery returned 94% fewer rows than the fixture's entire history;
  full head anchoring does require a second snapshot. This is not a measured
  production latency or billing saving.
- Loaded ranges grow as users deliberately page and new messages arrive;
  closing/reopening starts at the latest 60. A full page with a malformed
  non-Timestamp boundary cannot safely advance and presents retry guidance.
  Current message creation uses server timestamps. Physical-phone, very
  long-session DOM/memory and production network measurements remain open.
  Group thread pagination and full-history search/backup are separate work.

### R66 — bounded live group history

- Group threads now share the R65 exact Timestamp/document-ID discovery and
  fixed live range lifecycle. A confirmed membership document is required
  before opening the newest 60 group messages. Permission denial or removal
  tears down all history subscriptions and unmounts the entire group thread,
  including media, pins, composer and open overlays. Account changes remount
  the group list and thread; cached history cannot establish an initial group
  authorization or a paging boundary.
- Older messages load explicitly in disjoint 60-row pages, preserving the
  first visible row and offset. A slow older request can be canceled and
  retried without moving its cursor. Live edits, administrator retractions,
  and new arrivals replace the relevant loaded range. Unloaded quotes and
  pins show an explicit older-history action; group search and media disclose
  the loaded scope. Group receipt candidates come only from the live head,
  preserve original recipient snapshots, and still require actual visible
  presentation for accent read ticks. Historical page loading is not reading.
- An isolated rules-backed 1,000-message group fixture found 60 newest rows
  in 167 ms on the local emulator; exact same-timestamp order, older loading,
  new arrival, older edit/admin retraction, known-deleted boundary, former
  recipients and loss of access passed. The direct-history emulator suite
  also passed unchanged. On a 393 × 852 synthetic Chromium fixture with
  240 ms artificial query delay, 60 + 60 plus an arrival produced 121 unique
  rows, preserved the scroll anchor by 0 px, and removal closed all history
  listeners and open media UI. No real production messages, groups or contacts
  were modified. These timings do not measure carrier performance or billed
  reads.
- Separate synthetic profile-load baseline: 12 messages with the same five
  authors including the viewing member, 5 vs 256 current members, produced
  5 vs 256 logical profile lookups; the first rows appeared at approximately
  328 vs 294 ms, but initial author names appeared at approximately 364 vs
  4,136 ms using an artificial 8-completions-per-120-ms queue. Reopening and a
  one-member change increased calls to 15 vs 768. This demonstrates a distinct
  directory-loading cost under the fixture, not a production latency or bill.
  Optimize member directory loading separately, preserving mentions, admin
  member selection, former-member fallback, group receipts and privacy.
- Remaining: full-history search/backup, real-device performance and network
  measurements, and a separate directory-loading optimization. Loaded ranges
  may grow as a user intentionally pages or receives new messages.

### R67 — incremental group member directory

- The group thread waits for the confirmed membership document before any
  directory lookup, prioritizes loaded nonhidden authors, visible typers,
  pinned/retracted message labels and requested receipt recipients instead of
  reading every group's entire membership on entry. Profile names arrive
  independently. The directory schedules at most six combined profile and
  exact username claim reads at a time; duplicate reads share their pending
  operation. Settings, mention composition, group moderation, events, polls,
  announcements and message/reaction information intentionally load the
  current directory with progress and retry controls.
- Unknown standalone valid @handles in loaded messages use exact public
  username claims, then check the returned UID against the confirmed current
  group membership before fetching a profile. An outsider UID is never stored
  in this directory or fetched as a profile. Embedded email/URL patterns are
  not resolved. The scan and claim cache are bounded to 64 unique handles;
  if more are present, an explicit action opens the full current directory.
  Existing known names, exact mention highlighting, selectors, role checks
  and original immutable recipient sets are preserved. Former members use
  fallback labels rather than arbitrary historical profile lookups.
- The cache is in memory only, scoped to the current authenticated Groups
  screen and group ID, at most four groups × 256 member labels. Entries
  refresh after two minutes on reopen or deliberate full-directory entry,
  not by polling. Removal drops cached member entries and invalidates pending
  callbacks, and confirmed group removal, account switch or screen unmount
  clears the associated cache. Closing a thread cancels queued work; actual
  SDK reads already underway cannot be canceled but stale results are ignored.
  Profile failures do not loop; explicit retry or reopening can recover.
- Repeated the R66 comparison using the actual GroupsScreen and 393 × 852
  isolated Chromium fixture: 12 messages by the same five authors, 5 vs 256
  current members, 240 ms artificial history query delay and the same profile
  queue. Initial logical profile lookups were 5 vs 5, rather than 5 vs 256;
  reopening and changing one member did not start additional author lookups.
  The first non-viewer author label appeared at about 461 ms vs 497 ms
  (R66 baseline 364 ms vs 4,136 ms). First rows appeared around 256 vs 299 ms.
  Requesting the large directory through the composer/settings eventually
  populated all 256 current members with observed concurrency at most six.
  Replacing a member maintained correct directory/role controls and removed
  unavailable identities. Exact unknown mention resolves to a current member;
  outsider and email do not generate a profile read. R66 long-history
  regression retained 0 px scroll anchor and cleared open media on revocation.
  These are synthetic logical calls and timings, not production carrier
  performance or Firestore billing measurements.
- Unit coverage includes priority, incremental labels, explicit full-directory
  retrieval, six-read concurrency, cache reopen/expiry, group isolation,
  member removal/rejoin, permission loss and account teardown, nonmember
  claim rejection, failure retry and canceled queued work. Direct/group history
  emulator regressions passed without changing Firestore rules. Real-device
  and cross-tab profile freshness remain separate QA.

### R68 — authoritative unanswered timeout and foreground missed-call alert

- A terminal `endReason: timeout` is separate from decline, early/manual
  hang-up, answered-but-unconnected, and normal completion. Firestore accepts
  this marker only from a call party on an established, still-unblocked,
  never-answered ringing call after its 90-second server-time deadline; it
  stamps server ended time and removes offer/answer SDP. The transaction
  reads current state and cannot overwrite a remote answer or terminal
  result. The existing generic terminal transition remains compatible for
  old clients. Legacy ambiguous ended calls are not newly classified as missed.
- The incoming and outgoing ring timers use this transaction (not the legacy
  generic end write); the callee waits for confirmed timeout or transaction
  success before closing the ringing overlay or showing the missed state.
  Outgoing calls retain No answer. Connection/decline/manual-end paths remain
  independent. If the timeout cannot be confirmed, do not claim a missed call.
- Notifications settings and Calls provide an independent account/device
  opt-in for missed-call alerts while Chater is open. This is not an OS
  notification or background missed push and never requests OS permission.
  An owner-scoped newest-20 incoming-call listener records only an actually
  observed fresh confirmed ring while visible and opted in. Old terminal
  snapshots, cached/pending updates, cleared history, blocks, outgoing calls,
  decline, answered/connected or ambiguous ends cannot trigger a new alert.
  The client verifies the exact terminal call, owner's current cutoff, and
  two-party permission through a server-authorized presence read before
  display. Timeout can also be recorded by the foreground observer of a
  ringing call when the ordinary overlay is busy; server rules still control
  eligibility. No new remote push service is used.
- A short bounded IndexedDB read-write claim (64 recent call IDs per account,
  five-minute freshness) serializes same-origin tabs; failure to claim
  suppresses the alert. No names, SDP, contact details or credentials are
  persisted in that claim. The generic in-app toast dismisses any stale
  incoming OS card for the same call where supported and offers View calls
  on the normal shell, which opens Calls → Recent without starting a call.
  Disabled/hidden/revoked scope and account switches cancel the observer;
  no historical backfill or closed-app missed alert is implied.
- Isolated Firestore call-timeout fixture tested early and forged writes,
  answered, declined, manual cancel, outsiders, malformed answered markers,
  either-party block and server-time SDP cleanup; competing transactions
  yielded exactly one timeout writer. Full rules regression also passed.
  Actual isolated Chromium documents within one origin each observed the
  same synthetic ring and server timeout; exactly one real IndexedDB claim
  produced a generic toast, the View calls callback worked, replay was
  suppressed. No live contacts, physical calls, or OS push were tested.
  Background missed-push after both apps close, OS tag replacement, actual
  Android and installed iPhone Home Screen device tests remain open.

### R69 — private opt-in foreground Moment alerts

- Reviewed the existing call-push Worker and D1 schema. Its only Firestore
  read uses the current HTTP caller's verified Firebase bearer to retrieve
  the exact fresh ringing call, and its only exported handler is fetch.
  D1 holds device subscriptions and short-lived sent-call deduplication,
  not authoritative mutable call state. VAPID authenticates delivery to a
  push provider, not Firestore. Once both apps close, the existing authorized
  mechanism cannot re-read or finalize the call at its deadline. Do not
  enqueue/store/replay user Firebase credentials or infer missed state from
  the old ringing record. No Worker, secret, paid service, or billing
  change made. Trusted background missed push remains pending.
- Notifications settings now has a separate default-off account/device
  foreground Moment opt-in. Reuses confirmed recent conversation peers
  from the existing direct notification listener: no additional conversation
  query. Watches at most 12 recent chat owners and strictly newest 20
  Moment records per owner ordered by server creation timestamp; only
  while Chater is visible and outside Moments. Existing owner listeners
  survive reorder or other owners entering/leaving the set; removed/muted
  owners unsubscribe, and confirmed block/mute readiness is required.
  Optimistic inbox writes retain only the previous confirmed peer set;
  they do not promote pending peers or restart all Moment subscriptions.
  Each newly subscribed owner establishes a silent server baseline.
- An actual new immutable valid Moment after that baseline must be within
  30 seconds, unexpired, not muted, blocked or locally seen. Exact server
  reads independently verify the Moment (therefore current audience and
  two-way blocks), private viewer record and owner mute preference. No
  alert from initial, cached, pending, deleted or unauthorized records.
  Only one verification in flight across bounded owners; simultaneous
  candidates may be coalesced/skipped rather than overload mobile data.
  This is not a complete notification feed or closed-app push.
- A separate bounded IndexedDB keyspace uses the R68 atomic claim
  implementation to prevent duplicate alerts across same-origin tabs.
  Only an ID/time claim is stored. Generic toast shows no profile, caption,
  or media; no media download or viewer write. Open Moments navigates to
  the normal feed, not autoplay/viewing, and the alert listener stops.
  Existing Data Saver behavior in that feed is unchanged.
- Exact newest-20 owner query, nonparticipant denial, private viewer and
  mute reads, audience changes, reciprocal block and deletion passed in
  the isolated Firestore rules emulator. No rule widening was required.
  Added the corresponding moments uid ascending / createdAt descending
  collection composite index to repository configuration. Actual isolated
  Chromium with two same-origin documents verified only one generic
  in-app toast, three exact reads each, no media fetch or view write,
  Open Moments and replay suppression. No real Moment posted, no real
  contact notification and no OS permission request. Phone and physical
  push delivery remain separate QA.

### R70 — private loaded group text export

- Group settings offers Export visible group chat (text only). It warns that
  only loaded history is exported, how to load older text, that hidden and
  media are excluded, and that the local download should be kept private.
- One exact server read of the current group confirms membership for the
  current Firebase user at the time of export. Cached/pending/denied reads,
  lost membership, unmount/account change, leaving settings, or unconfirmed
  history suppress the download. Export uses the latest confirmed rows
  among IDs selected at the user's click; no new history queries and no
  background full-history scan. Local hidden IDs and pending rows are omitted.
- UTC timestamps, safe author labels (unknown/former member fallback), and
  deleted-message placeholders. Attachments are indicated only by a generic
  placeholder; filenames, tickets, object URLs and metadata are not included.
  Text authored in chat is preserved. The exported file stays on the device.
  The group name is not included in its download filename. This is not a
  media or complete account backup.
- Isolated mobile Chromium downloaded 59 rows from a 60-row initial page
  and 119 after explicitly loading a second page in a 1,000-message synthetic
  group. No extra history query at export, hidden and unloaded rows omitted,
  rejected server reads and membership loss during a delayed read prevented
  downloads. Isolated rules emulator confirmed current-member exact parent
  reads, outsider and removed-member denial, and existing group paging and
  retraction behavior. No production group export or real messages tested.

### R71 — individual private call history removal

- Recent calls has an explicit remove action for terminal ended/declined
  entries, with confirmation, cancellation and retry on failure. Active
  ringing/accepted calls, scheduled calls, Favorites and other participants'
  call histories are unchanged; no shared call record is erased or rewritten.
- One private, immutable server-timestamp marker at users/{uid}/hiddenCalls/{callId}
  is created only by the verified participant of the exact terminal call.
  Transaction refuses an active, unrelated or vanished call and is idempotent.
  Rules allow only owner reads/deletion, with list queries bounded to 40.
  Account deletion removes only that owner's markers in 40-row server pages.
- Each 40-row history page uses at most two live marker queries of 20 IDs;
  no full-history marker scan, no paging gaps from hidden entries (cursor
  remains the original shared page boundary), and no hidden profile lookups.
  Wait for confirmed server markers; cached/pending/denied marker snapshots
  do not expose hidden rows. New missed-call foreground alerts also confirm
  the exact private marker is absent before showing an alert.
- Actual isolated mobile Chromium: 84 synthetic calls, 40 to 39 after one
  removal, no shared history requery or other party mutation, cancellation
  and failed write no change, cursor paging, reload and other participant
  unaffected. Firestore emulator verified owner/terminal/server time checks,
  unsupported active calls, unauthorized access, bounded queries, cleanup
  and exact shared record preservation; full existing regression passed.
  No real tester history modified. Physical handset QA remains.

### R72 — private group task lists

- Group settings → Group tasks: create a bounded-title/description task,
  explicitly assign to yourself or a named current member. Only the assigned
  current member can confirm completion. The creator or a group admin can
  reassign an open task or confirm cancellation; terminal tasks are immutable.
  Admin-only groups restrict creation to admins but allow the assignee to
  complete an assigned task. No external task or notification is generated.
- Firestore groups/{groupId}/tasks/{taskId} is limited to verified current
  members, at most 20 rows per list query, immutable creator/server timestamp
  and content, exact current assignee and actor/server closure timestamp.
  Removed/unverified/outsider clients denied. No shared chat or call mutation.
- Newest-first live cursor pages, no full-history scan, cached/pending/denied
  snapshots hide task details, membership loss hides the panel contents.
  Existing member-directory bounds are reused. The message read receipt
  presentation gate is disabled while the task board is open.
- Isolated rules emulator tested spoofed actors, invalid assignment, admin-only
  creation, outsider/removal, terminal status, bounds and 20+8 unique rows;
  full Firestore regression passed. Isolated mobile Chromium tested 42
  synthetic tasks, 20/20/2 pages, confirmation/cancellation/failed write/retry,
  creation, reload, reassignment/cancellation, cache and membership loss.
  No real group task created or modified.

### R73 — browser-supported call audio output controls

- Connected voice and video calls have a compact Audio output control.
  The browser-native output chooser is opened only on explicit click where
  supported; alternatively, list only already permitted audio-output devices.
  Apply the chosen sink to the receiving audio/video element using setSinkId,
  including the empty-ID system-default route. No microphone/camera restart,
  signaling, new permission request for capture, persisted device identifiers,
  or Firebase rule change. The local preview remains muted.
- Report a selected route only when the media element's sinkId agrees;
  rejected/cancelled selection preserves the last confirmed choice. Refresh
  can identify an unavailable listed device and provide an explicit default
  fallback, without automatically broadcasting private audio to a speaker.
  Unsupported browsers show device audio controls guidance, not a pretend
  speaker toggle. Temporary reconnect retains the current remote element;
  a late picker result after call/account end cannot act on a new call.
- Based on the W3C Audio Output Devices API
  (https://www.w3.org/TR/audio-output/); permissions, transient user
  activation and hardware routing remain under browser/OS control. This is
  not proof of Android/iOS earpiece, Bluetooth or hardware speaker switching.
- Actual isolated mobile Chromium rendered the control at 393×852, verified
  the real browser accepts the explicit default sink, and used synthetic
  device APIs to verify the permitted-device list, exact video sink,
  permission refusal, default reset, unsupported fallback and late chooser
  after call replacement. Component and connected-call tests covered both
  audio and video recipients, no capture restart, and no live peer activity.

### R74 — opt-in screen sharing for supported video calls

- Share screen appears only for video calls on browsers exposing display
  capture. The connected caller must explicitly click; the browser requests
  the surface and permission each time. Video only, no system audio. Extra
  returned tracks are immediately stopped. The original mic and signaling
  remain unchanged. A new display track is disabled until the existing video
  sender accepts it and the call/track are confirmed current.
- The camera is stopped only after a successful track replacement; cancelled
  picker or rejected replacement leaves the previous camera setting alone.
  Display preview is not mirrored, camera controls are hidden while sharing,
  and a clear sharing indicator and Stop share button remain available even
  during reconnect. Stop or browser-native capture end disables/stops the
  display immediately, detaches the video sender, and leaves the camera off.
  Turning the camera on again requires explicit action.
- Generation checks stop late permission/track replacements after call end,
  account switch or navigation; pending native capture ending cannot enable
  or send visual frames. Existing reliable camera channel sends camera:on
  then screen:on for new peers, maintaining older clients' camera-on
  compatibility; camera:on/off resets the remote screen label. No new
  Firebase schema, paid relay, or stored display/device data.
- W3C Screen Capture (https://www.w3.org/TR/screen-capture/) and WebRTC
  (https://www.w3.org/TR/webrtc/) inform consent and same-kind track replacement.
  Mocked sender tests verify exact track, disabled-before-confirmation,
  permission refusal/replacement failure, camera-off start, native stop
  while reconnecting, late permission and pending replacement/account
  switch, pending native stop, and remote source marker compatibility.
- Actual mobile Chromium rendered the isolated component with real synthetic
  canvas red camera/green display previews, tested exact mocked sender
  replacement, channel states and stop without camera reopen. A separate real
  local two-peer attempt could not gather any ICE candidates in this isolated
  browser (offer/answer both zero); no claim of end-to-end transport or actual
  display picker/handset success. No real display, microphone, peer or call
  was accessed. Physical two-device acceptance remains.

### R75 — personal on-device group event reminders

- Group events → Remind me (15, 5, or 1 minute before, longest attainable
  lead) and Remove reminder; Groups → My event reminders provides private
  review and removal even if the original group/event is unavailable.
  Explicit save only; no group RSVP, chat, external calendar or alert sent
  to another person. No broadcast or paid backend. This browser only,
  separated by current verified account, not synced across devices.
- Store at most 20 reminders per account in a single IndexedDB record,
  validated and deduplicated, storing only group/event identifiers and
  timestamps. Cross-tab atomic compare-and-remove claims a due reminder
  once, even with simultaneous tabs; explicit removal wins if done before
  claim. Expired records are pruned; account deletion cleans local records
  best-effort. No persisted event title, location, content or credentials.
- Exactly confirmed server group and event reads at explicit save and due
  alert; current verified membership, existence, non-cancellation and exact
  start time must match. Cached/pending/denied/offline reads fail closed.
  No Firestore writes for reminders, no polling remote data before due.
  One due candidate per 30-second check with a 60-second per-event retry
  cooldown. Generic foreground-only toast before event start; pause while
  hidden, in calls/dialogs or higher-priority alerts. No closed-app push
  or guarantee if Chater is not visible/online before the event starts.
- Actual isolated Chromium at mobile frame width verified real IndexedDB:
  persisted after reload, account separation, content-free record shape,
  two concurrent frames resulted in exactly one alert, two exact reads
  at save, no pre-due reads in second frame, 21 attempted additions capped
  at 20. Unit tests cover cancellation, stale cache, denied reads, concurrent
  claim loss, account switch, lead-time and shape bounds, explicit UI removal.
  Existing rules are unchanged; isolated exact group/event read authorization
  tests confirm current verified membership, cancellation and removal denial.
  No real event or reminder was created, altered or notified in production.

### R76 — private named inbox lists (direct chats)

- Chats → My lists: create, rename, choose existing personal chats or saved
  contacts, filter by name/search, remove a selection, and delete a list
  after explicit confirmation. Up to ten lists and 30 unique peers per list.
  Users can classify the same chat in multiple lists without changing pins,
  favorites, read markers, messages or archive state. Archived chats remain
  exclusively in Archived even if selected in a custom list.
- Account-private owner-only Firebase collection: exactly ten deterministic
  slots, one bounded listener (limit 10), no lookups of arbitrary stored
  peer identities and no access granted to other chats by list membership.
  Strict shape, length, unique identifier validation, server timestamp and
  immutable instance key with monotonic version. Conflict-safe transactions
  reject stale edits/deletion, reused slots and closed/account-switched
  panels before mutation; cached/pending/denied sync does not expose
  unconfirmed list names or chats. Unknown selections are retained for
  deliberate removal. Account deletion removes only these private slots.
- [WhatsApp lists benchmark](https://faq.whatsapp.com/1102928584767164/?cms_platform=android):
  Chater retains its own colors, compact mobile row, keyboard-accessible
  controls and direct-chat/contacts separation. Group custom-list membership
  and quick per-chat assignment are not included in R76.
- Isolated 390px Chromium fixture verified create/select/query/archived
  exclusion, pending-cache withholding, retry, rename, reload, account
  separation, stale edit conflict, confirmed deletion and no shared writes.
  Firestore emulator tested actual owner-only verified rules, limits,
  malformed and duplicate IDs, version/key checks, unrelated access denial
  and account deletion isolation, plus full existing rules regression.
  No real chats/list preferences were modified in production.

### R77 — include groups in private named inbox lists

- Chats → My lists now combines existing direct chats, saved contacts and
  current groups in a single list: ten private lists, up to 30 total typed
  selections per list. Group names come from the existing verified-account
  group notifications membership query, not arbitrary document fetches.
  Cached, pending or denied membership data never supplies custom-list
  group names. Removed group selections can be deliberately cleared without
  touching the group, members, messages, or shared settings. A group row
  opens the existing Groups screen, waiting for a server-confirmed membership
  snapshot before entering the requested thread.
- Backwards-compatible optional groupIds for R76 documents; updated clients
  always write the current field, including an empty array. Firestore rules
  reject any downgrade to the old shape, even if an old installed PWA has
  fetched the latest revision before editing. Existing R76 peer-only lists
  remain valid; intentional deletes are still supported. Same-account
  access, immutable instance key, revision checks and archived direct-chat
  policy are preserved, and selected identifiers never grant group access.
- Isolated emulator verifies combined limits, invalid/duplicate IDs, no
  access to unrelated existing groups, fresh-revision R76 downgrade denial,
  and intentional removal of the last group. Browser and component coverage
  verifies typed selection, group-only lists, cache and membership removal,
  account separation, existing direct filters, and requested-group gating.
  Quick per-chat assignment remains a separate improvement.

### R78 — quick private list assignment

- In Chats, open an individual chat row's options → Add to lists. In Groups
  or a custom list, use the list icon beside a group. The compact assignment
  panel shows each existing private list, inclusion, and capacity. One
  explicit Add or Remove changes only that list and that typed chat ID;
  every other peer/group selection, name, and instance key is retained.
  Removing a chat does not delete or alter messages, membership, archive,
  pins or favorites.
- Reuses the bound private list listener and existing revision/key transaction
  with no additional security-rule changes. In Groups, the list listener
  exists only while the panel is open; cached/pending or absent membership
  closes the panel and removes its control. No arbitrary group lookup or
  shared writes. Full lists disallow additions but still permit removal.
  Wait for a confirmed revision after each update; stale across-device
  changes fail without overwrite, and account/target changes invalidate work
  before transaction mutation. Older PWA schema protection remains intact.
- Isolated browser at 390px tested per-row assignment, both typed target
  kinds, removing and restoring without losing other selections, opening and
  closing after filter changes, group cache/removal, account isolation and
  existing list regression. Component/integration tests cover exact private
  paths, combined capacity, pending and unavailable choices, Android back
  and concurrent revision conflict. No production preferences changed.

### R79 — private Moment reporting

- A viewer can choose Report from an actual visible Moment (loaded media,
  or visible caption without loading media in Data Saver). An explicit
  reason is required; navigation and playback pause while selecting it.
  Only the exact Moment, reporter/owner identifiers, enumerated reason,
  server timestamp and initial pending status are stored. No caption,
  media URL, media bytes, profile or unrelated conversation is copied.
- A transaction reads the reporter's own deterministic report and creates
  at most one record per Moment; repeated reporting returns an already
  submitted message without overwriting. Rules independently enforce
  verified current audience, live Moment, exact owner, distinct reporter,
  server time, allowed reason and strict shape; block, expiration, audience
  revocation and removal fail closed. Only the reporter can read their
  exact report, never list reports, and no ordinary client can update or
  delete it. The poster is not notified. A report grants no content access
  and does not remove a post. Staff review and retention are separate
  outstanding requirements; the collection is not a moderation dashboard.
- Data Saver remains explicit: caption-only reports do not load media or
  mark a view. Isolated tests cover duplicate, denied, cancelled, stale
  account and server audience checks. No production report submitted.

### R80 — bounded message search by date

- In a direct conversation, Chat options → Search → Date; in a group,
  Find messages by date beside message search. Select a calendar date
  in the device timezone and explicitly request it. The separate
  read-only results list loads at most 60 messages with one live query
  of the selected chat's messages, constrained to the local start
  midnight inclusive and next local midnight exclusive. Exact stored
  Timestamp + document ID pagination supports earlier pages of dense days
  without fetching intervening days or appending old results. Local text
  and attachment-name search does not make additional backend queries.
- Confirmed snapshots only: cached/pending, permission errors, removed
  membership, account changes and a different date clear the panel or
  withhold results. Retractions are excluded and their payload discarded;
  device-hidden and cleared rows remain hidden including subsequent
  changes from other tabs. No media/file URLs or private attachment
  downloads, profile fetches, shared writes, message mutations or search
  result read receipts; the regular chat history is not modified.
- Rules and indexes unchanged: existing participant membership is enforced
  by Firestore; the active group thread closes on access loss. Exact
  date bounds, stored microsecond and equal-timestamp ID cursor, 60+7
  synthetic rows, denied outsider/unverified reads, live retraction,
  group removal, search filtering, close/back and scope isolation are
  covered by regression tests. This is opt-in per-date browsing/search,
  not whole-history indexing, global search, or a jump that loads every
  intervening message.

### R81 — top chat filters and WhatsApp-style presence line

- Henry requested My lists on the existing upper row, not a second row.
  Standard filters, synced private named lists and My lists now share a
  single horizontally scrollable top chat-filter row; selecting Groups
  does not remove the private list controls. The manager remains below
  the row only when opened. The app uses one bounded private-list
  subscription for the entire Chats tab, retaining current membership,
  archives, keys/revisions, list editing, and quick assignment. Closing
  or switching account invalidates the editor; no preference migration,
  shared data changes or new rules.
- Henry also requested online and last seen in the WhatsApp-style contact
  header. The status line beneath the contact display name is explicitly
  styled for mobile; typing has priority, then confirmed online or last
  seen time, and an established chat with no permitted/current status
  says last seen unavailable rather than inventing a timestamp. Existing
  default sharing/privacy, block rules, current-account verification
  and limited contact-only listener are retained. Cache/pending and
  old viewer/peer snapshots are rejected; no exposure for strangers
  or blocked contacts. Actual peer availability requires them to use
  Chater with sharing enabled, not their WhatsApp status.
- Integration tests assert one top row including existing named lists,
  group filter switching, controls and safe editor cancellation, one
  bound subscription, cache withholding, and contact presence rendering;
  hook tests cover viewer switch, block, cache/pending, permission loss
  and late callbacks. No new Firebase security rules.
- Screen recording regression: the full-screen group chat was nested in
  the animated tab panel, whose retained transform and will-change made
  fixed positioning relative to the tab rather than the viewport. The
  main header/navigation could cover parts of chat and the composer.
  Portal the group conversation to a stable sibling inside the app's
  account-switch boundary; keep the scrollable messages and composer
  separate, and ignore tab-swipe gestures originating in the group.
  Regression covers open/close, overlay placement and accessible
  message log/composer. No message or membership data changes.

### R82 — automatic crisp photo optimization, gallery, and invisible deletion
- Henry asked for automatic compression rather than selecting Smaller photo.
  Eligible ordinary still JPEGs are optimized locally and sequentially at
  high quality (92/88/84%, up to 2048px long edge, soft 1 MiB target).
  Retain a larger high-quality result if it is meaningfully smaller; do not
  aggressively shrink or re-encode still photos when no safe benefit exists.
  Small photos, motion/multi-image JPEGs, documents, PNG/WebP/GIF, audio and
  video retain original bytes. The selected original is not modified. The
  send queue reports the actual upload size; no required compression choice.
  An optional stop cancels remaining processing and keeps those originals.
- Full-screen attachment viewer browses confirmed, nondeleted, visible
  attachments across the loaded direct/group conversation or saved notes.
  Swipe left/right, previous/next buttons, keyboard arrows, and explicit
  Load older at the boundary; one authenticated item at a time, no
  neighboring downloads, revoke URLs/abort on navigation, close on deletion
  or access loss. Video/audio controls remain available; nonmedia documents
  show a safe file card and download action instead of executing attachments.
- Delete for everyone now removes the visible direct/group message bubble,
  including date divider when appropriate, with no deleted placeholder.
  Visible text exports also omit retracted rows. Database tombstones and
  existing retraction authorization/retention remain unchanged.

### R83 — Saved messages Back repair
- Reproduced Henry's exact issue on the live tester: four duplicate Saved
  messages sections stacked in one app root, even after pressing Back.
  SavedMessagesScreen and always-mounted ChaterCalls shared the identical
  account key as React siblings. Give each overlay its own namespaced
  stable identity to prevent orphaned DOM, retain owner isolation.
- Both toolbar and system Back close the current Saved messages screen;
  a nested attachment gallery consumes Back first, without also closing
  the parent. App history has an explicit Saved messages fallback.
- Regression: repeated open/close across same-account snapshots plus
  Android Back must leave exactly one overlay when opened and zero when
  closed. No changes to saved notes, attachments, calling or rules.

### R84 — real background message push and improved incoming-call alerts
- Opt in through Settings → Notifications → Enable message notifications.
  Calls and messages share the existing authenticated Web Push installation,
  but maintain independent switches. Existing call-only registrations remain
  call-only until the message opt-in; the last purpose off unsubscribes.
  Closed-app notifications need supported browser/OS permission (iPhone:
  installed Home Screen web app). No paid product or billing activated.
- Every confirmed direct/group send, media attachment, text forward and
  Moment reply invokes the exact committed message reference after the
  Firestore commit without delaying chat delivery. The Worker verifies
  Firebase ID token, fresh message, sender, actual recipient(s), current
  group membership and no retraction; arbitrary recipient/content input is
  never trusted. Group fan-out sorted immutable recipient list in batches
  of four, up to eight registered installations per recipient, at most 64
  batches, three concurrent client requests. D1 dedupe per message/recipient
  and 90 notification requests/account/minute protect the free tier.
- Recipient-only mute/block preferences sync from existing confirmed
  Firestore account preferences to the notification service, plus active
  local service-worker marker. Fail closed for missing/invalid prefs.
  Device registration uses independent call/message flags, strictly bound
  current owner and sequence. Generic encrypted notifications contain no
  message body, profile name or attachment, and no recipient delivery/device
  count is returned to message senders. Visible-app alerts remain separate.
  Background receipt never marks an account online.
- Calls request persistent notification, OS sound and vibration where allowed;
  the web app cannot force the native continuous ringtone or OS delivery.
  Sign-out/account switch/opt-out clear displayed Chater cards; stale
  call cards open neutrally rather than stale incoming-call mode.
- Additive D1 migration on existing chater-call-push preserves legacy call
  subscriptions and VAPID secret. Synthetic SQLite migration, Worker
  encrypted payload/decryption, participant authorization, duplicate,
  blocked/muted/membership and service-worker lifecycle checks; browser
  permission and physical receiving handset sound/vibration still require
  a real-device test. Push is best-effort; offline sender closure, browser
  policy, provider outage, rate limits or weak network may delay/prevent
  an alert without affecting actual chat delivery.

### R85 — installation and offline help
- Chater's existing logo now has 192px and 512px standard PNG icons,
  a separate padded 512px maskable icon, and a 180px Apple Touch icon.
  The manifest and page reference those assets, keeping the original brand.
- Settings → Help replaces the inert Help button. Capture the actual
  browser installation event early and offer Install app only when it is
  available; the single-use prompt is invoked only by a user's click.
  A browser prompt acceptance is not treated as proof of completion.
  Safari/iPad, Android and desktop receive concise manual instructions
  if native install is unavailable; actual browser installation is
  confirmed through standalone mode or an appinstalled event.
- Show a compact notice when the device reports offline, with connection
  information and a shortcut to Notifications in Help. A network-online
  signal is not a server health check, and no private messages or media
  are newly cached. The existing app shell remains offline-capable.
- Actual Android/iOS install, upgrade, offline data and notification
  delivery still require device QA.

### R86 — offline account startup and reconnect
- The early startup screen now consumes the same browser network-status
  signal as Help and the inbox. After the short branded splash, an
  unresolved offline startup says offline, retains Retry connection and
  explains that signing out is unnecessary. An online reading is not
  treated as proof that Firebase is reachable.
- When device connectivity returns while account initialization remains
  pending, re-arm the Firebase auth observer once per offline→online
  transition. Ignore stale callbacks from the previous attempt. Do not
  restart a successfully restored session or open it based on a timer,
  local cache, or network event.
- A transient verification reload failure on an unverified SDK account
  leaves private UI locked on the recoverable connection screen, instead
  of presenting a false generic signed-out state. Only successful SDK
  confirmation unlocks it; explicitly invalid/disabled credentials
  require fresh sign-in. No new private data is cached.
- Physical acceptance remains: cold-start previously signed-in installed
  Android while in airplane mode, record shell vs account recovery,
  restore data without signing out; verify real messages and calls
  separately. Synthetic deferred-observer and verification regressions
  exercise failure, reconnect, stale callbacks, and readiness.

### R87 — smaller first-load JavaScript
- Direct conversation, Groups and Saved messages now load on navigation
  instead of being bundled into startup. Their narrow Suspense/error
  boundaries leave the existing account shell, navigation, inbox and
  incoming WebRTC call listener eager and active. Full-screen loading
  and failed chunks provide Back; errors offer explicit refresh guidance
  rather than signing out or blanking the whole app. Owner-specific keys
  and group portals remain unchanged in intent.
- Reproducible build check (`tools/startup-bundle-report.mjs`, run as part
  of npm run build) confirms these three chunks are absent from the
  initial HTML preload path and present in the service-worker precache.
  Local baseline R86 initial JavaScript: 1,553,034 bytes, 423,223 gzip
  bytes. R87: 1,335,344 bytes, 360,859 gzip bytes, 14.7% less compressed
  critical JavaScript. This is a bundle measurement, not a claim that
  startup time or the entire installed PWA download is 14.7% smaller.
  All route code is still available for installation precaching; no
  private data is newly cached.
- Regression checks cover narrow loading/failure isolation, closing a
  pending overlay, account switch/run-to-run Saved messages identity,
  Android Back and explicitly loaded real conversation/group flows.
  Actual slower-network handset performance remains a physical test.

### R88 — scroll to bottom in conversations
- Henry requested a button for people who scroll far back into a chat.
  A 46px circular touch target with double down chevrons now
  appears in both direct and group message logs whenever the user is
  more than approximately 100px from the latest loaded messages, even
  if no new message has arrived. It is anchored just above the composer
  and follows its available height instead of covering growing input
  or attachment/reply controls. The WhatsApp-style overlapping top-left numeric badge uses Chater’s current accent color; 99+ for larger counts.
- An explicit tap scrolls only the current message log to its measured
  bottom, then hides if the actual position is near the latest. Manual
  scrolling back down also hides it. Search, starred/date-filtered
  views, media overlays and fatal history do not present a misleading
  shortcut. The button has a screen-reader label and keyboard focus
  outline. Existing history paging/read-presentation rules remain.
- Regressions simulate long direct/group message scroll positions
  without relying on an incoming message, verify exact end position,
  manual-return hiding and private scroller isolation. Confirmed new inbound rows beyond the last observed server timestamp/ID cursor increment the badge while away, including multi-message snapshots; older prepends, cache-only snapshots, duplicate IDs, pending/outgoing and hidden/retracted messages are excluded. Returning near the bottom clears the count.

### R89 — shared history protection during account closure
- Closing an account still requires its current password and now reads
  current group membership from the server before any media cleanup.
  Owners of groups with other participants must transfer ownership first.
  The account-action dialog cannot be dismissed while the operation is
  running through the normal close, backdrop, tab or Android Back actions.
- No account deletion enumerates or physically deletes shared direct
  conversation or message documents. Other participants retain their
  shared message records (owned media may be removed by the existing
  account cleanup). Both client behavior and Firestore deny shared
  physical deletions; regular sender-authorized retraction is unchanged.
- New direct sends require both profiles to exist; an absent account
  cannot receive new messages in an old shared thread. Shared records
  remain participant-only. The current device attempts notification
  revocation before auth deletion, and saved-session cleanup follows
  successful deletion rather than removing the saved slot on a failed
  preflight. Existing user-owned media and account settings cleanup stays.
- This is a scoped safety improvement, not a claim of atomic deletion
  across R2, Firestore and Auth, complete server-assisted multi-device
  revocation, retention compliance or a full production security audit.
  Destructive scenarios are tested only in an isolated emulator/mock.

### R90 — interrupted account-closure recovery
- The final Firestore transaction removes the profile and its verified current
  username reservation and records one private server-time closure marker.
  The marker is bound to the account and requires a recently authenticated,
  verified user. Clients cannot list, alter, or delete it. It prevents stale
  profile and username writes from restoring an already removed profile.
- If Firebase Auth deletion fails following that transaction, the closing
  account sees a dedicated password-confirmed finish screen instead of a
  non-actionable support message. Subsequent sign-in checks a missing profile
  for the marker before legacy metadata repair. Retry deletes the sign-in
  account without redoing media or shared-chat cleanup; sign out and resume
  later is available. Normal existing profiles require no extra startup read.
- Tests simulate an interrupted Auth deletion, a later session and denied
  shared physical deletion, closure-marker access and stale profile recreation.
  The marker is a minimal UID-keyed record, not a guarantee of full cross-service
  retention or revocation. A pre-R90 already-running client can still partly
  clear its own private data before a shared-delete denial; safeguarding that
  older path requires a worker-side compatible preflight protocol. No live
  destructive account operation is performed.

### R91 — private cross-device direct-chat read status
- Actual confirmed and visible inbound-message presentation and explicit
  Mark as read / Mark as unread now synchronize the owner's direct inbox
  state through the existing private inbox-preferences document. This is
  independent of recipient-facing read receipts: disabling receipts never
  disables the owner's private synchronization. Opening a chat, cache-only
  or pending rows, hidden media, and background surfaces remain insufficient.
- Owner-only server rules validate the paired read watermark and manual
  unread flag, prevent backward watermark writes, reject malformed or future
  values, and preserve unrelated organization fields. Same-device actions
  serialize; transactions avoid overwriting a newer remote position. A
  confirmed remote marker at the same or newer position updates the inbox;
  old remote snapshots cannot erase newer local presentation. Offline local
  use remains, with explicit manual failure guidance and a real visibility/
  reconnect-triggered retry for still-visible messages. Pre-existing local
  markers are not bulk-uploaded; opening/presenting or explicitly marking
  synchronizes the chosen chat. No new listener, history scan, paid service,
  or access to the peer's read status is introduced.
- This provides private direct-chat read/unread state across connected
  devices, not exact unseen-message counts or group-wide counters. Tests
  cover owner access, concurrent toggles, duplicate/stale state, pending
  snapshots, reconnect, and organization flag preservation.

### R92 — owner-controlled group detail permissions
- Group settings now show who can edit the group name and description.
  Existing and newly created groups default to admins only. The group
  owner can explicitly allow all current members to edit these two
  fields, then revoke the permission at any time. Other admins can
  still edit group details and posting rules, but cannot change this
  owner-controlled permission. Member editing never grants group photo,
  invitation, posting-policy, membership, or administration rights.
- The new optional boolean is validated by Firestore, is retained during
  unrelated updates, and cannot be removed or mixed with privileged
  mutations to bypass the owner-only policy. Former members and stale
  queued member updates after revocation are denied by current server
  state. The UI requires confirmed group access before writing and
  surfaces server rejection rather than claiming an offline save.
- Synthetic UI and isolated Firestore tests cover legacy defaults,
  owner grant/revocation, ordinary member edits, admin separation,
  denied privileged field changes, invalid values, and removed members.
  No production group is modified for acceptance testing.
- The numbered checklist now reflects automatic eligible photo
  optimization (R82) and Cloudflare R2 storage authorization (R28 onward);
  historical media and broader retention audits remain separate.

### R93 — forward individual private attachments
- Direct and group chat message actions now offer Forward for confirmed
  private attachments, including images, audio, video and documents.
  The picker shows filename, size and original caption and explicitly
  explains the private copy and data transfer. Nothing is transferred just
  by opening the picker or selecting a destination. One destination and
  one file per operation; multi-message forwarding remains separate.
- Verify the current authorized source and destination on the server;
  fetch the private file using the signed-in user's token; require exact
  size; then create an independent destination-bound R2 upload ticket and
  send that copy as a new forwarded message from the forwarding account.
  No original ticket, URL, author ID or source message reference leaks to
  the destination. Preserve the original bytes, filename and caption;
  no recompression or external storage service.
- Check current access again after download and before commit. Group
  membership must match the originally confirmed destination members,
  and the existing send transaction enforces current membership/posting
  permission. Observed source retraction/changed metadata or an account/view
  change stops a not-yet-committed operation. The source checks and new
  send are not one cross-conversation transaction; a completed new copy
  is an independent message, just like a normal new send.
- A confirmed upload is reused on retry; the deterministic message ID
  and exact recipient/file/forwarded marker protect against duplication
  after ambiguous response. Firestore still validates the forwarding
  account's fresh destination-specific ticket and forbids combining a
  forwarded message with an original reply/Moment reference. Existing
  source attachment authorization and upload limits remain unchanged
  (10 MiB/file); an abandoned upload is subject to the existing retention
  policy, not an automatic deletion of original media.
- Local UI and isolated rule tests only; no production contacts receive
  test files. Actual cross-device forwarding and performance on mobile
  networks remain handset QA.

### R94 — interruptible attachment forwarding
- The existing picker estimates the combined download and upload size before
  a new private copy is sent. It displays transfer status and a Stop transfer
  action while the file is being checked/downloaded/uploaded. No mandatory
  confirmation is added. A fresh send is not committed if cancelled during
  these phases; already copied files use the existing retry/retention policy.
- Once message commit begins, Stop is unavailable, including a same-picker
  retry after an ambiguous acknowledgement. This avoids implying a committed
  copy can be undone. A prepared copy is reused only for its bound destination;
  the picker explains that retry does not transfer the file again.
- Synthetic tests check identical bytes and captions for an already optimized
  JPEG and a 9 MiB nonpersonal text file, cancellation before commit, and a
  lost acknowledgement resulting in exactly one destination send. These are
  mock transport tests, not measured handset carrier performance. No real
  account content or pending upload is modified.

### R95 — faster message and Moment delivery after storage verification
- Dec 28 check: the live media and account-deletion Workers both use the
  original chater-media R2 bucket; its user-object listing is accessible.
  The live media, attachment and call-push health endpoints and Pages
  returned HTTP 200 from the cloud test environment. No storage bindings,
  billing, existing media or production user records were changed.
- Established server-confirmed direct conversations and confirmed groups
  send ordinary text and replies in a single atomic Firestore write batch,
  avoiding a separate transaction read. Existing rules enforce the
  message/preview pair, recipients, membership, posting rights, profiles
  and block state. First conversations, attachment tickets, and unavailable
  or uncertain membership retain the existing transaction path.
- The Moments composer automatically optimizes eligible ordinary JPEGs
  (up to the same safe 10 MiB decoder input as chat; >10 MiB photos,
  unsupported/motion JPEG, video, GIF, audio and other files retain the
  original). The existing 50 MiB Moment limit is validated before upload.
  A confirmed private R2 upload can be retried against the same owner/
  file/caption/Moment ID after an interrupted Firestore save, without
  transferring it again. The composer distinguishes preparation, upload,
  confirmation, pre-commit Stop and failure, and never claims publication
  until a confirmed server write or exact existing row.
- Synthetic tests and isolated rules cover optimized file size, unchanged
  video, cancellation, retry, lost acknowledgement, failed permission,
  actual atomic sends and the current membership/participant rules. No
  real contact receives test messages or a test Moment. Actual handset
  timing remains network dependent; no claim of guaranteed seconds.

- Deployment reproducibility: both initial R95 jobs stopped before any
  app build because the public npm registry returned 404 for newly
  resolved @typescript-eslint/scope-manager 8.78.0. The lockfile preserves
  the already-tested dependency graph (typescript-eslint 8.77.0, with
  the existing QR dependencies and Rollup override). Both CI workflows
  now use npm ci so the quality gate and deployment use the same exact
  dependency versions, rather than silently picking new ones each run.

### R96 — real Moment upload progress and stalled-network recovery
- The existing composer displays percentages from browser upload byte
  events only, without a fabricated timer or claiming completion at 100%.
  Storage still must acknowledge a correctly owned/matched private URL;
  publication still requires the confirmed Firestore write from R95.
- After 90 seconds with no additional bytes (including connection startup
  or a stalled storage response), the upload returns a concrete retry
  message. Each advancing byte event renews the inactivity deadline, so
  steady slow connections are not mistaken for stalled connections. The
  overall ten-minute transfer ceiling remains. No automatic upload retry
  or new storage request before the user explicitly retries.
- Stop cancels the active transfer, ignores late callbacks and cannot
  trigger a publication. Existing same-composer prepared copy reuse after
  database failure remains unchanged. Browsers without progress support
  retain the fetch path and do not display invented percentages.
- Synthetic XHR tests distinguish actual bytes, storage acknowledgement,
  bad object identity, abort, indeterminate length and stalled/slow
  transfers. No changes to Workers, security rules or existing media.
  This improves feedback and stalled-transfer recovery, not carrier
  throughput; actual Android/iOS speed remains handset QA.

### R97 — one concise Moment sharing indicator
- Henry requested removal of the second upload status bar and the wording
  “Uploading to storage”. Photo, text and layout publishers now show a
  single disabled action labelled “Sharing…” (with the actual percent
  during byte transfer); the duplicate status box is removed. The label
  has polite live announcement within the existing button. Stop before
  commit and actionable error notices remain, and the check icon appears
  only on the ready-to-share action. No storage, privacy, or send behavior
  changed. Tests exercise the actual composer with synthetic selected
  media and text, progress, stop, confirmation and retry.

- The call notification panel (including existing closed-app call opt-in,
  repair, and foreground missed-call preference) no longer renders on the
  Calls tab. It remains in You → Chat settings → Notifications beside
  other notification preferences. No setting is reset or changed, and
  incoming calls and missed-call alerts retain their existing behavior.
  A signed-in navigation regression checks exactly one panel in settings
  and none on Calls.

### R98 — reliable pending Moment confirmation
- Keep the exact R97 single Sharing action. After storage has acknowledged
  the file, the button explains when the device is offline or the server
  acknowledgement is taking longer than eight seconds. Neither condition
  is a failure or a timeout of the already queued Firestore write; the
  original promise remains active. Stop/close remain unavailable during
  final confirmation, no second upload or Moment ID is started, and no
  publication is claimed before server acknowledgement. The notice timer
  is removed when the operation settles or its account is abandoned.
- The Moment feed subscribes to metadata changes and excludes rows with
  pending local writes. A metadata-only acknowledgement can make the
  same row visible; a rejected optimistic row never appears as a shared
  Moment. Previously confirmed cached rows keep existing behavior.
- Mock transport tests hold the write after storage success, simulate
  acknowledgement, actual rejection, retry and account changes; the
  composer regression verifies one progress label and absent Stop
  during confirmation. An isolated emulator test disables Firestore
  networking, confirms a pending local row but no remote row, then
  reenables networking and checks exactly one acknowledged row.
  No production data, security rules or R2 bindings are modified.
- This improves honest recovery feedback, not the connection's speed.
  If the server remains unreachable, final confirmation stays pending;
  the app does not pretend to cancel it or claim persistence after a
  page reload. Actual Android/iOS carrier behavior remains handset QA.

### R99 — optional low-data outgoing video
- During a connected video call, Low-data video uses the negotiated video
  sender's actual WebRTC encoding parameters (W3C RTCRtpSender.setParameters).
  It limits the aggregate outgoing video payload to 240 kbit/s, preserving
  any tighter pre-existing per-encoding limit. No microphone, incoming video,
  new call, or media permission is changed. The original settings can be
  restored in the same call. This also applies to screen sharing on that
  same sender; image quality may be reduced.
- The control is opt-in per call, disabled during reconnect or camera
  operations, does not reopen a disabled camera, and reflects low-data mode
  only after the browser returns the applied limits. Unsupported/failed/
  unconfirmed setting changes explain the limitation and allow restoration
  where possible. No new signaling, storage, paid service or telemetry.
- Synthetic sender and component tests check limits and restoration,
  failed/ignored requests, duplicate taps, cleanup and the actual call
  control. The limit is a video payload cap, not a measured total data
  reduction or a guarantee of stable calls. Actual two-device video and
  weak-carrier reliability, TURN and ICE restart remain separate work.
  Reference: https://www.w3.org/TR/webrtc/#dom-rtcrtpsender-setparameters

### R100 — private synchronized group read status
- Groups now expose a private unread dot and a read/unread option in the
  group row. Confirmed unread groups also appear under Chats → Unread
  and have the dot in custom chat lists. One owner-only collection
  listener supplies read state across signed-in devices; no per-group
  history scans or new per-group listeners are needed.
- Confirmed visible latest group rows advance the private marker using
  actual foreground row intersection/hit-testing, independently of the
  user's peer-facing read-receipt preference. Menus, galleries, calls,
  scroll-away and hidden/retracted rows cannot mark it read. Explicit
  manual marks are private and transactions prevent a stale read position
  from overwriting a newer one. Account closure removes these private rows.
- New text/file group sends atomically record a sender marker bound to
  the actual new message ID and sender by Firestore rules; an older client
  can send without it, and mismatched legacy markers are treated as
  unknown. No migration scan or legacy guess. Current-member verified
  summary and confirmed private preference are required for the dot.
  This is a latest-message unread indicator, not an exact unseen-message
  counter; older-client sends, retracted previews, or an own latest
  message may have an earlier unread message behind them. Manual marking
  remains available for all confirmed current group memberships.
- Synthetic UI and state tests plus isolated Firestore rules test
  owner-only visibility, membership and account checks, old-client
  compatibility, forged sender denial, monotone markers and two-device
  private state. No production group message or preference is mutated.

### R101 — bounded, server-enforced invitation pacing
- Each administrator's direct group invitation is now one atomic write
  with a private, exact-invitation server-time pacing record. The same
  account must wait at least 10 seconds between direct invitations across
  all groups, recipients, devices and browser tabs. A standalone invite,
  fabricated/reset pacing record, multiple invitations sharing a record,
  or unauthorized send is denied by Firestore. Existing one-day
  re-invitation and block/member restrictions still apply. Users who need
  many legitimate invitees can share the existing revocable join link.
- Withdrawing a link join request still works immediately. Repeated
  withdrawal/reapplication using the same link has a two-minute
  server-enforced cooldown. A genuinely replaced link remains eligible
  immediately after withdrawing the old request. Existing 24-hour
  cooldown after an admin decline remains; the applicant sees retry
  eligibility and a local one-shot timer without additional polling.
- The direct invitation editor explains pacing, disables duplicate taps,
  waits for a confirmed commit, and allows manual retry after rejection.
  The pacing record is owner-private, cannot be reset while an account
  is active, and is removed with the account-closure transaction.
- Synthetic UI/batch tests and isolated emulator coverage exercise real
  rule authorization, cross-device/group pacing, forged/reset requests,
  pending and one-day resend protection, same-link cooldown, link
  replacement, and account-closure cleanup. Older cached clients must
  refresh to send new direct invitations; existing pending invites,
  responses, membership and other group operations remain unchanged.
- This reduces repeated invitation spam; it does not claim coordinated
  multi-account abuse detection, service-wide quotas, moderation audit
  or production handset testing.

### R102 — multiple text messages in a single forwarding picker
- In direct and group conversations, select Forward on a confirmed text
  message, then expand Select messages to choose up to five eligible
  loaded text messages in a bounded 21-message window around the original.
  Selection honors the visible chat/search and excludes pending, hidden,
  cleared, retracted and attachment rows. Send remains explicit, to one
  chosen destination. The preview and sequence follow chronological order.
- Each row is forwarded separately with its own stable preallocated ID
  and immutable Forwarded label. A transaction verifies the original
  message and current source membership, local visibility, destination
  participants or exact frozen group membership/posting permission.
  Destination message/preview commit together, including exact group
  sender origin; no source ID, original sender or quote metadata is
  included. Existing single private attachment workflow is unchanged.
- On a partial or ambiguous failure the dialog shows confirmed progress,
  locks the selection/destination and checks the exact prior message ID
  before retrying. No duplicate of an acknowledged or already committed
  row is sent within that picker. This is not an all-or-nothing batch:
  already committed rows remain sent, and reopening a new picker is a
  new intentional send. No claims of persistent retry after reload.
- Unit/component regressions cover selection, order, stale source,
  changed group recipients and lost acknowledgement; isolated Firestore
  verifies exact sequential writes, immutable forwarding label, replay
  without a duplicate and authorized preview. No new schema, settings,
  paid services, or production message sends. Forwarding mixed media or
  multiple files is still pending.

### R103 — keyboard navigation and reduced-motion chat accessibility
- Direct/group message actions, forwarding, date search, shared-media
  browser and nested attachment viewer contain Tab/Shift+Tab within their
  enabled visible controls. Opening moves keyboard focus to a meaningful
  control; closing restores the still-available opener, including after
  forwarding or nested gallery navigation. Escape closes message actions
  without invoking other shortcuts; existing busy/Back behavior is kept.
- The focus scope ignores independently managed dialogs, and cleanup does
  not steal focus from a newly opened dialog. React StrictMode replay
  preserves the initial opener. Attachment position is announced politely
  and focused message action buttons are fully visible.
- Explicit programmatic message jumps and direct chat autoscroll respect
  the system reduced-motion setting, instead of requesting smooth scroll
  despite the CSS preference. Existing touch gestures, appearance,
  authorization and messaging behavior are unchanged.
- Synthetic keyboard regressions cover both wrap directions, nested
  scopes, disabled/hidden controls, unrelated dialogs, opening/closing
  under StrictMode, new focus preservation and changing OS preference.
  This is targeted accessibility work, not a full screen-reader or
  physical-device accessibility audit.

### R104 — multiple private attachment forwards
- Open Forward on a loaded direct/group attachment and choose Select files.
  Up to five confirmed attachments are selectable in a bounded chronological
  21-file window. Hidden/retracted/pending/incompatible items are excluded.
  Aggregate download-plus-upload estimate is shown before explicit send;
  each file and caption is sent in chronological order as its own private copy.
- The picker freezes the destination and the exact group member set across
  all selected files. Before download, after download and before commit,
  each source row is checked against current server data and picker visibility.
  Upload pacing uses the existing 3.3-second spacing. No old ticket, sender
  or source message ID crosses into the destination.
- Progress distinguishes confirmed files from current download/upload/send.
  Stop is available before the current commit, including transfer pacing;
  committed rows are not undone. Retry retains its exact prepared private
  copy and checks its deterministic destination message ID after ambiguity,
  without repeating rows already confirmed. Closing/reopening is a new
  intentional forwarding session, not persistent retry across reload.
- Synthetic component and transport tests exercise selection, maximum
  window, paired copies, pacing, changed visibility/membership, precommit
  cancellation and lost second acknowledgement. No new schema, rules,
  paid services, or real test message. Mixed text-and-file selection and
  real carrier device tests remain pending.

### R105 — private direct-chat clear sync
- Clear chat explicitly confirms an account-wide private view cutoff. A
  server transaction updates only the existing owner-private inbox preference;
  the authoritative server time is confirmed before reporting success. No
  shared conversation, message, attachment, or peer receipt is deleted or
  altered. Offline failures do not queue an unexpected later clear.
- A connected conversation listens to its private cutoff; the existing
  inbox preference listener hides stale previews and unread dots without
  reloading the entire inbox. Newer messages remain visible. Search,
  export, gallery, replies and action selections respect the clear floor.
- Newly confirmed local caches include the owner ID, preventing a clear
  action from affecting the other saved account on the same device. Legacy
  device-wide cutoffs cannot be attributed safely; retain their existing
  local visibility floor but never sync them to either account. Confirmed
  remote cutoffs never rewind the cached local floor.
- Firestore rules restrict the cutoff to the verified owner, require server
  time for changes and preserve it on unrelated inbox preference updates.
  Synthetic tests cover local account isolation, offline failure, live
  confirmed preview removal, new messages and exact owner-only rules.
  Connected synchronization is not instantaneous when another device is
  offline; individual Delete for me markers still need cross-device sync.

### R106 — account-private individual Delete for me sync
- New Delete for me actions in direct and group chats hide immediately on
  this device. A verified server transaction appends exactly one existing
  message ID to an owner-only thread record, independently of peer history,
  delivery/read receipts, or shared deletion. Multiple devices merge IDs
  without dropping existing markers. A failed write keeps the local hide
  and an explicit retry option; no automatic bulk migration of legacy hides.
- Server rules verify current membership, actual message existence and
  exact append-only updates. Each thread stores up to 1,000 private marker
  IDs; beyond that, hiding remains device-local and the sync limit is shown.
  Account cleanup deletes the owner's flat marker records and pending
  local sync requests without touching any shared history.
- Connected open conversations, date search, export, attachment browsing
  and message action selections respect confirmed markers. The inbox/group
  list suppresses a hidden latest-message preview and unread marker, rather
  than loading older messages to replace it. Later messages still appear.
  Physical multi-device QA and legacy local hide migration remain separate.

### R107 — bounded search across all chat dates
- Direct Search → History and group Search message history offer a specific
  date or all dates, with an optional text or file-name keyword. An explicit
  keyword search visits at most three 60-document pages, newest first, and
  stops at the first page containing visible matches. Find earlier matches
  starts another bounded scan; no-keyword browsing remains one page at a time.
- Only one authorized live query is open; exact stored Timestamp/document ID
  cursors advance between pages, with no accumulation of stale content or
  entire history downloads. Stop search, changing the period, closing the
  panel, access loss, query errors and keyword edits stop automatic scanning.
  Pending snapshots never advance; cached snapshots are not displayed.
- Existing hidden and cleared history, retractions and membership fences
  apply; no attachment bytes, read receipts, message writes or indexing.
  Matches on skipped earlier pages may change as other devices edit them;
  restart to search the newest state. This is not global indexed search.

### R108 — stable selected group mentions
- Selecting a member from @ suggestions binds the exact sent handle to the
  original account UID, with up to three distinct selected users per message
  or first attachment caption. Removing the token clears the draft binding.
  The group message write verifies the actual current member set and the
  server checks the live username claim and standalone text token.
- Old mentions no longer inherit somebody else's identity after a username
  change. Confirmed stored bindings render the original spelling, with own
  mention emphasis only for the originally selected current member. Legacy
  unbound text, manually typed unselected handles, forwards and edits remain
  plain text; editing removes links rather than redirecting them. Older
  clients that edit without removing metadata are rendered unbound by R108.
- No new notification, profile visibility, or message-read behavior; mention
  alerts and physical cross-device verification remain pending. No historical
  username resolution is attempted for unbound text.

### R109 — owner-controlled group pinning
- Group settings now separates who can edit details from who can pin,
  replace or unpin a message for everyone. Existing groups remain admin-only
  by default. Only the active owner may enable or revoke member pinning;
  this does not grant posting, deletion, invitation or moderation privileges.
- Membership, permission and current shared pointer are rechecked in a
  transaction; Firestore independently enforces current rights, exact
  existing message pointer and owner-only permission changes. A stale
  action after revocation or removal is denied; old clients still work
  with their original admin-only UI.
- The current 51-item roadmap is now linked from README, distinct from the
  historical 236-task tracker, with scoped implementation and QA separated.

### R110 — real voice and standalone audio Moments
- The Voice composer now uses the existing private voice recorder. It
  requests permission only after Start recording, supports pause/resume
  and explicit finish-to-preview, releases the microphone on cancel/close,
  and requires Use recording followed by a separate Share Moment action.
  The recording remains device-local until sharing; the same File reference
  is retained for a retry. Recorded audio is limited by the existing
  five-minute and 10 MiB recorder safeguards.
- Music now chooses a supported, user-provided standalone audio file,
  with a playable local preview and optional caption. It does not fetch,
  synthesize, or mix music with photos. Gallery audio also has a proper
  audio player rather than a broken image. Gallery, Music and Voice keep
  independent captions/drafts; original photos and audio bytes are retained.
- Existing private R2 audience, Firestore ownership, expiry, exact-ID retry,
  upload progress and Data Saver playback apply without backend deployment
  or rule changes. The viewer's audio controls sit above story tap targets
  and do not trigger navigation gestures. Actual microphone/codec playback
  on physical Android/iOS devices remains pending.

### R111 — private group mention push
- The existing authenticated message Worker reads selected mention bindings
  only from the committed Firestore group message. Edited, forwarded,
  retracted, malformed and unbound handles never generate mention alerts.
  UID bindings remain stable across username changes, and only current
  recipients can receive the alert. No request-supplied targets are accepted.
- A selected recipient receives one generic group mention notification;
  others receive the normal message alert. Existing per-device message
  opt-in, current group membership, mute/block, deduplication, rate caps,
  expiry and active-account service-worker checks remain in force. No group
  names, message text, or handles enter the notification. Foreground apps
  continue using existing message alerts. No D1 or Firestore schema change.
- Older service workers still display a generic message alert; the new
  service worker distinguishes a mention and opens Chater neutrally. Actual
  Android/iOS closed-app delivery remains physical-device QA.


### R112 — local photo editing for Moments

- In the existing gallery/camera draft, ordinary still JPEGs up to 10 MiB
  get rotate-left/right, full image, centered square, centered portrait 4:5
  and reset controls. Only edits requested by the user create a new JPEG.
  The original stays untouched; each edit uses the original rather than a
  previously encoded preview, with bounded source dimensions and high-quality
  output up to 2048 pixels on the long edge. The edited preview represents
  actual encoded bytes, and no additional lossy conversion occurs at publish.
- Existing photo optimization remains for unedited images. Unsupported or
  motion JPEGs fail locally rather than flattening embedded content; cancel,
  errors, replacement and account changes preserve the previous draft or
  dispose of it safely. No upload until Share Moment; the existing private
  R2, audience and expiry flow and retry identity are unchanged.
- Caption is retained, one Sharing indicator remains. Photo editing stays
  scoped to JPEG (not animated images, video, arbitrary crop or audio mixing).
  Physical Android/iOS camera/gallery testing remains pending. Roadmap #17
  remains partial, 46 items partial/open/QA.

### R113 — repair message sending in older groups

- Confirmed a pre-upgrade production group still used the historical
  `onlyAdminsCanSend`, sender-only latest-message metadata and prior avatar
  fields, with no canonical `adminOnly` or `lastMessageId`. The modern
  validation rejected a legitimate message and its atomic group-summary
  write. Other inspected group documents already used the modern shape.
- Existing legacy metadata is retained, read-only for clients. Only existing
  legacy groups have a compatibility update path; new groups must satisfy
  the original strict canonical schema. The old administrator-only flag
  remains authoritative until an administrator deliberately sets modern
  `adminOnly`. All current member/recipient, reply, attachment, mention,
  admin, exact new-message and server-time protections remain enforced.
- Group composer, forwarding and other posting checks use the same effective
  policy; an unknown/malformed setting fails closed. The first successful
  send creates the ordinary modern latest-message pointer and origin; old
  history and group photo metadata remain intact. Legacy groups cannot take
  the empty-group hard-delete branch. No production messages were sent.
- Group attachment tickets and the existing private R2 upload Worker now
  resolve the same effective posting policy before accepting a file, including
  legacy groups and administrator changes. No bucket, billing, storage
  binding, or historical file is changed.

### R114 — safe retry for group text messages

- Keep one stable, in-memory group-text send reference per exact draft, reply,
  selected mention bindings and original member set. The normal confirmed
  group send is still one atomic batch without a preliminary read.
- After an interrupted confirmation, explicitly pressing Send again checks the
  original reference in a server transaction. If committed, acknowledge it
  without writing either message or preview again. If absent, only create it
  at the same ID with the same current recipient set and posting permission.
  A conflicting row, changed membership, removal, revoked posting permission
  or cancellation fails closed. Edited/retracted committed copies are never
  resurrected. Best-effort push continues using the same committed ID.
- The draft remains until actual confirmation. The retry guarantee is scoped
  to the same open group thread; no message text or send session is persisted
  across browser reload or account switches. No automatic offline/background
  sending or production test messages. No rule or Worker changes.

### R115 — safe retry for private text messages

- Retains one exact in-memory send reference for the open direct thread,
  sender, recipient, text and reply target. Established first sends retain the
  read-free atomic batch; the first new conversation still uses an atomic
  transaction with no prohibited read of a child under a missing parent.
- An explicit retry checks the original server reference once the parent
  exists. A matching committed message is acknowledged without writing it or
  replacing a newer preview; if absent, the retry writes the same reference.
  A missing previously observed parent, wrong participants, conflicting
  reference, edit/retraction or cancellation cannot resurrect or duplicate
  the original. Existing Firestore creation and block rules remain authoritative.
- Keeps the draft until confirmation; no cross-account or cross-reload send
  session or automatic background retries. Attachment sending is unchanged.

### R116 — remove unnecessary mobile account startup work

- Henry reported the recurring “Connecting to your account” screen on Android.
  The installed Firebase SDK's default browser getAuth includes a popup/redirect
  resolver that proactively opens an auth-domain iframe on mobile and Safari
  before restoring the persisted account. Chater uses email/password, not popup
  or redirect sign-in. Firebase documents how to avoid that unnecessary work:
  https://firebase.google.com/docs/auth/web/custom-dependencies
- The active app and three saved-account slots now initialize Auth with the
  same IndexedDB, localStorage and sessionStorage persistence preference
  order and exact app identifiers, without the unused resolver. The Firebase
  SDK still owns session restoration, verification, token refresh and
  invalidation. No storage clearing, password handling, synthetic identity
  or Firestore permissions changed.
- The existing recovery screen still truthfully locks private UI while the SDK
  is unresolved. An actual transient error while online and visible gets at
  most two automatic retries (3 and 9 seconds); offline reconnect/manual
  retry remain available. A pending SDK initialization is not restarted in a
  loop. This removes a documented avoidable mobile delay; live handset speed
  on Henry's network still requires physical verification.

### R117 — keyboard access to invitation, reporting and Moment privacy

- The group invitation, private group-message report and Moment privacy
  dialogs now use the existing scoped modal focus management. Focus enters
  the relevant control, Tab stays inside the dialog, Escape closes it
  without submitting, and closing restores the available opener.
- The report form retains its existing non-cancellable pending submission
  and locks the selected reason until completion; Escape does not bypass
  that state. Invitation and Moment privacy keep their existing close
  behavior even during network requests. No membership, privacy or
  reporting write is triggered by opening or closing a keyboard dialog.
- Regression tests cover keyboard entry, forward/reverse wrapping, Escape,
  and pending report protection. Physical assistive-technology QA remains.

### R118 — explicit recent private-chat history export

- Chat options → More → Export recent history (up to 300) downloads a
  chronological, text-only snapshot of the newest 300 message rows,
  independent of what the conversation has loaded. The 301st row detects a
  truncated history; the file and completion notice explain that limit.
  The original quick export of currently loaded messages remains available.
- No automatic reads or persistent history cache: one explicit ordered,
  server-confirmed bounded query plus three confirmed documents for access
  and the user's hidden-message and clear-history preferences. Current
  device-local hide/clear floors, known deletions/retractions and the exact
  participant pair are applied before download. Pending or unconfirmed
  snapshots, invalid privacy data and lost access fail closed. A closed
  thread, changed account or blocked chat cannot finish a stale export.
- The report contains text and sanitized attachment filenames only, not
  private attachment tickets, media contents or storage URLs. This is an
  ordinary local plaintext export, not encrypted backup or restoration.
  The snapshot reflects the server query time, not a transactional lock on
  subsequent message changes. Keep downloaded text private.
- Regression tests cover the 301-row cap, clear/hidden state, wrong
  participants, retractions, pending/cached rows, cancellation and actual
  older unloaded export through the chat menu. No security rules, backend
  or production data changed. Full unbounded export and backups remain.


### R119 — adjustable local Moment photo framing

- For ordinary still JPEG photos in Moments, the existing rotation and
  full/square/portrait crop choices now include wide 16:9 plus adjustable
  zoom from 100% to 300% and horizontal/vertical positioning. Apply framing
  prepares the actual cropped preview from the untouched original. Editing
  never uploads data; changing a slider does not re-encode on every tick.
- Unapplied adjustments prevent accidentally sharing the old frame. Apply
  or discard them; choose Reset to restore the exact source file. Changing
  aspect ratio or rotating recenters framing. Caption and selected preview
  bytes are retained when sharing/retrying. While preparation is active
  the existing cancellation and stale-result protection remain in effect.
- Crops stay inside the rotated source, maintain the selected aspect ratio
  to pixel rounding, do not intentionally upscale, and use the same bounded
  JPEG decode/encode safeguards. Tests exercise edge positions, rotated
  crop, wide aspect ratio, invalid framing, explicit apply/discard/reset
  and keeping edits local. Video editing, arbitrary aspect ratios and
  physical handset QA remain; no data model, storage or backend changes.
- Interaction benchmark: [WhatsApp's Android photo/video editing guide](https://faq.whatsapp.com/812276063311533/?cms_platform=android) describes crop and rotate followed by explicit completion. Chater uses keyboard-accessible framing sliders and explicit Apply, rather than duplicating a native touch-only editor.


### R120 — private group report status and safer review

- A current group member can long-press another member's available message,
  open Report message and select Check my report status. Chater reads only
  that reporter's deterministic report document from the server, not a
  list of other reports. A matching confirmed record shows awaiting review,
  reviewed or dismissed, with an explicit refresh. A previously confirmed
  report disables duplicate submission. A rejected duplicate submission
  also checks its exact existing report instead of suggesting failure.
- An absent, denied, cached, pending or mismatched result cannot establish a
  report decision. No automatic report reads, new permissions, persistent
  report cache, new database fields or background polling are introduced.
  Closing/unmounting invalidates outstanding report checks. A report
  decision does not itself remove a message or member.
- Administrator report pages now hide report content and invalidate pending
  previews and confirmations when server confirmation is lost. Group
  membership, confirmed group state and administrator status gate the
  report interface; review still relies on the existing server security
  rules for authorization. No changes to those rules or Worker code.
- Tests cover confirmed status, exact reporter identity, cached and
  outstanding writes, duplicate rejection, stale preview results and
  existing report/moderation controls. Private report history independent
  of the original available message, platform-wide reporting/moderation,
  and physical device acceptance remain.


### R121 — explicit recent group history export

- Group settings adds Export recent group history (up to 300). An explicit
  ordered server query fetches the newest 300 message rows with a 301st
  sentinel to detect truncation; text is written chronologically. Older
  rows may be included without scrolling to load them. The existing
  visible-only export remains available.
- Both group export paths verify the current group member list and the
  signed-in member's private hide record on the server. Current local
  hides, queued hides, known missing rows and currently retracted or
  pending messages are excluded. A closed settings panel, changed account,
  lost confirmed membership/history or invalid server data cancels or
  blocks the download. The file is a bounded confirmed snapshot, not an
  atomic guarantee about subsequent edits.
- Text-only local export preserves the existing anonymous label for
  former/unknown members, a generic filename and attachment placeholders
  without filenames, tickets, storage links, or media. No automatic history
  scan, new access rights, storage reads of attachments, backend or security
  rule changes. Tests cover query bounds, privacy checks, permission loss,
  older unloaded rows and cancellation through the actual Group settings
  entry point. Full-history export, encrypted backups and physical QA remain.


### R122 — shared attachment storage review

- Both private and group chats' existing Media, links, and docs browser
  has a Storage tab showing the recorded sizes of visible loaded message
  attachments. Photos, videos, audio and documents have separate counts and
  known-byte totals, with missing/zero/invalid sizes explicitly unknown.
  Counts describe message attachment references, not unique stored objects,
  cloud quota, bytes reclaimable, or complete account history.
- Review largest files first across types, filter by file category or search
  name/sender, expand 24 rows at a time, and jump to the original message
  using existing controls. Explicit Load older messages remains available;
  review uses only metadata from the current visible message selection.
  No file download, scan, write, deletion, storage access or new permissions
  is triggered by opening the Storage tab. Existing private preview is
  still explicit. Pending/retracted and locally hidden messages are excluded.
- Tests cover known/unknown sizes, invalid metadata, category separation,
  largest-first ordering, bounded paging, filtering, explicit older history
  loading, retraction and removal from the visible input, and avoiding
  preview requests until explicitly selected. Account-wide authoritative
  storage quota and trusted cleanup remain separate tasks.


### R123 — timed quiet message alerts

- Chat settings → Notifications → Message notifications → Quiet message
  alerts offers one or eight hours, with a visible end time and Resume
  normal message alerts. It applies to this device and account only and
  expires automatically. It does not change subscriptions, messages,
  unread counts, individual mutes, incoming voice/video calls, missed call
  notices, Moments or event reminders.
- Direct/group foreground alert eligibility is suppressed while quiet;
  subscription and confirmed membership/peer feeds continue. Activating
  quiet invalidates any outstanding alert verification so it cannot replay
  if the user resumes early. Background direct/group/mention notifications
  remain visible with silent:true and no vibration request while quiet;
  normal notification options resume at expiry. The device/browser still
  controls OS-level sound and delivery.
- One validated account-specific expiry record in existing private
  CacheStorage is separate from the active subscription owner; registration,
  sign-out and a different account cannot overwrite it. Same-origin tabs
  refresh via change events and focus; no network request or new backend
  field. The service worker rechecks the owner, block/mute preferences and
  expiration before displaying a message alert after quiet lookup. Calls
  retain their existing notification style. No Worker/Firebase rule changes.
- Tests cover duration, account isolation, storage failure, merged
  preferences, no stale foreground banners, quiet/normal message and
  mention options, expired/malformed/wrong recipient records, account
  switch during lookup, and unchanged incoming call vibration request.
  Physical PWA/OS sound and cross-device QA remain.


### R124 — local call connection quality and bounded recovery

- Connected direct voice/video calls can show “Connection may be weak”
  after consecutive local WebRTC stats samples detect sustained high RTT on
  the selected succeeded pair (or a sole nominated succeeded pair) or
  high interval inbound RTP packet loss. No warning from missing,
  ambiguous, stale or tiny samples alone; two normal samples clear it.
  This is a local heuristic, not a guarantee of quality or network speed.
  Video callers can try the existing Low-data video control or camera off;
  no automatic media setting changes.
- Five-second bounded sampling, one outstanding read, only on a connected
  active call. No content, endpoint or candidate address is stored or sent.
  Hidden page, replaced connection, closed/ended session and stale readings
  clear or invalidate the local warning. A browser without stats keeps
  existing call controls. No new permissions, network requests, schema,
  rules or Workers.
- Passive recovery is still a maximum 15-second grace after an established
  call disconnects. Repeated disconnected events cannot extend the same
  deadline, an actual reconnect cancels it, and a later disconnect gets
  its own window. Initial connection setup keeps its existing separate
  timeout. This is not an ICE restart or a TURN relay.
- Automated tests cover selected pair, reset/invalid counters, packet
  loss intervals, consecutive evidence, one in-flight stats request,
  stale results on peer replacement, live warning/recovery and fixed
  disconnect deadline. Actual device quality/weak-network and relay
  acceptance remain pending.

### R125 — explicit private/group unread message count checks

- Chats and Groups offer Unread details in conversation/read options.
  Check count reads at most 101 records (100 plus one lookahead) once on
  explicit request, not automatically at startup or on each inbox row.
  Reports the number of validated inbound messages newer than the private
  account read watermark and device-local clear/read floors, excluding
  own, retracted and remotely/locally hidden records, including pending hides.
  Group records must actually identify the account as a recipient; unknown
  legacy recipients or a capped result are labeled incomplete, not exact.
- Verify current membership/participants, private read state and hide
  documents before and after the bounded server query; reject cached,
  pending, changed or malformed state. Check is not a transactionally
  consistent snapshot across concurrent changes, so label it as a check at
  that time; allow explicit refresh. Manual mark-unread is shown separately.
- No receipt, message, account preference or database schema is written;
  no attachment data downloaded. No new listener or background scan.
  Account/target changes or closing invalidate pending results.
- Continuous exact inbox counts, complete unread filter beyond the latest
  summary, and multi-device physical acceptance are still pending.
  #8 remains partial, with 46 consolidated tasks partial/open/QA-pending.

### R126 — on-demand connection diagnostics

- Chat settings > Help > Connection > Check connection performs at most
  one explicit own-profile server read for a verified account and three
  concurrent, fixed public health GETs for R2 media/Moments, private
  attachment service and notification Worker. No transmitted credentials
  to public health endpoints, cookies, referrer, message or media content,
  no writes, app startup probes, automatic loop or new backend resources.
- Strict bounded JSON and expected service/configuration fields, eight
  seconds maximum wait, cancellation/abort, single-flight Firebase read
  per account (SDK read cannot itself be cancelled), no raw response or
  errors shown. A failed check is unconfirmed, not necessarily a server
  outage. A successful response is only basic reachability/configuration,
  not actual file upload, realtime message/call/push delivery or OS
  permission. Sign-in/profile check is skipped without verified identity.
- Results are local snapshots with check time, clear on disconnect and
  leave/account switch; no analytics added and no private history read.
  Actual physical network/device end-to-end QA and automated monitoring
  remain; #40 partial and 46 consolidated entries remain outstanding.

### R127 — recent group administrator activity

- In Group settings, current confirmed administrators can explicitly Load
  recent activity: recent approved/declined link-join decisions, reviewed/
  dismissed reports, published announcements and archived announcements.
  Existing rule-authorized documents provide real server-stamped actor and
  time. Four bounded collection queries, maximum 20 source records each,
  no polling, additional indexes or schema/rules/Worker changes.
- Server-confirm current group membership and admin role before and after
  the queries; reject cache, pending, invalid or unauthorized records and
  hide results when the group list/history confirmation or admin role is
  lost, on account/group change or close. No report content/reasons,
  invitation codes, private tokens or announcement bodies displayed or
  retained by the view. Current member names come from existing directory;
  former/unavailable members and applicants are anonymized, without extra
  user profile requests.
- The merged timeline is a bounded snapshot, not a permanent audit ledger.
  A join request may be replaced by the requester after the permitted
  cooldown, older rows may be omitted, and ownership, role, removal and
  permission changes are not independently logged yet. No action taken on
  real groups during tests; #12 remains partial, 46 items outstanding.
- Local isolated Firestore emulator regression used the unchanged production
  rules: real rule-accepted decline, report review, announcement creation
  and archive; all four exact ordered queries with limit 20 succeeded for
  current admin. Rule checks denied limit 21, outsiders, unverified and
  unauthenticated users; ordinary members and demoted admins could not list
  private join decisions or reports. No production rule publication needed.

### R128 — photo layout editor and exact preview

- Moments > Layout accepts two to four JPG, PNG or WebP photos, each
  up to 10 MB. Reorder or remove photos, choose stacked or side-by-side
  for two, and use a full-width top photo with two below for three.
  Four use a balanced grid. The images are center-cropped into a
  1080 × 1350 still composition, not animated.
- Explicit Preview layout renders locally; a caption up to 180 characters
  can be added before sharing. The exact prepared high-quality JPEG is
  shared and reused for retry, without another automatic re-encode.
  Changing order or arrangement invalidates the preview. Invalid selections
  preserve previous photos; cancel/close stops or invalidates rendering.
- Sequential bounded decode with release after each photo, ordinary still
  JPEG header checking, decoded-pixel guard, cancellation/late-resource
  cleanup, bounded encoding, and canvas cleanup. No upload until explicit
  Share, no new backend or rule changes, and original files unchanged.
- #17 remains partial; 46 consolidated entries outstanding. Real handset
  photo selection/preview/upload QA and richer video editing remain.

### R129 — opt-in private on-device message translation

- Confirmed, visible, non-retracted text messages and media captions in
  private/group chats have a Translate message action. Choose source and
  target languages; explicitly check whether the browser supports that
  pair. If a pack is required, a separate explicit download-and-translate
  button explains data/storage use. Unsupported browsers/devices and
  unavailable language pairs have an honest fallback notice, not a fake
  translation or a server-based translation.
- Uses the built-in Translator API only; no third-party HTTP requests,
  remote AI credentials, automatic translation, persistent translation
  storage, original edits, forwarding or message sends. Language options
  are candidates, not a guarantee of support (including Igbo/Yoruba/Hausa).
  Reference: https://developer.chrome.com/docs/ai/translator-api.
- Bounded operation time, cancellable one-at-a-time request, browser quota
  check when exposed, download progress, release of the browser translator,
  no stale result on close, change or cancellation. Result is explicitly
  labeled machine-generated, uses target language/direction for accessibility.
- Actual selected text must remain exactly the same, server-confirmed and
  visible. Retraction/edit/hide/access or account/thread loss closes the
  modal; Android Back and keyboard focus supported; read receipts suppressed
  while translation covers the thread. No new Firebase rules, workers or
  data writes. Tests use synthetic translated content and API stubs; actual
  language pack availability and real translation device QA remain.
- #41 partial; voice-note transcription and real device/translation testing
  remain. 46 consolidated items remain outstanding.

### R130 — encrypted local chat text archives

- Private chat > More > Export encrypted archive and Group settings >
  Export encrypted archive use the existing up-to-300-row server-confirmed
  recent history pipeline, checking current participants/membership and
  private hidden/clear state. Separate matching passphrase (16–256
  characters) required before fetch/encryption. Original messages and
  stored media are not changed; no media or storage URLs exported.
- Web Crypto PBKDF2-HMAC-SHA256, fixed 600,000 rounds, random 16-byte salt,
  nonextractable AES-256-GCM key, random 12-byte IV, 128-bit tag and
  authenticated immutable version header. Binary v1 CHATBK01 format,
  5 MiB plaintext cap and generic filename chater-history.chaterbackup.
  Authenticated decryption rejects wrong password, changed header or
  ciphertext, malformed/oversize files. User-chosen passphrase strength
  matters; no recovery by Chater. See OWASP Password Storage Cheat Sheet
  and MDN Web Crypto AES-GCM/PBKDF2 documentation. No password, plaintext
  export, key, or archive stored by Chater or sent to another service.
- Changes to confirmed access, loaded messages or local privacy state
  while encrypting cancel the download; closing, Android Back or account
  change invalidates work. Web Crypto itself cannot be interrupted once
  running, but a cancelled result cannot be downloaded. Snapshot is not
  a transactionally consistent full account history; older/unloaded
  excluded rows and attachments are not backed up.
- Chat settings > Help > Encrypted chat archives > Open encrypted archive
  reads the chosen file locally, only unlocks after explicit passphrase,
  and presents escaped text in a read-only viewer, cleared on close.
  No message inserts, synchronization, default backup service, E2EE or
  independent cryptographic audit claimed. Actual standard Web Crypto
  round-trip and tampering/wrong-password regressions are tested, plus
  synthetic authorized history/permission and dialog flows. #33 partial;
  full backup and live-chat restoration remain; 46 entries outstanding.

## Release 131 — first multilingual interface (English / French)

- Chat settings > Interface language offers English and Français, applied immediately
  without a reload, network service, account write, browser translation request,
  or message/username/custom-list-name transformation. Preference is local to
  this browser/device, shared across accounts using that device, and follows
  same-origin storage events. Unknown values fall back to English; blocked
  storage allows a session-only selection with an honest save warning.
- Typed, static dictionary translates the mobile/desktop navigation, inbox
  filters, saved-message entry, empty/loading inbox, preview prefixes and
  organization controls, common search and profile shortcuts, offline status,
  and main settings labels. Internal tab/filter IDs remain English stable keys.
  French inbox date strings use Intl formatting. Source messages, user
  names and custom lists retain their original text; translated labels identify
  their language independently of untranslated sections.
- This is scoped localization, not a fully translated application. Main
  conversation, calls, Groups, Moments, detailed settings, authentication,
  security and service-generated errors retain their existing English strings
  where not translated. The selector explicitly discloses coverage; English
  can be selected at any time. No production database, Worker or rules changes.
- Regression coverage: preference validation/failed storage/persistence,
  shell tab/filter state while changing language and same-origin updates;
  synthetic signed-in inbox preserves name and message text that matches
  dictionary labels, localized actions resolve the same stable user UID.
  #42 partial; full language packs, additional languages and physical QA remain.

## Release 132 — recover group text drafts and interrupted sends after reload

- A confirmed current group member's text draft is saved to this browser tab's
  sessionStorage (not a server or other account), restored only after confirmed
  membership and history. No typing signal or automatic send on restore.
  Draft text only; reply targets, mention bindings and local files are not
  restored. Group/account scope, seven-day validity, 4,000-character text limit
  and up to 40 entries per account. Confirmed group-list removal and account
  deletion clear the corresponding records in this tab.
- Before an eligible plain-text send in a confirmed group, save the exact
  generated Firestore message ID, original recipient membership snapshot and
  normalized text, replacing the draft. On re-entry/reload, lock the recovered
  text and attachment/reply controls until the member explicitly presses
  Check or retry or discards the local recovery. The restored session always
  checks the prior exact ID transactionally before writing anything; an
  already committed row cannot be recreated or replace a newer summary.
  A missing row is written at the same ID only with the original recipient
  set and current posting permissions. Edited/deleted or mismatched references
  preserve prior retry safeguards. Discard does not delete a sent message.
- No automatic background send, no media or reply/selected-mention recovery,
  no cross-device durable queue. Session storage may be lost on closing the
  tab, clearing site data or expiry; storage failure leaves in-thread retry
  with an explicit keep-open notice. Restored content never enters another
  user's group or unconfirmed membership. Existing Firebase rules unchanged.
- Regression tests cover validation, expiry, bounds, owner isolation,
  membership cleanup, same-ID transaction and changed member refusal,
  synthetic UI unsent draft re-entry and interrupted committed-row recovery.
  #43 partial; direct cross-reload retry, durable offline queue and background
  synchronization remain.

## Release 133 — recover interrupted private plain-text messages

- Existing ordinary private drafts remain device-local. Before a verified
  private conversation's eligible plain-text send (no reply, edit or local
  attachment), remove the old draft and record the exact generated message
  ID, normalized text and whether the conversation parent was already seen
  in this tab's sessionStorage. Owner/peer key, seven-day retention,
  4,000-character limit, 40 entries per account, strict validation and
  immutable unresolved identity. A previously observed parent cannot be
  downgraded. Recovered data is not shown until history access is confirmed
  or the initial no-message state is established, and not in a blocked chat.
- On re-entry/reload, the composer locks its text, file, reply and edit
  controls; explicitly Check or retry the exact original reference or
  Discard recovery (local record only, no server deletion). No automatic
  send or typing signal. The restored send always uses a transaction to
  verify the original row before any write. An existing prior message,
  even if now edited/retracted, is acknowledged without replacing a newer
  preview. A missing original row can be written only at the same ID with
  the original participants and current server permissions.
- First-message creation still creates the parent and child atomically
  without reading a forbidden child of a missing parent. A parent seen
  during any attempt is recorded synchronously before a potential write;
  if the recovery update fails, refuse the write. A previously observed
  parent disappearing fails closed. No Firestore rule changes or weakening.
- If storage is unavailable or a send includes a reply/file, retain existing
  explicit in-thread retry with a keep-open notice; remove the old local
  draft before the first message commit so it is not mistaken for a fresh
  unsent copy after reload. A media upload that fails before any message
  commit retains the old draft. No automatic background delivery or cross-device queue.
  Same-tab recovery may be lost on tab closure, browser data clear or
  expiry. Account deletion clears that account's same-tab recovery and
  legacy local drafts, not another account's data.
- Tests cover fresh generated ID journal present before the mock commit,
  lost response/re-entry, existing row acknowledgement without writes,
  first-parent creation, disappeared parent refusal, journal failure,
  blocked-chat non-disclosure, discard and account/storage isolation.
  #43 partial; durable media/reply queue and background sync remain.

## R134 — Bounded date-range text exports (December 30, 2026)

- Private Chat options → More → Export by date and Group settings →
  Export by date allow a specific range of at most 31 inclusive local
  calendar days. Validate both dates, including leap days and reversed
  ranges; derive calendar midnight bounds in the device timezone rather
  than assuming 24-hour days. No server reads until explicit Download.
- One bounded server query (301 rows including lookahead), exact timestamp
  bounds, stable timestamp/document-ID descending order, up to 300 newest
  rows in chronological output. The text file labels the chosen dates,
  UTC timestamps and partial range when more rows exist. No media or
  storage URLs/tickets, no live history listener expansion.
- Preserve confirmed direct participants/current group membership, server
  hide/clear checks and latest local pending hides/retractions; reject
  malformed local hide state for dated exports. Reject cached/pending or
  out-of-range result rows. Cancel on closing, Back, access or identity
  change; never return a late download after cancellation. Read-receipt
  presentation is disabled while the dialog covers the conversation.
- Existing visible/recent exports and encrypted archive paths remain unchanged.
  #34 partial: full-history/media backup preferences still remain.
- Regression coverage: range boundaries, server query and cap, invalid
  ranges without reads, cancellation, synthetic private/group UI export
  and protected rows excluded. No backend/rules change.
- Isolated Firestore emulator with byte-identical production rules verified
  real date-bounded queries for both scopes, inclusive start/exclusive end
  at nanosecond precision, private hide-record access, and denial for
  outsiders/unverified users. No production data touched.

## R135 — Automated public production health monitoring (December 30, 2026)

- A separate read-only GitHub Actions "Chater production health" workflow
  runs on the default branch every six hours (minute 17 UTC), on manual
  dispatch and on changes to its implementation. It runs only for the
  original public repository on the standard Ubuntu runner, with read-only
  contents permission, no persisted checkout credential, no dependency
  installation, no new paid service and a three-minute job limit. A private
  repository or fork skips the monitoring job.
- Bounded unauthenticated checks: fixed production HTML (Chater title,
  root and manifest link), HEAD of same-origin generated JS/CSS, service
  worker and two install icons, actual standalone manifest data, and
  three existing public Worker health endpoints for R2 media, private/group
  attachments, and message/mention notification configuration. No customer
  data, account tokens, media downloads, writes, Firebase reads, pushes or
  calls. Redirects refused; only exact expected Vite asset paths permitted.
- Each request has an eight-second timeout; bodies capped at 4 KiB. Only
  failed probes retry once after five seconds. Results distinguish healthy,
  recovered on retry and unconfirmed; any unconfirmed probe makes the
  Actions run fail, with a concise summary. No raw response bodies/errors,
  tokens, metrics about users or artifacts. GitHub notifications depend on
  account configuration; the workflow run itself is the authoritative alert.
- This is a public availability/configuration check, not authenticated end-
  to-end messaging/calling, latency SLO or actual handset delivery. Schedules
  may be delayed and can be disabled after 60 days of repository inactivity
  ([GitHub schedule documentation](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)).
  Standard public-repository runner usage is free
  ([GitHub billing documentation](https://docs.github.com/en/billing/concepts/product-billing/github-actions)).
- Six synthetic Node tests exercise the exact endpoint/method allowlist,
  successful check, bounded retry/recovery, flags/identity, cross-origin
  rejection, HTML fallback/invalid manifest, oversized/invalid response and
  sanitized failure output. Checks run in normal CI plus the monitor itself.
  #40 partial: authenticated service operations, independent physical-device
  delivery/availability and privacy-respecting operational metrics remain.

## R136 — French core private and group chat interface (December 30, 2026)

- Extend the existing device-local English/French preference with typed
  translations for private chat headers, availability, composer and retry
  controls, search/history labels, message receipts, quote/reaction/long-press
  actions, group list/creation/invitation controls, group thread and common
  group settings buttons, shared pin and jump-to-latest, and date-export
  dialog. French calendar day/time and last-seen wording use French Intl
  formatting while preserving the same timestamps and online-state logic.
- User-authored content, usernames, group names, message drafts, file names,
  message/receipt IDs, permissions, Firestore calls and stored settings are
  not translated or modified. English remains the default; switching the
  interface does not recreate the active conversation or send any message.
  Message-action focus uses a stable data attribute, not translated labels;
  date-export modal uses a stable close selector. No changes to rules,
  notifications, bubble branding or data structures.
- The Settings language explanation explicitly says that some advanced
  panels and notices remain English. Call/Moments screens, full advanced
  chat settings, comprehensive error localization and physical device QA
  are separate follow-up work. #42 partial.
- Synthetic tests verify French direct and group controls, unchanged
  message body and draft after changing back to English, receipt labels,
  keyboard focus return, translated date-export labels with exact original
  calendar values and localized presence. Existing English tests remain.

## R137 — Encrypted date-range text archives (December 30, 2026)

- Private and group Export encrypted archive now offer Recent history or
  Choose dates. The latter accepts at most 31 inclusive local calendar
  days, reuses the existing bounded server query (newest 300 confirmed
  rows plus one lookahead), and records the date range and partial-range
  warning inside the encrypted text. The recent-history mode remains the
  default. No message attachments or media bytes are copied.
- Existing authenticated CHATBK01 format and the separate matching
  passphrase (16–256 characters) are unchanged. The same local reader
  opens dated archives. The file and passphrase stay on the device;
  invalid dates, unavailable crypto, connection failures and cancellation
  do not fall back to plaintext downloads.
- After encryption, explicitly recheck current exact pair/group access
  and the exporter's server hide state (and direct clear floor); if those
  changed or cannot be confirmed, abort the download. Current local
  hide/clear, message snapshot, account and cancellation checks remain;
  malformed local hide state fails closed for encrypted exports too.
  No new write, index, privilege or backend rule. Export is a bounded
  historical snapshot, not a live restore, full backup or messaging E2EE.
- Synthetic direct and group dated export tests exercise real query
  integration, hidden/unloaded rows, no plaintext fallback and revoked
  access or changed hide state during encryption. A real WebCrypto
  round trip checks that range and message text are encrypted. #33
  remains partial: full backup, media and live-chat restoration remain.

## R138 — Personal calendar reminders for upcoming group events (December 30, 2026)

- Confirmed current group members can choose Calendar reminder for a
  selected upcoming event. The member chooses no reminder, 1/5/15/30
  minutes, one hour or one day before the start; elapsed lead times are
  disabled. Explicit Download calendar file checks the signed-in verified
  identity, current confirmed group/event server documents and selected
  still-current title/start, active panel and membership. Close, switched
  account, lost access, cached state, event cancellation or expired lead
  aborts output. No write, scheduling service, external request or RSVP.
- Produces one RFC 5545 local .ics event with UTC start, opaque stable UID,
  private classification, title and selectable DISPLAY alarm, without
  inventing an end time. No description, location, RSVP, attendees, raw
  account/group/event IDs, contact addresses or private links are exported.
  Escapes text property delimiters and newlines; UTF-8 line folding at
  75 octets. [iCalendar standard](https://www.rfc-editor.org/rfc/rfc5545.html).
- Calendar import remains an explicit user action. The selected calendar
  app may sync the event title to its own provider, and its OS alert
  behavior depends on app permissions/support. An imported static file
  does not automatically update for Chater changes or cancellation.
  The existing browser-only private reminder is unchanged. This is not
  Chater-native background push or a synchronized task reminder.
- [WhatsApp events](https://faq.whatsapp.com/1482432896760587/?cms_platform=android)
  provides configurable reminder times and event-change notifications;
  the calendar export is an additional manual option, not parity with
  native background event notifications. Synthetic UI and serialization
  tests cover explicit selection/download, cancellation/identity/access
  gates, validity checks, exact server reads, UTC and multibyte folding,
  injection resistance, no secret details, and no RSVP writes. #16
  remains partial; actual Android/iPhone import and alarm QA remain.


## R139 — Local Moments video trimming (December 30, 2026)

- A selected video in the Moments gallery offers Trim video. Choose start
  and end, with a bounded 1–30 second range, then Prepare clip. On
  supported browsers, the local media element seeks and captures only
  the chosen range and its available audio tracks, re-encoding to
  supported MP4 (AVC/AAC) or WebM. It never requests a camera or
  microphone, uploads the source, or modifies the original.
- The app keeps the original when Cancel, Back, unsupported browser,
  decode/encode failure, visibility loss, invalid range, excessive size
  or elapsed preparation timeout interrupts the edit. Media tracks,
  object URLs and timers are released; changing the selection invalidates
  the prepared clip. The actual encoded file must decode before it appears
  in the preview. Explicit Share Moment uses that same local prepared
  file and caption, with the existing verified R2 publish/retry path.
  Re-encoding is approximate to playback/frame timing, not lossless or
  frame-exact; codec support and playback vary by receiving browser.
- [WhatsApp status creation](https://faq.whatsapp.com/643144237275579/?cms_platform=web&helpref=platform_switcher)
  provides video-range trimming; [HTML media capture](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/captureStream)
  is not available on all browsers. Original-video sharing remains
  available instead of pretending unsupported clients can trim.
  Real local Chromium synthetic test and component/regression tests
  verify clip output, audio preservation and safe cancellation; real
  phone editing/playback remains unverified. #17 remains partial.


## R140 — Bounded unread inbox review (December 30, 2026)

- Chats → Unread → Review unread counts lets a signed-in member inspect
  current non-archived direct conversations and confirmed group membership,
  independent of whether the latest summary was outgoing, hidden or
  marked unread. No queries run merely by opening the review or changing
  page; explicitly Check this page checks at most four chats, each using
  the previous 100-row bounded exact server check (101 with lookahead).
  Saved contacts without chats and archived direct chats are excluded;
  both membership and inbox preference snapshots must be confirmed.
- Each result shows a confirmed count, incomplete lower bound, manual
  unread marker or an unavailable result, not a fabricated zero.
  The check never opens a chat, moves a read position or sends a receipt.
  Opening a reviewed chat requires a separate explicit action. A new
  confirmed membership, message summary, read, clear or hide state resets
  the review; closing, leaving the filter, switching accounts or cancelling
  stops the remaining reads and ignores any late result. The per-chat
  checker also rejects changes to verified remote hide IDs during a scan.
- Counts are point-in-time, not continuously exact counters; every page
  requires a separate explicit check and incomplete history is labeled.
  No new database listener, rules, indexes, writes, paid services or media
  reads. The new review uses English/French UI labels and accessible
  status/cancellation. [WhatsApp unread list](https://faq.whatsapp.com/1470216183498937/?helpref=faq_content)
  covers unread and manually marked chats; Chater's additional bounded
  review helps with older inbound rows obscured by a latest outgoing
  summary. #8 remains partial; no claim of automatic global unread totals.
- Isolated Firestore emulator using the exact unchanged rules and real
  checker verifies outgoing-latest direct/group counts, hidden, deleted,
  older and historical non-recipient exclusions, a manual unread mark,
  legacy-recipient lower bound, unchanged read state, and denied guest,
  unverified, outsider and removed-member checks. Component tests cover
  page bounds, no read on open/page change, unavailable data, cancellation,
  account/list revision invalidation and explicit navigation.


## R141 — Granular group activity creation permissions (December 30, 2026)

- Group settings → Who can create group activities? gives the current
  group owner three independent choices: whether regular members can
  create polls, events and tasks. Other admins can view the choices
  but cannot change them. Group admin-only posting still overrides
  member creation. Defaults for documents without these optional fields
  preserve their previous behavior; this is not a bulk migration.
- Firestore validates the three optional Boolean fields in canonical and
  legacy group documents. Only the current owner/member may change those
  fields (and updatedAt); the three create rules independently enforce
  current membership and an admin-or-allowed-member check. Existing
  votes, RSVPs, assignee completion, manager actions, message posting,
  invitations, group profile and pin rules are unchanged.
- The composer panels gate creation on confirmed group permission,
  suppress a form when the role/permission changes, and retain existing
  participation. Group settings use the existing explicit verified write
  and confirmation UI. No new paid services or changes to existing
  production group data. Actual-device role changes remain to be tested.
  #11 remains partial; other granular permissions remain.
- Full prepublication Firestore regression exposed the expression budget
  on atomic approved-link admission with the initial candidate. The final
  modern/legacy rules classify changes before running unrelated transition
  validators, preserving each original validator and authorizations. The
  exact final rules passed the full existing Firestore suite (including
  approved links, invites, legacy messages/media and group role changes),
  existing group-task suite and new committed group-activity-permissions
  emulator test. The initial candidate was never published.


## R142 — Opt-in closed-app missed-call alerts (December 30, 2026)

- Chat settings → Notifications → Missed calls when Chater is closed
  is an explicit per-installation, per-account opt-in, available after
  incoming-call notifications are registered. Old devices stay opted
  out. Turning off missed alerts keeps incoming calls and messages
  unchanged; turning off incoming calls clears the missed opt-in.
- The caller's still-connected app can request a notification when the
  original call is confirmed as an unanswered 90-second timeout.
  The Worker accepts only a call ID and verified caller token, fetches
  the committed terminal record, rejects answered/declined/manual,
  stale, late-expiration or malformed calls, and checks current
  conversation access and two-way blocks via a bounded presence query.
  No presence fields are used. A per-caller rate bound and distinct
  dedupe key prevent repeated alert delivery; the recipient's active
  opted-in D1 devices alone are selected. No names, text, SDP or
  subscription details are exposed to the caller.
- The encrypted generic service-worker payload rechecks account and
  opt-in, suppresses a visible app, removes obsolete ringing cards and
  opens Chater without entering a ringing call. It expires after five
  minutes. The foreground missed-call preference remains independent.
  An additive D1 Boolean column defaults to false on old installations;
  no secret, binding, billing plan, or Firestore rule changes.
- Best effort, not a server scheduler: if neither device confirms the
  timeout, or the caller's app disconnects before submission, closed-app
  push is not guaranteed. Existing call history is independent. Real
  handset delivery, OS sound/permissions and closed-app Moment
  notifications remain. #29 remains partial. The public health probe
  now checks the Worker missed-call capability flag as well.
- Actual local Firestore emulator with the unchanged R141 rules and
  synthetic caller tokens verified the exact REST name-only presence
  query for an empty and existing collection; outsider, unverified
  and both directions of block denied. Worker SQLite tests exercised
  additive migration, default opt-out, rate/dedupe, verified timeout,
  device filtering and service-worker display/click. No live call was sent.

## R143 — Shared group-task deadlines and personal calendar reminders

- On group task creation the creator can set an optional future date and time
  up to one year ahead. The UTC instant is shared; each member sees it in
  their device's local time, with an overdue label on still-open tasks.
  Existing deadline-free tasks remain compatible.
- Only the creator or a current group admin may set, replace or clear the
  deadline of an open task. Changes are separate from reassignment or closing,
  with a transaction checking the original deadline. Revised Firestore
  rules enforce allowed fields, future integer UTC bounds, existing member
  and manager roles, legacy creation compatibility and terminal immutability.
- The assigned member of an upcoming open task can explicitly download an
  .ics calendar file with an optional display alarm. Exact current group
  membership, assignment, task status, title and deadline are confirmed from
  the server before download; cancellation, account change, lost membership,
  reassignment or stale state prevents late output. The file contains only
  the title, deadline, selected alarm and opaque UID; no descriptions, names,
  group or account IDs, or invitations. Existing event exports keep their IDs.
- Calendar import and notification behavior depend on the recipient's calendar
  app. Downloaded files do not synchronize edits or cancellation. This does
  not add native push delivery or claim full task reminder synchronization;
  item #16 remains partial, with physical-device QA still pending.

## R144 — Server-enforced profile detail privacy

- You → Edit your profile now includes Everyone on Chater, Established
  contacts and Only me for About, location and occupation. Existing
  profiles remain Everyone unless the owner explicitly changes this.
  Name, username and profile photo are unaffected.
- A transaction rechecks the previously seen mode and values, then moves
  the three fields into an owner-controlled restricted settings document
  and clears the public fields atomically. Restoring Everyone removes the
  restricted copy in the same transaction. Account closure removes the
  restricted document. No other profile fields are migrated.
- Rules allow restricted document reads only to the verified owner, or
  in contacts mode to a verified participant of a real direct conversation
  with neither direction blocked. The current public mode must agree;
  ordinary clients cannot list, forge, or republish restricted content
  through stale public-field updates. Legacy public profile edits remain
  compatible. Existing photo/name/appearance changes remain permitted.
- Other users' profile views suppress unconfirmed cached detail fields
  and explicitly fetch restricted contact details from the server. The
  owner can edit restricted details only when confirmed and transaction
  comparison prevents a stale device overwriting another device's changes.
  Already viewed/copied data cannot be revoked; this is no claim that
  name, username or photo are hidden. #2 remains partial.

## R145 — Private report receipts and group report history

- Settings → Help → My user reports and Group settings → My group reports
  provide explicit, read-only server-confirmed pages of up to 20 own reports.
  Each page sorts its receipts by date; document-ID cursors avoid new composite
  index requirements and do not imply overall chronological pagination.
- Verified reporters can list only reports matching their own UID; group
  membership is required and checked before and after the query. Existing
  group administrators retain their prior bounded review permissions.
  Unfiltered/cross-account queries, oversized pages, client review of personal
  reports, and report edits/deletion remain denied.
- Direct reports show submitted receipts, not a fictitious review result.
  Group reports show the actual pending/reviewed/dismissed decision and date.
  The UI excludes reported identities and message content; it fetches no
  profiles or referenced messages. No extra stored copies, ongoing listeners,
  writes, notification, or automatic moderation action. Cached/pending,
  invalid or cancelled responses are withheld; closing/account changes
  clear the panel. Group membership removal blocks subsequent reads.
- #38 remains partial: platform-wide user/Moment review, Moment report
  history and appeals remain, and physical-device QA is still required.

## R146 — Photo with audio Moments

- Moments → Music → select audio → Add photo to audio opens a separate draft.
  Choose a still JPG, PNG or WebP (15 MB, decoded dimensions up to 32 MP),
  select a 1–30-second audio range, and explicitly prepare a 720×1280 video.
  The full photo is letterboxed on a dark background, not stretched or cropped.
  The existing audio draft and standalone photo/audio choices remain available.
- The actual video uses canvas capture and Web Audio's media-element source
  connected only to a MediaStream destination, with MediaRecorder. Supported
  AVC/AAC MP4 or VP8/Opus WebM; no microphone, new provider, upload or server
  processing of originals. Preparation is real-time. Local preview requires
  explicit Share Moment (existing private R2 and audience/expiry path).
  Back, cancellation, hidden tab and failure release the resources, while
  changing the inputs invalidates a prepared file. Unsupported browsers
  retain the standalone media path. No claim of universal iPhone support.
- Actual isolated Chrome for Testing QA: synthetic landscape and three-tone
  five-second audio fixture, selected seconds 1–3, produced 52,977-byte
  VP8/Opus WebM, 720×1280, 24 video packets through 1.92 s, non-silent 440 Hz
  peak (439.88 Hz) and preserved photo center, corner and dark letterbox pixels.
  Cancellation returned AbortError. No real Moment or source audio uploaded.
  Physical-device compatibility and end-to-end sharing remain pending.
- #17 remains partial; no Firestore or Worker change.


## R147 — Full-history text export in bounded parts

- Private chat options → More → Export by date, or group settings →
  Export by date, now support All dates or a selected inclusive 31-day range.
  The first part scans at most 300 confirmed rows, newest first, with a
  single lookahead row. Each explicit Download earlier part action starts
  after the exact timestamp (including nanoseconds) and document ID of the
  last scanned row. Hidden or retracted rows cannot stall continuation.
- Each eligible part is downloaded locally as a separately numbered text
  file, with the scope and whether more rows were returned. An entirely
  hidden part produces no file but still permits continuation. Nothing is
  fetched automatically; date selection locks while paging, and cancellation
  or thread/account changes stop the operation. Every part rechecks current
  access and private visibility, including pending local hides and direct
  clear cutoffs. No media download, new storage or background listeners.
- This is a sequence of current server-confirmed pages, not an atomic
  historical snapshot: intervening edits may change later results and
  previously downloaded plaintext cannot be revoked. Encrypted archives
  retain their existing bounded scope. Remaining #34 work includes media
  backup preferences and physical-device download verification.
- Actual emulator regression covers same-timestamp document-ID continuation,
  deleted cursor anchor, no gaps/duplicates for synthetic unchanged history,
  bounded direct/date-range group queries, outsider and removed-member denial.
  No production Firestore rules or Worker change.


## R148 — Account storage usage from real R2 metadata

- Chat settings → Help → Account storage → Check storage usage explicitly
  requests a single bounded metadata-only R2 list of up to 1,000 objects under
  the currently verified account's exact users/<UID>/ prefix. No automatic
  checks, new writes, new storage or file downloads. The Worker validates
  the Firebase ID token and confirms the account profile both before and
  after listing. No caller-supplied user or object parameter is accepted.
- Returns only object counts and byte sums for attachments, current/legacy
  Moments, profile photos, wallpapers, uploaded group images and other
  owner-prefix media. No filenames, object keys, cursor, media contents,
  identity or authorization token in results. Duplicate/foreign keys and
  malformed metadata fail closed. UI validates totals and clears on
  cancellation, connection or account change; truncated lists explicitly
  display lower bounds, not a complete total.
- The totals are stored bytes, including retained and unreferenced objects;
  other members' files and shared group-owned storage outside the prefix are
  excluded. No claim of phone disk usage, live message count, billing,
  quota or deletion eligibility. Quotas, larger-account totals and authorized
  retention cleanup remain #21 partial.
- Synthetic signed-token Worker regression exercises own-prefix counts,
  namespace separation, no accidental mutation, unauthenticated and invalid
  requests, removed profile, truncated results, malformed duplicate/foreign
  keys, and all prior upload/download/deletion flows. UI tests exercise
  explicit check, validated totals, partial label and account-switch cancel.
  No Firestore rule changes.


## R149 — One genuine negotiated ICE restart for a connected private call

- Newly created calls advertise restart capability; the accepting device opts
  in only when the original offer did. Once both endpoints have confirmed
  a prior connection, either caller-side loss or a receiver-side request can
  cause one caller-led ICE restart (createOffer({iceRestart:true})), retaining
  the existing peer, microphone/camera state, screen share and call identity.
  A three-second passive grace period avoids immediate renegotiation on
  transient disconnection; a failed connection can trigger immediately.
- Existing SDP fields are reused and removed on termination, including
  legacy-client hang-up. Only confirmed server snapshots drive the restart.
  Firestore rules require the established unblocked contact, verified
  participant and both recorded connection markers, enforce caller-only
  offer and receiver-only request/answer, one-shot server timestamp markers,
  immutable call identity, and a 40-second answer window. No new document,
  periodic query, new device capture, TURN or paid service.
- During negotiation the UI remains Reconnecting; recovery is bounded by a
  45-second timer once started, and Connected is based on the actual peer
  state, not signaling completion. Older clients retain the 15-second
  passive path. Stale/account-switched/cancelled work cannot send late SDP.
  A later loss after the one negotiated restart uses passive recovery.
- Real isolated Firestore emulator tests cover capability handshake, legacy
  compatibility, prior connection, participant roles, request/offer races,
  duplicate/replayed writes, blocked and unverified accounts, deadline and
  terminal SDP cleanup. Component and controller regressions exercise
  confirmed-only signaling, bounded timers, existing tracks and cancellation.
  Actual two-device network switching, RTP and carrier recovery remain
  device QA; no guarantee of recovering every network without a relay.
- Actual isolated Chromium WebRTC SDP negotiation also verified both peers'
  ICE username fragments changed, both new descriptions reached stable
  signaling, one request/offer/answer was processed, and the original
  synthetic audio sender retained its track. The cloud browser gathered
  zero network candidates even for initial loopback negotiation, so real
  transport/RTP reconnection was not verified by this test.


## R150 — Private sign-in activity and newer-authentication alerts

- A verified, active account observes one exact private document
  users/<UID>/settings/signInActivity. The client reads the SDK token's
  auth_time claim and a server-confirmed snapshot, then records only a
  distinct newer authentication through a transaction. Firestore rules
  independently bind the time to the actual authenticated token, the
  verified profile, server recordedAt and exact prior latest value.
  The first observation establishes a baseline, not a suspicious alert.
- Settings → Privacy and security → Sign-in activity shows the two latest
  recorded times and this session's authentication. An older active session
  receiving a confirmed newer time shows a small Review alert. Dismissal
  only hides that exact alert in this active browser session; a later
  authentication can show a new alert. A failing or cached check is not
  treated as proof of no sign-ins. No polling, token-refresh logging,
  IPs, device fingerprints, tokens, new service or paid feature.
- Signed-in profile owners only can read/write; no collection listing,
  arbitrary timestamps, rewind, reuse of same-second authentication
  or private-data injection. Current account closure removes the record
  atomically with the profile. Stale/closed accounts cannot read or recreate
  it. Older closure clients may leave an inaccessible retained record.
- This covers authentication observed by compatible Chater clients, not the
  full Firebase identity audit log. An ordinary sign-in or reauthentication
  can trigger the notice, and users on the same second are indistinguishable.
  It is not attack detection, complete session enumeration, forced logout,
  token revocation, or a closed-app notification. Those remain #3 partial.
- Isolated emulator tests verify actual auth_time claims, owner-only reads,
  prior-value enforcement, stale/forged writes, missing profile, no direct
  deletion and current-closure cleanup. Component tests check confirmed-only
  alert behavior, per-session dismissal, account isolation and retry.

## R151 — Private Moment report receipts

- A new Moment report is committed atomically with a minimal owner-only
  receipt containing its reason and original server timestamp. The exact
  immutable original report authorizes the receipt in Firestore rules;
  no reported identity, caption, media URL, content or decision is copied.
- Settings → Help → My Moment reports explicitly fetches up to 20 confirmed
  receipts per page, with a document-ID cursor and per-page time ordering.
  Other accounts, unverified or closed profiles cannot access the index.
  Receipts remain available after reported content expires or is removed.
  Repeat reports never duplicate the original; revisiting a legacy report
  through the report action can recover its exact original receipt.
- No collection-wide legacy scan, automatic review, moderation action,
  or platform-admin dashboard. Unindexed historical reports may not appear.
  Records are immutable and inaccessible after account closure; trusted
  retention cleanup remains. #38 remains partial.

## R152 — Same-tab recovery for private and group text replies

- A text reply now journals its exact outgoing message ID and original
  reply reference before the first commit, with existing owner/thread and
  group recipient-snapshot isolation. The journal holds the user's draft
  and reply ID only, not a copied original message. Recovery never sends
  automatically, never silently detaches a reply, and cannot replace an
  unresolved group journal with a different draft.
- After re-entry/reload the existing check-or-retry control uses the same
  message ID and reply reference. If the original send already committed,
  its verified row is acknowledged without another write, even if the
  replied-to message was later retracted. If not committed, the original
  must still exist without retraction in the same thread; transaction
  checks and existing database access/member rules prohibit a changed
  recipient set. Missing or retracted originals fail closed.
- Pending reply cancellation requires explicit Discard recovery, which
  does not delete committed messages. Existing plain text behavior remains.
  This is same-tab, seven-day bounded storage only; selected mentions,
  media and persistent cross-device/background send remain #43 partial.

## R153 — Group mention draft and interrupted-send recovery

- An explicitly selected group mention now survives same-tab group re-entry
  and reload, both before send and during exact-ID text send recovery.
  The bounded, account/group-scoped journal stores only the original handle
  and UID, text, outgoing ID, recipient snapshot and optional reply reference.
  Editing away a handle removes its binding; no handle is auto-resolved
  to a different account. No automatic/background send.
- Explicit retry acknowledges the exact committed text/mention row without
  writing it again, including when its original mentioned member leaves.
  A new write still requires unchanged membership and the existing
  Firestore current-username-claim validation. Conflicting metadata or
  changed recipients cannot produce a different send. A failed uncommitted
  send can be discarded explicitly without deleting any committed message.
- Legacy unbound text remains unbound. Pending journals cannot be rewritten
  with another mention UID or silently strip mention bindings. No
  persistent cross-tab/device queue, media recovery or background send;
  task #43 remains partial.

## R154 — Extended account storage usage checks

- Settings → Help → Account storage still requests at most one page
  (1,000 objects) normally. If the storage listing is truncated, the
  user can explicitly start a fresh extended scan of up to five pages
  (5,000 objects). Each subsequent cursor comes only from R2 within that
  request; no client-provided cursor, account ID or object selector.
- The Worker verifies the Firebase identity/current profile before and
  after the bounded metadata-only scan and checks each object against
  the authenticated account prefix, rejects duplicate object keys,
  malformed sizes, missing or repeated cursors and mismatched totals.
  The result is aggregated by existing categories; no keys, contents,
  cursor or other account data are returned. No object deletion or
  modification, automatic loop/poll, new bindings, services or billing.
- The frontend validates scan bounds and mutually consistent aggregate
  counts, replaces rather than adds results, preserves a previous small
  result on failed/cancelled extended scan and hides data on account or
  connectivity change. Results are observations (not atomic snapshots,
  quota or billing figures), with the cap and partial status explicit.
  Account totals beyond the bound and cleanup controls remain #21 partial.

## R155 — Private revocable call invitation links

- Calls → Private call links: explicitly check the current link, select
  an established direct contact and voice/video. A 192-bit random code
  is created atomically with one current owner pointer. Replacing or
  revoking the pointer disables previous links. The server's creation
  time defines a one-hour expiry; a ten-second creation interval protects
  against repeated rotation. Only the intended verified contact can
  inspect the current live invitation; neither collection is listable.
- Opening the URL only exposes a signed-in, explicit Check invitation
  action, followed by Start voice/video call. It never starts a call
  automatically, requests media on open, changes membership or creates
  a conversation. The final existing call signal and rate-record batch
  also checks current pointer, exact caller/callee/kind/conversation,
  time, both blocks and profiles. A revoked or expired invitation cannot
  create a new call, while revocation does not terminate existing calls
  or prevent ordinary already-authorized contact calls.
- Owner management and recipient details are server-confirmed. Analytics
  initialization is skipped on initial invitation URL visits. No external
  delivery, public rooms, phone-number dialing or paid service. Old link
  records remain inaccessible to recipients after revoke/expiry; trusted
  retention cleanup and physical two-device verification remain.
- Isolated emulator covers atomic creation, current link, recipient and
  unverified/outsider denial, kind/identity checks, rotation, revoke,
  expiry, block/closure and ordinary signal compatibility. Component
  tests verify explicit create/check/start, failed final signal cleanup,
  and no automatic call. #25 built (scoped).

## R156 — Local WAV attachment optimization

- Private chat, group chat and Saved messages queues now offer Optimize
  audio for ordinary PCM WAV attachments between 256 KB and 10 MB.
  The user explicitly starts the optional conversion, with progress and
  cancellation. Existing automatic JPEG handling is unchanged. An
  optimized attachment can be previewed and restored to the untouched
  original before upload; queued upload tickets remain immutable.
- Validates RIFF PCM format, mono/stereo, sample rate, size and 1–30s
  duration before decoding. Uses only an in-device Web Audio destination
  and supported MediaRecorder audio encoder (Opus or AAC); never connects
  to microphone, speakers, or a network service. Stops on cancellation,
  backgrounding or lost permission. Verifies decoded output duration,
  channels, and a basic signal sanity check; requires at least a 15%
  size reduction. Non-supported, failed or cancelled files remain intact.
  This is lossy encoding, not a guarantee of identical fidelity.
- Real Chromium synthetic three-second stereo PCM test: 576,044 bytes
  to 60,649 bytes, decoded 3.12s, separate 440/660 Hz channel signals
  preserved, cancellation returned AbortError. Unit/component regressions
  cover malformed headers, truncated/silent/missing-channel output,
  explicit start, preview, original restoration and late cancellation.
  Supported device/codec and physical phone sharing QA remain; no
  upload limit increase or server/rules change. #20 remains partial.

## R157 — Local short-video attachment optimization

- Private chats, groups and Saved messages now offer optional Optimize
  video on eligible selected MP4/WebM attachments (512 KB–10 MB,
  1–20 seconds, up to 1920×1080 or portrait equivalent). One local media
  job at a time; existing automatic JPEG and optional WAV behavior
  remain. User can preview and restore the unchanged original before
  upload; cancellation, hidden page or access loss discard late results.
- Inspects bounded MP4/WebM track headers and requires exactly one
  video track, at most one audio track and no unsupported alternate
  tracks. Decoded capture must match the declared track counts.
  Whole clip encoded at a conservative bitrate with a supported
  MediaRecorder codec, no cropping or resizing, no mic, camera,
  speaker or remote service. Verifies the output container and decoded
  dimensions, complete duration, audio track count and, when sound is
  present, genuine decoded channels/duration/signal; output must save at
  least 15%. Compact or unsupported originals stay intact. This is
  lossy encoding, not a guarantee of unchanged perceptual quality.
- Chromium synthetic three-second 640×480 WebM with stereo audio:
  2,263,940 to 1,025,841 bytes; MP4 with stereo audio: 3,430,280 to
  1,028,171 bytes. Both decoded output channel tones independently
  at 440/660 Hz and 3.06 seconds, with actual cancellation verified.
  Silent WebM: 2,187,101 to 951,763 bytes, no added audio track.
  Android-sized local queue harness confirmed Send lock, viewer and
  original restoration; regression tests cover invalid headers,
  dimensions, track counts, duration, size and late result.
- No server/rules change, upload limit increase or real production test
  upload. Long videos, other codec/device combinations and physical
  phone sharing QA remain; #20 stays partial.

## R158 — Encrypted selected-media backup and local recovery

- Private/group Media, links, and docs → Storage → Back up selected
  files. Explicit selection from currently loaded visible files (filter
  and search available); up to five supported files, 20 MB total. No
  cached previews, hidden or retracted messages, or unconfirmed rows.
  Exact selected records and current pair/group access plus server and
  local hide/clear preferences checked before downloads and again
  after encryption. Each private attachment is fetched with the
  current account identity and exact selected message ID; full size
  and immutable attachment metadata must match. Cancel, disconnection,
  permission/identity or selection changes suppress the archive.
- Separate .chatermedia format with authenticated version header,
  random salt and IV, PBKDF2-HMAC-SHA256 600,000 rounds and AES-256-GCM.
  File names, sizes and bytes are inside ciphertext; no chat IDs,
  captions, ticket identifiers, plaintext download or automatic
  upload. Separate 16-character minimum passphrase, bounded manifest,
  safe names, authenticated contents and exact byte-length checks.
  This is local encrypted backup, not messaging E2EE.
- Settings → Help → Encrypted media archives opens a local file and
  explicitly unlocks it. Individual original files can be downloaded
  unencrypted, without rendering them as active content or restoring
  messages into chats. Close/account change clears decoded buffers.
  Real Chromium Android-sized synthetic encryption/unlock/download
  recovered the exact original bytes and name; no plaintext in the
  archive. Unit/component regressions cover corruption, mismatched
  passphrase, limits, unsafe names, exact account/message authorization,
  hidden/retracted/pending rows, selection cancellation and late
  access loss. No real production file downloaded/uploaded in testing.
- #33/#34 remain partial: no automatic/all-history media backup,
  live-chat restoration or independent security review; physical
  Android/iPhone download and real-file acceptance remain.


## Release 159 — accessible message details, safe confirmation and attachment navigation

- Direct and group receipt/reaction sheets now receive focus, constrain Tab, close on Escape, and restore the exact opener when still visible. Group editing focuses the text field; group and direct delete-for-everyone confirmations focus Cancel, not the destructive action. During a submitted deletion, Escape/Android Back do not dismiss its pending status. No automatic deletion or change to data access.
- Shared files and attachment viewers now use the same scoped modal stack for Escape; closing a nested gallery does not close the parent, and arrow navigation ignores an independently focused dialog. Standalone private photo/video previews also receive focus and restore the opener. Existing touch and Android Back paths preserved.
- Actual Chromium at 390 × 844 verified a synthetic document gallery, arrow navigation, reverse Tab wrapping, two separate Escape closes and exact two-level opener restoration without network access. Regression coverage includes direct/group message actions and cancelling an interrupted deletion. #45 remains partial; complete screen-reader and physical-phone accessibility QA remain outstanding.


## Release 160 — richer, accurately rendered text Moments

- Text Moments retain existing font/palette controls and add custom background, automatic higher-contrast black/white text and left/center/right alignment. Internal newlines remain, long words wrap on grapheme boundaries where supported, and font size fits the full text within a bounded portrait safe area rather than stretching/clipping. Extremely line-heavy layouts that cannot fit are refused with a visible explanation. Emoji shortcuts respect the 500-character limit.
- Optional Preview design generates the exact local 1080 × 1920 PNG; subsequent Share reuses that same File and the existing private Moment upload/retry path. Changing text/style hides stale preview; generation cannot overlap, no upload occurs on preview. No network dependency for rendering or new Firestore/Worker changes.
- Android-sized Chromium verified 500 characters of wide glyphs fit entirely in the safe area (ink bounds x143–973, y176–1737), custom white background with readable black text, exact PNG preview/shared bytes (193,347 bytes) and separate lines with a preserved blank line. All requests outside the local fixture were blocked. Physical device preview/upload remains QA, #17 partial.


## Release 161 — French calling interface

- The existing optional, device-local French interface now includes the
  Calls home, recent call history, filters, history clear/remove
  confirmations, favorites, contact selection, and call reminder forms.
  The displayed history/reminder dates follow French formatting when
  selected; English keeps existing formatting.
- Core incoming, outgoing and connected call labels and controls
  (microphone, camera, screen sharing, hang up, audio routing and
  lower-data video), known connection and camera notices are localized.
  The actual call phases, connection evidence, contact names, IDs,
  signaling, media capture and reminder actions stay unchanged.
  Unknown browser-provided notices are left as supplied. Private link
  management and some advanced settings/notices remain English.
- Tests verify French history filtering and an explicit callback to the
  original UID, cancelling history clearing without a write, French
  favorite controls, live locale switching without re-creating a call
  or acquisition, and English fallback. No backend or security rules
  change. #42 remains partial pending further advanced screen
  translations and physical Android/iPhone QA.


## Release 162 — Saved messages interrupted-save recovery

- Saved messages keeps a bounded, account-specific text draft in this
  tab for up to seven days. Fresh explicit text saves use a generated
  note ID and server-backed transaction, with an exact pending journal
  recorded before the write. Both initial note transactions limit SDK attempts to one; a recovered ID is never written again. An interrupted text or uploaded-file save
  can be checked after closing and reopening the screen or reloading
  the same tab. The user initiates the check; it never starts a new save.
- The check reads only that owner's exact note from the server, requires
  confirmed server metadata, and compares original normalized text and,
  for uploaded files, exact ticket, name, MIME and size. A missing or
  mismatched note is not recreated; after a confirmed absence the user
  may explicitly restore the text as an unsent draft. Dismissal leaves
  existing server data unchanged. Same-screen ambiguous file retries
  likewise only check the original record, not create a removed note.
- Account switching isolates the journal, explicit sign-out and account
  deletion clear that account's local journal; storage failures are
  visible. File bytes and unsent file queue are not retained after
  reload. Tests exercise interrupted committed and absent saves,
  account isolation, read-only confirmation, mismatched metadata and
  cancelled transaction. No security rules or backend changes.
  Real Android-sized Chromium (390 × 844) verified draft close/reopen,
  reload, synthetic account isolation, pending read-only controls and
  dismissal with external requests blocked. The actual isolated
  Firestore regression verified fresh single-attempt text transaction,
  exact server reads, immutable notes, deleted-note absence and denial
  for an outsider or unverified account. #43 remains partial; direct/group
  media recovery and real handset offline testing remain.


## Release 163 — owner-controlled direct group invitation permissions

- Group settings → Who can send direct invitations? The group owner may
  allow all current members to send direct invitations. Admins-only is
  the default for existing, new and old-schema groups. Only the owner
  can change that single permission, with confirmed current membership;
  malformed or mixed permission edits are rejected on the server.
- This permission does not grant direct member additions, invitation
  link management, role promotion, group information or posting rights.
  Recipients must explicitly accept; before accepting, Firestore checks
  that the original inviter is still a current member with permission
  and the existing two-way block guard permits it. Disabling rights or
  removal invalidates a queued invitation while those conditions hold.
  Existing exact invitation binding, ten-second server-time pace,
  pending duplicate and one-day repeat-invite checks remain in force.
- Component regressions cover default denial, owner-only switch, member
  direct invitation through the existing atomic send, and no admin
  controls for ordinary members. Isolated Firestore tests verify modern
  and legacy groups, owner-only mutations, unverified/outsider/block
  denial, rate limits, recipient consent, revocation/current membership,
  admin override, and preservation of group details and admin list.
  #11 and #13 remain partial; real two-device QA is still needed.


## Release 164 — private attachment and Saved messages caption recovery

- Saved messages retains an account-specific unsent attachment caption in
  the current tab for up to seven days, including changes after selection
  and a close during upload before a note transaction. After reopening
  with no file bytes, the user must explicitly choose the attachment again
  or convert the caption into an unsent text note. No implicit upload or
  text-only save takes place, and the exact uploaded-note journal retains
  its previous read-only recovery behavior. If the uploaded-file journal
  cannot be retained, the note transaction is not started; the uploaded
  ticket remains in the current queue for an explicit retry.
- Direct-chat selected files and voice recordings now keep a bounded
  account/thread-specific journal of the uploaded ticket, immutable file
  name/MIME/size, normalized caption and original reply before the
  single-attempt message transaction. If acknowledgment is interrupted,
  the sender can check the exact message from the server in the same
  screen or after reopening/reloading the tab. A confirmed parent
  participant pair, server-confirmed nonpending record, sender/recipient,
  ticket, caption, reply and metadata are required. No media bytes,
  automatic writes, notification, ticket reuse or reconstruction of
  missing/retracted messages occur during recovery. Dismissal leaves
  shared history unchanged; any remaining in-memory files need a new
  explicit send. Sign-out and account deletion clear that account's file
  journal. Storage failure prevents starting a nonrecoverable transaction.
- Regression tests exercise account/thread isolation, exact ticket/reply/
  caption verification, mismatch, cache and missing/retracted records,
  lost acknowledgment and reopening without duplicate writes. The
  isolated Firestore regression checks the actual unchanged rules for
  exact sender and participant reads and denial for outsiders. A real
  Android-sized Chromium fixture with external requests blocked verifies
  caption close/reopen, reload, account isolation, explicit text-only
  conversion, direct recovery reload, offline lock and dismissal. No backend
  change. #43 remains partial; group file recovery, persistent file bytes
  and physical cross-device tests remain.


## Release 165 — interrupted group attachments and caption drafts

- Group selected files and voice recordings retain a bounded same-tab
  uploaded-ticket recovery record (40 groups per account, seven days)
  with the original caption, attachment name/MIME/size, reply ID,
  exact member snapshot and explicitly selected mention UID bindings.
  The record is stored before a single-attempt message transaction;
  failure to retain it stops the transaction, leaving the current
  uploaded queue for explicit retry. No bytes or credentials are stored.
- After uncertain acknowledgment, the current member can explicitly
  check the original group message. The confirmed parent and message
  are read from the server; the original recipient set and selected
  mentions are compared without looking up current usernames. Changes
  in other group membership or posting permissions do not invalidate
  an otherwise exact past message. A missing, changed, edited or
  retracted message is not recreated or resent. Checking never sends a
  notification or changes the latest summary, and does not certify
  playback, recipient delivery/read or an entire batch. Dismissal
  changes only the current account/tab composer and journal.
- A confirmed group-list removal prunes that group's journal. Access is
  confirmed before displaying the recovery record; sign-out and account
  deletion clear the account's file journals. Group file captions now
  survive close/reload before upload completion once current access is
  confirmed and the draft is stored, with explicit reselection or conversion to an unsent text message; old reply selections and file
  bytes are not restored. Existing text draft and exact-ID send
  recovery remain intact.
- The invitation preference now explains in English and French that
  making a sender ineligible pauses acceptance of pending invitations
  rather than cancelling them. No invitation behavior or permissions
  were changed. Group recovery controls also include French labels.
- Tests cover caption edit and Back before saving/during upload, journal
  storage failure and exact ticket reuse before a write, lost commit
  acknowledgment, former/mismatched recipients and unreadable records.
  The actual isolated Firestore regression verifies server-only reads
  under unchanged rules with original recipients and mention identity,
  changed posting rights, missing/retracted messages and removed-member
  denial. A real 390 × 844 Chromium fixture with the isolated Firestore
  emulator verified stored caption Back/reopen/reload and explicit text
  conversion, then reopened the group journal and confirmed its exact
  synthetic server message. External networks were blocked; the isolated
  group retained exactly one original synthetic message. No backend
  change. #43 is still partial; private pre-upload
  caption distinction, cross-device/media-byte queues and handset QA
  remain.

## Release 166 — accessible text Moments

- Newly created text Moments retain the exact normalized text represented by
  the existing canvas layout (including Unicode and internal blank lines)
  in a standard, uncompressed UTF-8 PNG iTXt chunk. The original
  image pixels and remaining PNG bytes are unmodified. The preview and
  share operation use that same file. Its Firestore caption is still empty,
  with no new database field, public index, second storage upload, OCR,
  remote transcription or extra media request. Ordinary photos and
  previously created text PNGs without this metadata remain unchanged.
- Readers only extract this text from the authenticated, requested private
  Moment PNG that the existing R2 proxy returns. The deliberately bounded
  4 KiB prefix reader validates the PNG signature, expected dimensions,
  header and metadata checksums, exact uncompressed keyword, valid UTF-8
  and the same 500-character text limit. Unrecognized or damaged metadata
  is ignored without breaking the photo. It is treated as plain text, not
  markup or verified content. Data Saver blocks the read until requested;
  account change, unmount or expiry clears the temporary image/text state.
  The source uses the existing same-image audience and 24-hour expiry
  enforcement. Downloaded or previously viewed content cannot be revoked.
- Text images include the readable words in their alternative text and stay
  visible for 12–45 seconds according to text length. The optional Read
  text panel shows larger selectable text with preserved blank lines,
  pauses auto-advance, and closes via its controls, Escape or Android Back,
  restoring focus to its original button. Other Moment actions and receipt
  behavior are unchanged. No silent extra viewing notification.
- Tests verify bounded parsing, Unicode, malformed metadata, exact preview
  reuse, unchanged upload bytes and unchanged database fields; the existing
  Worker access regression now round-trips actual annotated PNG bytes
  through an isolated mock R2 stream, preserving current audience,
  token, source-document, expiry and unauthenticated denial. A 390 × 844
  real Chromium fixture with external network blocked generated a portrait
  PNG, compared the decoded preview/viewer pixel hashes, checked the full
  Unicode/line-break text, Data Saver and exactly one authorized fixture
  read, paused over the normal six-second duration, restored keyboard
  focus, handled Android Back and removed the text/image on expiry.
  No production Moment was posted. No backend change. Actual TalkBack,
  VoiceOver, physical Android/iPhone and real sender/recipient acceptance
  remain pending. Roadmap #17 and #45 remain partial.

## Release 167 — verified group role history

- Explicit owner promotions, demotions and transfers of group ownership
  now commit the role transition and one immutable metadata-only event
  in the same atomic batch. The event contains kind, acting owner UID,
  affected member UID and the commit timestamp; no names, content or
  permission payloads are copied. Both parent and child rule checks bind
  the fresh event ID to the exact before/after role and owner sets, the
  current owner's authority, the target's existing membership and the
  server timestamp. No standalone event, false subject, extra event,
  unrelated field change, event replacement or deletion is permitted.
- Both modern and original legacy group schemas remain compatible. Until
  the first recorded role change, older clients retain their previous
  explicit role behavior; the upgraded client always records its changes.
  Once a group's role history starts, subsequent explicit promotions,
  demotions and transfers without a fresh matching event fail. Ordinary
  member departure, join, messages, group edits and other permissions
  keep their existing behavior; departures are not explicit role events.
  Closing an audit-bearing group seals its parent even when it never had
  messages, preventing a recycled group ID from re-exposing old records.
  Trusted retention and closure of historical records remain separate.
- Group settings → Admin activity merges up to 20 recent role events
  with existing bounded join decisions, report reviews and announcements.
  The server limits reads to current verified admins; the view confirms
  that access before and after querying, and does not resolve former
  members' profiles. No background scan. The screen explicitly states
  that this history begins with the first recorded action and excludes
  earlier changes, departures and other permission edits. It is not a
  complete historical moderation or compliance audit.
- Isolated Firestore tests cover modern/legacy compatibility, actual role
  history and exact marker, atomicity, forgery and duplicate denial,
  old-client denial after first event, transfer, demotion, revoked read
  access, bounded queries, ordinary messages, departure and nonrecycling
  of a closed audit-bearing group. Frontend tests exercise the one-batch
  write and server-confirmed activity view. No real group or member
  permissions were changed in production. #12 remains partial; actual
  handset role changes/visibility, member/permission history and retention
  remain.

## Release 168 — verified member permission history

- The six existing owner-controlled member permissions for editing group
  name/description, pinning, direct invitations, and creating polls, events
  and tasks now commit their change and a new immutable metadata-only event
  in one atomic write batch. Each event contains the exact permission key,
  actor UID, old and new Boolean settings and a server timestamp. The
  before value is checked against the actual effective stored setting,
  including the legacy defaults (false for editing/pinning/inviting,
  true for poll/event/task creation). A stale before value, no-op, forged
  actor, unrelated change, missing or duplicate event fails atomically.
- The permission marker is independent of the R167 role marker. Previous
  clients retain their pre-existing permission-update behavior until
  the first recorded permission change; afterward an explicit edit of
  one of the six settings requires a fresh matching event. Role changes,
  ordinary membership transitions, name/photo edits and admin-only
  posting retain their own existing rules. Admin-only posting may override
  poll/event/task creation: a history row records the stored member setting,
  not a promise of effective access. The group close rule seals any
  audit-bearing parent, including permission-only groups without messages.
- Admin activity now merges up to 20 recent permission events with its
  existing bounded sources; verified current admins only. It validates
  the permission, before/after values and current access, labels the
  change explicitly, and does not look up former members. Role and
  permission histories each begin at their first recorded change;
  earlier actions, departures and admin-only posting changes remain
  outside these logs. This is not a complete compliance audit.
- Transfer confirmation explains in English and French that the recipient
  becomes owner while the previous owner remains an admin until separately
  demoted or leaving. There is no change to transfer authority.
- Actual isolated Firestore tests verify both modern and legacy defaults,
  all six transitions, current owner and before/after proof, invalid and
  stale updates, immutable bounded reads and owner transfer/demotion.
  Role history still works independently; a sealed permission-bearing
  group cannot be recreated to expose past records. A real 390 × 844
  Chromium fixture changed all six settings and reversed invitations,
  reopened Admin activity, saw seven server-verified entries, matched
  the parent marker and values, opened the transfer confirmation and
  canceled without changing ownership. No real production group was
  modified. #12 remains partial; physical two-device confirmation,
  member/posting history and trusted retention remain.


## R169 — Unsent private attachment caption recovery

- Private conversations now retain unsent attachment captions separately from the ordinary local text draft, including a caption typed before choosing a file. The bounded same-tab record is scoped to the account and peer (40 records, seven days). Reopening waits for confirmed chat access; a caption cannot be sent as text by mistake. Select the file again, or explicitly choose Keep as text message. Removing the last selected file preserves the caption with the same explicit choice.
- The exact uploaded-ticket recovery from R164 remains authoritative once a message commit is attempted; the caption draft is cleared before the commit. No automatic message send, upload, original bytes or reply reconstruction. Sign-out and deletion clear the relevant caption records. Existing plain-text recovery and remaining multi-file queue semantics remain.
- #43 remains partial; actual selected file bytes, other tabs/devices and background sync are not retained. Closed-app Moment push requires a privacy-safe current recipient authorization mechanism: the sender's Firebase token cannot read another user's private mute record. Do not expose recipients' mute choices through a caller-readable permission probe or rely solely on stale snapshots.


## R170 — Personal call calendar reminders and independent group setting wording

- Calls → Schedule still saves an account-specific plan on this device, not an automatic call, ring, background alarm or invitation. Saved future plans within one year now offer an explicit Calendar reminder panel with an optional display alarm (none, one, five, fifteen, thirty, sixty minutes or one day early; elapsed choices disabled). The local calendar file contains a generic Chater call title, exact UTC timestamp, opaque stable account/plan-specific calendar ID and optional display alarm; no contact name, username, photo, phone, link, attendees, or calendar-provider API. Import into a supported calendar app to receive its reminder. Removing a Chater plan does not remove or update an imported calendar event. Account switches cancel pending export and never render the previous account’s plans.
- Group information permission copy in English and French now describes name/description only and points to separate controls for direct invitations, links, photos and posting. No authority/rule changes. The previous wording incorrectly implied every direct invitation was admins-only even with the separate member invitation setting enabled.
- Roadmap #16/#42 remains partial; full synchronized background reminder delivery, group posting/invite interaction QA and physical Android/iPhone calendar import are still required.


## R171 — Verified group posting permission history

- The current administrator can independently save the admin-only message posting setting, without modifying group name/description or member activity/invitation controls. The UI displays the current setting and explicitly explains the activity creation override and independent participation/invitation rights. English/French labels included.
- Every new explicit posting change atomically writes a single immutable postingHistory record with authenticated current admin, exact old/new effective booleans (including legacy default), server timestamp and independent fresh lastPostingEventId. Older clients may edit posting before the first record; afterward stale/unrecorded changes, mixed writes, no-ops, forged actor and marker reuse are rejected. Normal name/avatar edits, direct invitations, existing poll votes, permitted messages and independent role/member permission history remain unchanged. Current verified admins can request up to 20 posting records alongside previous sources; demotion revokes access. A posting-audited empty group is sealed on closure to prevent ID reuse.
- #12 remains partial. Member departure history, earlier unrecorded changes, trusted retention and physical two-device acceptance remain. This is not a complete audit trail or a snapshot of effective access.


## R172 — Resume a confirmed portion of private attachments

- Actual two-part upload for selected files over 5 MiB through the existing 10 MiB cap (direct, group and Saved notes). A first confirmed 5 MiB chunk is private, ticket/account-scoped and immutable; retry checks R2 for that exact full-file hash and only uploads bytes not already confirmed. The remaining portion is assembled and its entire SHA-256 verified before conditional immutable final R2 storage at the existing attachment path. Completed-upload acknowledgment loss is recovered by exact verified metadata, never overwriting a final object. No automatic message send, no new ticket on an interrupted same-file attempt.
- Each request rechecks verified identity, ticket age, active profile and group posting permission where relevant; final access rechecked after body processing. A separate staging prefix is covered by a one-day lifecycle expiration and account-deletion cleanup. Existing final objects and original default multipart abort rule unaffected. No new bucket, credentials or paid infrastructure. Active account storage reporting still counts its normal owner prefix, not temporary staging bytes.
- Stop aborts the in-flight request; explicitly retry with the same retained file in the same chat within 14 minutes of ticket creation (server max 15). No persisted file bytes across page reload/device, no guarantee of background uploads, no silent retry. Smaller files keep existing transfer. #19 remains partial and real handset interrupted upload/download QA is required.


## R173 — Verified membership departures and safe audit-bearing account closure

- Explicit non-owner self-leave and authorized single-member removal now atomically write an independent immutable departureHistory event, with actual actor, subject, prior admin bit, distinct left/removed kind and server timestamp. Existing owner/admin/subject authority and exact member/admin list transition remain. Older unrecorded changes are accepted only until the first departure event; afterward marker omissions, stale writes, standalone/forged/mixed events and multiple removals are denied. Current verified admins have bounded recent access; former identities are anonymized in UI without extra profile lookup.
- Account-deletion membership cleanup uses the same self-leave event. It now seals a sole-owned legacy or audit-bearing empty group rather than attempting a prohibited physical deletion; only a modern, confirmed empty, never-audited group is eligible for physical parent deletion. Historical records cannot be exposed through group ID reuse. No real account deletion or production groups modified in tests.
- #1/#12 remain partial: group closure history, prior changes and trusted retention remain; physical two-device acceptance and account-closure race/retry QA are pending.

## R174 — Slow-uplink resumable upload protection

- Increase only resumable body requests to at most 180 seconds (status checks remain at most 120 seconds), bounded by the original 14-minute local ticket window measured conservatively before the ticket write. Requests cannot receive a zero/unbounded timeout. An expired ticket requires explicit file reselection; no automatic retry, new ticket, or message commit. The smaller-file one-shot path, server ticket expiry, SHA-256, account and group access checks, private staging lifecycle and final conditional storage are unchanged.
- Explain the original-start recovery deadline in the shared direct/group/Saved attachment queue, and provide stage-specific timeout guidance without claiming an unacknowledged part was or was not stored; explicit retry checks confirmed server state first.
- Synthetic rate-model regression checks use an 8 MiB file at 450 and 300 kb/s and a 200 kb/s timeout, then verify exact remaining bytes and same ticket without automatic resend. These are modeled conditions, not carrier performance measurements. #19/#48 remain partial pending actual Android/iPhone weak-network upload/download testing.

## R175 — French Moments interface

- Core Moments rail, data-saving/explicit loading, viewer navigation, reaction/reply/remove/report controls, captions and exact user content, gallery and text-mode composer, photo controls, voice/music entry, sharing progress, and selected fixed notices are available in English and French. Time formatting follows the selected language. Language switches do not change Moment IDs, selected media, drafts, published content, viewer tracking or permission checks.
- Moment privacy audience choices, consent wording, verified-only load/save controls, report reasons and privacy notice, and foreground Moment notification settings are translated. Keyboard initial focus and Escape continue using a stable nonlocalized selector. Raw server errors and some advanced editor/recorder controls remain English; no translation service or extra remote reads.
- #42 remains partial: advanced editors, other panels, additional languages and physical Android/iPhone accessibility and language QA remain.


## R176 — Explicit photo and text Moment playback pause

- A visible, labeled, keyboard-accessible Pause/Resume button is available for still-image and text Moments, before loading as well as during playback. Pausing does not request media or mark an unloaded item seen; Data Saver still requires Load photo. The countdown stops at the elapsed position, and explicit resume continues from that point.
- Manual pause belongs to the exact story/account/media identity and survives closing a report, reply or readable-text panel. Opening a readable-text panel while already paused offers Done reading instead of implying playback will resume. Manual navigation resets pause for each newly selected Moment. Existing native video/audio controls are unchanged. English/French labels, 44px target, visible focus.
- #45 remains partial; physical phone, keyboard and screen-reader acceptance remain.


## R177 — Edit published Moment captions

- The verified author can add, edit or remove the caption of a still-active Moment during the first 15 minutes. No replacement of media, author, type, audience or expiry; the exact existing record is read in a transaction before writing only a changed caption (up to 180 characters). A concurrent edit, deletion, account closure or expired window is rejected; the visible caption is updated only by the confirmed feed.
- Isolated Firestore tests cover verified owner changes, unauthorized or unverified users, time limits, legacy/future timestamps, exact field allowlist, no-op/oversized/missing captions, and unchanged media and existing view activity. No production test Moment is created.
- Editing pauses the viewer, keeps independently paused images paused, does not start previously paused media, and leaves Data Saver loading opt-in. English/French labels and keyboard/Android Back cancellation; expiry disables save. #17 remains partial, physical handset and cross-device conflict acceptance remain.


## Release 178 — Local Moment photo colour adjustments

- On an ordinary still JPEG, open Adjust colour to adjust brightness, contrast and saturation or choose Natural, Vivid or Black and white. Apply explicitly to render the actual cropped/rotated RGB pixels into a bounded high-quality JPEG. Preview and share reuse those exact bytes; no CSS-only effect or second optimization. Changing crop/framing after a colour adjustment regenerates from the original, not a previously compressed preview.
- Pending colour or framing drafts disable sharing. Discard pending colour changes without affecting the current preview; Reset restores the original file. Caption and confirmed edit settings survive a failed upload. The existing cancel/unmount and size/type/motion-photo protections remain. Colour controls and presets are available in English and French; no network or database changes.
- Pixel math tests verify monochrome, neutral byte preservation, clamping, invalid input rejection, alpha preservation and actual canvas pixel writing before JPEG encoding. Composer tests verify explicit apply, combined crop, exact preview/share retry, and discard/reset. Physical Android/iPhone image encoding, appearance and upload QA remain.


## Release 179 — Manual phone calendar reminders

- The existing calendar reminder flow now includes Show manual setup for saved local calls, upcoming group events and open tasks assigned to the current member. It shows a generic Chater title, local date/time including time-zone label, and the selected reminder interval and exact reminder time. No contact, group name, private event/task title, location, attendee, URL or account identity appears in the manual panel.
- For group records, the same fresh server verification as the calendar-file export must succeed before details appear; membership, title/time changes, task reassignment, account change, stale snapshot and expiry invalidate the confirmation. The local call fallback requires no file generation, API call or clipboard access. The existing calendar-file download remains unchanged.
- The panel clearly states that nothing has been added to a calendar and no alarm has been set. Users must create their own calendar entry and verify alert preferences. Google documents computer import rather than Android file import ([official instructions](https://support.google.com/calendar/answer/37118?co=GENIE.Platform%3DAndroid&hl=en)); iPhone manual calendar entry is a fallback rather than a claimed Safari file-import path. The details may sync to a calendar provider and will not update if the Chater plan changes.
- Regression tests check generic details and exact timestamps, explicit confirmation and no download/write/call, failed or stale confirmation, reassignment, chosen reminder expiry, and French labels. Real handset calendar import, manual creation and OS alert delivery remain physical QA; the synchronized native reminder roadmap remains partial.


## Release 180 — Daily quiet message hours

- Notifications settings now offer opt-in daily quiet hours with a start and end time, including overnight windows. Equal or invalid times cannot be saved. Each account/device has a separate record independent of one-hour/eight-hour temporary quiet periods and the registration state. Turning off one preference does not cancel the other, and another account is unaffected.
- Foreground code computes the device wall-clock minute, updates with a local clock timer (no repeated network or storage polling), refreshes on visibility/focus and same-origin preference changes, and preserves known preferences on read failures without reporting confirmation. Both start and end boundaries repeat daily in local device time; daylight saving/travel follow the device's clock.
- Actual service-worker message push checks the authenticated active recipient, existing mute/block readiness and both quiet records before selecting silent notification without vibration. Direct/group/mention alerts remain visible in the OS; in-app banners are hidden. Calls, missed calls, other alerts and unread counts remain independent. OS sound behavior is device-controlled; no new cloud services or paid billing.
- Unit, UI and actual service-worker VM tests cover exact same-day/overnight boundaries, invalid/mismatched records, isolated accounts, temporary versus schedule changes, read failures, and message/mention sound versus calls. Physical Android/iPhone alert, install/update and device-time-zone tests remain.


## Release 181 — Checked unread counts in the inbox

- Chats → Unread → Review unread counts → Check this page → Show checked counts in inbox displays the checked positive direct/group counts in the existing accent, including chats whose latest message was outgoing or hidden. A manually marked unread chat stays visible with a dot; incomplete positive counts use a plus, and incomplete zero or failed checks do not become a confirmed zero or suppress the normal unread indicator. Search and archive scope are retained.
- Only the explicitly checked page (at most four chats) is displayed, without additional reads, writes, listeners or background polling. These are labeled snapshots, not live counters. They expire one minute after the check started, or sooner on confirmed state/account/filter changes, disconnect, blur, visibility change, opening a chat or explicit clearing. Expired checks require explicit refresh; no persistence across reloads. No read receipts or changes to read watermarks.
- English/French controls and accessible badge labels. Regression checks cover direct/group results behind outgoing messages, incomplete lower bounds, errors/zero, expiration, state invalidation, leaving/re-entering the filter, offline and no extra calls. Physical Android/iPhone two-device read synchronization and automatic exact inbox counts remain pending; #8 remains partial.


## Release 182 — Media reference check and slow unread expiry

- Settings → Help → Media reference check performs a fresh, explicit verified-account read of the saved profile (photo and general wallpaper) followed by up to 51 personal chat-preference documents and 51 Moment records filtered to the current author. At most 50 records from each list are classified; the additional row only signals partial coverage. Any failed, cached, pending or wrong-owner snapshot rejects the check; cancellation or account change stops further reads and suppresses late output.
- Aggregates current expected R2 references, known historical identifiers mapped to the current R2 origin, older public Moment references (not authenticated private Moments) and references needing review. Private Moment classification requires the exact owner and record identity; other paths require the expected owner and category, with no credentials/query/fragment or decoded path separators. No raw URLs, filenames, identities or content shown in the result. No media fetch or deletion, no legacy-provider request, no metadata write. Reference checks are not object existence, byte integrity, confidentiality or access checks. Group-shared images, local-only settings, chat attachment tickets and other members are not audited.
- Unread review now immediately explains expiry if the bounded check completes after the original 60-second window. A single local deadline timer removes the display action if the user waits at the result screen; explicit refresh only, no extra network reads or auto retry. Tests exercise completion at 59, 60 and 61 seconds and subsequent expiry. #8 and #22 remain partial; physical and cross-account media verification remain.


## Release 183 — Active Moment queries and separate historical audit

- The Moments feed subscribes to each existing authorized owner using uid equality and the integer expiresAt greater than a fixed cutoff taken at that subscription's start. The uid ASC / expiresAt ASC collection composite index is required. Existing local expiry checks and 15-second local-only timer hide later-expiring entries; no polling, recurring resubscriptions or broad fallback. Pending writes remain excluded, stale callbacks from unsubscribed owners cannot restore rows, and viewer/media access rules are unchanged. Legacy records with valid numeric future expiry still appear. Old expired metadata is not deleted or modified.
- Settings → Help → Media reference check defaults to active own Moment records as of the query cutoff. An explicitly selected historical sample uses the previous documented document-ID order, including expired records; selecting the scope alone performs no reads. The cap of 50 inspected rows plus one partial sentinel, aggregate-only reporting, privacy and cancellation rules remain. Invalid or mismatched active rows reject the check.
- Isolated Firestore fixture seeded 50 expired rows before active IDs, plus the exact boundary, two active (including legacy) and another owner's entry. The old query returned 51 rows and the first 50 were expired; the active query returned exactly two. Current owner and established contact allowed, stranger, blocked, unverified and broad queries denied. Local UI test shows expiry while tab stays open with no new subscription. No measured carrier speed or savings; production index must be Enabled before publishing.
- #18/#22 remain partial. Firestore TTL cannot use the existing integer field; related child views/reports and server-authorized retention require a separate design. No billing or TTL changes.


## Release 184 — Account deletion readiness

- Chat settings → Account → Delete account now offers an optional **Check account readiness** before entering a password. The explicit read-only check verifies the current owner's closure marker then current group membership, at most 100 confirmed records and one extra sentinel. It counts groups requiring ownership transfer, sole-member owned groups and groups the account would leave, naming up to ten transfer blockers. An incomplete sample can never imply there are no other blockers. A recorded profile-removal stage skips the membership read and explains that sign-in deletion remains.
- Cached, locally pending, malformed, wrong-account or duplicate membership records are rejected. Closing the panel, starting deletion, going offline, switching account, blur or hiding the tab invalidates results and suppresses late responses. A one-minute deadline begins with the explicit check; slow responses expire immediately. No writes, storage requests, reauthentication, deletion or extra automatic reads are triggered by this preview.
- The actual password-confirmed deletion independently verifies the closure marker and group membership using fresh server snapshots, rejecting pending or malformed records before any R2 deletion; token refresh now precedes the last membership check. Shared group/message history remains protected by existing rules. Synthetic regression tests test a pending membership rejection before media cleanup, ownership transfer refusal, and interrupted sign-in recovery; an isolated Firestore query test verifies owner-only closure marker and membership-scoped reads without changing rules.
- #1 remains partial: preflight is not an atomic cross-service closure, cannot guarantee that membership stays unchanged after the check, and does not audit media/storage cleanup. Physical test with a disposable account and a shared group is still needed; never delete the actual tester account.


## Release 185 — Encrypted backup of Saved Messages files

- Saved Messages now includes **Back up saved files**. The existing owner-only notes listener includes metadata changes; only server-confirmed, non-pending exact note/ticket attachments are available, newest first. Local filename search narrows the first 100 matching candidates without fetching another page or any file. Explicit selections survive search changes; removal of a selected note, pending/cached snapshot, leaving the screen, changing account or access, or going offline cancels or withholds the archive.
- The action downloads up to five explicitly selected supported files (20 MiB total), using the existing authenticated private notes endpoint by exact note ID. The independent server-only validation verifies owner identity, immutable note ID/attachment ticket, exact metadata, positive timestamp and non-deleted note before each set of downloads and again after local encryption. Any changed/missing record, invalid snapshot, wrong-size file or account change prevents download of the completed archive. Nothing is sent to another account, automatically uploaded or written back into Chater.
- Uses the existing passphrase-protected .chatermedia format and Help → Encrypted media archives reader; the file bytes and filenames are encrypted locally and recoverable individually. Saved text notes and captions are not included. No new server service, rules, indexes or paid billing.
- #33/#34 remain partial: full encrypted backup, text notes, automatic media backup preferences, live restoration, real handset download/recovery QA remain. Synthetic tests exercise selected-file exact owner read, notes route, search, metadata changes, cancellation, wrong owner/ID and deletion during encryption; existing actual crypto roundtrip and private Worker gates remain.

## Release 186 — Encrypted Saved Messages text archives

- Saved Messages → Back up saved text, separately from file backup, uses an explicit recent or inclusive local date range (up to 31 days). Two bounded server-only queries of the verified owner's notes, each at most 301 records with a 300-record export cap and partial-history label, must return identical confirmed record identities, timestamps, text and caption flags. Deleted, changed, malformed, pending or cached records, account change, cancellation and disconnect withhold the archive. Existing notes are immutable; the two checks do not make future deletions atomic with a local download.
- The archive includes nonblank text and captions, UTC timestamps and a generic caption label; no file bytes/names/links, account IDs, drafts or empty attachment rows. It uses the existing authenticated local AES-GCM passphrase format and is opened in Help → Encrypted chat archives. Download name is chater-saved-text.chaterbackup; preparation is not proof of device download. No upload, database write, live restore or cloud billing change.
- Synthetic real WebCrypto tests verify correct/wrong passphrase, date boundaries, cap, cancellation, owner/record changes and local download gating; isolated Firestore query fixture verifies owner-only ordering and bounds and deleted-row changes. Actual handset archive storage/reopening, full backup/media preferences and live restoration remain pending. #33/#34 remain partial.

## Release 187 — French account, profile and privacy controls

- French now covers the account switcher, four-account limit, saved-session removal meaning, sign-out confirmation, permanent deletion warning and interrupted-deletion password/recovery screen; the security panel includes verification, sign-in activity and alert, presence, private-chat read receipts, password change fields and fixed known notices. The profile view/editor includes the About/location/occupation visibility choices and explanation of what remains discoverable. English remains the default. Dynamic user names, e-mail, usernames, profile text, drafts, internal IDs, permission values and unfamiliar server notices stay unchanged; changing interface language never submits an action.
- The account deletion readiness result now explains the existing route: cancel deletion, open the intended group, Group settings → Members → Transfer ownership beside the intended member, identify same-named groups by their member lists, and recheck. Former owner remains admin until demoted or leaving. The same guidance appears in French; no automatic transfer, destructive mutation, additional read or change to account deletion permissions.
- Tests cover French security labels, canceling permanent deletion, exact identity and profile draft/visibility preservation when language changes, account switcher drafts, sign-in alert review/dismiss and same-name group blockers. Existing English and full regression gates apply. Real handset layout and locale QA, additional languages and the remaining privacy/security/closure architecture are still pending.

## Release 188 — Automatic exact post-deployment verification

- After a successful GitHub Pages publish on the original public repository, the existing deployment job checks the actual public root against local index.html, manifest, service worker, call-push service worker, five icons, all generated Vite JavaScript/CSS files (including lazy chunks) and the generated Workbox runtime from the same build. It compares decoded byte length and streaming SHA-256, content type and successful status; no remote-derived URLs, redirects, credentials, arbitrary file paths, Firebase or private user data. Local file count and byte budgets are enforced. Exact verification covers 20 files in the current build; licenses are not included in the probe.
- Up to three total attempts per file, six concurrent reads, 12-second timeout each, 10/20-second fixed retry waits for failed files only. A failed check makes the deployment workflow fail visibly and records a sanitized per-file summary; it does not silently roll back or imply Pages was not published. Public service-health checks still run after a successful publish even if artifact verification fails. Existing six-hour health schedule unchanged. Both post-publish steps are guarded to the original public repository; no new scheduled runner, paid service or server-side mutation.
- Node fixtures cover exact bytes, same-size corruption, partial/oversized HTTP bodies, wrong content types, redirects, missing files, local path/symlink and count bounds, retry recovery, and no private exception/response text in summaries. Actual R187 baseline comparison passed 20/20 first attempt before publishing this workflow. No claim of authenticated health, real-device app install, delivery or full independent security audit. #40/#49 remain partial.

## Release 189 — Optional low-data outgoing voice audio

- Connected one-to-one voice/video calls offer **Low-data audio** separately from low-data video. Enabling requires one active outgoing RTP audio stream with positive sent packets and an actual Opus codec ID in sender statistics; the offered codec list is not enough. For other or unconfirmed codecs, no parameters are changed. The explicit setting changes only the outgoing microphone sender's bitrate ceiling to 32 kbps or an existing tighter limit, never raising it. Incoming audio/video, microphone/mute state, current track, camera and signaling remain unchanged.
- Read back the sender parameters before reporting success. Restore the exact original limit (including absent limit) on explicit request; an uncertain or lost cap offers restoration, not a falsely confirmed setting. During reconnect the control is disabled and its readback rechecked on connection without automatically reapplying or renegotiating. No stats polling or new network service; no setting persisted across calls. English/French UI warns that voice quality may decrease and total data use is not measured. WebRTC maxBitrate is the payload-level TIAS ceiling, not total IP/transport traffic ([WebRTC specification](https://www.w3.org/TR/webrtc/)).
- Synthetic tests cover Opus vs other codecs/pending stats, cap/restore, tighter caps, cancellation, ignored/denied parameters, changed encoding, reconnect and separate video/mute controls. Optional real Chromium loopback harness uses synthetic local audio and no network/STUN; in this test environment the peer never gathered ICE candidates, so no packet delivery was verified. Explicit parameter-only mode with negotiated local offer/answer confirmed actual Chromium cap and restoration on the same track, but not a connected call. Real Android/iPhone, weak-network audibility, actual bitrate and TURN/carrier coverage remain pending; #27 partial.

## Release 190 — Independent private in-app message banners

- Settings → Notifications → In-app message alerts offers Show sender and group names (existing default), Hide sender and group names (generic private banner) and Hide in-app message banners. A local generic example reflects the confirmed style, no sample from the user's actual messages. The foreground direct/group toast omits names from rendered and accessible text in private mode; Open chat/group remains an explicit action. Message contents were never included. The choice does not hide names elsewhere in the application.
- One account/browser-scoped local storage preference; same-tab and cross-tab updates without network writes. Corrupt or unreadable preferences fail to private generic banners, and unsuccessful writes do not claim a saved choice. A closed account's optional local preference is removed; switching or signing out does not copy it to another account. English/French settings and alert controls.
- Off combines with the existing foreground quiet gate; clears current/pending alerts and skips candidate verification reads while retaining confirmed membership/recent peers. No replay of suppressed arrivals. Existing mute/block checks, background Web Push registration and notification privacy, daily/temporary quiet, call/Moment/event alerts, message delivery and unread counts are independent. No server rules, service worker, backend or billing changes.
- Targeted tests cover cross-account/tab behavior, storage failure, no names in generic DOM, hidden alerts, explicit navigation, pending candidate cancellation and no replay or additional read while off. Physical handset foreground/locked-app notification QA remains; #30 partial.

## Release 191 — Text on photo Moments

- Add Moments → Gallery → Edit photo → Add text to photo offers up to 120 characters, top/centre/bottom placement and a light or dark opaque high-contrast panel. It wraps text by grapheme where needed and fits a bounded region of the final cropped image, using actual canvas glyph metrics. Unreadable layouts fail with guidance rather than silently clipping text. English/French controls; use the separate accessible caption for the text because the overlay is rasterized.
- Apply renders the text after rotation, crop, framing and colour adjustments into the actual prepared JPEG. Pending edits disable Share and other photo editing controls until applied/discarded; failure keeps the previous preview, and cancellation prevents a late edit from replacing a newer selection. Text can be removed without resetting the crop or colour. Exact preview file is reused for sharing and retries; Reset returns the original untouched source, and edits never upload before explicit Share. No new storage, rules, network, or share-audience changes.
- Regression tests cover local apply, dirty gating, discard, crop, removal, caption, reset, retry and fitting/invalid text. Optional real Chromium synthetic JPEG fixture verifies cropped dimensions, contrasting raster panel and actual text pixels, original bytes and unchanged reset. No production Moment was posted. Physical mobile gallery, preview readability, actual sharing and codec support remain pending; #17 remains partial.

## Release 192 — Private account-report abuse protection

- Chat options → Report continues to allow an explicit metadata-only report of another known account, even when a chat has not started or either party has blocked the other. New submissions require a verified active reporter profile, no account closure, an existing other profile, a bounded valid report ID and exact two-account conversation identifier, one permitted reason and server timestamp. Messages, attachments, and private profile details are not copied.
- One owner-private accountReportRate document is atomically linked to each new top-level report by report ID and server time. Firestore enforces at least 30 seconds between direct account reports from one account, regardless of recipient, session or device. A marker cannot be advanced alone, reused for multiple reports, arbitrarily reset or deleted before committed account closure; report receipts remain immutable and reporter-filtered, and older receipts remain readable through the existing bounded list. Independent reporters, group message and Moment report paths are unaffected. Older clients must update before submitting new direct account reports under the new rules.
- The report dialog explains metadata privacy and pacing, prevents duplicate in-flight submission, retains the reason on uncertain confirmation, and advises checking My reports before retrying rather than asserting that an uncertain write failed. Successful submission does not claim that a moderator reviewed it. English/French controls. Account closure removes the private marker atomically with the profile, not historical reports.
- Isolated emulator tests verify valid and denied writes, marker/report mismatch, missing or unverified accounts, content forgery, blocked peers, independent reporters, multiple sessions/recipients, multi-report batch denial, expired cooldown, inaccessible reports and marker scope, owner-only historical receipt list and closure. Full existing rule suites and synthetic UI tests remain required. No production report or account closure is tested; platform-wide moderation and other abuse limits remain pending (#32/#38 partial).

## Release 193 — Drafts and interrupted sends in the inbox

- Verified accounts can choose **Drafts** from the existing horizontal Chats filter row. It reviews only local recovery records for currently server-confirmed direct conversations, confirmed saved contacts with loaded profiles, confirmed group membership, and the owner's Saved Messages; no extra database query, listener, or write. Unknown/removed group or unsaved-peer identities are never exposed from storage. Online state, confirmation loss, tab/account changes and opening a chat hide or re-scope the panel. Saved Messages may still show its own local status offline.
- Exact existing validated interrupted file or text recovery takes precedence over an unsent attachment caption or normal locally saved draft; a pending Saved Messages note has a distinct check status. The panel lists current confirmed names and generic statuses only, newest timestamped recoveries first, up to 100, and allows name search and explicit refresh. Plain older direct text drafts have no stored timestamp. Expired/malformed records are excluded using the existing validators in non-pruning mode. Nothing is added, changed or removed from storage, and local storage denial or an unconfirmed scope is not reported as complete coverage.
- Opening a result navigates to the existing chat/Saved Messages and its recovery workflow. The user still explicitly checks/retries the original pending identity or reselects the attachment, never an automatic resend or fabricated delivery. The local record is rechecked on click, and the panel refreshes on return. Unsent original file bytes are not retained. English/French controls; no raw draft text, filenames, ticket IDs or recipient snapshots in the overview. Direct and group current-access gates remain unchanged.
- Tests cover exact scope, pending-file precedence, malformed/expired records without pruning, cross-account isolation, bounds/storage denial, explicit opening, revoked or cached membership, and one-row filter navigation. Physical two-device and offline/reload testing remain; #43 partial.

## Release 194 — Open Chater QR codes from screenshots and saved photos

- Find people → QR scanner and Groups → Open invite support local PNG/JPEG gallery scanning (up to 10 MiB, 16 million pixels, 8,192 pixels per edge), alongside the existing paste and explicitly enabled camera. The local scanner verifies the still image format, rejects malformed/animated PNG or unsupported JPEG containers, bounds the drawing surface to 1,280 pixels on its longest edge and uses the existing local JS QR decoder. No camera permission, image upload, metadata collection, image persistence, or external QR service. Unsupported/blank images suggest a smaller crop.
- Only exact canonical Chater application profile links or valid Chater group-invite links (or the current application base in a test/alternate deployment) are accepted from an image; reject foreign URLs, alternative paths, mixed/extra query/hash fields and profile links in group-only flow. The scan fills a normalized username or invitation link for review. Find/Open is still explicit, and the existing profile/invitation access and approval checks apply; no automatic profile lookup, external navigation, group join, message or contact add.
- Closing, changing account, cancelling, switching to camera, or starting a different manual search aborts/suppresses stale image results. Camera and gallery actions cannot run concurrently. The gallery status and instructions include English/French translations, and the source is released after scanning. No Firestore rules, storage or paid infrastructure changes.
- Unit and synthetic UI tests cover file bounds, canonical URL scope, explicit review and cancel, and genuine local decoding of actual PNG screenshot and JPEG photo QR images plus a blank PNG in isolated Chromium. Physical Android/iPhone gallery selection, crop, and installed app flow remain pending; no production QR image selected or real invitation opened. #2/#13 remain partial.

## Release 195 — Bounded fast people discovery

- The live Find people / Start a conversation search formerly downloaded the entire public users collection for every debounced input, then matched locally. It now waits 350 ms after typing (the Search button starts immediately), performs one or two existing single-field prefix range queries (displayNameLower and, for plausible handle prefixes, usernameLower), each at most 20 rows plus a sentinel. Ranking prefers an exact username, exact name, then starting matches; results are deduplicated by current document ID, restricted to valid handles and public display fields, exclude the searching account and omit unrelated fields. A valid complete handle can also check its exact username claim and confirmed profile if no exact indexed result exists, including older profiles lacking the search fields.
- A single 40-row document-ID-ordered substring/legacy page (plus sentinel) is checked automatically only when no indexed/exact result is found, preserving useful live partial-name matches. For other partial matches, press Search more profiles to advance an exact cursor by one bounded page, even if the previous page contained no matches. Cap five pages / 200 inspected profiles and 100 displayed matches per term; show checked scope, end of scan, or limit/refine guidance instead of representing partial results as exhaustive. Sentinels are not counted as inspected; at most 85 returned documents in an initial search (two 21-row prefix pages, two exact reads and a 41-row fallback), then at most 41 per explicit page. No whole-directory fetch or automatic additional pages. This changes only the app's query strategy; it is not server-side privacy or abuse-rate enforcement, and does not promise complete arbitrary substring search of a large directory.
- Search requires the current verified app account and server-confirmed snapshots. Stale/superseded responses after typing, close or account switch are ignored; same-request duplicate in-flight guard and no redundant immediate search when already completed. Failed page retains the prior confirmed cursor/results for explicit retry. The existing profile review, contacts consent and QR routes remain; no extra public-profile fields, security-rule or index mutation. French coverage/progress labels.
- Isolated actual Firestore fixture with 255 synthetic directory profiles confirms bounded index prefixes beyond the scan window, exact old username claim, Unicode prefix, empty first substring page then two later matches, exact 40-row cursor boundaries, five-page cap, and unauthenticated denial under unchanged R192 rules. Unit and UI regressions verify partial matches, explicit page advance without auto scan, duplicate filtering, malformed/cached/late responses and profile review. No measured carrier speed/billing claim. #2/#49 partial; 45 of 51 remain.

## Release 196 — Smaller private MP3 attachments

- Direct chats, groups and Saved Messages now offer the existing explicit Optimize audio workflow for supported ordinary mono/stereo MPEG-1 Layer III MP3 (256 KiB–10 MiB, 1–30 seconds), as well as PCM WAV. It inspects the full frame chain and actual sample-rate/channel/duration bounds before decoding; rejects unsupported MPEG variants, arbitrary trailing bytes, malformed/oversized tags, free-format frames and changing channel count or sample rate. The browser decoder must independently confirm the source duration and channel count. The existing WAV mode remains available.
- The re-encoded local copy uses the same supported audio recorder formats and mono/stereo bitrate targets. It must retain the full decoded duration and channels, non-silent channel peaks and active one-second audio portions, and save at least 15% against MP3 frame bytes (not just stripped tags). It is not lossless or a perceptual-quality guarantee: users can preview the audio and restore the unchanged original before sharing or saving; if unavailable, cancelled, hidden, permissions change or verification fails, the original stays selected. No microphone, cloud conversion, storage change, added network request, or automatic send; the existing 10 MiB limit, private upload/ticket and photo optimization behavior stay unchanged.
- Regression tests cover bounded frame parsing, malformed input, duration/rate/channel mismatches, lost audio intervals and explicit queue retry/original preservation. The isolated actual Chromium MP3 fixture (generated 8-second stereo test tones, not user content) encoded about 322.6 KB of MP3 frames into about 161 KB of WebM/Opus, decoded 8.10 seconds with both early/late audio channels present, preserved original bytes and cancelled an in-flight conversion. Real handset encoder support, quality and weak-network delivery remain; #20 partial, 45 of 51 remain.

## Release 197 — Reliable private media playback and accessible audio controls

- Chater's compact voice/ordinary audio waveform players share one explicit playback focus in the current application document. Starting another pauses the previous audio without restarting it; it will not automatically resume. A private voice/audio download receives its play intent at the tap, not at completion: if a newer play was requested, a slower old download may become available but will not autoplay or interrupt the newer one. Native private chat gallery audio/video, inline full-screen video and queued local media preview playback also participate using their actual play/pause events; no automatic play added. Component cleanup pauses its own media without affecting a newer owner. This does not control other tabs, calls, Moments, external apps or OS media focus.
- The waveform prioritizes finite confirmed native media duration over a recorded filename/decoded estimate, retains a valid fallback for formats with initially unknown metadata, clamps the visible elapsed/total position, respects actual seek readback (including failure), and resets source-specific duration/position/speed on changing to a new URL. Play/Pause, elapsed versus total and actual speed are clearer to assistive technology, in English/French. Keyboard focus is visible; the original compact colors, bubble layout and controls remain. Preview or download failure keeps existing fallback; no added microphone access, upload, new network or backend mutation.
- Synthetic UI tests verify exclusive playback, out-of-order authenticated attachment downloads, stale play resolutions, native gallery/preview focus, actual seek/rate readback, source changes and teardown. An isolated Chromium fixture uses generated 8-second WAV tones with actual media playback, switching and pause, native duration/seek/rate, stale intent suppression and cleanup; no production audio, message or call used. Physical Android/iPhone media focus, screen reader, weak network and recipient playback remain; #45 partial, 45 of 51 remain.

## Release 198 — Server-enforced group-report abuse protection

- Reporting a specific group message still requires a current verified member, the actual other sender and exact existing unretracted message, deterministic one-per-member/message report ID, permitted reason and server timestamp. It now additionally requires an active verified account that remains open through the commit. The UI writes the report and owner-private groupReportRate marker in one batch; no message text or media contents are copied.
- Firestore enforces at least 30 seconds per reporter between new group-message reports across all groups, sessions and recipients. The marker binds the exact group/report, cannot be created or advanced alone, reused for two reports, overwritten with device time, deleted/reset by a live account, or used in a closure transaction. Older clients must update before submitting new group reports. Existing group reports, reporter and administrator visibility, one-per-message identity, immutable content and current admin review decisions are unaffected; direct account and Moment reporting have separate controls. No new admin authority. Account closure removes only the private pacing marker with profile closure; report history remains intact.
- Group report dialog retains the reason and checks its exact previous report on ambiguous submission; it explains the cooldown and advises checking status before retrying, not automatic retry or a moderation outcome. Isolated security fixture verifies valid modern/legacy group submissions, other reporters, cross-group/session pacing, forged and deleted-message denial, wrong marker/ID/time, multi-report batch rejection, receipt privacy, current admin decision and closure cleanup. An unrelated call-invitation expiry fixture now derives aged timestamps from actual server-confirmed timestamps and uses a server-only expired-link read rather than a near-boundary runner-clock/cache assumption; call-link production rules are unchanged. Existing rules suites and app regressions remain required. No production report submitted. #13/#32 partial; 45 of 51 remain.

## Release 199 — Device storage and offline app readiness

- Settings → Help → Device storage and offline app is separate from Account storage (R2). The explicit local check reads the browser's approximate storage use/quota and actual persistence status, and clearly identifies the estimate as website-origin-wide (potentially other apps on the same host), not free space on the phone or cloud account quota. Unknown/unsupported/error results are not zero or healthy. No automatic checks, analytics, account data, cache-key listing, network request or storage mutations.
- It checks whether the current page has Chater's exact scoped active service worker, uses only the exact Workbox precache name for that scope, reads bounded cached HTML into inert template content and compares the current module entry and stylesheet URLs. It verifies the cached shell's entry/preload resources by exact URL and media type, rejecting missing files, mismatched loaded version or a changing controller. A match means only that the current shell and checked entry files were found, not an authenticated offline launch, all lazy chunks, message/media retention or background sync. User should not clear website data to diagnose an issue.
- If persistence is not granted and supported, the user may explicitly request storage protection from the browser. It applies to the entire origin, may affect other apps sharing the host, is no backup and does not prevent deliberate data clearing. Check persisted() again before reporting protection, never infer it from the request result. No automatic request or forced permission. English/French labels; stale async results after unmount ignored.
- Unit/UI tests cover scope, exact cache lookup, missing/old files, media type, bounded HTML, changing controller, unknown estimate, explicit request and denial/readback. Isolated actual Chromium service worker/CacheStorage fixture confirms current shell match, missing entry, old cached shell and genuine storage estimate; no production cache mutation or persistence request. Actual Android/iPhone installed/offline reboot and browser eviction behavior remain unverified. #21/#43 partial, 45 of 51 remain.

## Release 200 — Silent video Moments

- Moments → Gallery → video → Trim adds an explicit Remove sound from shared clip choice when the browser supports local video preparation. It does not mute the original or just the viewer: the recorder receives only the captured video track, never the original audio track. The prepared MP4/WebM container is inspected for exactly one video track and zero audio tracks, then independently decoded to confirm the displayed dimensions and selected clip duration before sharing. Unsupported or uncertain output is never offered as silent.
- The current 1–30-second selection and 50 MiB Moment limit remain. Sound-preserving clip preparation retains its previous path. Selecting or clearing Remove sound invalidates the previous prepared output; the user must prepare and preview the new choice explicitly. Cancellation, hidden tab, decode/encode errors and account/composer closure retain the original and suppress late outputs. Browsers that cannot preserve sound but can prepare a silent clip offer that choice explicitly, never by default. No microphone capture, remote conversion, backend changes, automatic sharing or production test post.
- The exact prepared video and caption go through the existing private Moment upload flow. English/French sound controls and honest result labels. Unit/UI regressions cover actual container-track validation, stale prepared output, explicit silent-only supported browser and original retention. An isolated actual Chromium fixture and independent FFprobe inspect a synthetic 320 × 180 clip with test tone: the silent file has only one video track, the ordinary output retains the audio track, and the source bytes are unchanged. Mobile codec availability and physical recipient playback remain; #17 partial, 45 of 51 remain.


## Release 201 — Private group information history

- The existing group name and description editor records the actual changed fields in an immutable event, atomically with the parent edit. The event retains the verified actor, server timestamp and two booleans only; old/new names or descriptions are never copied. No-op saves do not write or create events. A transaction compares both current server fields with the editor baseline and refuses concurrent changes rather than overwriting them. Unsaved edits stay visible if a remote change arrives; review/discard is explicit.
- Current administrators and members with the existing owner-enabled name/description editing permission may submit an event. Firestore validates the exact flags against the actual before/after parent, current role/membership, exact new marker, timestamp and allowed fields; standalone, replayed, extra, no-op or forged events are denied. Modern and legacy groups remain compatible until their first information event; subsequent unrecorded name/description changes and marker removal are denied. Independent avatar, posting, invitation, permission and membership changes remain separate. Empty groups with information history seal, rather than deleting the parent or reusing its identity.
- Group settings → Admin activity now includes up to 20 recent information events, with before/after server membership/administrator checks, former identities anonymized in the UI, and English/French changed-field labels. Old metadata is not shown; recorded history begins with the first audited edit. Actual prior unrecorded changes, avatar/closure audit and trusted retention remain. #12 partial; 45 of 51 remain.


## Release 202 — Recover all encrypted archive files locally

- Settings → Help → Encrypted media archives now offers Recover all files as ZIP after successfully unlocking an existing multi-file Chater media archive. The explicit confirmation states that the recovered ZIP is **not encrypted**, displays the numbered filenames and offers Cancel or Download unencrypted ZIP. Nothing is downloaded automatically; existing individual downloads remain available if the ZIP cannot be prepared. Changing the selected archive, closing, or account unmount discards the confirmation and wipes the decoded byte arrays.
- A bounded standards-compatible ZIP32 stored-file serializer preserves every original file byte (up to the existing five files / 20 MiB total), uses CRC-32 and UTF-8 names, and includes no directories, paths, executable mode attributes or compression. Numbered filenames avoid case-insensitive collisions and reserved device names; unsafe Windows punctuation and surrounding spaces/dots are normalized. No cloud upload, new dependencies, automatic backup, live-chat restoration or claim that the recovered ZIP remains encrypted.
- Unit/UI tests verify headers, CRC, offsets, file-byte lifetime, duplicate names, invalid path/control/format/size/count rejection, confirmation/cancellation, language labels, failed-download fallback and archive-change cleanup. A disposable actual Chromium fixture encrypted and unlocked three synthetic files with the real archive cryptography, rejected a wrong password, generated the ZIP and wiped decoded buffers; independent Python ZIP extraction verified CRCs and all original bytes (1,048,954-byte ZIP). Physical phone file-manager downloads and full chat restoration remain. #33/#34 partial, 45 of 51 remain.


## Release 203 — Server-enforced Moment report pacing

- Each new private Moment report now commits with its exact owner-only receipt and an independent private pacing marker containing only the Moment ID and server time. Firestore requires the authenticated active verified reporter, a still-current eligible other person's Moment, matching report/receipt reason and server timestamp, immutable deterministic report ID, and no existing report at the marker destination. The marker cannot be created or advanced alone, forged, reused, reset by a live account or updated during account closure. New reports are separated by at least 30 seconds per account across all Moment owners and sessions; no extra media, captions or identity details are copied into the marker or receipt.
- The original audience/expiry/block rules and metadata-only report history remain. Existing duplicate reports (including legacy receipts recovered after the Moment is removed) can be checked or indexed without another report or cooldown; direct-account and group reporting remain independent. Account closure deletes only the private marker with the original profile closure transaction, preserving historical reports and receipts.
- The existing report composer keeps the selected reason on failure, explains the independent pacing in English/French, and uses explicit transaction retry to check the existing exact report/receipt before attempting a new one. No automatic report, moderation decision, media load or new view. Older clients must update to submit a new report. Regression tests exercise paired current submissions, exact time/ID/reason, missing/closed/unverified users, prior receipt recovery, two accounts/sessions, cross-owner pacing, replay/multiple-report/closure denial, owner-only history, and direct-report independence in an isolated emulator. #32/#38 partial, 45 of 51 remain.


## Release 204 — Automatic lossless PNG optimization

- The existing sequential private direct/group/Saved attachment preparation and Moment upload path automatically optimizes supported still PNG files of 256 KiB–10 MiB, without prompting or uploading before the user's explicit Send/Share. JPEG high-quality optimization is unchanged. PNG remains PNG: only its [standard zlib IDAT stream](https://www.w3.org/TR/png/) is recompressed, while original dimensions, filtered sample bytes, alpha, color information and non-IDAT chunks are retained byte-for-byte. The queue accurately labels the prepared copy Lossless PNG.
- Only supported 8-bit noninterlaced grayscale/RGB and alpha variants, at most 4096 per edge and 16 MiB verified filtered scanline data, with a bounded chunk count, valid CRCs, consecutive IDAT, exact IEND and known chunk types, are eligible. A fresh bounded inflate verifies exact filtered scanlines before output; unsupported animation, unknown chunks, malformed or excessive streams, insufficient savings (less than 15%), unavailable browser streams, timeout or cancellation retain the original. Prepared bytes and MIME are reused during existing idempotent upload/retry. No resizing, pixel quantization, metadata stripping, new dependencies, network conversion or backend changes.
- Native zlib and UI regression tests cover CRC/geometry/alpha/metadata, invalid and unsupported inputs, byte bounds, incompressible input, timeout vs user cancellation, label and explicit Send, and exact Moment upload/fallback. A disposable actual Chromium browser fixture decoded every RGBA pixel identically and independent zlib decompression confirmed exact scanlines, metadata and CRCs. A deliberately inefficient synthetic screenshot shrank from 2,766,295 to 15,044 bytes; real-world savings depend on the original encoder and content. Physical Android/iPhone stream support and upload/playback QA remain. #20 partial, 45 of 51 remain.


## Release 205 — Local call connection details

- During connected voice and video calls, an optional compact, keyboard-accessible Call connection details panel shows the highest measured round-trip latency of explicitly selected succeeded transports, route category (direct, relay or mixed) only when all selected local/remote candidate types are known, and highest recent inbound RTP loss separately for audio and video. Loss uses valid interval counter changes with at least 25 packets, not a cumulative or invented percentage; reset, tiny, missing, negative or unknown data is not shown as zero. The existing conservative warning still uses its two-sample trend and single unambiguous nominated-pair fallback. [WebRTC statistics reference](https://www.w3.org/TR/webrtc-stats/).
- Reuses the existing single bounded 5-second getStats loop, no additional polling, server analytics, address exposure, recording or media transmission. UI state contains only bounded measurements and route classification, no raw candidate IDs/addresses; discarded on hidden page, disconnect, changed peer/session or stale/failed/over-age samples. EN/FR labels and disclosure; panel closes on reconnect/end and the call actions remain separate. No TURN configuration or automatic media/route changes.
- Tests cover actual selected pairs, mixed/unknown routes and obsolete pairs, zero versus unavailable, interval counter and threshold semantics, stale delayed result/disconnect cleanup, narrow call controls and French formatting. A disposable Chromium fixture rendered the actual details component in 360×560 voice and video layouts with synthetic metrics and the End call control accessible; it also attempted a separate real local WebRTC synthetic-audio loopback with no external STUN. ICE did not establish in this environment, and actual browser statistics correctly returned unknown route and null metrics. Real two-device/carrier RTT, packets and route measurements remain unverified; no call was placed to a production contact. #26/#40 partial, 45 of 51 remain.


## Release 206 — Preview selected Moment ranges before preparation

- In video trim and photo/audio Moment editors, Play selected range starts from the chosen point on the original local media and pauses at the selected end using actual media time. The user can stop it at any time, change the selection and replay it, or listen before choosing a photo. It neither encodes nor shares anything. Native preview of the prepared file and explicit Share remain separate. The selected silent clip temporarily mutes local playback and restores the original mute setting when stopped; the eventual encoder independently removes sound.
- Stops on range/source changes, preparation/sharing, user pause, hidden page, errors, unmount or a bounded watchdog. No new storage, media access, network or backend changes. This is a playback audition, not frame-perfect rendered output. Final prepared clip still requires review. Video trim and photo/audio fixed labels, controls, accessible names and known notices are localized in French, without translating captions or arbitrary errors.
- Regression tests exercise actual editor integration, cancellation, range bounds, muted restoration, native pause, hidden page, error and unmount, French controls and explicit separate preparation/share. Isolated Chromium played generated local video and audio, stopped at the chosen end, restored mute, and cancelled a separate audio playback inside the selected range. Physical Android/iPhone media playback and editor encoding remain pending. #17/#42 partial, 45 of 51 remain.


## Release 207 — Check individual stored chat attachments without downloading

- In an authorized private or group chat, open Media, links, and docs → Storage and use Check stored file under a visible loaded attachment. Chater sends only its exact scope, conversation/message identifiers and attachment ticket to the existing authenticated account/storage Worker. The Worker authorizes the exact current message with the caller’s bearer, validates the ticket and stored metadata, performs one R2 `head` (no object body), then rechecks the message and denies changed/retracted/inaccessible references. No storage path, filename, raw size or object key is returned. The three outcomes are matching stored size, missing file or different stored size; errors/denial are unknown.
- The local EN/FR control is explicit, cancellable and timeout-bounded; only confirmed current chat access and visible loaded files expose it. Switching chat/account, losing access or hiding/retracting the file drops the result. No automatic scans, writes, media download, repair, quota or cleanup; the result is a point-in-time metadata observation and does not prove playable bytes or checksum. Existing upload/restore/download unchanged.
- Signed synthetic Worker tests exercise owner Saved note, direct and group authorized reads, nonmember/invalid token, wrong ticket, arbitrary/duplicate parameters, missing/mismatched/failed storage and revocation after HEAD, and confirm no object get or changes. Separate client tests cover exact query/auth, stale account, cancel, denial and component integration without preview. #21/#22 partial, 45 of 51 remain.


## Release 208 — Explicit local unsent-draft cleanup

- Chats → Drafts now offers a separate trash control for an unsent plain draft or attachment caption in a currently confirmed private or group chat or the verified account's Saved Messages. A cancel-first inline confirmation identifies the selected row, explains browser-local scope and warns that other tabs may keep copies. Cancel, Escape, changing account/search/available target, leaving the panel or hiding the page cancels confirmation. A relevant external browser storage change cancels the selection and refreshes the list. The control never opens or sends a message; success removes only the selected local entry and focuses Refresh drafts. English and French controls are included.
- Confirmation captures exact account/target-scoped storage slots and validates the selected unsent record, then rechecks their exact values immediately before deleting the single selected key. Any raw separate interrupted-send slot (even expired/malformed), ambiguous older direct plain draft behind a caption, pending group/Saved record, changed or inaccessible storage blocks disposal. A failed removal or changed value is not reported as success. No new stored data, reads of unrelated drafts, automatic cleanup, server calls, file removal or retry of prior sends; existing per-chat recovery remains intact. Direct plain drafts use existing browser local storage, while other drafts remain tab-scoped. There is no claimed cross-tab transaction or guaranteed removal from another active tab's memory.
- Tests cover private/group/Saved cleanup, exact account scope, cancel/focus, stale and inaccessible storage, newly interrupted send, ambiguous slots, access/account changes, external storage event and French controls. A disposable actual Chromium fixture at 360 CSS pixels with production styles exercised cancel, safe initial focus, explicit discard, return focus, a changed interrupted group send, and no horizontal overflow or external requests. #43 partial, 45 of 51 remain. Cross-device synchronization and physical phone verification remain.


## Release 209 — Background message alert privacy and sound

- Chat settings → Notifications → Background alert style provides two independent, explicitly saved controls on supported browsers: hide group mention details (use the same generic notification title/body as an ordinary message), and always request silent background message notifications. The preview shows the actual English wording, while the fixed settings controls are English/French. Existing users keep prior behavior without a saved record. The record is account/browser-specific in the existing notification CacheStorage under a separate key, validated with readback; a failed read/write does not claim confirmation and the user can retry or explicitly save generic/silent preferences. An account-deletion cleanup removes only that account's preference.
- The service worker reads that exact preference only during authorized background message delivery. Invalid/unreadable style falls back to generic, silent presentation; owner, expiry, block/mute and readiness are rechecked before display. A silent style requests `silent: true` without vibration; normal style still honors temporary and daily quiet settings. Message text, names and group identity remain absent; the optional distinction is only whether an existing authorized group mention is labelled as a mention. Calls, missed calls, in-app banners, unread counts, subscription and server delivery remain independent. The OS/browser ultimately controls notification sound, and an updated service worker is necessary. No remote push Worker, D1, Firestore or subscription changes.
- UI and actual worker-script regression tests exercise independent choices, exact CacheStorage scope and readback, wrong owners, invalid/denied records, explicit repair, old default, quiet periods, account switch during lookup, call behavior and no vibration with silence. A disposable real Chromium fixture at 360 CSS pixels with the production stylesheet and actual CacheStorage verified no write before Save, exact stored record, independent account selection and persistence after real reload, without external requests. Physical closed-app delivery and sound are not verified. #30 partial, 45 of 51 remain.


## Release 210 — Group photo change history

- Updating or removing a current private group avatar reference now atomically commits a separate immutable audit event: added, replaced or removed, exact current verified administrator and server time. The client transaction verifies current membership and admin role, expected previous reference and no-op/cancellation; uploaded but unreferenced files and replaced files still follow existing authorized media cleanup. No old/current image key, URL, bytes or name is copied into the audit event. An event records a committed reference change, not proof of object availability or restore of a previous image. Legacy photo URLs are not modified.
- Modern and legacy group rules independently validate the exact changed avatar pointer and classification, require the matching new event and parent marker, deny standalone, extra, replayed or forged events, and prevent stale pre-audit clients from bypassing history after its first event. Role/name/permission/posting and membership transitions remain independent; audit-bearing empty groups close by sealing rather than physical deletion. Earlier unrecorded avatar changes do not appear retroactively.
- Admin activity adds an explicit current-admin-only bounded read of up to 20 recent photo events, with pre/post access confirmation, exact event kind and anonymized former actors, no image loads. English/French event labels. Tests cover replacement transaction and old-photo cleanup, stale/unauthorized/malformed/no-op transitions, separate immutable event, cap and former actor display, account/role/closure access and legacy shape in isolated emulator. No production picture is changed for testing. #12 partial, 45 of 51 remain.


## Release 211 — Vertical photo stories without cutting off the image

- The local photo Moment editor provides a separate Story crop 9:16 with normal edge/zoom controls, and two whole-photo fit options with a dark or light border. Fit encodes an actual 1080 × 1920 JPEG from the rotated original with proportional centering; it never stretches the source or uses a CSS-only frame. The fit modes lock zoom/position to the centered whole photo; changing to a crop restores normal framing. Fit can scale a small image up to the available story canvas but cannot create additional source detail.
- Border fill is applied behind the actual image after colour processing, so brightness/contrast/saturation remain image edits. Existing text panels can be rendered on top. All operations derive from the original ordinary still JPEG (up to 10 MB), respect cancellation and existing validation, preserve the last successful preview on failure, and are not shared automatically. The exact prepared JPEG is reused on share/retry, and Reset restores the original file. No change to upload, access, expiry, database or Worker configuration.
- English/French labels, responsive crop and fit controls, and regression tests cover full-image geometry, rotation, border ordering, story crop, original reset, pending changes and exact preview reuse. Isolated Chromium decoded real generated JPEGs and verified both borders, four source quadrants, rotation, independent brightness processing, vertical crop and original reset. #17 partial, 45 of 51 remain; physical phone QA remains.


## Release 212 — Private encrypted text archive search and renewal

- Help → Encrypted chat archives permits explicit case-insensitive literal search of the authenticated local text. Up to 80 matching lines are shown with line numbers and bounded excerpts; longer results are labelled, and results clear when the query changes. This is local archive text, not a message index or a global search. HTML remains text.
- An unlocked archive can create a new encrypted copy from the exact authenticated original plaintext using a newly chosen matching passphrase (at least 16 characters). The existing authenticated AES-GCM/PBKDF2 format and fresh salt/IV are retained; only encrypted bytes download under a generic filename. A new copy does not change the original file or its passphrase. There is no server call, plaintext export, account-password access or live-chat restoration.
- Explicit Lock and page hiding clear visible text, search results and passphrase fields and cancel in-flight decryption or renewal; the encrypted selection remains available. Late callbacks cannot publish after locking or leaving. Closing clears the file selection. English/French reader controls, bounded search and tests for exact text, new passphrase, cancellation and original selection. Isolated Chromium at 360 CSS pixels generated and authenticated a real archive, executed literal search, downloaded and decrypted the newly encrypted copy, rejected the old passphrase on that copy, verified the original still opens, and locked/reopened without external requests. #33 partial; 45 of 51 remain.


## Release 213 — Harden public production checks and Actions runtime

- Existing six-hour and post-deploy public availability checks additionally verify the fixed call-push.js script, iPhone Apple Touch icon link and 180px image, maskable Android icon and manifest entry, and existing private attachment resume/metadata-check feature flags. HEAD only for public assets; no private access, data, redirects or extra scheduled runs. A missing or wrong-type asset or missing capability fails after the existing bounded retry. These are availability/type and configuration signals, not proof of push delivery, actual uploads, or device installation.
- Quality checks, Pages deployment and scheduled health use [checkout v6.0.3](https://github.com/actions/checkout/releases/tag/v6.0.3) and [setup-node v6.4.0](https://github.com/actions/setup-node/releases/tag/v6.4.0), verified non-prerelease official tags pinned by full commit SHA and using Node24 action runtimes. Application/probe execution still explicitly uses Node22; no automatic package cache, no checkout credential persistence. Existing GitHub Pages permissions, public-only health guard, schedule, timeout and build commands unchanged. No billing or backend changes; no UI code changes.
- Added tests for missing/mis-typed fixed assets, invalid Apple/maskable metadata, unknown external links, and missing attachment capability flags even when the earlier health flags are true. #40/#49 remain partial, 45 of 51 remain; no new physical-device claim.


## Release 214 — Recover interrupted large-file uploads after reloading

- Existing private direct, group and Saved Messages queues keep a bounded, account/destination-scoped same-tab recovery hint for a selected transfer over 5 MiB through 10 MiB. It contains normalized filename/MIME/size, exact SHA-256, original start and immutable ticket ID only, never file bytes, authorization token, caption or message. One hint per destination, at most 20 per account; expired hints cannot be reused, and are pruned on subsequent saves. Completion clears only the same ticket; sign-out and account closure remove account hints. Storage unavailable retains the existing in-memory retry, without pretending reload recovery is available. No forwarding change or new backend storage.
- Reselect the exact prepared file after reloading and choose Recover previous upload (same file) in the queue. It is unchecked by default, offered only when the first queued file matches, and Send/Save is still explicit. Selecting it re-verifies the full local SHA-256, actual immutable owner ticket destination, metadata, server timestamp, original 14-minute cap, current conversation access and absence of the prior committed message/note before using the existing authenticated status/part protocol. The verification stage has a 20-second cancellable deadline and late results cannot authorize a transfer. Different bytes, changed/missing/expired ticket, account change, already committed message or unconfirmed access stop recovery, without automatically creating another ticket or sending. If not selected, a new selection follows the usual fresh upload path; existing selected-file retries are unchanged. Compression may produce different bytes; recovery never silently substitutes them. Existing atomic send/attachment-recovery paths and R2 lifecycle remain.
- The real queue and XHR-path tests use reselected File identities, matching digest and actual mock server confirmation for all three destinations and verify only the outstanding bytes are sent with the same ticket. Denial cases cover metadata, forged scope, stale/expired/committed ticket and account isolation; local storage limits and explicit checkbox behavior tested. An isolated real Chromium at 360 CSS pixels used the actual queue, File SHA-256 and XHR transport against a local synthetic server: first 5 MiB, failed seven-byte finish, reload, changed-byte denial with no request, same-ticket status and seven-byte finish with exact reconstructed SHA-256, metadata cleared and no external requests. Browser tab duplication may copy sessionStorage; this is not cross-tab atomicity or restoration of the prior caption. No production file selected or message sent. #19 partial, 45 of 51 remain.


## Release 215 — Forward text and files together

- In direct and group chats, Forward opens a combined selection when the bounded loaded chronological window contains both eligible text and attachments. Choose up to five total, starting with the original message checked; pending, hidden, retracted, unsupported or malformed rows never become candidates. Pure text/file windows retain their existing pickers. Explicit destination and Forward remain required, with the selected text, filenames/captions, and estimated private download/upload bytes shown before sending. No extra load of unrelated media or history.
- Selected mixed items send separately in their original chat order using the existing verified text and private-copy attachment paths. The sequence and destination lock on the first attempt; every text gets a stable preallocated message ID and every file gets its own new owner/destination upload ticket. The group membership snapshot and transfer pacing are shared across both item types; changed membership or unavailable/stale selected source stops further sending. Per-row permission/source/destination and exact prior delivery checks remain. Original source ticket, sender, reply references and mention bindings are not propagated. A retry in the same open picker skips confirmed rows and reuses any uploaded-but-unconfirmed file; it does not duplicate text or file messages after a lost acknowledgement. Stop is available before a file's commit only, never during a text or ambiguous commit. No automatic retry, cross-tab persistence, or production test send.
- Regression tests exercise ordered mixed direct-to-group and group-to-direct transactions, byte-preserving new private copies, lost file commit acknowledgement, shared group membership change in both item-type directions, stale source/deduplication, explicit picker selection, destination lock and true group-screen integration. An isolated real Chromium at 360 × 640 CSS pixels used the actual mixed picker, text and file-forwarding helpers against synthetic services, verified a four-byte private File copy, text/file/text chronological order, exact same-destination retry after a lost file acknowledgement, three separate committed rows and one download/upload, with no external requests or horizontal overflow. #4 remains built (scoped); 45 of 51 remain because physical-device QA and independent remaining tasks are unchanged.


## Release 216 — Choose who can invite you directly to groups

- Settings → Privacy and security → Group invitation privacy offers Everyone (the existing default when no setting exists), People with an established chat, and Nobody. The explicit Save is account-scoped. It reads the server-confirmed owner-only setting, compares the last confirmed value and timestamp in a transaction before updating, uses server time and confirms the result again. A stale, unavailable, invalid or changed setting cannot be claimed saved; users can check again. English/French controls, account-switch and offline guard.
- Firestore checks the recipient's private setting on every new direct group invite and re-invite, including existing clients and modern/legacy groups. Established chats require an exact actual two-participant conversation between inviter and recipient in either deterministic order, not a username lookup, saved contact or unrelated conversation. Nobody denies new direct invitations. The existing membership/admin policy, bilateral block, recipient existence, atomic 10-second pacing and one-day re-invite rule continue. Other members cannot read or modify the setting; failed invitations have a generic explanation and no disclosure of the chosen setting. Voluntarily opened invitation links and previously received pending invitation responses keep their existing independent checks. No invite or member auto-add, no new profile data.
- The owner needs a current verified active profile to create/update the preference; exact mode and server timestamp required, no live-account deletion or bypass via concurrent account closure. The account-closure transaction removes this preference with the existing private cleanup. Tests cover default, valid modes, malformed/forged timestamp, unauthorized/private reads, forged contacts or wrong conversation, reverse order, role/block/pacing, denied atomic writes, re-invite, existing pending acceptance, legacy and closure. UI tests cover confirmed readback, explicit Save, changed/malformed/cache/closed-account handling, offline/late results and French fixed labels. An isolated actual Chromium 360 × 640 fixture with the real UI/helper and synthetic Firestore confirmed explicit save/readback, another-session conflict blocked rather than overwritten, refresh, no network outside the fixture and no horizontal overflow. The dedicated server privacy suite and 28 existing security/query suites passed against the exact candidate rules. No production preference change or invitation sent. #2/#13 partial; 45 of 51 remain.
