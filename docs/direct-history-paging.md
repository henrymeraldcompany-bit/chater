# Direct history paging (R64–R65)

R65 integrates the verified query foundation into direct chats. Group history
remains unbounded until separate membership and navigation QA. No new indexes
or rules were required by the emulator. The head retains a rolling 60-row query
while the confirmed result is shorter than 60, then anchors the complete page.

## Direct integration contract and group follow-up

- Start with `discoverDirectHistoryPage` (limit 60, descending createdAt,
  descending document ID). Render a recent preview if appropriate, but never
  derive an older cursor from a cache snapshot, pending timestamp, malformed
  data or receipt-only state. The exact cursor retains nanoseconds and ID.
- Promote a confirmed result to `watchDirectHistoryRange`, with no newer
  boundary and the oldest confirmed row as inclusive older boundary. If fewer
  than 60 rows were returned, the entire head is known and the boundary may
  be open. Keep the discovery listener until the fixed-range replacement is
  confirmed. Abandon all state on account/chat change or denied permission.
- When the user requests older rows, discover the next 60 strictly after
  the last immutable boundary, then subscribe to that fixed disjoint range.
  If a page is short the final range is open toward older messages;
  exactly 60 means there may be more (an empty request establishes the end).
  Keep all loaded ranges live so edits, retractions and physical deletions
  replace their own range instead of resurrecting stale copies. No cursor
  may advance on a failed or cached request. Use replacement snapshots,
  not append-only merges; range order is newest-first, display oldest-first.
- The head grows as messages arrive; do not mistake a 60-row discovery
  limit for a permanent read cap. Reopen or a deliberate re-anchor can reset
  it; avoid silently losing already displayed history or a scroll target.
  Loading another page entails a second confirmation query; the initial
  60-to-1,000 ratio is neither a full read count nor a billing estimate.
- Preserve the first visible message and offset during prepend and async
  media sizing; near-latest auto-scroll only on true arrivals. Keep pending
  outgoing rows and R60/R63 actual presentation gates. Cache/permission
  failure must not make stale visible rows eligible for fresh receipt/export.
- A quote/pin outside loaded ranges is unknown, not deleted. Resolve the
  exact authorized document only on intent or explicitly offer loading older
  pages. Respect hidden/cleared local preferences and retractions.
- Search, starred, media and export must show whether results cover only
  the loaded window, support deliberate earlier-page loading and not run an
  unbounded background query. R58 already labels text export as currently
  loaded visible messages. Retain older history accessibility; no silent
  truncation. Group membership removal needs its own live-range QA before
  enabling group parity.
- Test session lifecycle, same-time boundaries, exact cursor, arrival during
  paging, pending/cache/error, permission loss, retraction/delete, anchor and
  narrow/throttled scrolling with actual UI. Only then ship runtime paging.

## Isolated reproduction

Use a local Firestore emulator with Node 22.18 or newer and the Firebase
rules test SDK installed. Run `firebase emulators:exec --only firestore
--project demo-chater 'node tests/direct-history-paging.mjs'`. It rejects
non-loopback or missing emulator hosts. The test clears only the isolated demo
project, inserts 1,000 synthetic messages with the same timestamp, verifies
initial count, cursor traversal and live fixed ranges, then closes listeners.
Never run this fixture against a live Firebase project.
