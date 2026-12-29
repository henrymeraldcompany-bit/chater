# Chater — current 51-item roadmap

Baseline: the consolidated list sent on December 27, 2026. Updated through R129 (December 30, 2026). This is separate from the original [236-task checklist](numbered-delivery-checklist.md). Built (scoped) means the stated usable implementation exists and has regression/deployment evidence; it does not waive physical acceptance testing or imply every possible enhancement. Five of 51 have a verified scoped implementation; 46 remain partial, open or QA-pending. See the [release evidence](completion-status.md) for details.

| # | Original consolidated task | Status | Evidence / remainder |
|---:|---|---|---|
| 1 | Complete secure account deletion and associated data-retention cleanup. | Partial | R89–R90: shared history preserved and interrupted Auth deletion recovery; trusted cross-service retention and stale clients remain. |
| 2 | Add more profile visibility and discovery privacy controls. | Partial | Contact-only presence and block controls exist; discovery/profile visibility options remain. |
| 3 | Add suspicious-login protection and security alerts. | Open | Suspicious-login and security alerts not verified. |
| 4 | Forward media and multiple messages securely. | Built (scoped) | R93/R94/R102/R104: private media copies, up to five texts or five files; mixed batches and physical QA remain. |
| 5 | Add disappearing messages in private chats and groups. | Open | Disappearing messages not verified. |
| 6 | Add view-once photos and videos. | Open | View-once media not verified. |
| 7 | Complete bounded date-based message search and improve remaining full-history search capabilities if necessary. | Built (scoped) | R80/R107: per-chat date or all-dates keyword search, explicit bounded 180-row scans; global indexing not implemented. |
| 8 | Add accurate unread-message counts synced across devices. | Partial | R91/R100 synchronize direct/group read state; R125 adds explicit bounded unread checks using confirmed account state and incoming messages, without opening a chat or marking read. Continuous exact counts and unread-filter coverage beyond the latest summary remain. |
| 9 | Add scheduled messages with reliable delivery and cancellation. | Open | Reliable server scheduling and cancellation not implemented. |
| 10 | Sync personal message deletion and hidden-message preferences across devices. | Built (scoped) | R105/R106: new private direct-clear and direct/group Delete for me sync; legacy hides stay local and cap is 1,000 markers per thread. |
| 11 | Add granular administrator and member permissions. | Partial | R92 group detail rights; R109 adds owner-controlled pin rights. Additional granular permissions remain. |
| 12 | Add group administration and activity logs. | Partial | R127 explicit current-admin view of stored join decisions, report decisions and announcement publication/archive, with bounded verified sources. Permanent immutable log of role, member and permission changes remains. |
| 13 | Strengthen group moderation and invitation-spam protection. | Partial | R45 reports, R101 invite cooldowns; broader moderation remains. |
| 14 | Improve permanent group deletion and media-retention cleanup. | Partial | Group close seals history; trusted retention cleanup remains. |
| 15 | Ensure @mentions remain linked to the correct member when usernames change. | Built (scoped) | R108 selected mentions bind up to three UIDs, not old unbound or edited text. Push tracked in #28. |
| 16 | Add synchronized reminders for group events and tasks, including background delivery. | Partial | R72 tasks and R75 event reminders while open; background delivery remains. |
| 17 | Improve the Moments editor with richer captions and media editing. | Partial | R110 real voice/standalone audio; R112 local still-JPEG rotation, center square/portrait crop and reset; R119 adds wide 16:9 crop, adjustable 1–3× zoom and horizontal/vertical framing with explicit preview. R128 adds reorderable two-to-four-photo layouts, stacked/side-by-side for two photos, a full three-photo arrangement, exact local still-JPEG preview and captions. Video editing, arbitrary aspect ratio and audio/photo mixing remain. |
| 18 | Finish automatic removal of expired Moment database records and any remaining legacy media. | Partial | R48/R49 protected Moment expiry and cleanup; trusted expired database and legacy cleanup remains. |
| 19 | Add resumable file uploads with pause and resume. | Partial | R96 bounded progress/Stop and retry; resumable transfers remain. |
| 20 | Support larger media safely, with optional video and audio compression. | Partial | R82 automatic clear photo optimization; larger files and video/audio compression remain. |
| 21 | Add storage usage indicators, quotas and authorized cleanup controls. | Partial | R62 offline diagnostics; R122 local per-chat selected/loaded file review with known-size breakdown, unknown sizes and largest-first navigation, without downloading files. Authoritative quotas and authorized cleanup controls remain. |
| 22 | Verify all older media uses secure Cloudflare R2 access; correct any remaining legacy references. | Partial | R26 R2 migration, R62 diagnostic; historical media audit remains. |
| 23 | Implement group voice calls. | Open | Real group voice calling not implemented. |
| 24 | Implement group video calls. | Open | Real group video calling not implemented. |
| 25 | Add revocable call invitation links. | Open | Revocable call links not implemented. |
| 26 | Improve call reliability and reconnection on weak networks. | Partial | R124 adds bounded passive recovery (duplicate disconnect events cannot extend it), local selected-transport RTT / interval packet-loss warning and practical low-data guidance. ICE restart/relay and real weak-network reconnection remain. |
| 27 | Finish low-data calling options and reliable cross-network audio/video transport. | Partial | R99 opt-in video bitrate cap; carrier/audio transport QA remains. |
| 28 | Add closed-app notifications for private messages, groups and mentions. | Built (scoped) | R84 direct/group push; R111 stable selected mention-specific alerts, opt-in/mute/block and device gating; physical delivery QA tracked in #30/#47. |
| 29 | Add closed-app Moment notifications and missed-call alerts. | Partial | R68/R69 foreground alerts; closed-app delivery remains. |
| 30 | Complete notification preferences, quiet/mute behavior and reliable delivery on Android and iOS. | Partial | R61/R84/R97 per-device opt-in, alert settings, mute checks; R123 per-device 1h/8h quiet message period hides foreground banners and requests silent message push, preserving calls and unread counts. OS/device verification, other quiet preferences remain. |
| 31 | Implement independently reviewed end-to-end encryption and secure key management for private and group chats and media. | Open | No claim of audited end-to-end encryption or key management. |
| 32 | Improve platform-wide abuse prevention and rate limiting. | Partial | R101 invitations paced; platform-wide abuse limits remain. |
| 33 | Add encrypted chat backups and secure restoration. | Open | Encrypted backups/restoration not implemented. |
| 34 | Add media backup preferences and complete private chat export where appropriate. | Partial | R58/R70 loaded text export; R118/R121 explicit recent direct/group history up to 300 rows with server membership and privacy checks; loaded group export also checks the private hide record. Full export and backup preferences remain. |
| 35 | Conduct an independent production security and privacy audit. | Open | Independent production audit not completed. |
| 36 | Build a secure administration dashboard and role-based access controls. | Open | Secure platform-wide administration dashboard/RBAC not implemented. |
| 37 | Add administrative account-management tools. | Open | Platform account-management tools not implemented. |
| 38 | Add private report review and resolution for users, groups and Moments. | Partial | Group admins can privately review/dismiss reports; R120 lets reporters explicitly check their own confirmed report status from the original message and hides unconfirmed admin report content. Platform-wide user/Moment review, report history and appeals remain. |
| 39 | Add abuse-investigation tools, spam/fraud detection and proportionate account suspension/appeals. | Open | Abuse investigation, fraud detection, suspension and appeals not implemented. |
| 40 | Add privacy-respecting service health monitoring, alerts and essential usage metrics. | Partial | R126 on-demand connection diagnostics for account database and public media, private file and notification health endpoints; CI and offline diagnostics exist. Automated production alerts, end-to-end health and privacy metrics remain. |
| 41 | Add voice-note transcription and message translation, if feasible without unnecessary cost or privacy compromise. | Partial | R129 adds explicit, browser-native on-device translation for confirmed visible private/group text, language-pair availability checks and consent to language-pack downloads; no remote translation fallback. Browser/device and actual language-pair support varies; real translation QA and voice-note transcription remain. |
| 42 | Add multiple-language support. | Open | Multilingual UI not implemented. |
| 43 | Improve offline access, queued actions and reliable background synchronization. | Partial | R85/R86 offline shell and recovery; R114/R115 safe explicit same-thread group/private text retry; durable queued actions and background sync remain. |
| 44 | Optimize Android, iOS, tablet and desktop layouts, installation and app updates. | Partial | R85 install icons/help, R87 lazy loading, R116 removes unnecessary mobile auth iframe and adds bounded transient-error recovery; broader physical device/update QA remains. |
| 45 | Complete accessibility, keyboard navigation and reduced-motion improvements. | Partial | R103 selected dialog focus, keyboard and reduced motion; R117 keyboard access for invitation, reporting and Moment privacy; full audit remains. |
| 46 | Test registration, account switching, direct messaging, receipts, group permissions, invitations, media and wallpapers on real devices. | QA pending | Synthetic/browser tests do not replace physical device testing. |
| 47 | Test calls, camera switching, speaker controls, screen sharing and closed-app notifications on supported devices. | QA pending | Direct call controls and web push require supported physical phones; continuous native-style ringing is not guaranteed. |
| 48 | Test weak networks, large groups, performance and cross-device synchronization. | QA pending | Large-history optimizations tested; real networks and multiple devices remain. |
| 49 | Finalize infrastructure, free-tier quota safeguards, recovery and monitoring. | Partial | CI, Pages, Firebase and R2 established; free-tier safeguards/recovery/monitoring remain. |
| 50 | Finalize the privacy policy and terms of service. | Open | Final production privacy and terms review remains. |
| 51 | Run controlled beta testing, fix feedback and complete production launch acceptance. | Open | Controlled beta, feedback and release acceptance remain. |
