# Chater private files and account cleanup

The `chater-account-deletion` Worker uses the existing `chater-media` R2 bucket
(binding `MEDIA`) for all new private direct, group, and Saved Messages files.
No unauthenticated delivery route serves these attachment keys.

- POST /attachment-upload?ticket=... validates the Firebase ID token, the
  destination-bound Firestore upload ticket and the exact bounded 10 MiB body.
  Group uploads also check current membership and posting permissions.
- GET /attachment-download resolves the actual message/note using the
  requesting member's Firebase token and streams the R2 object.
- POST /attachment-delete-note removes only the authenticated owner's note file.
- POST /delete-media requires verified recent authentication and deletes
  only that account's media; failure stops account deletion.

During the migration, legacy private attachments are copied to R2 on authorized
read if missing; source credentials are preserved server-only for the temporary
copy/cleanup phase, and are never client configuration. Remove the old bindings
only after every retained object has been independently verified in R2, and
do not delete originals until the migration is confirmed. No new billing or
bucket was enabled. Access-controlled storage is not end-to-end encryption.
