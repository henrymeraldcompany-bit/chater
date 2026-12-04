# Chater roadmap items 101–200: audited status

This status is based on the `chater-roadmap-101-200` development branch. It distinguishes working functionality from UI placeholders and from work that still needs production services.

Legend:
- **Done** — implemented in the repository and covered by the available checks where appropriate.
- **Partial** — some useful functionality exists, but the full roadmap item is not complete.
- **Not done** — do not treat this as available functionality.

## Phase 6 — Group conversations

| Item | Status | Notes |
|---|---|---|
| 101 Real-time group messaging | Done | Existing Firestore-backed live group messages. |
| 102 Replies | Done | Existing group reply support. |
| 103 Reactions | Done | Added live member-owned emoji reactions. |
| 104 Forwarding | Done | Added forwarding between groups, with membership and admin-send checks. |
| 105 Editing | Done | Existing sender-owned message editing. |
| 106 Deletion | Done | Existing sender/admin deletion. |
| 107 Pinning | Done | Existing administrator pin/unpin control. |
| 108 Read receipts | Done | Added group read receipts and seen counts. |
| 109 Typing indicators | Done | Added live group typing presence. |
| 110 Mentions | Done | Added @username suggestions and member-ID validation. |
| 111 Group message search | Done | Existing in-group message search. |
| 112 Disappearing messages | Not done | Requires an expiry/deletion mechanism that runs even when members are offline. |
| 113 Polls | Done | Added polls, changeable votes and live result counts. |
| 114 Events | Done | Added event scheduling and RSVP join/leave. |
| 115 Shared media and documents | Not done | Private group file delivery is not safe with the current public-media serving model. |
| 116 Group links/documents | Partial | Secure HTTPS links can be shared; document uploads are not implemented. |
| 117 Notifications and mute controls | Partial | Added persistent per-account group mute preferences; push notifications and notification delivery still need FCM/Web Push infrastructure. |
| 118 Group storage/media management | Not done | No group media browser, retention controls or usage accounting. |

## Phase 7 — Moments

| Item | Status | Notes |
|---|---|---|
| 119 Text Moments | Done | Existing text composer renders text into a story image. |
| 120 Photo Moments | Done | Existing photo Moment upload. |
| 121 Video Moments | Done | Existing video Moment upload. |
| 122 Captions | Done | Existing caption field. |
| 123 Moment privacy settings | Not done | Per-Moment audience controls are not complete. |
| 124 24-hour expiry | Done | Existing Moment expiry and media cleanup support. |
| 125 Viewers | Done | Added owner-only live viewer counts; owners do not count as viewers of their own Moment. |
| 126 Reactions | Done | Added live emoji reactions beneath the Moment media. Only other accounts can react; the owner sees a read-only reaction summary. Firestore rules reject owner writes and deletes. |
| 127 Replies | Done | Added live replies beneath the Moment media. Only other accounts see the reply composer; Firestore rules reject owner replies. |
| 128 Muting | Done | Added persistent per-account Moment mutes and an Unmute list. |
| 129 Reporting | Done | Added a Moment report form and owner/expiry-validated private report writes with emulator coverage. |

## Phase 8 — Media and file sharing

| Item | Status | Notes |
|---|---|---|
| 130 Image uploads | Partial | Profile, wallpaper and Moment uploads exist; private chat attachments are not complete. |
| 131 Video uploads | Partial | Moment video uploads exist; private chat video sharing is not complete. |
| 132 Audio sharing | Partial | Audio Moments exist; private chat audio attachments are not complete. |
| 133 Voice notes | Partial | Voice recording exists in the Moment composer, not as a full private-chat voice-note feature. |
| 134 Document sharing | Not done | No secure document attachment flow. |
| 135 Multiple-file selection | Partial | Moment layouts can select multiple images; chat multi-attachment is not implemented. |
| 136 Upload progress | Partial | Busy/error feedback exists; byte-level upload progress is not complete. |
| 137 Pause/resume | Not done | No resumable upload protocol. |
| 138 Retry/cancellation | Partial | Errors and timeout handling exist; user-controlled retry/cancel is incomplete. |
| 139 File previews | Partial | Moment preview exists; private-chat attachment previews are not complete. |
| 140 Secure downloads | Not done | Current R2 media URLs are publicly served; they must not be reused for private chat files. |
| 141 Storage limits/usage | Not done | No per-account or per-group usage accounting UI. |
| 142 Compression/low-data options | Not done | No complete compression or media quality settings. |
| 143 File permissions | Not done | Private attachment authorization is not implemented. |

## Phase 9 — Voice and video calls

| Item | Status | Notes |
|---|---|---|
| 144–156 | Not done | A production calling system needs WebRTC signalling, TURN/media relay planning, invitation flows, permissions, call state/history and network recovery. Existing call-related screens/reminders are not proof of live calls. |

## Phase 10 — Security and privacy

| Item | Status | Notes |
|---|---|---|
| 157 Audited end-to-end encryption | Not done | No independently audited E2EE design. |
| 158 Secure key management | Not done | No multi-device cryptographic key lifecycle. |
| 159 Private-message encryption | Not done | Firestore transport/storage protections are not end-to-end encryption. |
| 160 Group encryption | Not done | No group E2EE protocol. |
| 161 Secure media access | Partial | Upload authentication exists for current categories, but public media delivery is not appropriate for private attachments. |
| 162 Database security rules | Partial | Existing rules plus new group/Moment rules and emulator tests; still needs production deployment and a broader audit. |
| 163 Storage security rules | Partial | R2 Worker validates upload identity/category; private-download authorization is still missing. |
| 164 Abuse prevention/rate limits | Partial | Some request and membership checks exist; no comprehensive platform-wide anti-abuse service. |
| 165 Suspicious-login protection | Not done | No complete risk-based login detection/response. |
| 166 Privacy controls | Partial | Existing profile/block controls; Moment audience/privacy controls remain incomplete. |
| 167 Account recovery | Partial | Firebase password recovery exists; secure recovery of E2EE keys does not. |
| 168 Independent security review | Not done | Requires an external review. |

## Phase 11 — Notifications and backups

| Item | Status | Notes |
|---|---|---|
| 169–174 Push and event notifications | Not done | Requires FCM/Web Push setup, credentials, service worker handlers and a notification preference model. |
| 175 Backups | Not done | No complete exportable backup package. |
| 176 Restoration | Not done | No safe account-aware restore flow. |
| 177 Chat export | Done | Existing private and group chat export functionality. |
| 178 Media backup preferences | Not done | No media backup selection or retention settings. |

## Phase 12 — Advanced features

| Item | Status | Notes |
|---|---|---|
| 179 Voice transcription | Not done | No transcription service. |
| 180 Message translation | Not done | No translation service or language picker. |
| 181 AI assistance | Not done | No consent-based AI integration. |
| 182 Low-data mode | Not done | No complete data-saving policy. |
| 183 Scheduled messages | Not done | No reliable server-side message scheduler. |
| 184 Group task lists | Done | Added shared tasks with completion state and due dates. |
| 185 Group reminders | Partial | Events have dates and RSVPs; notification-backed reminders are missing. |
| 186 Advanced organization | Partial | Existing inbox filters/search exist; smart folders are not complete. |
| 187 Multiple languages | Not done | No full localization system. |
| 188 Accessibility | Partial | Existing accessibility labels and keyboard semantics exist; full audit/reduced-motion coverage remains. |

## Phase 13 — Administration and moderation

| Item | Status | Notes |
|---|---|---|
| 189 Secure global administration dashboard | Not done | Group admin screens are not a platform-wide admin dashboard. |
| 190 Administrator roles/permissions | Partial | Group-level ownership and admin permissions exist; global service roles are missing. |
| 191 User account management | Partial | Account/profile and deletion flows exist; no global admin management console. |
| 192 Report management | Partial | Group-level message report review exists; no complete global report queue. |
| 193 Abuse investigation tools | Not done | No audit-grade global investigation workflow. |
| 194 Spam/fraud detection | Not done | No platform-wide detection system. |
| 195 Suspension/appeals | Not done | No global enforcement/appeals system. |
| 196 Service health monitoring | Not done | No complete production monitoring and alerting. |
| 197 Privacy-respecting analytics | Not done | No production analytics pipeline. |

## Phase 14 — PWA and device support

| Item | Status | Notes |
|---|---|---|
| 198 Installable PWA | Done | Existing PWA manifest and install configuration. |
| 199 App icons | Done | Existing app icon assets. |
| 200 Offline access | Partial | Static app-shell caching exists; offline message queueing and reliable background sync are not complete. |

## Release and deployment note

All changes from this task are on the separate `chater-roadmap-101-200` branch and in draft PR #3. They have not been merged into the live branch or deployed to the public site. The updated Firestore rules must be reviewed and published to Firebase when the development changes are approved. Do not consider a passing development build equivalent to a production release.

**Moment runtime dependency (verified 2026-12-04):** the current `main` branch Firestore rules do not yet contain the Moment `/reactions` and `/replies` permissions or Moment-reply request validation. A preview frontend connected to that Firebase project will receive `permission-denied` for those writes until the reviewed rules from this branch are published to the Firebase project. Emulator tests on this branch do not update the live Firebase project.
