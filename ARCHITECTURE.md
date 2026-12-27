# Mirro — System Architecture

## 1. Overview

Mirro is a real-time collaborative infinite whiteboard with an asynchronous Gemini AI facilitator. It is built as a TypeScript `pnpm` monorepo with four deployed services sharing a single CRDT source of truth.

```mermaid
flowchart LR
  Web["apps/web\nReact 18 + Konva + Yjs + IndexedDB"] -->|HTTPS / JWT| API["apps/api\nExpress + Mongoose + Zod"]
  Web <-->|WSS (Yjs CRDT + Awareness)| RT["apps/realtime\nYjs Server + Redis Pub/Sub"]
  API -->|Internal CRDT Bridge| RT
  API -->|Enqueue Jobs| Redis[("Upstash Redis\nBullMQ + Pub/Sub")]
  Redis --> Worker["apps/worker\nBullMQ + Gemini AI"]
  Worker -->|MSG_AI_UPDATE| RT
  API --> Mongo[("MongoDB Atlas")]
  RT --> Mongo
  Worker --> Mongo
```

## 2. Services & Packages

- **`apps/web` (`@mirro/web`)**: React 18, TypeScript, Vite 6, Tailwind CSS v4, Konva (`react-konva`) with viewport culling, Zustand, `yjs` + `y-indexeddb` offline sync, Follow-Me Mode, Presentation Mode (Frames → Slides), Voice-to-Sticky (Web Speech API), and PNG/SVG/PDF export.
- **`apps/api` (`@mirro/api`)**: Express REST API handling auth (bcrypt, JWT + SHA-256 refresh-token rotation), workspaces, server-enforced RBAC (`owner`, `editor`, `commenter`, `viewer`), share links, comments, notifications, `action_items`, AI job enqueueing, and the Evaluator API contract (`/api/eval/session`, `/api/boards/:board_id/objects`).
- **`apps/realtime` (`@mirro/realtime`)**: WebSocket server (`ws`) managing per-board `Y.Doc` rooms, Yjs sync & awareness (cursors, selections, live reactions, Follow-Me viewports), optional Redis Pub/Sub cross-instance broadcasting (`instanceId` echo prevention), incremental update persistence, and snapshot compaction.
- **`apps/worker` (`@mirro/worker`)**: BullMQ worker calling Google Gemini (`gemini-3.5-flash-lite`) with bounded exponential backoff + jitter retries and Zod structured output validation for clustering, text-to-diagram, board summary, design critique, and action-item extraction.
- **`packages/shared` (`@mirro/shared`)**: Shared TypeScript types, Zod schemas, permission matrix, starter templates, BSON binary helpers, and Yjs board helpers.

## 3. Core Design Decisions

1. **Conflict-Free Collaboration (Yjs CRDT)**: Board objects live in a shared `Y.Map` keyed by object ID. Concurrent edits and offline `y-indexeddb` changes merge deterministically via Yjs state vectors and Lamport-style tie-breaking without overwriting teammates' work.
2. **Snapshots & Compaction**: Incoming CRDT deltas append to `board_updates`. Every `SNAPSHOT_UPDATE_THRESHOLD` updates (default `50`), `apps/realtime` compacts the authoritative `Y.Doc` state into `board_snapshots` (2,000-object snapshot loads in ~51.7 ms locally). Named checkpoints and restores live independently in `board_versions`.
3. **Single-Step Undoable AI Edits (`MSG_AI_UPDATE`)**: `apps/worker` validates Gemini JSON with Zod and applies mutations through `apps/realtime`'s internal CRDT bridge tagged with origin `ai:<jobId>`. Clients register that origin in `Y.UndoManager.trackedOrigins`, making an entire AI diagram or cluster undoable in one `Ctrl+Z`.
4. **Action Items**: Confirmed AI-extracted tasks are stored in MongoDB (`action_items`, indexed by `boardId`, `workspaceId`, `assigneeId`, `status`) with server-side workspace membership validation and broadcast via WebSocket `MSG_META` (`action_item_updated`).
