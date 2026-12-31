# Chater private files and account cleanup

The `chater-account-deletion` Worker uses the existing `chater-media` R2 bucket
(binding `MEDIA`) for all new private direct, group, and Saved Messages files.
No unauthenticated delivery route serves these attachment keys.

- POST /attachment-upload?ticket=... validates the Firebase ID token, the
  destination-bound Firestore upload ticket and the exact bounded 10 MiB body.
  Group uploads also check current membership and posting permissions.
- GET /attachment-download resolves the actual message/note using the
  requesting member's Firebase token and streams the R2 object.
- GET /storage-usage returns only account-prefix object counts and byte totals
  by category, with the verified current user profile checked before and
  after one bounded R2 metadata-only list (up to 1,000 objects). An explicit
  GET /storage-usage?scan=extended starts a fresh scan of at most five pages
  (5,000 objects); cursors stay server-side, and duplicate keys or stalled
  cursors fail closed. Results are observations, not an atomic snapshot. No object
  names, cursor, object contents or other accounts' data are returned.
  A truncated result is labeled partial, not a quota or billing estimate.
- POST /attachment-delete-note removes only the authenticated owner's note file.
- POST /delete-media requires verified recent authentication and deletes
  only that account's media; failure stops account deletion.

The migration verified all 19 legacy assets by SHA-256, then copied and
verified the four old preview bucket objects. All live uploads, downloads,
notes and account cleanup now use R2 exclusively. The historical saved URL
adapter only converts identifiers to their matching R2 object; it does not
contact the previous provider. The former provider credentials are no longer
required. Original legacy copies are independent of Chater after cutover and
are held as a rollback backup until their removal is confirmed by the owner.
No new billing or bucket was enabled. Access-controlled storage is not
end-to-end encryption.

## Attachment storage-health diagnostics (offline)

The report-only utility at `tools/attachment-storage-report.mjs` accepts a
bounded private evidence snapshot; see [the evidence contract and synthetic
example](../../docs/attachment-storage-report.md). Current Worker metadata
does not prove a versioned destination and is classified unknown. No
automatic pruning, new Worker routes, bucket policy, or production settings
were introduced.
