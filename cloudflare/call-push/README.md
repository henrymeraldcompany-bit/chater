# Chater incoming call Web Push
Production Worker: `chater-call-push.henrymeraldcompany.workers.dev`.
D1: separate `chater-call-push` database, bound as `PUSH_DB`; apply schema.sql.
Runtime secret: `VAPID_JWK`, an ECDSA P-256 private JWK. Never put this in Git or client code. Preserve the existing secret/key on updates because each browser subscription is restricted to its public key. The public half is exposed by GET /public-key.
No Firebase admin key or paid service is necessary. POST /notify verifies the Firebase ID token signature, verified email and current real participant-authorized ringing Firestore call; accepts only a call ID from its genuine caller and claims it once. POST /register and /unregister bind a device's push subscription to its active opted-in verified identity and prevent stale requests from restoring an old account using monotonically increasing device revisions. Push endpoint credentials and ECDH/auth keys are stored only in the private Worker D1 database. Do not expose arbitrary push content or endpoints. RFC 8291 AES-128-GCM and RFC 8292 VAPID use Web Crypto. Only approved browser push endpoints are accepted; redirects are forbidden.
Client uses a separate local per-account opt-in and service-worker owner marker; no direct push is displayed for another saved/inactive account. A notification contains a generic call alert (no caller name or message previews). Clicking opens/focuses Chater; actual ringing and answering remain the existing authenticated Firestore/WebRTC workflow.
Test: `node tests/call-push-worker.mjs` (Node 22.13+), plus frontend tests. Production health and public key can be checked without credentials; POST endpoints must reject unauthenticated requests. Real handset acceptance: enable notifications on the recipient device (iPhone must open Home Screen PWA, iOS/iPadOS 16.4+), close Chater, call with separately authorized test accounts, verify OS alert and tap to open while ringing. Test voice/video, inactive account, sign-out, denied permission, expiry, and disabled notifications. Never send test calls to unrelated contacts.
D1/Worker stay on existing Cloudflare account plan; no paid subscription activated. Provider delivery, OS restrictions, data connectivity and browser permissions determine real background notification latency.

## Message notifications (R84)
Apply `migrate-message-push.sql` once to the existing PUSH_DB, after inspecting
`PRAGMA table_info(devices)`. New installations use `schema.sql`. Keep the existing
VAPID_JWK secret and PUSH_DB binding. Legacy register bodies retain call-only access.
Message opt-in and privacy preferences are independent of call opt-in.
`/message-prefs` only updates the verified token owner's bounded mute/block lists;
`/notify-message` verifies the exact committed Firestore message and recipients.
Message responses never expose device count, mute/block status, or message text.
Group fan-out uses four-recipient batches and at most eight devices per recipient,
bounded by 90 requests per sender per minute and 120s submission freshness.
The push content is encrypted, generic, expires after 15 minutes, and does not
alter foreground presence. OS permission and real-device verification remain
necessary; no native repeating ringtone is promised.
See [Cloudflare limits](https://developers.cloudflare.com/workers/platform/limits/)
and [D1 limits](https://developers.cloudflare.com/d1/platform/limits/).

R111: the Worker derives mention targets exclusively from committed, selected
group bindings; only current recipients get the generic mention flag. It never
overrides mute/block, device opt-in, or message deduplication. Deploy only the
script content, preserving the existing secret, compatibility and D1 binding.

## R142 missed-call alerts
Apply migrate-missed-push.sql once after PRAGMA table_info(devices); old installations default off. POST /notify-missed accepts only the verified caller and fresh never-answered committed timeout with current unblocked conversation access; rate and dedupe, generic Web Push to explicitly opted-in call devices. Caller must remain connected. No new paid service or secret.
