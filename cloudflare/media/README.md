# Chater Cloudflare R2 media gateway

The historical Cloudflare R2 implementation is restored from the original
chater-roadmap-101-200 and cloudflare-r2-storage branches. Production media
Worker: `https://chater-media.henrymeraldcompany.workers.dev`; binding MEDIA is
the existing private `chater-media` bucket. New photos, wallpapers, and Moments
upload as raw Files using a verified Firebase ID token. Profiles have 5 MiB,
wallpapers 8 MiB (normally optimized under 400 KiB by the client), and Moments
50 MiB limits. No credentials are shipped to the client.

Private chat/group/note attachments use the separate existing account-deletion
Worker with the same R2 bucket binding. Its authorized Firestore record lookup
must succeed before it can read an attachment, and those paths are excluded from
the public media gateway. The original 10 MiB attachment limit remains.

Profile and wallpaper URLs preserve existing legacy delivery semantics. New
Moments use an authenticated current-audience route (R48); expired requests
are denied immediately, even before scheduled physical cleanup. Legacy
Moment objects retain their delivery expiry and are not physically purged. The
bucket itself is not public. The legacy media copy stage preserves old assets
and independently verifies size and SHA-256 before switching references; the
compatibility path must not retire before verification.

No new paid subscription or bucket was created.


## Private Moment retention

Configure the existing Worker Cron Trigger `17 * * * *` (UTC). The scheduled
handler inspects at most two listing pages of 250 objects per run. Only exact
new private-Moment keys with matching category, owner, document ID, supported
extension and an explicit elapsed expiry are eligible for deletion. There is
no fallback to upload date, no legacy-media deletion and no public cleanup
endpoint. The per-page checkpoint lives at
`internal/private-moment-cleanup-v1.json`, contains no direct user data and
advances only after successful deletion. Check its `checkedAt` and aggregate
counts as a health signal after the first scheduled execution. Failures surface
in Worker Cron logs; if a continuation becomes invalid, investigate before
resetting the internal checkpoint. Access expiry is enforced independently of
background cleanup. At most two list and two checkpoint write operations per
hour plus one checkpoint read and free deletions; no new subscription.
