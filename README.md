# Chater

**Connect. Converse. Share.** • from GOZIE

Chater is an email-first, username-discoverable messaging platform and progressive web application.

[Open Chater](https://henrymeraldcompany-bit.github.io/chater/)

## Development

- Node.js 22 recommended.
- `npm install`, `npm run dev`
- `npm run lint`, `npm test`, `npm run build`
- [Architecture](docs/architecture.md), [Firebase setup](docs/firebase-setup.md), [completion tracker](docs/completion-status.md), [current 51-item remaining roadmap](docs/remaining-roadmap.md).

The live app includes verified email accounts, public profiles/username discovery, saved contacts, direct and group messaging, private media, Moments, account-specific appearance, group invitations and administrative controls, and one-to-one voice/video calls. Group calls, some advanced privacy and notification features, and physical-device acceptance remain in progress. Background notification and continuous ringing depend on the device and browser. The default cyan accent is #00FDFF8B. Chats, Moments, Groups, Calls and You are the five main navigation areas.

The GitHub Pages workflow deploys only the frontend. Firestore security rules must be published separately for project `chater-8f834`. Never commit account passwords, service-account keys or private API secrets. No end-to-end encryption is claimed.
