# Mirro — Product Requirements Document (PRD)

**Product:** Mirro  
**Tagline:** A real-time collaborative whiteboard with an AI facilitator  
**Document status:** Initial product specification  
**Deadline in challenge brief:** 27 December 2026, 11:59 PM IST  
**Project type:** Solo full-stack application

## 1. Product overview

Mirro is a browser-based collaborative whiteboard for teams running retrospectives, brainstorming sessions, and system-design discussions. Multiple people can work on the same infinite canvas at the same time. Changes must synchronise without losing work, including after temporary offline periods.

An AI facilitator helps teams organise selected sticky notes into labelled themes, turn a text prompt into an editable diagram, and summarise a board into key topics, decisions, and action items.

## 2. Problem statement

Teams use whiteboards to collect ideas and design systems, but ordinary tools and workflows can make simultaneous editing unreliable, lose work during connection interruptions, make large boards difficult to organise, and require people to manually create diagrams and summaries.

Mirro addresses these problems by providing:
- A shared canvas with live multi-user editing.
- Conflict-aware synchronisation and offline edit merging.
- Persistent board data, snapshots, version history, and restore.
- Role-based access and object-level discussion.
- AI tools that organise ideas, generate editable diagrams, and summarise board content.

## 3. Goals

1. Let teams create and edit a shared board in real time.
2. Preserve edits during disconnection and merge them after reconnect.
3. Provide an infinite canvas with the required object types and editing actions.
4. Enforce workspace and board permissions on the server.
5. Persist board state and support history/restore.
6. Provide all three mandatory AI facilitator capabilities.
7. Meet the supplied automated test API contracts exactly.
8. Keep the application responsive with a board containing 2,000 objects.

## 4. Non-goals for the first challenge release

These are not required for the mandatory baseline:
- Voice-to-sticky-notes.
- AI system-design critique.
- Redis-based multi-instance realtime scaling.
- Export to PNG, SVG, and PDF.
- Board templates.

They are listed as optional/good-to-have/bonus work in the challenge brief. Implement them only after mandatory requirements are stable.

## 5. Users and roles

| Role | Expected access |
|---|---|
| Owner | Full board control, including member and permission management |
| Editor | Create, edit, move, resize, and delete board objects |
| Commenter | View the board and add comments/mentions |
| Viewer | View-only access |

**Security requirement:** permissions must be checked by the backend for every protected action. Hiding a frontend button is not sufficient.

## 6. Main user journeys

### Journey A — Create and share a board
1. User registers or signs in.
2. User creates a workspace.
3. User creates a board inside that workspace.
4. Owner invites people or creates a share link.
5. Owner assigns each participant a role.
6. Participants open the same board and see the same content.

### Journey B — Collaborate on the canvas
1. Editor opens a board.
2. Editor creates a sticky note, shape, text object, connector, or frame.
3. Other connected users see the change without refreshing.
4. Users see collaborator names and live cursors.
5. Each user can undo/redo their own applicable edits without undoing another person's unrelated work.

### Journey C — Work offline and reconnect
1. User opens a board while online.
2. Connection is interrupted.
3. User makes local edits.
4. The client keeps those edits locally.
5. Connection returns.
6. The client synchronises pending updates through the CRDT layer.
7. Concurrent changes are merged and the board converges.

### Journey D — Use AI facilitator
1. User selects sticky notes and asks Mirro to cluster them, or enters a diagram prompt, or requests a board summary.
2. UI displays an asynchronous job status/progress.
3. AI worker processes the request.
4. AI result is validated and converted into normal board objects/changes.
5. Changes are applied through the same CRDT document.
6. All connected users see the result.
7. The AI operation can be undone as an operation.

## 7. Functional requirements

### M1 — Workspaces and permissions
- Registration, login, logout, and authenticated sessions/tokens.
- Create and list workspaces.
- Create and list boards within a workspace.
- Support owner, editor, commenter, and viewer roles.
- Enforce permissions server-side.
- Support board share links and permission checks.

### M2 — Canvas
- Infinite-feeling canvas with pan and zoom.
- Supported object types: `sticky`, `rect`, `ellipse`, `text`, `connector`, `frame`.
- Create, select, move, resize, and edit objects.
- Support multi-selection where practical.
- Provide per-user undo/redo.

### M3 — Realtime collaboration
- Use Yjs or Automerge as the CRDT implementation.
- Synchronise board edits between connected clients.
- Show live cursors and participant names.
- Support at least 10 concurrent editors as specified.
- Preserve local offline edits and merge on reconnect.
- API-created and AI-created objects must enter the same CRDT document as canvas edits.

### M4 — Persistence and history
- Persist snapshots and incremental CRDT updates.
- Reconstruct the latest board state when a board opens.
- Compact update history by periodically creating snapshots.
- Preserve the information needed for version history/restore.
- Provide version history and restore.
- Target loading a 2,000-object board in under 2 seconds under the challenge's evaluation conditions.

### M5 — Comments
- Attach comments to board objects.
- Support mentions.
- Notify relevant users about comments/mentions.

### M6 — AI facilitator
**A. Sticky-note clustering**
- User selects sticky notes.
- AI groups similar notes into labelled themes.
- Display the groups/labels on the canvas.

**B. Text-to-diagram**
- User enters a natural-language request, e.g. “Draw the architecture of a URL shortener.”
- AI returns editable canvas objects and connectors.
- Do not insert a flat image as the diagram.

**C. Board summary**
- Analyse board content.
- Return main topics, important problems/discussions, decisions, and action items.

**Shared AI requirements**
- Run AI jobs asynchronously.
- Show progress/status.
- Apply results as normal CRDT edits.
- Synchronise results to all connected users.
- Make the generated operation undoable.

## 8. Required evaluation API contracts

These routes and response shapes are part of the external test contract. Do not rename them or change their methods/field names.

### Create evaluation session
`POST /api/eval/session`

Creates a board and four role identities/tokens. Expected response:

```json
{
  "board_id": "board123",
  "owner_token": "owner-token",
  "editor_token": "editor-token",
  "commenter_token": "commenter-token",
  "viewer_token": "viewer-token"
}
```

### List board objects
`GET /api/boards/{board_id}/objects`

Expected response shape:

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

### Create board object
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

Supported `type` values: `sticky`, `rect`, `ellipse`, `text`, `connector`, `frame`.

### Update board object
`PATCH /api/boards/{board_id}/objects/{id}`

Accepts the fields to update for the object. The update must be applied through the same CRDT document as canvas changes.

### Authentication
Protected requests use:

`Authorization: Bearer <token>`

The evaluation routes must be enabled using an environment flag on deployment, as specified in the challenge brief.

## 9. Quality attributes and acceptance criteria

| Area | Acceptance criteria |
|---|---|
| Permissions | Unauthorized role actions are rejected by backend checks |
| Canvas | Required object types can be created and edited |
| Realtime | Changes appear in other connected browsers without refresh |
| Conflict handling | Concurrent updates converge without silently losing valid edits |
| Offline | Local edits survive disconnect and sync after reconnect |
| Presence | Names and cursor positions of collaborators are visible |
| Persistence | Board remains after refresh/restart; snapshots and updates are stored |
| History | User can inspect earlier versions and restore one |
| Performance | 2,000-object board target is under 2 seconds in evaluation conditions |
| Comments | Comments and mentions are attached to objects and notifications are generated |
| AI | All three AI tasks work; results become collaborative editable changes |
| Engineering | Tests, deployment, README, architecture documentation, and AI usage log exist |

## 10. Evaluation weighting from the brief

| Evaluation area | Points |
|---|---:|
| Authentication and permissions | 10 |
| Canvas | 15 |
| Realtime sync and presence | 20 |
| Offline, reconnect, and history | 12 |
| Performance | 8 |
| Comments | 5 |
| AI facilitator | 20 |
| Engineering, tests, deployment, documentation | 10 |
| Bonus | Up to +30; final score capped at 100 |

## 11. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Canvas and API store different states | Make both write through one board/CRDT service |
| Role checks exist only in frontend | Centralise backend authorization middleware/policies |
| Offline edits are lost | Persist local Yjs updates and test disconnect/reconnect |
| AI output corrupts the board | Validate structured AI output before applying it |
| AI takes too long | Use a background job and visible job status |
| Large board is slow | Use efficient rendering, viewport culling, and avoid unnecessary rerenders |
| Snapshot compaction breaks history | Keep version snapshots/required update history separate from disposable replay data |

## 12. Release priorities

**P0 — Must work:** auth/roles, workspaces/boards, required canvas tools, CRDT realtime, required evaluation routes, persistence, offline reconnect, comments, all three AI features, tests, docs, deployment.

**P1 — Good to have:** PNG/SVG/PDF export, retrospective/user-journey templates, smooth large-board panning.

**P2 — Bonus:** voice notes, AI system-design critique, Redis pub/sub across two realtime instances.
