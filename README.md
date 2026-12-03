# Chater from GOZIE

**Connect. Converse. Share.**

Chater is an Android-friendly, installable Progressive Web App for private conversations, group chats, Moments and community discovery.

## Brand

- Name: **Chater from GOZIE**
- Default appearance: near-black
- Default accent: Cyan `#00fdff8b`
- Primary navigation: Chats, Moments, Groups, Calls, You
- Slogan: **Connect. Converse. Share.**

## Current technology

- React 19, TypeScript and Vite
- Firebase Authentication and Cloud Firestore
- Cloudflare R2 media storage behind an authenticated Worker
- GitHub Pages for the web application
- Vitest and Testing Library for automated checks

The application is built for mobile-first use and supports larger tablet and desktop layouts.

## Development

Requirements: Node.js 20.19+ or 22.12+, and npm.

```bash
npm install
npm run dev
```

## Quality checks

```bash
npm run lint
npm test
npm run build
```

## Implemented foundation and features

The current development branch contains the responsive app shell, five navigation areas, splash experience, theme and accent customization, account registration and sign-in flows, profile management, username discovery, QR discovery, consent-based contact selection, blocking and reporting, direct text conversations with message requests, group creation and administration, group invitations, group chat, Moments, and R2-backed profile/Moment/wallpaper media.

Implementation status is tracked in the Chater development roadmap. A visible screen or menu item is not considered complete unless its underlying action and server-side authorization work.

## Important limitations

- Direct and group messages are not end-to-end encrypted.
- Voice/video calling, push notifications, attachments in conversations, view-once media, and full offline message synchronization are not yet complete.
- Firestore Security Rules must be validated and published separately from the GitHub Pages frontend deployment.
- The Cloudflare R2 migration and group work remain on the `cloudflare-r2-storage` development branch until the release gates are passed.

## Deployment

The GitHub Pages deployment workflow publishes the `main` branch. Development changes are tested separately and must not be merged into `main` until the release checks and manual verification are complete.

Never commit Firebase service-account credentials, Cloudflare API tokens, R2 access keys, or private signing keys.
