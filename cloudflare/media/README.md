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

Profile, wallpaper, and Moment URLs preserve existing legacy delivery semantics;
Moment requests are denied after expiry. Private audience-aware serving of
wallpapers and Moments is a separate outstanding privacy improvement. The
bucket itself is not public. The legacy media copy stage preserves old assets
and independently verifies size and SHA-256 before switching references; the
compatibility path must not retire before verification.

No new paid subscription or bucket was created.
