# Attachment storage health (report only)

Chater stores a file before the client commits its message or saved note.
A transfer that ends before the database commit may leave bytes in R2.
The 15-minute Firestore ticket window limits new references, not object
retention. The inverse is also important: a client can lose its response
after Firestore already committed the reference. Never infer deletion
eligibility from a stopped progress bar or missing client acknowledgment.

## What this tool does

`npm run storage:attachment-report -- tests/fixtures/attachment-storage-report.synthetic.json`

This reproducible demo uses entirely synthetic records, not user data or a
production inventory. It reports four categories, with count and measured
bytes for each: referenced (100 bytes), retry or grace (300 bytes), possible
abandoned (200 bytes), and unknown (400 bytes). The four-object sample does
not estimate production usage.

The offline command accepts one explicitly supplied private JSON evidence
file (at most 1 MiB, one batch up to 200 objects, up to 20 observed reference
records per object). It performs no cloud calls, credential lookup, storage
writes/deletes, ticket deletion or bucket lifecycle change. Output is just
aggregate counts and measured bytes, with sample/continuation and unknown
size flags. No owner IDs, paths, filenames, individual records, source dates
or input file name are displayed. Repeated object keys stop the report rather
than double-counting. `hasMore` is an inventory-page indicator; never infer a
complete inventory from one batch, even if it is false.

## Private evidence contract

See the synthetic JSON fixture for the precise structure. The normalized
input format is `chater-attachment-storage-evidence-v1`; `asOf` is a positive
UTC epoch-millisecond instant of the authoritative observations, not the
client's local estimate. Each row supplies:

- R2 object key, actual byte size, upload timestamp and owner/category/size
  custom metadata. Noncanonical keys, unknown metadata, migration/backup
  keys, unsupported file types, invalid dates and conflicting sizes are
  unknown.
- A reserved **future** provenance format `chater-destination-v1`, from a
  verified upload record, binding the owner, ticket, scope, target, exact
  destination and ticket creation time. No current production Worker emits
  this format, and current owner/category/size metadata is **not** proof of
  it. Do not manufacture this field from filenames or guesses. Any future
  collector must validate origin, immutable ticket identity and destination
  against server-side evidence before supplying this format.
- An authoritative exact-document lookup for the derived path:
  `users/{owner}/notes/{ticket}`,
  `conversations/{conversation}/messages/att_{ticket}`, or
  `groups/{group}/messages/att_{ticket}`. An exact positive match protects
  the object regardless of age or client acknowledgment. The current direct
  and group Firestore rules still permit an older arbitrary message ID, so
  a missing exact path alone cannot prove absence.
- A reference-coverage observation at the **same snapshot time** covering
  all possible note/message references to the owner, ticket and file. This
  requires authoritative, complete coverage, including other historical
  message IDs and possible ticket reuse; ordinary member-scoped reads
  cannot establish completeness. A positive match from partial coverage
  protects the file too. Permission denied, blocked users, group membership
  changes, timeouts, cache data, ambiguous targets, stale snapshots,
  nonmatching reference records and truncated searches are unknown. Never
  convert them to a server-confirmed absent record. A report accepts evidence
  from the operator, not a proof of its truth or completeness.

A possible abandoned object has verified, versioned provenance, a matching
key/owner/size/scope, authoritative absence both at the exact document and
across all possible references, and is older than **both** the 15-minute
ticket window plus 24-hour grace and upload time plus 24-hour grace.
At the exact boundary it remains protected. The category is an investigation
lead only, never a deletion instruction. Real or ambiguous references always
remain protected; old and unknown formats are left untouched.

## Production safeguards and remaining work

Do not put real evidence, raw media, credentials or reports containing private
records in the public repository, the app's `public/` folder or the deployed
build. Use private local storage. The included fixture is synthetic only.
Future versioned upload provenance and a bounded, separately authorized
read-only source for authoritative reference observations still need design
and testing. The current Firestore ticket scheme permits deletion/recreation
of tickets by their owner; provenance must not be assumed immutable. An
ordinary 403/404 from a group/member-scoped Worker is not sufficient
evidence of absence. No amount of time alone makes a sent file safe to delete.

Do not put an automatic TTL or age-based R2 lifecycle rule on the mixed
attachments prefix. Committed photos, documents, videos, voice notes and
Saved Messages have no universal expiration. Current private Moment
retention is a separate, narrowly scoped feature. No existing uploads or
Cloudinary backups should be deleted based on this report. If deletion is
ever considered, require a separate reviewed design, fresh authoritative
reference checks, explicit owner authorization, and verified recovery plan.
No new subscription, billing, or access grant is part of this release.
