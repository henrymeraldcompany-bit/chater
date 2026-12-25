# Chater

**Connect. Converse. Share.** • from GOZIE

Chater is an email-first, username-discoverable messaging platform and progressive web application.

[Open Chater](https://henrymeraldcompany-bit.github.io/chater/)

## Development

- Node.js 22 recommended.
- `npm install`, `npm run dev`
- `npm run lint`, `npm test`, `npm run build`
- [Architecture](docs/architecture.md), [Firebase setup](docs/firebase-setup.md), [completion tracker](docs/completion-status.md).

The live app includes verified email accounts, public profiles/username discovery, saved contacts, direct text chats and basic Moments, plus account-specific appearance. Groups now include invitation-based membership, realtime text messages and admin controls; richer group features and real calls remain in development. The default cyan accent is #00FDFF8B. Chats, Moments, Groups, Calls and You are the five main navigation areas.

The GitHub Pages workflow deploys only the frontend. Firestore security rules must be published separately for project `chater-8f834`. Never commit account passwords, service-account keys or private API secrets. No end-to-end encryption is claimed.
