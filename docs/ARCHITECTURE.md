# Mirro — System Architecture

## 1. Architecture goals

The architecture must keep the canvas, evaluation API, and AI-generated edits on one shared board state. The challenge expects separate responsibilities for the web client, realtime CRDT sync, persistence, API, and asynchronous AI worker.

## 2. Proposed technology choices

This is an implementation proposal, not a technology requirement from the brief.

| Layer | Proposed technology | Responsibility |
|---|---|---|
| Frontend | React + TypeScript + Vite | Dashboard, board UI, canvas interactions |
| Canvas rendering | Konva (React Konva) or a comparable canvas library | Render and interact with objects |
| CRDT | Yjs | Shared board document, concurrent/offline edits |
| Realtime transport | WebSocket with y-websocket-compatible provider or custom Yjs provider | Exchange CRDT updates and awareness |
| Backend API | Node.js + Express + TypeScript | Auth, workspaces, boards, roles, comments, evaluation endpoints |
| Database | MongoDB | Users, workspaces, boards metadata, comments, versions, snapshots/update records |
| Background jobs | Redis + BullMQ | Queue and process AI tasks asynchronously |
| AI integration | Provider adapter around selected LLM API | Clustering, diagram JSON, board summary |
| Realtime scale bonus | Redis Pub/Sub | Broadcast between multiple realtime server instances |

The stack can be adjusted, but keep the CRDT and API integration principles intact.

## 3. High-level architecture

```mermaid
flowchart LR
    U1[Browser: User A]
    U2[Browser: User B]
    U3[Browser: User C]
    FE[React Web Client + Canvas]
    API[HTTP API: Auth / Workspace / Board / Roles]
    RT[Realtime Sync Server: Yjs]
    DB[(MongoDB: Metadata / Snapshots / Updates / Comments)]
    Q[Redis + BullMQ Queue]
    AI[AI Worker]
    LLM[LLM Provider]

    U1 --> FE
    U2 --> FE
    U3 --> FE
    FE <-->|HTTP| API
    FE <-->|WebSocket / Yjs updates + awareness| RT
    API --> DB
    RT <--> DB
    API --> Q
    Q --> AI
    AI --> LLM
    AI -->|validated board operation| RT
```

## 4. Service responsibilities

### 4.1 Web client
- Auth screens and workspace dashboard.
- Infinite canvas and object tools.
- Yjs document/provider connection.
- Presence awareness: user name, colour, cursor position, selection if desired.
- Local persistence for pending/offline CRDT updates.
- Comments and AI job status UI.
- Role-aware controls, while treating the backend as the security authority.

### 4.2 HTTP API
- Registration/login and token verification.
- Workspace and board CRUD.
- Membership and role management.
- Share-link creation/validation.
- Comments, mentions, notifications.
- Required evaluation endpoints.
- AI job creation and job-status retrieval.
- Server-side authorization for every operation.

### 4.3 Realtime sync server
- Authenticate WebSocket connection.
- Authorise the user's board role before joining.
- Load or initialise the board's Yjs document.
- Broadcast Yjs updates to connected clients.
- Broadcast awareness/presence separately from persistent board content.
- Persist incoming document updates.
- Apply API and AI changes to the same Yjs document.

### 4.4 Persistence
Suggested logical records:
- `users`
- `workspaces`
- `workspace_members`
- `boards`
- `board_members` or board-level permission records
- `board_snapshots`
- `board_updates`
- `comments`
- `notifications`
- `ai_jobs`
- `share_links`

Store board metadata separately from the CRDT binary state. Persist snapshots and incremental Yjs updates so a board can be reconstructed.

### 4.5 AI worker
- Receives a job from the queue.
- Loads the required board state and selected object content.
- Calls the AI provider.
- Validates structured output against a strict schema.
- Applies generated objects/changes to the board's Yjs document.
- Records job status and result metadata.
- Notifies clients through API polling or realtime job events.

## 5. CRDT board document model

Suggested Yjs document structure:

```text
Y.Doc
└── board (Y.Map)
    ├── objects (Y.Map<objectId, Y.Map>)
    │   ├── type
    │   ├── x
    │   ├── y
    │   ├── w
    │   ├── h
    │   ├── text
    │   ├── style
    │   ├── points / endpoints (for connectors)
    │   └── updatedBy
    └── metadata (Y.Map)
        ├── title
        └── schemaVersion
```

Presence data such as cursor location and temporary selection belongs in Yjs Awareness, not in the persistent object map.

For concurrent edits, Yjs merges updates using its CRDT rules. Define a clear policy for fields where simultaneous writes are semantically contentious (for example, two people changing the same note text). The app should converge consistently; the walkthrough should explain the selected behaviour.

## 6. Critical shared-write rule

**Every board mutation must go through one board mutation/CRDT service.**

The following must not write to a separate object store that the canvas does not observe:
- Browser canvas create/update/delete.
- `POST /api/boards/{board_id}/objects`.
- `PATCH /api/boards/{board_id}/objects/{id}`.
- AI-generated sticky-note groups.
- AI-generated diagram shapes/connectors.
- Restored board versions.

Recommended flow:
1. Authenticate user and load role.
2. Authorise the requested operation.
3. Validate the payload.
4. Obtain the board's shared Yjs document.
5. Apply the mutation inside a Yjs transaction.
6. Broadcast the update to connected clients.
7. Persist the update.
8. Return the required API response.

## 7. Required API contract

Keep these exact routes and methods:

| Method | Route | Purpose |
|---|---|---|
| POST | `/api/eval/session` | Create test board and four role tokens |
| GET | `/api/boards/:board_id/objects` | Return board objects |
| POST | `/api/boards/:board_id/objects` | Create object through CRDT |
| PATCH | `/api/boards/:board_id/objects/:id` | Update object through CRDT |

All protected calls use `Authorization: Bearer <token>`.

The evaluation endpoint must be gated by an environment flag. Do not change the response keys or supported object type strings.

## 8. Permission matrix

| Action | Owner | Editor | Commenter | Viewer |
|---|:---:|:---:|:---:|:---:|
| View board | Yes | Yes | Yes | Yes |
| Create/edit/move/delete objects | Yes | Yes | No | No |
| Add comments | Yes | Yes | Yes | No |
| Mention users | Yes | Yes | Yes | No |
| Manage members/roles | Yes | No | No | No |
| Restore versions | Yes | Define policy; recommended owner/editor | No | No |

The brief defines the four roles but does not spell out every edge permission. The table above is a proposed policy; implement and document any final choice consistently.

## 9. Snapshot and incremental update strategy

1. On board load, fetch the latest snapshot.
2. Load updates created after that snapshot.
3. Apply updates to reconstruct the latest Yjs document.
4. During editing, append incremental updates.
5. Periodically create a new snapshot after a configured update count/time threshold.
6. Preserve named/version snapshots required for history and restore.
7. Only compact replay data that is no longer required to reconstruct retained versions.

Do not treat compaction as permission to delete all historical versions.

## 10. AI job flow

```mermaid
sequenceDiagram
    participant C as Client
    participant API as API
    participant Q as Job Queue
    participant W as AI Worker
    participant Y as Yjs Board Document
    participant DB as Persistence

    C->>API: Request cluster / diagram / summary
    API->>API: Authenticate + authorise + validate
    API->>Q: Enqueue job
    API-->>C: job_id + queued status
    C-->>C: Show progress state
    Q->>W: Deliver job
    W->>DB: Load board/selected notes
    W->>W: Generate and validate structured result
    W->>Y: Apply board mutation (cluster/diagram)
    Y->>DB: Persist CRDT update
    Y-->>C: Sync result to connected clients
    W->>DB: Save completed job status/result
    API-->>C: Completed status
```

For board summary, the result can be shown in the AI panel. If it is also written onto the board, that write must use the same CRDT mutation path.

For undoability, group each AI-generated board change into a clearly identifiable operation and integrate it with the user's undo manager. Test that undo removes/reverts that AI operation without reverting unrelated collaborator changes.

## 11. Security and reliability
- Hash passwords; never store plaintext passwords.
- Keep secrets in environment variables; commit only `.env.example`.
- Validate all request bodies and object types.
- Enforce role checks on the server and WebSocket connection.
- Verify board membership before reading or mutating board data.
- Rate-limit authentication and expensive AI endpoints.
- Validate AI output before applying it.
- Handle duplicate job requests safely where appropriate.
- Log errors without logging passwords, tokens, or secret values.

## 12. Performance strategy
- Render only visible objects where feasible (viewport culling).
- Avoid rerendering the entire board for every small update.
- Batch high-frequency pointer/drag updates.
- Keep cursor awareness updates separate from durable object updates.
- Load board state efficiently from snapshot plus subsequent updates.
- Measure the 2,000-object load target instead of assuming it is met.

## 13. Testing strategy
- Unit tests: permissions, object validation, CRDT mutation helpers.
- API tests: exact evaluation routes, response keys, role access.
- Realtime integration tests: multiple clients receive updates.
- Conflict tests: concurrent edits to same and different objects.
- Offline tests: disconnect, edit locally, reconnect, verify convergence.
- Persistence tests: restart server and reconstruct board.
- History tests: create versions and restore.
- AI tests: schema validation, job lifecycle, CRDT application, undo.
- Performance test: 2,000-object board load and interaction.

## 14. Deployment topology

Minimum single-instance deployment:
- Web frontend.
- HTTP API.
- Realtime sync server.
- MongoDB managed database.
- Redis for background jobs if using BullMQ.
- AI provider key stored as deployment secret.

Bonus multi-instance topology:
- Two realtime server instances.
- Redis Pub/Sub or an appropriate Yjs scaling provider to distribute updates between instances.
