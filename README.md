# Mirro

A real-time collaborative whiteboard with an AI facilitator.

## Overview

Mirro lets teams brainstorm, run retrospectives, and design systems on a shared infinite canvas. Multiple users can edit together, see live collaborator cursors, continue working through temporary connection interruptions, inspect/restore version history, and use an asynchronous AI facilitator to cluster sticky notes, generate editable diagrams from text, and summarize board discussions into action items.

## Architecture (pnpm monorepo)

```text
├── apps/
│   ├── web/        # React 18 + TypeScript + Vite + Tailwind CSS v4 + React Konva + Yjs + IndexedDB (+ Dockerfile & nginx.conf)
│   ├── api/        # Express + TypeScript REST API (Auth, Workspaces, Boards, Comments, AI Jobs, Eval Contract)
│   ├── realtime/   # Dedicated Yjs WebSocket Server + Awareness + MongoDB Snapshot Persistence + Internal CRDT Bridge
│   └── worker/     # Dedicated BullMQ AI Worker (OpenAI / Gemini / Anthropic structured JSON -> CRDT mutations)
├── e2e/            # Playwright E2E specs (auth, workspace/board, canvas, sync, offline merge, comments, RBAC)
├── packages/
│   ├── shared/     # Shared types, Zod schemas, permission matrix, Yjs board helpers, starter templates
│   └── config/     # Shared TypeScript base configuration
├── docs/           # PRD, API_CONTRACT, ARCHITECTURE, IMPLEMENTATION_PLAN, WEB_DESIGN
├── playwright.config.ts
├── docker-compose.yml
└── .github/workflows/ci.yml
```

### Single Source of Truth (CRDT)
Every board mutation — canvas edits, REST evaluator endpoints (`POST/PATCH/DELETE /api/boards/:board_id/objects`), AI-generated clusters/diagrams, template seeding, and version restores — flows through the authoritative `Y.Doc` owned by `apps/realtime`. Incremental Yjs updates are persisted to `board_updates` and periodically compacted into `board_snapshots`. Named/backup versions are stored independently in `board_versions`.

## Prerequisites

- Node.js >= 20
- pnpm (repo pins `pnpm@12.30.1` via `packageManager` in `package.json`)
- MongoDB 7+ (or Docker Compose)
- Redis 7+ (required for BullMQ AI background jobs & optional multi-instance Pub/Sub)

## Local Setup

1. Install dependencies:
   ```bash
   pnpm install
   ```
2. Copy `.env.example` to `.env` and fill in secrets:
   ```bash
   cp .env.example .env
   ```
3. Build the shared package:
   ```bash
   pnpm --filter @mirro/shared build
   ```
4. Start MongoDB & Redis (e.g., via Docker Compose):
   ```bash
   docker compose up -d mongo redis
   ```
5. Start all services in development mode:
   ```bash
   pnpm dev
   ```
   Or individually:
   - API: `pnpm dev:api` (`http://localhost:4000`)
   - Realtime Yjs Server: `pnpm dev:realtime` (`ws://localhost:1234`)
   - AI Worker: `pnpm dev:worker` (`http://localhost:4010/health`)
   - Web Client: `pnpm dev:web` (`http://localhost:5173`)

## Verification Commands

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

### Playwright E2E Suite

`playwright.config.ts` and `e2e/` cover auth, workspace/board creation, canvas object creation & persistence, two-browser realtime sync, offline edit + reconnect merge, comments/`@mentions`/reply notifications, and server-side role permissions (including `DELETE /api/boards/:boardId/members/:userId`).

> **Note:** `@playwright/test` and Playwright browser binaries are not pre-installed in `package.json`/`node_modules` in this offline environment, and running E2E requires live `web`, `api`, `realtime`, and MongoDB services (`ENABLE_EVAL_ENDPOINTS=true` for the evaluator RBAC spec). Once installed and services are up:
>
> ```bash
> npx playwright install chromium
> pnpm test:e2e
> ```

## Exact Evaluator API Contract

Enabled strictly when `ENABLE_EVAL_ENDPOINTS=true`:

- `POST /api/eval/session` — creates a test board and returns `{ board_id, owner_token, editor_token, commenter_token, viewer_token }`
- `GET /api/boards/:board_id/objects` — returns `{ objects: [...] }` from the live Yjs document
- `POST /api/boards/:board_id/objects` — creates an object through Yjs, returns `{ id }`
- `PATCH /api/boards/:board_id/objects/:id` — updates an object through Yjs
- `DELETE /api/boards/:board_id/objects/:id` — deletes an object through Yjs

Protected requests use `Authorization: Bearer <token>`.

## Environment Variables

See [`.env.example`](./.env.example). Never commit real secrets or API keys.

## Production Deployment Notes

- Host `apps/realtime` and `apps/worker` on platforms that support long-lived WebSocket connections and background worker processes (e.g. Docker / Railway / Fly.io / Render / ECS).
- Use managed MongoDB (with restricted IP/network rules) and managed Redis.
- Set strong random values for `JWT_SECRET`, `REFRESH_TOKEN_SECRET`, and `INTERNAL_SERVICE_SECRET`.
- Leave `ENABLE_EVAL_ENDPOINTS=false` unless running automated evaluation.
- Configure `AI_PROVIDER` (`openai`, `gemini`, or `anthropic`), `AI_MODEL`, and `AI_API_KEY` on `apps/api` and `apps/worker` only — never expose AI keys to `apps/web`.

## Feature & Verification Status

| Feature | Status | Verified? |
|---|---|---|
| Authentication (JWT + SHA-256 refresh-token rotation + bcrypt + `tokenVersion` revocation) | Implemented | Local unit/integration tests |
| Workspaces, boards, cascade deletes (`DELETE /internal/boards/:boardId`), share links, member removal (`DELETE /api/boards/:boardId/members/:userId`) | Implemented | Local unit/integration tests |
| Owner / editor / commenter / viewer backend enforcement | Implemented | Local integration tests |
| Infinite React Konva canvas (all 6 object types, zoom/pan, culling, Vite `manualChunks`) | Implemented | Typecheck + build |
| Realtime Yjs WebSocket sync + cold-board `syncStep1` buffering + live cursors | Implemented | Local realtime unit tests (multi-browser E2E pending) |
| Offline editing (IndexedDB) + reconnect merge | Implemented | Build only (E2E spec authored, not yet run) |
| Snapshots, compaction, version history, preview (`bsonBinaryToUint8()`), restore | Implemented | Local unit/integration tests |
| Comments, `@mentions`, reply notifications | Implemented | Local integration tests |
| AI Facilitator (cluster stickies, text-to-diagram, board summary, `MSG_AI_UPDATE` origin-preserving atomic undo, `AbortSignal.timeout`) | Implemented | Local worker/realtime unit tests (requires Redis + `AI_API_KEY` for live run) |
| PNG / SVG / PDF export & 4 starter templates | Implemented | Typecheck + build |
| Exact Evaluator API Contract | Implemented | Local integration tests |
| Dockerfiles for all 4 services (`api`, `realtime`, `worker`, `web` + Nginx), Docker Compose, GitHub Actions CI | Implemented | Static review only (Docker unavailable locally) |
| Playwright E2E suite (`playwright.config.ts`, `e2e/*.spec.ts`) | Authored | Not executed (Playwright/browsers/services unavailable locally) |
| Live production cloud deployment | Not deployed | Requires cloud credentials/host |

## AI Usage Log

This repository was scaffolded and implemented with AI coding assistance, following the existing Day 1 documentation (`docs/PRD.md`, `docs/API_CONTRACT.md`, `docs/ARCHITECTURE.md`, `docs/IMPLEMENTATION_PLAN.md`, `docs/WEB_DESIGN.md`). At runtime, Mirro's AI Facilitator uses the configured LLM provider (`AI_PROVIDER` + `AI_API_KEY`) strictly server-side inside `apps/worker` for sticky-note clustering, text-to-diagram generation, and board summaries, with Zod schema validation before applying mutations through Yjs.
