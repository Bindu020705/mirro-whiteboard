# Mirro — Implementation Plan & Status

Status legend:
- `[x]` Implemented in code and covered by local build/typecheck/unit/integration verification.
- `[ ]` Not yet executed end-to-end (requires external service, browser binaries, or deployment target).

## Phase 1 — Foundation
- [ ] Create/initialize the public Git repository (no `.git` initialized in this workspace).
- [x] Create frontend (`apps/web`) and backend (`apps/api`, `apps/realtime`, `apps/worker`) applications in a `pnpm` monorepo.
- [x] Add environment configuration and `.env.example`.
- [x] Connect MongoDB via Mongoose (`apps/api`, `apps/realtime`, `apps/worker`).
- [x] Add health-check routes (`/health`) and centralized error handling (including `CastError` -> `400` and `ObjectId.isValid` guards).
- [x] Write initial `README.md` and `docs/ARCHITECTURE.md`.
- [x] Add production Dockerfiles for all 4 services (`api`, `realtime`, `worker`, `web` with Nginx SPA fallback & `/api`/`/ws` proxy), `docker-compose.yml`, and `.github/workflows/ci.yml`.
- [ ] Run `docker compose build` / `docker compose up` (Docker Desktop unavailable in local environment).

## Phase 2 — Authentication and access
- [x] Register/login/refresh/logout/me with bcrypt, JWT access tokens, `tokenVersion` revocation, and SHA-256 refresh-token rotation.
- [x] Workspace creation/listing/update/cascade delete and member management.
- [x] Board creation/listing/update/cascade delete (including `DELETE /internal/boards/:boardId`).
- [x] Owner/editor/commenter/viewer roles with shared permission matrix.
- [x] Enforce role permissions in backend middleware/services (including `DELETE /api/boards/:boardId/members/:userId`).
- [x] Add share links with create/list/resolve/revoke.
- [x] Integration tests for direct API calls as each role (5/5 passing in `apps/api`).

## Phase 3 — Canvas
- [x] Create board canvas and pan/zoom with React Konva.
- [x] Add sticky, rect, ellipse, text, connector, and frame objects.
- [x] Implement selection, move, resize, editing, duplicate, delete, and color picker.
- [x] Add per-user undo/redo via `Y.UndoManager`.
- [x] Persist board state through Yjs and Vite `manualChunks` production bundling.

## Phase 4 — CRDT realtime
- [x] Integrate Yjs into the board client (`useBoardCollab`).
- [x] Add authenticated WebSocket connection (with duplicate socket close guard on reconnect).
- [x] Synchronize objects through a shared authoritative `Y.Doc` (including cold-board `syncStep1` buffering).
- [x] Add live cursors and participant names via Yjs awareness.
- [x] Make HTTP API mutations update the same `Y.Doc` via the internal realtime bridge.
- [ ] Run Playwright two-browser realtime sync E2E (`e2e/canvas-and-sync.spec.ts`; browsers/services not installed locally).

## Phase 5 — Offline and persistence
- [x] Persist local CRDT updates in the browser (`y-indexeddb`).
- [x] Reconnect and merge offline changes automatically.
- [x] Persist server-side snapshots and incremental updates (`board_snapshots`, `board_updates`).
- [x] Add snapshot compaction.
- [x] Add version history, preview (using shared `bsonBinaryToUint8()` helper), and restore.
- [ ] Run Playwright offline/reconnect E2E (`e2e/offline-merge.spec.ts`; browsers/services not installed locally).

## Phase 6 — Comments
- [x] Add object-linked comments and threaded replies.
- [x] Add `@mentions` validated against board/workspace members.
- [x] Add notifications for mentions, shares, and comment replies.
- [x] Enforce commenter/editor/owner permissions.

## Phase 7 — AI facilitator
- [x] Add asynchronous BullMQ job queue and status endpoints.
- [x] Implement selected sticky-note clustering, text-to-editable-diagram generation, and board summary with action items.
- [x] Validate AI structured output with Zod and guard provider requests with `AbortSignal.timeout`.
- [x] Apply AI-generated edits through the shared CRDT document (`POST /internal/boards/:boardId/objects/batch`).
- [x] Broadcast AI edits via `MSG_AI_UPDATE = 3` with origin preservation so `Y.UndoManager` undoes an entire AI batch as one step.
- [ ] Run live AI end-to-end test (requires Redis daemon + `AI_API_KEY`).

## Phase 8 — Evaluation and release
- [x] Implement exact evaluation endpoints (`POST /api/eval/session`, `GET/POST/PATCH/DELETE /api/boards/:board_id/objects`).
- [x] Add `playwright.config.ts` and `e2e/` specs covering auth, workspace/board creation, canvas persistence, two-browser sync, offline merge, comments/`@mentions`/replies, and role permissions.
- [ ] Execute Playwright E2E suite (requires `@playwright/test`, browser binaries, and running stack).
- [ ] Test six browser sessions / 10+ concurrent editors and benchmark 2,000-object board load.
- [ ] Deploy and verify deployed link in incognito (requires cloud credentials/host).
- [x] Complete `README.md`, `docs/API_CONTRACT.md`, and AI usage log.

## Optional / bonus features
- [x] PNG/SVG/PDF export.
- [x] Starter templates (4 templates).
- [x] Optional Redis Pub/Sub wiring in `apps/realtime` (`REDIS_PUBSUB_ENABLED=true`).
- [ ] Verify Redis Pub/Sub across two live realtime instances (requires Redis).
- [ ] Voice-to-sticky-notes bonus (not implemented).
- [ ] AI system-design critique bonus (not implemented).
