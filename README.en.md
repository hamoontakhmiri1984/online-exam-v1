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
| Coordination | Redis 8.2 LTS, Socket.IO 4 |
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

The pinned SheetJS Community Edition `xlsx@0.20.3` package is vendored at `vendor/xlsx-0.20.3.tgz`. Both workspaces install this local tarball; builds do not fetch SheetJS from its CDN or the outdated npm-registry copy. The adjacent `.sha512` file records the package's SHA-512 SRI value, and `scripts/verify-vendored-xlsx.cjs` verifies the tarball against that value and the lockfile before CI or either Docker build installs dependencies.


### Updating the vendored SheetJS package

Two approaches are possible:

- **Vendored tarball (used here):** the exact upstream artifact is committed with the application. Builds do not depend on a separate package host, and SHA-512 can be checked offline. The trade-off is a larger repository and a deliberate manual update for each release.
- **Private registry or mirror:** centralizes package storage and access controls, but adds registry availability, credentials, permissions, and network configuration to every build.

For this application, keep the vendored approach. To upgrade, choose a specific supported SheetJS release and use its official versioned tarball URL (never substitute the public npm-registry `xlsx` package). Replace `<new-version>` below with the exact release selected:

```bash
VERSION="<new-version>"
mkdir -p vendor
curl --fail --location --retry 3 --output "vendor/xlsx-${VERSION}.tgz" "https://cdn.sheetjs.com/xlsx-${VERSION}/xlsx-${VERSION}.tgz"
printf 'sha512-%s\n' "$(openssl dgst -sha512 -binary "vendor/xlsx-${VERSION}.tgz" | openssl base64 -A)" > "vendor/xlsx-${VERSION}.tgz.sha512"
```

Update both `client/package.json` and `server/package.json` to `file:../vendor/xlsx-${VERSION}.tgz`. The verifier derives the version and filename from the workspace manifests, so it does not need a version-specific code edit. Regenerate the lockfile from the repository root using:

```bash
npm install --package-lock-only --ignore-scripts --workspaces --include-workspace-root --no-audit --no-fund
node scripts/verify-vendored-xlsx.cjs
```

Review the lockfile diff: `node_modules/xlsx` must retain a SHA-512 integrity value matching the checksum file, both workspace dependency specs must point to the local tarball, and no manifest or lockfile entry may contain `cdn.sheetjs.com`. Validate a clean install using the public npm registry only for registry-hosted dependencies; the xlsx package must resolve from the checked-in file:

```bash
npm ci --registry=https://registry.npmjs.org/ --fetch-retries=0
npm run build -w client
npm run build -w server
npm test -w client
npm test -w server
```

Commit the tarball, checksum, manifests, lockfile, verifier, Dockerfiles, and this documentation together. Do not update the version or checksum from an unverified mirror.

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
