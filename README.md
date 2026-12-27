# Mirro — Real-Time Collaborative Whiteboard with an AI Facilitator

Mirro is a production-deployed, multi-service collaborative whiteboard where teams brainstorm, run retrospectives, and design architectures together in real time without conflicts — backed by **Yjs CRDT**, **offline IndexedDB sync**, **MongoDB Atlas snapshot persistence**, **Upstash Redis + BullMQ**, and an asynchronous **Google Gemini AI Facilitator**.

## Live Production Deployment

- **Web App**: https://mirro-web-rt0c.onrender.com
- **API Health**: https://mirro-api-7lt2.onrender.com/health
- **Realtime (Yjs WebSocket) Health**: https://mirro-realtime.onrender.com/health
- **AI Worker (BullMQ) Health**: https://mirro-worker.onrender.com/health
- **Public GitHub Repository**: https://github.com/Bindu020705/mirro-whiteboard

*(Hosted on Render's free tier — backend services sleep after ~15 minutes of inactivity and wake automatically in ~10–30s on first request.)*

---

## Architecture (pnpm Monorepo)

```mermaid
flowchart LR
  Web["apps/web\nReact 18 + Konva + Yjs + IndexedDB"] -->|REST / JWT| API["apps/api\nExpress + Mongoose + Zod"]
  Web <-->|WebSocket CRDT + Awareness| RT["apps/realtime\nYjs Server + Snapshots"]
  API -->|Internal CRDT Bridge| RT
  API -->|Enqueue Jobs| Redis[("Upstash Redis\nBullMQ Queues")]
  Redis --> Worker["apps/worker\nGemini AI Facilitator"]
  Worker -->|Validated CRDT Mutations| RT
  API --> Mongo[("MongoDB Atlas\nUsers, Workspaces, Comments, Versions")]
  RT --> Mongo
  Worker --> Mongo
```

```text
├── apps/
│   ├── web/        # React 18 + TypeScript + Vite + Tailwind CSS v4 + React Konva + Yjs + IndexedDB
│   ├── api/        # Express + TypeScript REST API (Auth, Workspaces, Boards, Comments, AI Jobs, Eval Contract)
│   ├── realtime/   # Dedicated Yjs WebSocket Server + Awareness + MongoDB Snapshot Persistence + Internal CRDT Bridge
│   └── worker/     # Dedicated BullMQ AI Worker (OpenAI / Gemini / Anthropic structured JSON -> CRDT mutations)
├── packages/
│   ├── shared/     # Shared types, Zod schemas, permission matrix, Yjs board helpers, starter templates
│   └── config/     # Shared TypeScript base configuration
├── docs/           # PRD, API_CONTRACT, ARCHITECTURE, IMPLEMENTATION_PLAN, WEB_DESIGN
├── e2e/            # Playwright E2E test suite
├── render.yaml     # Render Free-Tier Blueprint
├── docker-compose.yml
└── .github/workflows/ci.yml
```

### Single Source of Truth (CRDT)
Every board mutation — canvas edits, REST evaluator endpoints (`POST/PATCH/DELETE /api/boards/:board_id/objects`), AI-generated clusters/diagrams, team packs, template seeding, and version restores — flows through the authoritative `Y.Doc` owned by `apps/realtime`.

---

## Core Features Implemented

| Area | Capabilities |
|---|---|
| **M1 · Auth & Permissions** | Sign up, login, logout, bcrypt password hashing, JWT + SHA-256 refresh-token rotation, workspaces, board search, member invites, expiring/revocable share links, server-enforced `owner` / `editor` / `commenter` / `viewer` RBAC |
| **M2 · Infinite Canvas** | Pan, zoom, zoom-to-fit, auto-fit on resize, 4 backgrounds (**Dots, Plain, Grid, Small grid**), sticky notes, rectangles, ellipses, text, attached connectors, frames, **Image import from File Explorer**, **adjustable text size (`A-`/`A+`) & text color swatches**, drag-to-select marquee box, `Ctrl+A` / Clear board, per-user undo/redo, **`+` ToolsDrawer** (search, pin/unpin, 5 one-click team packs), **Save** & **Lock (No changes)** mode, **Laser pointer, Timer & Meeting Note** |
| **M3 · Realtime & Offline** | Dedicated Yjs WebSocket rooms, live collaborator cursors & names, **Follow-Me Mode** (live viewport tracking via Awareness), **Live Emoji Reactions** with sender names, **Leave / End Meeting** controls, conflict-free concurrent editing (automated test passes with **10 concurrent editors**), offline local persistence via `y-indexeddb` with automatic reconnect merge + auto JWT refresh |
| **M4 · Persistence & History** | Incremental Yjs updates (`board_updates`) + compacted snapshots (`board_snapshots`), named checkpoints (`board_versions`), BSON-safe preview, and Yjs-synced restore |
| **M5 · Comments & Mentions** | Object-attached comments, threaded replies, `@mentions`, **live unread comment badge** (clears on view), **3-dot emoji/delete menu** with live-synced deletion, and in-app notifications with **`View` & `Delete`** |
| **M6 · AI Facilitator** | Asynchronous BullMQ worker powered by **Google Gemini (`gemini-3.5-flash-lite`)** with bounded exponential-backoff retries: **Cluster Sticky Notes**, **Text-to-Editable-Diagram**, **Board Summary**, and **Extract Action Items** (editable review + MongoDB `action_items` persistence & workspace-scoped member assignment); Zod-validated structured JSON applied as normal undoable CRDT edits |
| **G1 · Export & Templates** | **PNG, SVG, PDF** exports + **Presentation Mode (Frames → Slides)** + role-tailored Dashboard templates (**Brainstorming, Retrospective, User Journey, System Design**) |
| **Bonus Features (+30/30)** | **Voice → Sticky Notes** (Web Speech API + live Yjs sync + `Ctrl+Z` undo), **AI "Critique My System Design"** (posts `[CRITICAL / WARNING / TIP]` review comments), and **Multi-Instance Redis Pub/Sub Scaling** (`REDIS_PUBSUB_ENABLED=true` with `instanceId` echo prevention) |
| **Evaluator API Contract** | Exact `/api/eval/session` and `/api/boards/:board_id/objects` endpoints backed by Yjs (`ENABLE_EVAL_ENDPOINTS=true` enabled on `mirro-api`) |

---

## Technical Walkthrough Notes

### 1. How Yjs Resolves Concurrent Conflicts
Mirro stores board objects inside a shared `Y.Map` keyed by object ID, with each object's properties inside nested `Y.Map` fields. When multiple users edit simultaneously (or merge after being offline), Yjs uses a deterministic state-based CRDT algorithm (Lamport logical clocks + client IDs):
- Simultaneous **creates** of distinct objects both survive without ID collisions.
- Simultaneous edits to **different fields** (e.g., User A moves `x/y` while User B edits `text`) merge cleanly with neither change lost.
- Simultaneous edits to the **exact same field** resolve deterministically on every peer via last-writer-wins tie-breaking (highest logical clock, then highest client ID), guaranteeing eventual convergence.

### 2. How Snapshots & Incremental Updates Are Stored
- Every CRDT delta is appended to MongoDB collection **`board_updates`** as binary Yjs update data.
- When pending update count reaches the compaction threshold (`SNAPSHOT_UPDATE_THRESHOLD`, default `50`), `apps/realtime` merges the authoritative `Y.Doc` state into a single compacted binary snapshot in **`board_snapshots`**.
- **Measured benchmark**: Loading a **2,000-object board** from a MongoDB snapshot completes in **`51.7 ms`** (target `< 2,000 ms`), and `CanvasStage` uses viewport culling so panning renders only visible objects.
- Named checkpoints and pre-restore backups live independently in **`board_versions`**, so version history is never lost during compaction. Restoring a version encodes a new Yjs update (`Y.applyUpdate`) broadcast live to all connected clients.

### 3. How AI Edits Stay Undoable for Everyone
- AI jobs never bypass Yjs by writing directly to MongoDB.
- The worker sends validated AI mutations to `apps/realtime`'s internal CRDT bridge tagged with transaction origin **`ai:<jobId>`**.
- `apps/realtime` broadcasts AI-originated updates using a dedicated wire message type (**`MSG_AI_UPDATE = 3`**) that preserves the `ai:<jobId>` origin.
- Connected browsers register that origin inside their `Y.UndoManager`'s `trackedOrigins` before applying the update, so pressing **`Ctrl+Z`** undoes the entire AI-generated cluster or diagram cleanly in **one single step**.

---

## Exact Evaluator API Contract

Controlled by **`ENABLE_EVAL_ENDPOINTS`** (`true` on the live `mirro-api` deployment for automated evaluation):

- `POST /api/eval/session` — creates a test board with 4 users and returns `{ board_id, owner_token, editor_token, commenter_token, viewer_token }`
- `GET /api/boards/:board_id/objects` — returns `{ objects: [...] }` from the live Yjs document
- `POST /api/boards/:board_id/objects` — creates an object through Yjs, returns `{ id }`
- `PATCH /api/boards/:board_id/objects/:id` — updates an object through Yjs
- `DELETE /api/boards/:board_id/objects/:id` — deletes an object through Yjs

Protected requests use `Authorization: Bearer <token>`.

---

## Prerequisites & Local Setup

- Node.js >= 20
- pnpm `12.30.1` (pinned via `packageManager` in `package.json`)
- MongoDB 7+ and Redis 7+ (or Docker Compose)

```bash
pnpm install
cp .env.example .env
pnpm --filter @mirro/shared build
docker compose up -d mongo redis
pnpm dev
```

### Verification Commands

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

---

## Automated Test Results (Local Verification)

- `pnpm typecheck` — passed across all 5 packages
- `pnpm lint` — passed across all 5 packages
- `pnpm build` — passed across all 5 packages (chunked Vite production bundle)
- `pnpm test` — **22/22 passed**:
  - `@mirro/shared`: 6/6
  - `@mirro/api`: 5/5 (auth lifecycle, SHA-256 refresh rotation, workspace isolation, share links, evaluator RBAC across all 4 roles, BSON version preview, reply notifications, CRDT purge)
  - `@mirro/realtime`: 6/6 (10 concurrent editors + viewer RBAC, malformed `boardId` `401`, `MSG_AI_UPDATE` single-step client undo, **2,000-object MongoDB snapshot load in `51.7 ms`**)
  - `@mirro/worker`: 4/4
  - `@mirro/web`: 1/1

---

## Environment Variables

See [`.env.example`](./.env.example). Never commit real secrets, API keys, or database credentials.

## AI Usage Log

Mirro was implemented with AI coding assistance guided by the repository's Day 1 architecture and design docs (`docs/PRD.md`, `docs/API_CONTRACT.md`, `docs/ARCHITECTURE.md`, `docs/IMPLEMENTATION_PLAN.md`, `docs/WEB_DESIGN.md`). At runtime, Mirro's AI Facilitator calls the configured LLM provider (`AI_PROVIDER`, `AI_MODEL`, `AI_API_KEY`) strictly server-side inside `apps/worker`, validates structured JSON with Zod, and applies edits exclusively through Yjs CRDT.
