# Online Exam Platform

A Persian-first online examination platform for instructors, students, and administrators. Create question banks and timed exams, run reliable exam sessions, and review results through a role-based web application.

> **Project status:** actively developed. The public Persian terms and privacy pages are drafts and require legal review before production use.

[Read the Persian README](README.md)

## Features

- Role-based workspaces for administrators, instructors, and students.
- Question-bank management, exam authoring, scheduling, and configurable grading.
- Timed exam sessions with server-authoritative start, expiry, autosave, and finalization.
- Immutable question snapshots and revision-aware answer saving.
- Exam history, scoring, results, reporting, and instructor subscription management.
- OTP and password authentication, optional Google authentication, and protected sessions.
- File storage through an S3-compatible API (MinIO in local development).
- Real-time communication with Socket.IO and operational metrics.
- Zarinpal checkout with server-side payment verification and reconciliation.
- Persian-first, right-to-left interface with automated unit, integration, accessibility, and browser tests.

## Technology stack

| Area | Technology |
|---|---|
| Client | React 19, TypeScript, Vite 6, Tailwind CSS 4, React Router |
| API | Node.js 26, Express 4, TypeScript, Zod |
| Database | PostgreSQL 16, Prisma 5 |
| Coordination | Redis 7, Socket.IO 4 |
| File storage | S3-compatible storage, MinIO for development |
| Payments | Zarinpal |
| Quality and delivery | Docker Compose, GitHub Actions, Playwright, axe |

## Architecture

```mermaid
flowchart LR
    Browser[Browser: React application] -->|HTTPS / JSON| API[Express API]
    Browser <-->|Socket.IO| API
    API --> DB[(PostgreSQL)]
    API --> Redis[(Redis)]
    API --> Storage[(S3 / MinIO)]
    API -->|Create and verify checkout| Zarinpal[Zarinpal gateway]
    Zarinpal -->|Payment callback| API
```

The application is maintained as a modular monolith. PostgreSQL is the source of truth for users, exams, attempts, results, and payments. Redis supports sessions, rate limits, and active-attempt coordination. The API remains authoritative for exam timing and grading.

## Screenshots

Screenshots will be added after the visual direction is finalized.

| Public landing page | Sign-in and registration | Student exam runner |
|---|---|---|
| _Screenshot placeholder_ | _Screenshot placeholder_ | _Screenshot placeholder_ |

## Quick start

### Requirements

- Node.js 26 and npm
- Docker Engine with Docker Compose
- `ffmpeg` / `ffprobe` for supported media processing

### Local development or GitHub Codespaces

```bash
git clone https://github.com/hamoontakhmiri1984/online-exam-v1.git
cd online-exam-v1
node scripts/setup-local.cjs
npm ci
docker compose up -d postgres redis redis-replica minio minio-init
```

Start the API in the first terminal:

```bash
npm run dev -w server
```

Start the Vite client in a second terminal:

```bash
npm run dev -w client
```

The server's `predev` hook runs Prisma generation and migrations. Codespaces users may use `bash scripts/start-codespace.sh` to start the backend; do not start a second backend instance on the same port. Keep PostgreSQL, Redis, and MinIO ports private.

The pinned SheetJS Community Edition `xlsx@0.20.3` dependency is installed from the official versioned SheetJS CDN package tarball. Keep the lockfile integrity data intact; do not replace it with the outdated public npm registry release.

## Quality checks

```bash
npm run build -w client
npm run build -w server
npm test -w client
npm run lint -w client
npm run test:setup -w server
npm test -w server
npm run lint -w server
npm run format:check -w server
npm run test:e2e -w client
```

Server integration tests use a separate test database and Redis. Review the [Persian Codespaces guide](docs/CODESPACE-START.fa.md) and [operations guide](docs/OPERATIONS.fa.md) before deployment.

## Security and exam integrity

- The server controls exam deadlines, answer revisions, scoring, and attempt completion.
- A per-exam, per-student Redis lease limits an active attempt to one browser-tab client identifier. A competing tab is rejected with HTTP 409.
- Browser visibility and fullscreen events are audit signals for instructor review, not proof of cheating.
- Session-dependent operations fail closed with HTTP 503 when Redis is unavailable.
- Refresh tokens use HttpOnly cookies. Deploy behind HTTPS and keep credentials in environment secrets.
- A Redis replica is asynchronous replication, not automatic failover. Use Sentinel or a managed Redis service with promotion and client reconnection before claiming high availability.

## Legal documents

The Persian [Terms of Service page source](client/src/pages/LegalPage/TermsPage.tsx) and [Privacy Policy page source](client/src/pages/LegalPage/PrivacyPage.tsx) are available in the application at `/terms` and `/privacy`. Both are explicitly marked as drafts. A qualified lawyer must review them and the actual data-processing arrangements before public production launch.

## License

This repository is proprietary and is distributed under **Proprietary / All Rights Reserved** terms. Without prior written permission from the copyright holder, you may not copy, modify, distribute, sublicense, publish, create derivative works from, or commercially use the repository's code or materials. Public visibility on GitHub does not grant these rights.

Third-party dependencies and components remain subject to their own licenses. See the [LICENSE](LICENSE) file for the repository's terms.
