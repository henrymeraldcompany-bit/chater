# Chater numbered delivery checklist

This retains the 236 original feature numbers. Statuses distinguish prior reported builds from tested increments and remaining work. “Verified increment” is not a claim of comprehensive production acceptance. See completion-status.md for tests and deployment evidence; update this table whenever a new increment is verified. R1–R9 refer to the releases in that tracker.

| ID | Feature | Status | Evidence / remaining |
|---:|---|---|---|
| | **PHASE 1 — CURRENT FOUNDATION** | | |
| 1 | Create Chater GitHub repository. | Reported built | Historical implementation; confirm in final acceptance testing. |
| 2 | Set up React, TypeScript and Vite. | Reported built | Historical implementation; confirm in final acceptance testing. |
| 3 | Establish the initial design system. | Reported built | Historical implementation; confirm in final acceptance testing. |
| 4 | Build responsive application layout. | Reported built | Historical implementation; confirm in final acceptance testing. |
| 5 | Create the 1.5-second splash screen. | Reported built | Historical implementation; confirm in final acceptance testing. |
| 6 | Add the five primary navigation sections. | Reported built | Historical implementation; confirm in final acceptance testing. |
| 7 | Create the initial Chats screen. | Reported built | Historical implementation; confirm in final acceptance testing. |
| 8 | Create the initial Moments screen. | Reported built | Historical implementation; confirm in final acceptance testing. |
| 9 | Create the initial Groups screen. | Reported built | Historical implementation; confirm in final acceptance testing. |
| 10 | Create the initial Calls screen. | Reported built | Historical implementation; confirm in final acceptance testing. |
| 11 | Create the initial profile screen. | Reported built | Historical implementation; confirm in final acceptance testing. |
| 12 | Add initial settings and discovery dialogs. | Reported built | Historical implementation; confirm in final acceptance testing. |
| 13 | Configure automated quality checks. | Reported built | Historical implementation; confirm in final acceptance testing. |
| 14 | Configure GitHub Pages deployment. | Reported built | Historical implementation; confirm in final acceptance testing. |
| 15 | Publish the initial website. | Reported built | Historical implementation; confirm in final acceptance testing. |
| 16 | Change the orange accent to lime. | Reported built | Historical implementation; confirm in final acceptance testing. |
| 17 | Change the lime accent to cyan. | Reported built | Historical implementation; confirm in final acceptance testing. |
| 18 | Replace Communities with Groups. | Reported built | Historical implementation; confirm in final acceptance testing. |
| 19 | Verify the latest Groups and cyan updates. | Reported built | Historical implementation; confirm in final acceptance testing. |
| | **PHASE 2 — BRANDING AND DESIGN** | | |
| 20 | Finalize the original Chater logo. | Reported built | Historical implementation; confirm in final acceptance testing. |
| 21 | Add the correct logo throughout the application. | Reported built | Historical implementation; confirm in final acceptance testing. |
| 22 | Finalize typography and visual identity. | Reported built | Historical implementation; confirm in final acceptance testing. |
| 23 | Improve mobile and desktop layouts. | Partial | Historical foundation; verify and finish. |
| 24 | Add at least 10 preset accent colours. | Reported built | Historical implementation; confirm in final acceptance testing. |
| 25 | Add custom HEX colour selection. | Reported built | Historical implementation; confirm in final acceptance testing. |
| 26 | Save each user's preferred accent colour. | Partial | Historical foundation; verify and finish. |
| 27 | Add light, dark and system themes. | Reported built | Historical implementation; confirm in final acceptance testing. |
| 28 | Add chat wallpaper customization. | Partial | R25/R27 R2 preview and upload; R64 stale per-chat upload cancellation, scoped retry and latest-choice regression fixed; physical-device QA remains. |
| 29 | Add message bubble customization. | Reported built | Historical implementation; confirm in final acceptance testing. |
| 30 | Add accessibility and reduced-motion support. | Partial | Baseline plus R103 keyboard focus containment, Escape/return focus for selected chat dialogs and explicit reduced-motion scrolling; comprehensive audit remaining |
| | **PHASE 3 — ACCOUNT AND AUTHENTICATION** | | |
| 31 | Set up Firebase project. | Reported built | Historical implementation; confirm in final acceptance testing. |
| 32 | Configure Firebase Authentication. | Reported built | Historical implementation; confirm in final acceptance testing. |
| 33 | Implement email registration. | Reported built | Historical implementation; confirm in final acceptance testing. |
| 34 | Implement email verification. | Reported built | Historical implementation; confirm in final acceptance testing. |
| 35 | Implement secure login and logout. | Reported built | Historical implementation; confirm in final acceptance testing. |
| 36 | Implement forgotten-password recovery. | Reported built | Historical implementation; confirm in final acceptance testing. |
| 37 | Implement globally unique usernames. | Reported built | Historical implementation; confirm in final acceptance testing. |
| 38 | Make usernames editable. | Reported built | Historical implementation; confirm in final acceptance testing. |
| 39 | Implement profile names and profile pictures. | Reported built | Historical implementation; confirm in final acceptance testing. |
| 40 | Add profile descriptions and personal details. | Reported built | Historical implementation; confirm in final acceptance testing. |
| 41 | Implement account deletion. | Partial | R90 private atomic profile-removal marker and resumable password-confirmed Auth deletion; R89 fresh group preflight, shared history retained and missing-profile sends denied. Trusted cross-service closure, stale-client preflight, broader retention and multi-device revocation pending |
| 42 | Implement account security settings. | Reported built | Historical implementation; confirm in final acceptance testing. |
| 43 | Add session and linked-device management. | Superseded | Later product decision superseded original requirement. |
| | **PHASE 4 — USER DISCOVERY AND CONTACTS** | | |
| 44 | Build global username search. | Verified increment | R195 bounded indexed prefixes, exact username claim, explicit bounded substring and older-profile pages, with clear scope. Physical-network QA remains. |
| 45 | Build user profile discovery. | Reported built | Historical implementation; confirm in final acceptance testing. |
| 46 | Add QR-code username discovery. | Verified increment | R194 local PNG/JPEG screenshot or photo scan, canonical Chater username preview, explicit Find; camera and paste retained. Physical gallery and device QA remain. |
| 47 | Implement contact synchronization with consent. | Partial | Consent-based contact names; full device compatibility unverified |
| 48 | Implement message requests. | Superseded | Later product decision superseded original requirement. |
| 49 | Implement accept and reject requests. | Superseded | Later product decision superseded original requirement. |
| 50 | Implement user blocking. | Verified increment | R1 two-way block and unblocking rules tested |
| 51 | Implement user reporting. | Partial | Reporting UI exists; moderation dashboard and end-to-end review pending |
| 52 | Add privacy controls for discovery. | Partial | R144 server-enforced Everyone, established contacts or only-me for About, location and occupation; R216 private direct group invitation preference, enforced by Firestore; profile identity remains discoverable, further discovery controls pending. |
| | **PHASE 5 — PRIVATE MESSAGING** | | |
| 53 | Build real-time one-to-one messaging. | Verified increment | R1 direct messaging and atomic preview rules tested |
| 54 | Implement message delivery. | Partial | R7 recipient-client acknowledgment; R84 message push; R95 established/confirmed ordinary direct/group sends use one atomic batch, no pre-read; physical closed-app and offline QA pending |
| 55 | Implement sent and read receipts. | Verified increment | R7/R60 exact receipt states and owner-private monotonic read transactions; read needs exposed foreground row, delivery remains recipient fetch |
| 56 | Implement typing indicators. | Verified increment | R4 typing ownership and expiration tested |
| 57 | Implement online and last-seen preferences. | Partial | R25 real contact-only foreground presence, server last seen, account privacy, multi-session expiry; physical multi-device QA and retention pending. |
| 58 | Implement replies to messages. | Verified increment | R2 direct replies; R8 quote navigation; R152 exact-reference same-tab text reply retry |
| 59 | Implement message reactions. | Verified increment | R2/R7/R8 reactions, picker and details |
| 60 | Implement message forwarding. | Partial | R11 text and R93 single private photo/video/audio/document forwarding: explicit destination, fresh owner/destination ticket, preserved bytes/caption and retry-safe label; R94 data estimate and Stop before commit; R102 up to five loaded plain texts per ordered, retry-safe batch; R104 up to five loaded attachments per ordered, independently authorized private-copy batch with paced transfer and retry; R215 mixed text/file selection in one ordered batch with shared group-member freeze; physical-device QA pending |
| 61 | Implement message editing. | Verified increment | R2 sender-only editing and preview update |
| 62 | Implement message deletion. | Verified increment | R2 timed retraction and device hide; R105 owner-private cross-device direct-chat clear, server cutoff without shared deletion; R106 new direct/group Delete for me actions sync owner-private bounded markers; legacy device-only hides and physical QA remain |
| 63 | Implement message pinning. | Verified increment | R30 one real shared direct-message pin, authorized pointer, jump, replacement/unpin and retraction handling |
| 64 | Implement chat archiving. | Verified increment | R35 private owner-only cross-device direct-chat archive, pin and favorite; R53 actual favorite calls list with bounded server-confirmed contact pages; offline display and legacy migration |
| 65 | Implement chat muting. | Partial | R47 private synced direct-chat mute, legacy device choice preserved until explicit change; closed-app push pending. |
| 66 | Implement disappearing messages. | Open | Not yet verified as implemented. |
| 67 | Implement view-once media. | Open | Not yet verified as implemented. |
| 68 | Implement chat search. | Partial | R65 loaded-window search, R80 date paging, R107 all-dates keyword search in explicit batches of up to 180 rows; indexed/global search remains pending. |
| 69 | Implement unread-message counters. | Partial | R91 private direct read/unread state synchronizes across connected devices on actual presentation or explicit mark; independent of peer receipt privacy. R100 private group read/unread sync, group row badge and Chats Unread; R125/R140 explicit verified bounded per-chat and four-chat-page review, including earlier inbound rows despite outgoing latest; continuous exact unseen counts remain pending |
| 70 | Add smart chat folders. | Partial | R4 basic filters; R76–R78 private synced named folders for direct chats, contacts and verified groups with quick assignment; device QA pending. |
| 71 | Add scheduled messages. | Open | Not yet verified as implemented. |
| 72 | Add private notes and saved messages. | Verified increment | R6 private notes and attachments, R59 multi-file queue with immutable ticket confirmation; live private upload/download/delete |
| | **PHASE 6 — COMPLETE GROUP SYSTEM** | | |
| 73 | Create a group. | Verified increment | R3 live group creation |
| 74 | Add group name and description. | Verified increment | R3 group name and description |
| 75 | Add group profile picture. | Verified increment | R37 group-owned private R2 photo, admin change and member-only download, stale pointer denial |
| 76 | Add and remove group participants. | Verified increment | R3 verified member invitations and removal |
| 77 | Add group invitation links. | Verified increment | R39 seven-day random invite links with verified preview and explicit join request |
| 78 | Add invitation link revocation. | Verified increment | R39 revoke or replace the current link; stale preview and approval denied |
| 79 | Add invitation approval controls. | Verified increment | R39 explicit admin approve/decline of link requests; atomic admission |
| 80 | Add group QR-code invitations. | Verified increment | R41–R42 local QR image generation, paste-first invite entry with explicit camera consent, strict Chater link preview and existing admin approval; R194 adds private gallery scanning with explicit Open before the existing invitation preview. |
| 81 | Add group member search. | Verified increment | R12 in-group name and username search |
| 82 | Add group member lists. | Verified increment | R3 member list |
| 83 | Add group information screen. | Verified increment | R3 group settings/info |
| 84 | Add group exit functionality. | Verified increment | R3 member exit |
| 85 | Add group deletion functionality. | Partial | Disband closes populated group; trusted retention cleanup pending |
| 86 | Implement group creator ownership. | Verified increment | R3 owner-only operation |
| 87 | Implement multiple group administrators. | Verified increment | R3 multiple admins |
| 88 | Promote members to administrators. | Verified increment | R3 promote with permission rules |
| 89 | Demote administrators. | Verified increment | R3 demote with permission rules |
| 90 | Transfer group ownership. | Verified increment | R3 transfer ownership |
| 91 | Add administrator permissions. | Partial | R3 basic admin privileges; R92 owner-controlled name/description editing; R109 shared pinning; R141 independently restricts member creation of polls, events and tasks; further controls pending |
| 92 | Add member permissions. | Partial | R3 membership privileges; R92 optional member name/description edit, R109 pinning and R141 independent group activity creation permissions, enforced server-side; further controls pending |
| 93 | Restrict who can edit group information. | Verified increment | R92 owner-controlled name/description editing for all current members or admins only (default); photo and privileged controls remain admin-only |
| 94 | Restrict who can add participants. | Verified increment | R3 admin invitation constraints |
| 95 | Restrict who can send messages. | Verified increment | R3 admin-only posting |
| 96 | Add approval for new participants. | Verified increment | R39 invite-link join requests require current administrator approval |
| 97 | Add group announcement messages. | Verified increment | R44 private admin-published notices, member-only reads, bounded history and explicit irreversible archive. Push remains pending. |
| 98 | Add group activity and administration logs. | Partial | R127/R167/R168/R171/R173 verified bounded decision, role, permission, posting and departure histories; R201 exact group name/description changed-field flags with server time and actor, no historical text; remaining photo/closure and retention history pending.  R210 atomic private photo reference event (added/replaced/removed), current admins only; earlier changes and closure remain. |
| 99 | Add group moderation and reporting. | Partial | R12 permission-checked admin removal; R45 private per-message reports and administrator review queue; complete audit, escalation and retention pending; R198 verified group-report creation requires an exact atomic private marker and 30-second server pacing across groups, without altering existing review history. |
| 100 | Add protection against invitation spam. | Partial | R101 exact atomic server-time per-admin direct invite pacing across groups/devices (10s), existing one-day resend guard and two-minute same-link reapplication cooldown; R216 recipient-private direct invite preference with server authorization, including re-invites; coordinated abuse controls pending |
| 101 | Implement real-time group messaging. | Verified increment | R3 actual group messages; live QA |
| 102 | Implement group message replies. | Verified increment | R8 group reply, live QA; R152 exact-reference same-tab text reply retry |
| 103 | Implement group message reactions. | Verified increment | R8 group reaction, live QA |
| 104 | Implement group message forwarding. | Partial | R11 text and R93 single private group/direct attachments forwarded as independently authorized copies with caption and current destination membership; R94 pre-commit cancellation; R102 bounded multi-text forwarding, fresh source and destination checks; R104 ordered multi-file forwarding with exact private-copy retry and group recipient freeze; R215 mixed text/file selection in one ordered batch with shared group-member freeze; physical-device QA pending |
| 105 | Implement group message editing. | Verified increment | R12 sender-only 15-minute editing and atomic preview |
| 106 | Implement group message deletion. | Partial | R12 sender/admin 48-hour retraction and local hide; cross-device personal deletion and physical orphan-media cleanup pending |
| 107 | Implement group message pinning. | Verified increment | R30 shared group pin, member visibility and actual message jump; R109 owner may allow all active members to pin/replace/unpin, defaults to admins |
| 108 | Implement group read receipts where appropriate. | Partial | R13/R60 group recipient acknowledgements, aggregation, privacy and foreground row presentation; background delivery and physical multi-device QA pending |
| 109 | Implement group typing indicators. | Verified increment | R13 member-scoped throttled typing and expiry; isolated Firestore regression |
| 110 | Implement group mentions (@username). | Partial | R31 autocomplete; R108 server-verified stable UID binding (up to three explicitly selected recipients), no retargeting historical text, forwards or edits; mention push pending. |
| 111 | Implement message search within groups. | Partial | R3/R8 and R66 loaded-window group search; R80/R107 date or all-dates bounded keyword paging with current membership; indexed/global search pending. |
| 112 | Implement group disappearing messages. | Open | Not yet verified as implemented. |
| 113 | Implement group polls. | Verified increment | R32 member-only single-choice polls, live tally and voter list, changing/withdrawing own vote, creator/admin closure; latest 20 polls. |
| 114 | Implement group events. | Verified increment | R33 future group events with local time, place, description, member RSVP, attendee lists, creator/admin cancellation, latest 20 events. |
| 115 | Implement group shared media and documents. | Verified increment | R14 private group files; R26 searchable categorized media/docs/audio browser and original message jump; physical device QA pending |
| 116 | Implement group links and document sharing. | Verified increment | R14 private document sharing; R26 safe explicit shared link browser |
| 117 | Add group notifications and mute controls. | Partial | R46 verified foreground group alerts, private cross-device mute and account cleanup; background push pending. |
| 118 | Add group storage and media management. | Partial | R26 searchable media plus visible attachment counts and combined sizes; quota and retention management pending |
| | **PHASE 7 — MOMENTS** | | |
| 119 | Implement text Moments. | Partial | Text Moment composer; R48 protected R2 audience checks, R95 confirmation retry; physical QA remains |
| 120 | Implement photo Moments. | Partial | Photo Moment composer; R28 R2, R48 protected audience, R95 eligible JPEG optimization and same-ID retry; R211 vertical crop and whole-photo story fit with actual prepared preview; physical QA remains |
| 121 | Implement video Moments. | Partial | Video Moment composer; R28 R2 and R48 protected audience; R95 preflight and same-ID retry; R139 local 1–30 second trim, preview and original retention on supported browsers; physical QA remains; R139 explicit local trimming and R200 verified video-only prepared clips with optional sound removal. Handset codec QA remains. |
| 122 | Implement Moment captions. | Partial | Basic captions; rich media editor pending; R110 optional independent audio/voice captions and playable local drafts. |
| 123 | Implement Moment privacy settings. | Partial | R51 private dynamic all chats, exceptions, selected chats or only me; existing direct chat and blocks required; R48 new media authenticated, legacy public URL access pending |
| 124 | Implement 24-hour automatic expiry. | Partial | R5 visibility expires; R48 immediate private-media access expiry; R49 bounded scheduled private-file purge; expired Firestore document and legacy retention pending |
| 125 | Implement Moment viewers. | Verified increment | R5 actual view records and owner list |
| 126 | Implement Moment reactions. | Verified increment | R5 Moment likes |
| 127 | Implement Moment replies. | Verified increment | R5 private Moment replies |
| 128 | Add Moment muting. | Verified increment | R5 account-scoped mute |
| 129 | Add Moment reporting. | Verified increment | R79 audience-authorized private metadata-only reports, one per viewer; R151 owner-only confirmed receipt history, original timestamp and reason only; R203 exact atomic report/receipt/private server-time marker and 30-second independent pacing. Admin review/retention workflow pending. |
| | **PHASE 8 — MEDIA AND FILE SHARING** | | |
| 130 | Implement image uploads. | Partial | R6/R14 direct and group private images; R54/R55 queued direct and group uploads |
| 131 | Implement video uploads. | Partial | R6 bounded direct video file; larger videos and compression pending |
| 132 | Implement audio sharing. | Partial | R6/R14 private direct and group audio attachments; R156/R196 optional on-device WAV and ordinary MP3 optimization with original retained and preview. Real device QA remains. |
| 133 | Implement voice notes. | Partial | R9/R10/R14 private direct and group recorders and playback; R57 finalized local preview before explicit Send; R197 exclusive explicit waveform/gallery/queued playback, stale download guard, actual seeking and accessible time/speed; actual Android/iPhone cross-device recording/playback pending |
| 134 | Implement document sharing. | Verified increment | R6 private document upload/download |
| 135 | Implement multiple-file selection. | Partial | R54/R55/R59 direct, group and Saved Messages up to five files, total size, sequential upload rate guard, one caption, partial retry and cancel. |
| 136 | Implement upload progress. | Verified increment | R6 actual attachment XHR progress; R96 actual Moment upload progress and bounded inactivity recovery |
| 137 | Implement pause and resume. | Partial | R172/R174 verified bounded two-part resumable private transfers; R214 adds explicit original-ticket recovery after same-tab reload for exact reselected bytes. Larger files, other devices and physical weak-network QA pending. |
| 138 | Implement retry and cancellation. | Verified increment | R6 cancel and retry, R94 pre-commit forward Stop, R95 Moment pre-commit Stop and prepared upload retry; R96 stalled-upload recovery without automatic retransmission |
| 139 | Implement file previews. | Verified increment | R6 private media preview |
| 140 | Implement secure downloads. | Verified increment | R6 authenticated proxy download verified |
| 141 | Add storage limits and usage indicators. | Partial | R6 bounded 10 MiB raw upload; R62 offline bounded report-only storage diagnostics tested on synthetic evidence; production usage measurement and approved cleanup pending; R148/R154 account R2 aggregate scans and R199 separate local browser-origin storage estimate/protection readback. Cloud quotas and authorized cleanup remain. |
| 142 | Add media compression and low-data options. | Partial | R15 receive-side tap-to-load, R43 per-Moment loading, R82 automatic eligible JPEG optimization in direct and group queues without a prompt; R95 also optimizes eligible Moment JPEGs; R156 local WAV, R157 local short-video optimization and R172/R174 bounded resumable attachments; R196 extends optional local optimization to bounded MP3, validates actual audio and preserves original; R204 adds automatic lossless PNG optimization with exact scanline and metadata verification; device QA and broader formats remain. |
| 143 | Add file access and download permissions. | Partial | R6/R14 direct, notes and group access rules/Worker verified; R48 new Moment assets authenticated; legacy media pending |
| | **PHASE 9 — VOICE AND VIDEO CALLS** | | |
| 144 | Implement one-to-one voice calls. | Partial | R18 real WebRTC offer/answer, call UI and authorized signaling; two-device media and TURN reliability pending |
| 145 | Implement one-to-one video calls. | Partial | R21 real WebRTC camera tracks, front/rear switch and remote profile icon with video off; physical switch/off QA pending |
| 146 | Implement group voice calls. | Open | Not yet verified as implemented. |
| 147 | Implement group video calls. | Open | Not yet verified as implemented. |
| 148 | Add microphone controls. | Partial | R18 mute/unmute track controls; device QA pending |
| 149 | Add camera controls. | Partial | R18 video camera enable/disable and local preview; device QA pending |
| 150 | Add speaker and audio-device controls. | Partial | R73 actual browser-permitted remote audio output selection on connected voice/video calls, explicit picker or permitted device list, system default, errors and OS fallback; physical handset speaker/earpiece routing still requires device QA. |
| 151 | Add call invitations. | Partial | R23 foreground ring and opt-in background call notification; handset delivery QA pending |
| 152 | Add call history. | Partial | R19 private history and truthful connection confirmation; R50 paginated chronological incoming/outgoing history; R52 owner-only cross-device clear history; R71 individual terminal-entry removal across devices without changing peer records; physical-device QA pending. |
| 153 | Add missed-call notifications. | Partial | R68 server-authorized timeout marker and opt-in foreground alert; R71 checks exact hidden-entry preference before alert; R142 separately opted-in closed-app missed push from a fresh caller-confirmed unanswered timeout; caller connection and real handset QA remain. |
| 154 | Add call links. | Open | Not yet verified as implemented. |
| 155 | Add screen sharing where supported. | Partial | R74 connected video-call explicit browser display capture, selected video-only track replacement, peer source label, stop and camera-off recovery. Synthetic controls/track lifecycle verified; genuine two-device WebRTC and handset support QA pending. |
| 156 | Improve call reliability on weak networks. | Partial | R99/R189 opt-in outgoing bitrate controls; R124 warnings, R149 one-shot ICE restart, R205 local measured connection details with explicit unknown/stale handling. Relay and physical weak-network tests pending. |
| | **PHASE 10 — SECURITY AND PRIVACY** | | |
| 157 | Design an audited end-to-end encryption system. | Open | Not yet verified as implemented. |
| 158 | Implement secure key management. | Open | Not yet verified as implemented. |
| 159 | Encrypt private messages. | Open | Not yet verified as implemented. |
| 160 | Implement appropriate group encryption. | Open | Not yet verified as implemented. |
| 161 | Secure media and file access. | Partial | Private direct/notes/group attachments, R48 new Moment assets; legacy public media and E2EE pending |
| 162 | Configure database security rules. | Verified increment | R1–R8 scoped Firestore rules published after emulator validation |
| 163 | Configure storage security rules. | Partial | R28 verified Cloudflare R2 cutover, R37 member-authorized group photos, R48 authenticated Moment delivery, destination-bound direct/group/note private access; audit historical references and retention separately |
| 164 | Add abuse prevention and rate limits. | Partial | Upload/call pace, block policy, R101 direct group invite pacing and same-link reapplication cooldown; comprehensive coordinated abuse protection remaining; R198 verified group-report creation requires an exact atomic private marker and 30-second server pacing across groups, without altering existing review history; R203 independently paces new Moment reports across owners and sessions with exact atomic private receipt and marker. |
| 165 | Add suspicious-login protection. | Open | Not yet verified as implemented. |
| 166 | Add privacy controls. | Partial | Read receipt toggle and block controls; R216 recipient-controlled direct group invites; wider privacy options pending |
| 167 | Add secure account recovery. | Partial | Firebase email reset and password change; independent review pending |
| 168 | Conduct independent security review. | Open | Not yet verified as implemented. |
| | **PHASE 11 — NOTIFICATIONS AND BACKUPS** | | |
| 169 | Implement push notifications. | Partial | R84 authenticated Web Push for direct and group messages plus incoming call alerts, independent per-device opt-ins; physical handset delivery pending. |
| 170 | Add message notifications. | Partial | R47 live foreground alerts; R84 closed-app direct message Web Push, authenticated committed-message verification and recipient privacy controls. Physical delivery pending. |
| 171 | Add group notifications. | Partial | R46 live foreground group alerts; R84 closed-app group message Web Push and mute controls; physical delivery pending. |
| 172 | Add call notifications. | Partial | R23/R61/R84 authenticated incoming call Web Push, expiry, persistent notification and OS sound/vibration where supported; R142 optional verified background missed alerts; physical Android/iPhone delivery pending. |
| 173 | Add Moment notifications. | Partial | R69 opt-in foreground alerts for up to 12 recent chat owners; no initial replay, media request, or automatic view. Closed-app Moment push pending. |
| 174 | Add notification preferences. | Partial | R84 separate message and call opt-ins, private mute/block sync, owner isolation and repair; R68/R69 foreground missed-call and Moment alerts.  R209 independent background mention-category privacy and always-silent request; device behavior pending. |
| 175 | Implement chat backups. | Partial | R130/R137/R158/R185/R186 bounded local passphrase-encrypted text and selected-file backups for direct/group/Saved Messages; full automated encrypted backup pending. |
| 176 | Implement backup restoration. | Partial | R130 read-only text archive viewer, R158/R185 local individual file recovery, R202 explicit all-file ZIP recovery with original bytes; live-chat restore and physical device QA pending.  R212 local text archive search, locking and new passphrase-protected copy; no import into live chats. |
| 177 | Add chat export. | Partial | R58/R65/R70 confirmed loaded direct and group visible text, UTC dates, partial-window disclosure and fresh group membership; media/full backup export pending |
| 178 | Add media backup preferences. | Open | Not yet verified as implemented. |
| | **PHASE 12 — ADVANCED FEATURES** | | |
| 179 | Add voice transcription. | Open | Not yet verified as implemented. |
| 180 | Add optional message translation. | Open | Not yet verified as implemented. |
| 181 | Add optional AI assistance with consent. | Open | Not yet verified as implemented. |
| 182 | Add low-data mode. | Partial | R15 shared direct/group/saved media; R43 zero-original-request Moments rail and explicit per-item loading with truthful views; R99 opt-in outgoing video data cap; physical-network QA pending |
| 183 | Add scheduled messages. | Open | Not yet verified as implemented. |
| 184 | Add group task lists. | Verified increment | R72 current-member-only task board, explicit single-member assignment, reassignment, assignee completion, creator/admin cancellation, 20-row cursor paging; isolated rules and mobile browser verified. |
| 185 | Add group reminders. | Partial | R75 private personal event reminders with 15/5/1-minute lead, exact current membership/event validation, on-device bounded storage and cross-tab dedup. R138/R143 optional personal calendar imports for events and assigned tasks; shared task deadlines with creator/admin updates and overdue display. Chater-native closed-app and cross-device reminders pending. |
| 186 | Add advanced chat organization. | Partial | R76–R78 account-private synced named filters and quick per-chat/group assignment, bounded combined selections, mixed-version overwrite and stale revision protection; physical-device QA pending. |
| 187 | Add multiple language support. | Open | Not yet verified as implemented. |
| 188 | Add accessibility improvements. | Partial | R103 selected direct/group chat dialog keyboard focus and reduced-motion improvements; no comprehensive audit; R197 accessible confirmed audio elapsed/total time, speed labels and keyboard focus, single explicit playback within the document. |
| | **PHASE 13 — ADMINISTRATION AND MODERATION** | | |
| 189 | Build secure administration dashboard. | Open | Not yet verified as implemented. |
| 190 | Add administrator roles and permissions. | Open | Not yet verified as implemented. |
| 191 | Add user account management. | Partial | R16 device-local switcher, four verified accounts, removal and active sign-out; administrative account tools pending |
| 192 | Add report management. | Open | Not yet verified as implemented. |
| 193 | Add abuse investigation tools. | Open | Not yet verified as implemented. |
| 194 | Add spam and fraud detection. | Open | Not yet verified as implemented. |
| 195 | Add account suspension and appeals. | Open | Not yet verified as implemented. |
| 196 | Add service health monitoring. | Partial | R126 connection help, R135 production health workflow, R188 byte-integrity/deployment probes and R205 only-local live call connection diagnostics, R213 additional installation/background script and attachment capability checks. Full end-to-end and physical delivery checks pending. |
| 197 | Add privacy-respecting usage analytics. | Open | Not yet verified as implemented. |
| | **PHASE 14 — PWA AND DEVICE SUPPORT** | | |
| 198 | Complete installable PWA functionality. | Partial | R85 installable manifest with standard raster/maskable icons, native install prompt and platform fallback; physical device installation pending. |
| 199 | Add proper application icons. | Verified increment | R85 existing Chater artwork exported to 192/512px standard, 512px maskable and 180px Apple Touch icons. |
| 200 | Improve offline access. | Partial | Existing cached app shell; R85–R86 offline connection notice, early startup recovery, one reconnect retry while auth awaits confirmation; no false claim of offline message sync.; R199 explicit exact app-shell cache/entry verification and optional browser persistence request, no offline-login or history claim. R208 explicitly discards one exact unsent local draft from the Drafts filter without erasing interrupted sends or remote data. |
| 201 | Add reliable background synchronization. | Open | Not yet verified as implemented. |
| 202 | Improve Android notification support. | Partial | R84 notification controls and background Web Push; real Android notification delivery and OS sound require device QA. |
| 203 | Test on different Android devices. | Open | Not yet verified as implemented. |
| 204 | Optimize for tablets. | Open | Not yet verified as implemented. |
| 205 | Optimize for desktop browsers. | Open | Not yet verified as implemented. |
| 206 | Prepare iOS compatibility. | Partial | R85 Apple Touch icon and Safari Home Screen guidance; real iOS compatibility QA pending. |
| 207 | Test installation and updates. | Partial | R85 native install event lifecycle and existing update notice; full phone and upgrade acceptance pending. |
| | **PHASE 15 — TESTING AND PERFORMANCE** | | |
| 208 | Write unit tests. | Verified increment | 72 frontend automated tests in R9 |
| 209 | Write integration tests. | Verified increment | Isolated Firebase emulator and Worker integration regressions |
| 210 | Write end-to-end tests. | Partial | Live tester smoke/lifecycle QA; comprehensive automated E2E pending |
| 211 | Test account registration and login. | Partial | R16 isolated actual Firebase Auth emulator registration, verification, four-account sign-in and switching; physical-device QA pending |
| 212 | Test private messaging. | Partial | Direct messaging unit/rule tests and live layout; two-device delivery QA pending |
| 213 | Test every group permission. | Partial | Core group rule regressions; exhaustive permissions pending |
| 214 | Test group invitations and membership. | Partial | R3 emulator invitations and membership; multi-account production QA pending |
| 215 | Test media uploads and downloads. | Partial | R6 private saved-file upload, exact download and deletion; diverse real device formats pending |
| 216 | Test voice and video calls. | Open | Not yet verified as implemented. |
| 217 | Test encryption and security. | Partial | Access-control rules tested; audited E2EE pending |
| 218 | Test weak-network conditions. | Open | Not yet verified as implemented. |
| 219 | Test large groups. | Open | Not yet verified as implemented. |
| 220 | Fix performance bottlenecks. | Partial | R29 startup recovery, R38 bounded avatar loads, R50 call history, R65–R66 latest-60 direct/group history with explicit older live ranges and scroll anchor; R67 author-first bounded group profile directory; R87 defers three heavy chat routes, reduces initial compressed JS by 14.7%; R88 scroll-to-bottom in direct/group history; R95 established/confirmed text send skips an extra read, smaller Moment JPEGs and retry without reupload; R195 replaces unbounded live people directory reads with indexed prefixes and capped user-requested pages; physical-network QA remains |
| 221 | Fix accessibility issues. | Partial | R103 keyboard dialog containment/restoration and reduced-motion chat jumps; broader assistive-technology and physical-device QA remains. |
| 222 | Complete production security audit. | Open | Not yet verified as implemented. |
| | **PHASE 16 — PRODUCTION RELEASE** | | |
| 223 | Finalize production infrastructure. | Partial | R213 pinned official Node24-runtime checkout/setup-node actions across quality, deployment and health workflows; unneeded credential persistence and automatic package caching disabled, application Node22 unchanged. Final launch infrastructure pending. |
| 224 | Configure production Firebase services. | Partial | Historical foundation; verify and finish. |
| 225 | Configure billing and usage limits. | Partial | Free-tier limits observed; paid billing not authorized |
| 226 | Configure backups and recovery. | Open | Not yet verified as implemented. |
| 227 | Configure monitoring and alerts. | Partial | R135/R188 read-only six-hour and post-deployment health checks; R213 additionally checks background notification script, install assets and required attachment capabilities. Authenticated monitoring and full incident response pending. |
| 228 | Finalize privacy policy. | Open | Not yet verified as implemented. |
| 229 | Finalize terms of service. | Open | Not yet verified as implemented. |
| 230 | Complete release testing. | Open | Not yet verified as implemented. |
| 231 | Complete production deployment. | Partial | Development deployment verified; final launch pending |
| 232 | Verify the live application. | Partial | Each development release live checked; final launch acceptance pending |
| 233 | Run a controlled beta release. | Open | Not yet verified as implemented. |
| 234 | Resolve beta feedback. | Open | Not yet verified as implemented. |
| 235 | Launch Chater publicly. | Open | Not yet verified as implemented. |
| 236 | Continue maintenance and improvements. | Open | Not yet verified as implemented. |
