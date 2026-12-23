# Mirro — API Contract and Backend Rules

This document records the externally tested API requirements. Keep these contracts unchanged.

## Authentication header

```http
Authorization: Bearer <token>
```

## 1. Evaluation session

`POST /api/eval/session`

Purpose: create a board and test identities for owner, editor, commenter, and viewer.

Expected JSON response:

```json
{
  "board_id": "board123",
  "owner_token": "owner-token",
  "editor_token": "editor-token",
  "commenter_token": "commenter-token",
  "viewer_token": "viewer-token"
}
```

Enable this route using an environment flag on the deployment. The exact flag name is an implementation choice; document it in `.env.example`.

## 2. List objects

`GET /api/boards/{board_id}/objects`

Expected response:

```json
{
  "objects": [
    {
      "id": "obj1",
      "type": "sticky",
      "x": 100,
      "y": 150,
      "w": 200,
      "h": 100,
      "text": "Improve login"
    }
  ]
}
```

## 3. Create object

`POST /api/boards/{board_id}/objects`

Request:

```json
{
  "type": "sticky",
  "x": 100,
  "y": 150,
  "w": 200,
  "h": 100,
  "text": "Improve website performance"
}
```

Response:

```json
{ "id": "obj123" }
```

Allowed `type` values:
- `sticky`
- `rect`
- `ellipse`
- `text`
- `connector`
- `frame`

## 4. Update object

`PATCH /api/boards/{board_id}/objects/{id}`

Accept the object fields that are supported for editing. Update the existing object; do not create a duplicate.

## 5. Mandatory implementation rule

API-created and API-updated objects must be written into the same CRDT board document used by the browser canvas. This is required so connected browsers immediately receive API-originated changes.

## 6. Role policy

The backend must authenticate the token, identify the user and board, then enforce the role:
- Owner: full control.
- Editor: board object editing.
- Commenter: view and comment, but not edit board objects.
- Viewer: view only.

The brief explicitly requires server-side enforcement. Frontend-only restrictions do not satisfy it.

## 7. Implemented application routes & internal CRDT bridge

The following supporting routes are implemented alongside the four required evaluator contracts above (which remain exact):

### Auth (`/api/auth`)
| Method | Route | Purpose |
|---|---|---|
| POST | `/api/auth/register` | Create account |
| POST | `/api/auth/login` | Sign in (returns access token + HttpOnly refresh cookie) |
| POST | `/api/auth/refresh` | Rotate refresh token using SHA-256 hash comparison; rejects reused/superseded tokens |
| POST | `/api/auth/logout` | Revoke session (`tokenVersion` bump + clear refresh hash/cookies) |
| GET | `/api/auth/me` | Return authenticated user |

### Workspaces (`/api/workspaces`)
| Method | Route | Purpose |
|---|---|---|
| GET | `/api/workspaces` | List user's workspaces |
| POST | `/api/workspaces` | Create workspace |
| GET | `/api/workspaces/:id` | Workspace details |
| PATCH | `/api/workspaces/:id` | Rename/update workspace |
| DELETE | `/api/workspaces/:id` | Delete workspace and cascade-delete boards |
| GET | `/api/workspaces/:id/members` | List workspace members |
| POST | `/api/workspaces/:id/members` | Add/invite workspace member |
| PATCH | `/api/workspaces/:id/members/:userId` | Update workspace member role |
| DELETE | `/api/workspaces/:id/members/:userId` | Remove workspace member |
| GET | `/api/workspaces/:id/boards` | List workspace boards |
| POST | `/api/workspaces/:id/boards` | Create board (optional starter template) |

### Boards, members, comments, versions, AI (`/api/boards`)
| Method | Route | Purpose |
|---|---|---|
| GET | `/api/boards/share/:token` | Resolve share link metadata |
| GET | `/api/boards/:boardId` | Board metadata & effective role |
| PATCH | `/api/boards/:boardId` | Update board metadata |
| DELETE | `/api/boards/:boardId` | Delete board (cascade-deletes related records & notifies realtime via `DELETE /internal/boards/:boardId`) |
| GET | `/api/boards/:boardId/objects` | List objects from live Yjs document |
| POST | `/api/boards/:boardId/objects` | Create object in live Yjs document |
| PATCH | `/api/boards/:boardId/objects/:id` | Update object in live Yjs document |
| DELETE | `/api/boards/:boardId/objects/:id` | Delete object from live Yjs document |
| GET | `/api/boards/:boardId/members` | List board members |
| POST | `/api/boards/:boardId/members` | Invite/upsert board member & notify |
| DELETE | `/api/boards/:boardId/members/:userId` | Remove board member (`board:manage_members`) |
| GET | `/api/boards/:boardId/share-links` | List share links |
| POST | `/api/boards/:boardId/share-links` | Create share link |
| DELETE | `/api/boards/:boardId/share-links/:linkId` | Revoke share link |
| GET | `/api/boards/:boardId/comments` | List comments & replies |
| POST | `/api/boards/:boardId/comments` | Add comment or reply; notifies `@mentioned` permitted members and notifies parent comment author on replies |
| DELETE | `/api/boards/:boardId/comments/:commentId` | Delete comment |
| GET | `/api/boards/:boardId/versions` | List saved versions |
| POST | `/api/boards/:boardId/versions` | Save manual version snapshot |
| GET | `/api/boards/:boardId/versions/:versionId/preview` | Preview version objects (uses shared `bsonBinaryToUint8()` to decode BSON Binary / Buffer / Uint8Array safely) |
| POST | `/api/boards/:boardId/versions/:versionId/restore` | Restore version into live Yjs document (creates backup first) |
| GET | `/api/boards/:boardId/ai-jobs` | List AI jobs for board |
| POST | `/api/boards/:boardId/ai-jobs` | Enqueue asynchronous AI job (cluster, diagram, summarize) |

### Notifications, AI jobs, templates & health
| Method | Route | Purpose |
|---|---|---|
| GET | `/api/notifications` | List current user's notifications |
| PATCH | `/api/notifications/:id/read` | Mark notification read |
| POST | `/api/notifications/read-all` | Mark all notifications read |
| GET | `/api/ai-jobs/:jobId` | Read AI job status/result |
| GET | `/api/templates` | List starter templates |
| GET | `/health` | Service health check |

### Internal Realtime CRDT Bridge (`apps/realtime`, secret-authenticated)
Protected by `x-internal-secret: $INTERNAL_SERVICE_SECRET` and **not** exposed publicly:
- `GET /health`
- `DELETE /internal/boards/:boardId` — evicts in-memory room & removes Yjs snapshots/updates/versions
- `GET /internal/boards/:boardId/objects`
- `POST /internal/boards/:boardId/objects`
- `GET /internal/boards/:boardId/objects/:id`
- `PATCH /internal/boards/:boardId/objects/:id`
- `DELETE /internal/boards/:boardId/objects/:id`
- `POST /internal/boards/:boardId/objects/batch` — atomic AI/template CRDT mutation batch broadcast with `MSG_AI_UPDATE = 3` and origin string so connected clients track & undo the AI batch as a single step
- `POST /internal/boards/:boardId/versions`
- `POST /internal/boards/:boardId/versions/:versionId/restore` — decodes stored version state via `bsonBinaryToUint8()`
- `POST /internal/boards/:boardId/compact`
- `POST /internal/boards/:boardId/broadcast`

### Realtime WebSocket Message Types (`apps/realtime` <-> `apps/web`)
- `MSG_SYNC = 0`: Yjs sync step 1 / step 2 / incremental updates
- `MSG_AWARENESS = 1`: Live cursors & participant presence
- `MSG_META = 2`: JSON control/error/AI-status metadata
- `MSG_AI_UPDATE = 3`: Length-prefixed origin string + Yjs update bytes, allowing clients to register the AI origin on `Y.UndoManager` and undo an entire AI batch atomically

## 8. Error handling

Use consistent HTTP status codes:
- `400` invalid request payload.
- `401` missing/invalid token.
- `403` authenticated user lacks permission.
- `404` board/object not found or not accessible (choose a consistent information-disclosure policy).
- `409` conflict where a resource-level conflict cannot be resolved by CRDT semantics.
- `500` unexpected server error.

Do not alter the successful response shapes required by the evaluator.
